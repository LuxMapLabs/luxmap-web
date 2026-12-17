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

import { ROUTE_CORRIDOR_M } from '../../utils/gis-map/poleMove'
import { calculateDistanceMeters, calculateRouteLengthMeters, parseLineStringWkt } from '../../utils/gis-map/routeUtils'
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

// Road-shape fixtures keep endpoints/bends within 25 m of a segment pole.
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
        'LINESTRING(106.7999 10.80009, 106.8001 10.80009, 106.8019 10.80009, 106.8021 10.80009)'
      ) as never
    )

    const types = await run()

    expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    const [id, body] = vi.mocked(assetAPI.updateSegment).mock.calls[0]
    expect(id).toBe('SEG-003')
    expect(body.geom_wkt).toContain('106.7999 10.80009')
    expect(body.geom_wkt).toContain('106.801 10.80005')
    expect(body.geom_wkt).toContain('106.8021 10.80009')
    expect(toast.warning).not.toHaveBeenCalled()
    expect(types).toEqual([mutationSuccess.type, fetchAssetsRequest.type])
  })

  it('đổi sang tuyến khác: tuyến hình thật vẫn giữ nguyên theo hành vi gốc (không gọi updateSegment)', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7999 10.80009, 106.8001 10.80009, 106.8019 10.80009, 106.8021 10.80009)'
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
        'LINESTRING(106.7999 10.80009, 106.8001 10.80009, 106.8019 10.80009, 106.8021 10.80009)'
      ) as never
    )

    vi.mocked(assetAPI.getPoles).mockResolvedValue({
      items: [...before, pole('POLE-NEW', 106.8015, 10.80005)],
    } as never)
    await createOn('POINT(106.8015 10.80005)')

    expect(assetAPI.createPole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).toHaveBeenCalledTimes(1)
    const body = vi.mocked(assetAPI.updateSegment).mock.calls[0][1]
    expect(body.geom_wkt).toContain('106.8015 10.80005')
    expect(body.geom_wkt?.startsWith('LINESTRING(106.7999 10.80009')).toBe(true)
    expect(body.geom_wkt?.endsWith('106.8021 10.80009)')).toBe(true)
  })

  it('tạo cột mới ngoài cột cuối trên tuyến hình thật: giữ nguyên hình (không cắt phần đường phía ngoài)', async () => {
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue(
      detail(
        'LINESTRING(106.7999 10.80009, 106.8001 10.80009, 106.8019 10.80009, 106.8035 10.80009)'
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
        'LINESTRING(106.7999 10.80009, 106.8001 10.80009, 106.8019 10.80009, 106.8021 10.80009)'
      ) as never
    )
    vi.mocked(assetAPI.getPoles).mockResolvedValue({
      items: [before[0], pole('POLE-0002', 106.801, 10.8005), before[2]],
    } as never)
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
    vi.mocked(assetAPI.getPoles).mockResolvedValue({
      items: [before[0], before[2], ...otherSeg, { ...pole('POLE-0002', 106.801, 10.8005), segment_id: 'SEG-009' }],
    } as never)
    const road = 'LINESTRING(106.7999 10.80009, 106.8021 10.80009)'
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
    [106.8001, 10.80003],
    [106.801, 10.80005],
    [106.802, 10.8],
  ]
  const bentWkt = 'LINESTRING(106.8 10.8, 106.8001 10.80003, 106.801 10.80005, 106.802 10.8)'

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
        'LINESTRING(106.7999 10.80009, 106.8001 10.80009, 106.8019 10.80009, 106.8021 10.80009)'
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
        'LINESTRING(106.7999 10.80009, 106.8001 10.80009, 106.8019 10.80009, 106.8021 10.80009)'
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

// SEG-020, Hẻm 275: repaired incident geometry (lng, lat).
const hem275 = 'LINESTRING(106.845253 10.848287, 106.845209 10.848371, 106.845152 10.848480, 106.845058 10.848679, 106.844970 10.848913, 106.844935 10.849112, 106.844830 10.849436, 106.844733 10.849680, 106.844675 10.849819, 106.844588 10.850049, 106.844544 10.850180, 106.844437 10.850434, 106.844354 10.850676, 106.844270 10.850938, 106.844220 10.851117)'
const hemPoles = [
  pole('POLE-0200', 106.845209, 10.848371),
  pole('POLE-0147', 106.845152, 10.848480),
  pole('POLE-0132', 106.845058, 10.848679),
  pole('POLE-0175', 106.844970, 10.848913),
  pole('POLE-0106', 106.844830, 10.849436),
  pole('POLE-0205', 106.844733, 10.849680),
  pole('POLE-0123', 106.844437, 10.850434),
  pole('POLE-0129', 106.844354, 10.850676),
  pole('POLE-0120', 106.844270, 10.850938),
].map((p) => ({ ...p, segment_id: 'SEG-020' }))

const runHemSave = async (
  current: PoleListItem[] = hemPoles,
  data = { geom_wkt: 'POINT(106.845058 10.848679)' },
  routeLine?: [number, number][],
  previous: PoleListItem[] = hemPoles
) => {
  vi.mocked(assetAPI.getPoles).mockResolvedValue({ items: current } as never)
  vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue({
    ...detail(hem275),
    segment: { ...detail(hem275).segment, segment_id: 'SEG-020', length_m: 334 },
  } as never)
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({ assets: { poles: previous } }),
    },
    handleUpdatePole,
    updatePoleRequest({
      poleId: 'POLE-0132',
      data: {
        external_ref: 'POLE-0132', segment_id: 'SEG-020',
        feeder_id: 'FEEDER-NEW', cabinet_id: 'CAB-NEW', ...data,
      } as never,
      routeLine,
    })
  ).toPromise()
  return dispatched.map((a) => a.type)
}

