import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('../../feature/assets/assetAPI', () => ({
  default: {
    createPole: vi.fn(),
    updatePole: vi.fn(),
    setPoleLocation: vi.fn(),
    getPoles: vi.fn(),
    getSegmentDetail: vi.fn(),
    updateSegment: vi.fn(),
  },
}))

import { toast } from 'sonner'
import assetAPI from '../../feature/assets/assetAPI'
import { handleCreatePole, handleUpdatePole } from '../../feature/assets/assetSaga'
import {
  createPoleRequest,
  updatePoleRequest,
  mutationSuccess,
  fetchAssetsRequest,
} from '../../feature/assets/assetSlice'
import type { PoleListItem } from '../../types/assets/poles'
import { fetchMapLayersRequest, fetchPoleDetailRequest } from '../../feature/map/mapSlice'

const pole = (id: string, lng: number, lat = 10.8): PoleListItem => ({
  pole_id: id,
  external_ref: id,
  segment_id: 'SEG-003',
  commune_id: 'COM-001',
  commune_name: 'Phước Thiện',
  data_source: 'field',
  near_sensitive_poi: false,
  location: { lat, lng },
  updated_at: '2026-11-15T00:00:00Z',
})

// Ba cột cách nhau ~110 m; cột giữa dời ~5 m về phía bắc
const before = [pole('POLE-0001', 106.8), pole('POLE-0002', 106.801), pole('POLE-0003', 106.802)]
const after = [before[0], pole('POLE-0002', 106.801, 10.80005), before[2]]

const detail = (geomWkt: string) => ({
  segment: {
    segment_id: 'SEG-003',
    external_ref: 'osm-way-1',
    segment_name: 'Tuyến B',
    road_class: 'inter_village',
    length_m: 330,
    commune_id: 'COM-001',
    commune_name: 'Phước Thiện',
    data_source: 'field',
  },
  geom_wkt: geomWkt,
  created_at: null,
})

const move = updatePoleRequest({
  poleId: 'POLE-0002',
  data: {
    external_ref: 'POLE-0002',
    segment_id: 'SEG-003',
    geom_wkt: 'POINT(106.801 10.80005)',
  } as never,
})

const run = async () => {
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({ assets: { poles: before } }),
    },
    handleUpdatePole,
    move
  ).toPromise()
  return dispatched.map((a) => a.type)
}

beforeEach(() => {
  vi.mocked(assetAPI.createPole)
    .mockReset()
    .mockResolvedValue(undefined as never)
  vi.mocked(assetAPI.updatePole)
    .mockReset()
    .mockResolvedValue(undefined as never)
  vi.mocked(assetAPI.setPoleLocation)
    .mockReset()
    .mockResolvedValue({ pole_id: 'POLE-0002' } as never)
  vi.mocked(assetAPI.getPoles)
    .mockReset()
    .mockResolvedValue({ items: after } as never)
  vi.mocked(assetAPI.getSegmentDetail).mockReset()
  vi.mocked(assetAPI.updateSegment).mockReset().mockResolvedValue(undefined)
  vi.mocked(toast.warning).mockReset()
})

describe('Sửa cột ở tab tài sản: hình tuyến đi theo cột hay giữ nguyên', () => {
  it('tuyến đã có hình theo con đường: dời cột cùng tuyến chỉ thay đoạn giữa hai cột kề, giữ nguyên các đỉnh ngoài', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7995 10.80009, 106.8005 10.80009, 106.8015 10.80009, 106.8025 10.80009)'
      ) as never
    )

    const types = await run()

    expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    const [id, body] = vi.mocked(assetAPI.updateSegment).mock.calls[0]
    expect(id).toBe('SEG-003')
    expect(body.geom_wkt).toContain('106.7995 10.80009')
    expect(body.geom_wkt).toContain('106.801 10.80005')
    expect(body.geom_wkt).toContain('106.8025 10.80009')
    expect(toast.warning).not.toHaveBeenCalled()
    expect(types).toEqual([mutationSuccess.type, fetchAssetsRequest.type])
  })

  it('đổi sang tuyến khác: tuyến hình thật vẫn giữ nguyên theo hành vi gốc (không gọi updateSegment)', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7995 10.80009, 106.8005 10.80009, 106.8015 10.80009, 106.8025 10.80009)'
      ) as never
    )

    await runWith(
      updatePoleRequest({
        poleId: 'POLE-0002',
        data: {
          external_ref: 'POLE-0002',
          segment_id: 'SEG-009',
          geom_wkt: 'POINT(106.801 10.80005)',
        } as never,
      })
    )

    expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
  })

  const createOn = async (geomWkt: string) => {
    await runSaga(
      {
        dispatch: () => undefined,
        getState: () => ({ assets: { poles: before } }),
      },
      handleCreatePole,
      createPoleRequest({
        pole: { external_ref: 'POLE-NEW', segment_id: 'SEG-003', geom_wkt: geomWkt } as never,
      })
    ).toPromise()
  }

  it('tạo cột mới giữa hai cột trên tuyến hình thật: chỉ ghép khúc giữa hai cột kề, giữ nguyên hai đầu đường', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7995 10.80009, 106.8005 10.80009, 106.8015 10.80009, 106.8025 10.80009)'
      ) as never
    )

    await createOn('POINT(106.8015 10.80005)')

    expect(assetAPI.createPole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    const body = vi.mocked(assetAPI.updateSegment).mock.calls[0][1]
    expect(body.geom_wkt).toContain('106.8015 10.80005')
    expect(body.geom_wkt?.startsWith('LINESTRING(106.7995 10.80009')).toBe(true)
    expect(body.geom_wkt?.endsWith('106.8025 10.80009)')).toBe(true)
  })

  it('tạo cột mới ngoài cột cuối trên tuyến hình thật: giữ nguyên hình (không cắt phần đường phía ngoài)', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7995 10.80009, 106.8005 10.80009, 106.8015 10.80009, 106.8035 10.80009)'
      ) as never
    )

    await createOn('POINT(106.8027 10.80005)')

    expect(assetAPI.createPole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
  })

  it('tuyến chỉ là bản nháp nối cột: dựng lại đường qua vị trí mới của cột', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail('LINESTRING(106.8 10.8, 106.801 10.8, 106.802 10.8)') as never
    )

    await run()

    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    const [id, body] = vi.mocked(assetAPI.updateSegment).mock.calls[0]
    expect(id).toBe('SEG-003')
    expect(body.geom_wkt).toBe('LINESTRING(106.8 10.8, 106.801 10.80005, 106.802 10.8)')
    expect(body.segment_name).toBe('Tuyến B')
  })
})

const runWith = async (action: ReturnType<typeof updatePoleRequest>) => {
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({ assets: { poles: before } }),
    },
    handleUpdatePole,
    action
  ).toPromise()
  return dispatched
}