describe('FW-SEGMENT-GEOM-SPIKE: metadata saves preserve SEG-020', () => {
  it.each(['unchanged', 'unassigned', 'assigned'] as const)(
    'does not rewrite geometry when only feeder/cabinet change (%s pole list)',
    async (variant) => {
      const extra = { ...pole('POLE-0182', 106.844544, 10.850180), segment_id: variant === 'assigned' ? 'SEG-020' : null }
      await runHemSave(variant === 'unchanged' ? hemPoles : [...hemPoles, extra])
      expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
      expect(assetAPI.updateSegment).not.toHaveBeenCalled()
      expect(assetAPI.getPoles).not.toHaveBeenCalled()
      expect(toast.warning).not.toHaveBeenCalled()
    }
  )

  it('does not write a stale route preview on an unchanged pole', async () => {
    const preview = parseLineStringWkt(hem275)
    preview.splice(4, 0, [106.843155, 10.847941])
    await runHemSave(hemPoles, undefined, preview)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
  })
})

describe('FW-SEGMENT-GEOM-SPIKE: unsafe geometry is not persisted', () => {
  it('does not insert a newly assigned off-road pole while saving metadata of another pole', async () => {
    // End poles make this the draft/reconcile branch, with all nine incident poles unchanged.
    const endpoints = [pole('START', 106.845253, 10.848287), pole('END', 106.844220, 10.851117)]
      .map((p) => ({ ...p, segment_id: 'SEG-020' }))
    const previous = [...hemPoles, ...endpoints]
    const assigned = { ...pole('OTHER', 106.843155, 10.847941), segment_id: 'SEG-020' }
    await runHemSave([...previous, assigned], undefined, undefined, previous)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
  })

  it('also guards a rebuilt draft when a new off-road pole is created', async () => {
    const endpoints = [pole('START', 106.845253, 10.848287), pole('END', 106.844220, 10.851117)]
      .map((p) => ({ ...p, segment_id: 'SEG-020' }))
    const previous = [...hemPoles, ...endpoints]
    vi.mocked(assetAPI.getPoles).mockResolvedValue({
      items: [...previous, { ...pole('NEW', 106.843155, 10.847941), segment_id: 'SEG-020' }],
    } as never)
    vi.mocked(assetAPI.getSegmentDetail).mockResolvedValue({
      ...detail(hem275),
      segment: { ...detail(hem275).segment, segment_id: 'SEG-020', length_m: 334 },
    } as never)
    await runSaga(
      { dispatch: () => undefined, getState: () => ({ assets: { poles: previous } }) },
      handleCreatePole,
      createPoleRequest({
        pole: { external_ref: 'NEW', segment_id: 'SEG-020', geom_wkt: 'POINT(106.843155 10.847941)' } as never,
      })
    ).toPromise()
    expect(assetAPI.createPole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledTimes(1)
  })

  it('blocks an incident-like preview on a real move, preserves pole success and warns', async () => {
    const preview = parseLineStringWkt(hem275)
    preview.splice(4, 0, [106.843155, 10.847941])
    const types = await runHemSave(hemPoles, { geom_wkt: 'POINT(106.845058 10.848680)' }, preview)
    expect(assetAPI.updatePole).toHaveBeenCalledTimes(1)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledTimes(1)
    expect(types).toContain(mutationSuccess.type)
  })

  it('blocks an isolated vertex even when length growth is below 1.5x', async () => {
    const preview = parseLineStringWkt(hem275)
    preview.splice(4, 0, [106.84465, 10.8488])
    expect(calculateRouteLengthMeters(preview)).toBeLessThan(334 * 1.5)
    expect(hemPoles.every((p) => calculateDistanceMeters(
      [p.location.lng, p.location.lat], preview[4]
    ) > ROUTE_CORRIDOR_M)).toBe(true)
    await runHemSave(hemPoles, { geom_wkt: 'POINT(106.845058 10.848680)' }, preview)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledTimes(1)
  })

  it('blocks length growth even when every vertex is at a segment pole', async () => {
    const line = parseLineStringWkt(hem275)
    const preview = [line[1], line[13], line[1], line[13]]
    expect(calculateRouteLengthMeters(preview)).toBeGreaterThan(334 * 1.5)
    await runHemSave(hemPoles, { geom_wkt: 'POINT(106.845058 10.848680)' }, preview)
    expect(assetAPI.updateSegment).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledTimes(1)
  })
})