describe('Sửa cột ở tab tài sản: đổi vị trí qua PUT /poles, rồi mới lưu tuyến', () => {
  beforeEach(() => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail('LINESTRING(106.8 10.8, 106.801 10.8, 106.802 10.8)') as never
    )
  })

  it('dời cột: không gọi /location (của lịch công tác và mobile), vị trí đi trong PUT /poles', async () => {
    await run()

    expect(assetAPI.setPoleLocation).not.toHaveBeenCalled()
    expect(vi.mocked(assetAPI.updatePole).mock.calls[0][1].geom_wkt).toBe('POINT(106.801 10.80005)')
  })

  it('tuyến nối cột: lưu cột trước, rồi lưu hình tuyến qua vị trí mới', async () => {
    await run()

    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    expect(vi.mocked(assetAPI.updatePole).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(assetAPI.updateSegment).mock.invocationCallOrder[0]
    )
    expect(vi.mocked(assetAPI.updateSegment).mock.calls[0][1].geom_wkt).toBe(
      'LINESTRING(106.8 10.8, 106.801 10.80005, 106.802 10.8)'
    )
  })

  it('tuyến hình thật, dời xa quá 25 m: vẫn lưu, hình tuyến ghép qua vị trí mới', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7995 10.80009, 106.8005 10.80009, 106.8015 10.80009, 106.8025 10.80009)'
      ) as never
    )
    await runWith(
      updatePoleRequest({
        poleId: 'POLE-0002',
        data: { external_ref: 'POLE-0002', segment_id: 'SEG-003', geom_wkt: 'POINT(106.801 10.8005)' } as never,
      })
    )

    expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
    expect(vi.mocked(assetAPI.updateSegment).mock.calls[0][1].geom_wkt).toContain('106.801 10.8005')
    expect(vi.mocked(assetAPI.updatePole).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(assetAPI.updateSegment).mock.invocationCallOrder[0]
    )
  })

  it('đổi sang tuyến hình thật khác: ghép cột vào khúc giữa hai cột kề của tuyến mới', async () => {
    const otherSeg = [
      { ...pole('POLE-0011', 106.8), segment_id: 'SEG-009' },
      { ...pole('POLE-0012', 106.802), segment_id: 'SEG-009' },
    ]
    const road = 'LINESTRING(106.7995 10.80009, 106.8025 10.80009)'
    vi.mocked(assetAPI.getSegmentDetail).mockImplementation(((id: string) =>
      Promise.resolve(detail(id === 'SEG-009' ? road : 'LINESTRING(106.8 10.8, 106.801 10.8, 106.802 10.8)'))) as never)
    await runSaga(
      {
        dispatch: () => undefined,
        getState: () => ({ assets: { poles: [...before, ...otherSeg] } }),
      },
      handleUpdatePole,
      updatePoleRequest({
        poleId: 'POLE-0002',
        data: { external_ref: 'POLE-0002', segment_id: 'SEG-009', geom_wkt: 'POINT(106.801 10.8005)' } as never,
      })
    ).toPromise()

    const call = vi.mocked(assetAPI.updateSegment).mock.calls.find(([id]) => id === 'SEG-009')
    expect(call?.[1].geom_wkt).toContain('106.801 10.8005')
  })

  it('không dời (chỉ sửa thông tin khác): chỉ gọi PUT /poles', async () => {
    await runWith(
      updatePoleRequest({
        poleId: 'POLE-0002',
        data: {
          external_ref: 'KS-02',
          segment_id: 'SEG-003',
          geom_wkt: 'POINT(106.801 10.8)',
        } as never,
      })
    )
    expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
    expect(assetAPI.setPoleLocation).not.toHaveBeenCalled()
  })

  it('backend từ chối lưu tuyến: cột vẫn đã lưu, chỉ cảnh báo mở "Sửa tuyến"', async () => {
    vi.mocked(assetAPI.updateSegment).mockRejectedValue({
      response: { status: 409, data: { error: { code: 'POLE_OFF_SEGMENT' } } },
    })
    const types = await run()

    expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
    expect(toast.warning).toHaveBeenCalled()
    expect(types).toContain(mutationSuccess.type)
  })
})

describe('Danh sách cột dài hơn một trang (backend giới hạn 200 dòng mỗi trang)', () => {
  it('đọc hết các trang: cột của tuyến ở trang 2 vẫn nằm trong hình nháp', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail('LINESTRING(106.8 10.8, 106.801 10.8, 106.802 10.8)') as never
    )
    const filler = Array.from({ length: 200 }, (_, i) => ({
      ...pole(`POLE-9${String(i).padStart(3, '0')}`, 106.9),
      segment_id: null,
    }))
    vi.mocked(assetAPI.getPoles)
      .mockReset()
      .mockResolvedValueOnce({ items: filler, total: 203 } as never)
      .mockResolvedValueOnce({ items: after, total: 203 } as never)

    // Gắn GPS cho cột mới: hình nháp dựng lại từ danh sách cột sau khi lưu
    await runSaga(
      {
        dispatch: () => undefined,
        getState: () => ({ assets: { poles: before } }),
      },
      handleCreatePole,
      createPoleRequest({
        pole: {
          external_ref: 'POLE-0002',
          segment_id: 'SEG-003',
          geom_wkt: 'POINT(106.801 10.80005)',
        } as never,
      })
    ).toPromise()

    expect(assetAPI.getPoles).toHaveBeenNthCalledWith(1, { page: 1, page_size: 200 })
    expect(assetAPI.getPoles).toHaveBeenNthCalledWith(2, { page: 2, page_size: 200 })
    expect(vi.mocked(assetAPI.updateSegment).mock.calls[0][1].geom_wkt).toBe(
      'LINESTRING(106.8 10.8, 106.801 10.80005, 106.802 10.8)'
    )
  })
})

describe('Sửa cột từ Bản đồ GIS: lưu xong tải lại bản đồ', () => {
  beforeEach(() => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail('LINESTRING(106.8 10.8, 106.801 10.8, 106.802 10.8)') as never
    )
  })

  it('refreshMap: tải lại chi tiết cột và lớp bản đồ sau khi lưu', async () => {
    const out = await runWith(updatePoleRequest({ ...move.payload, refreshMap: true }))
    const types = out.map((a) => a.type)
    expect(types).toContain(fetchPoleDetailRequest.type)
    expect(types).toContain(fetchMapLayersRequest.type)
    expect(types.indexOf(fetchPoleDetailRequest.type)).toBeGreaterThan(types.indexOf(mutationSuccess.type))
  })

  it('tab tài sản (không refreshMap): không tải lớp bản đồ', async () => {
    const out = await runWith(move)
    expect(out.map((a) => a.type)).not.toContain(fetchMapLayersRequest.type)
  })
})

describe('Điểm uốn kéo tay trên form: lưu đúng hình đã uốn', () => {
  const bent: [number, number][] = [
    [106.8, 10.8],
    [106.8005, 10.8003],
    [106.801, 10.80005],
    [106.802, 10.8],
  ]
  const bentWkt = 'LINESTRING(106.8 10.8, 106.8005 10.8003, 106.801 10.80005, 106.802 10.8)'

  it('sửa cột trên tuyến nối cột: lưu đúng hình đã uốn', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail('LINESTRING(106.8 10.8, 106.801 10.8, 106.802 10.8)') as never
    )
    await runWith(updatePoleRequest({ ...move.payload, routeLine: bent }))

    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    expect(vi.mocked(assetAPI.updateSegment).mock.calls[0][1].geom_wkt).toBe(bentWkt)
  })

  it('sửa cột trên tuyến hình thật: lưu cột trước, rồi lưu hình đã uốn', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7995 10.80009, 106.8005 10.80009, 106.8015 10.80009, 106.8025 10.80009)'
      ) as never
    )
    await runWith(updatePoleRequest({ ...move.payload, routeLine: bent }))

    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    expect(vi.mocked(assetAPI.updateSegment).mock.calls[0][1].geom_wkt).toBe(bentWkt)
    expect(vi.mocked(assetAPI.updatePole).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(assetAPI.updateSegment).mock.invocationCallOrder[0]
    )
  })

  it('thêm cột kèm hình đã uốn: lưu đúng hình đó thay vì tự ghép', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7995 10.80009, 106.8005 10.80009, 106.8015 10.80009, 106.8025 10.80009)'
      ) as never
    )
    await runSaga(
      { dispatch: () => undefined, getState: () => ({ assets: { poles: before } }) },
      handleCreatePole,
      createPoleRequest({
        pole: { external_ref: 'POLE-NEW', segment_id: 'SEG-003', geom_wkt: 'POINT(106.801 10.80005)' } as never,
        routeLine: bent,
      })
    ).toPromise()

    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    expect(vi.mocked(assetAPI.updateSegment).mock.calls[0][1].geom_wkt).toBe(bentWkt)
  })
})
