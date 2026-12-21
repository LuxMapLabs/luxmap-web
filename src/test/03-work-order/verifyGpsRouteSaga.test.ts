import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: {
    getWorkOrderDetail: vi.fn(),
    verifyWorkOrder: vi.fn(),
    confirmAllPendingPolePhotos: vi.fn(),
  },
}))

vi.mock('../../feature/assets/assetAPI', () => {
  const api = {
    getSegmentDetail: vi.fn(),
    getPoles: vi.fn(),
    updateSegment: vi.fn(),
    setPoleLocation: vi.fn(),
  }
  return { default: api, assetAPI: api }
})

import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import assetAPI from '../../feature/assets/assetAPI'
import { handleVerifyWorkOrder } from '../../feature/work-schedule/workScheduleSaga'
import {
  verifyWorkOrderRequest,
  verifyWorkOrderFailure,
  verifyWorkOrderSuccess,
  clearEditedGpsLocations,
} from '../../feature/work-schedule/workScheduleSlice'
import type { WorkOrderDetail } from '../../types/workorders/orders'
import type { GpsDraftBase, GpsRouteNode, LngLat } from '../../utils/work-schedule/gpsReportRoute'

const LAT0 = 21.0
const LNG0 = 105.8
const M_PER_DEG = (6371000 * Math.PI) / 180
const at = (xM: number, yM: number): LngLat => [
  LNG0 + xM / (M_PER_DEG * Math.cos((LAT0 * Math.PI) / 180)),
  LAT0 + yM / M_PER_DEG,
]
const wkt = (line: LngLat[]) => `LINESTRING(${line.map((c) => `${c[0]} ${c[1]}`).join(', ')})`
const OLD_WKT = wkt([at(0, 0), at(400, 0)])
const loc = (c: LngLat) => ({ lng: c[0], lat: c[1] })

const detail = {
  work_order_id: 'WO-GPS',
  task_kind: 'pole_gps_update',
  segment_id: 'SEG-1',
  wo_status: 'done',
  pole_locations: [{ pole_id: 'R1', ...loc(at(160, 5)) }],
} as unknown as WorkOrderDetail

const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const run = async (
  route?: GpsRouteNode[],
  edits: Record<string, { lat: number; lng: number }> = {},
  base?: GpsDraftBase
) => {
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({
        assets: { poles: [] },
        workSchedule: {
          workOrderDetail: detail,
          editedGpsByWorkOrder: { 'WO-GPS': edits },
          editedRouteByWorkOrder: route ? { 'WO-GPS': route } : {},
          editedGpsBaseByWorkOrder: base ? { 'WO-GPS': base } : {},
        },
      }),
    },
    handleVerifyWorkOrder,
    verifyWorkOrderRequest({ workOrderId: 'WO-GPS' })
  ).toPromise()
  return dispatched
}

beforeEach(() => {
  vi.clearAllMocks()
  mocked(assetAPI.getSegmentDetail).mockResolvedValue({
    segment: {
      segment_id: 'SEG-1',
      segment_name: 'Tuyến thử',
      road_class: 'inter_village',
      length_m: 400,
      data_source: 'field',
    },
    geom_wkt: OLD_WKT,
  })
  mocked(assetAPI.getPoles).mockResolvedValue({
    total: 2,
    items: [
      { pole_id: 'S1', segment_id: 'SEG-1', external_ref: 'C01', location: loc(at(80, 2)) },
      { pole_id: 'R1', segment_id: 'SEG-1', external_ref: 'C03', location: loc(at(155, 10)) },
    ],
  })
  mocked(assetAPI.updateSegment).mockResolvedValue(undefined)
  mocked(assetAPI.setPoleLocation).mockResolvedValue(undefined)
  mocked(workScheduleAPI.verifyWorkOrder).mockResolvedValue(detail)
})

describe('handleVerifyWorkOrder — báo cáo GPS cột', () => {
  it('lưu hình tuyến trước, rồi nghiệm thu, rồi ghi tọa độ Quản lý kéo chỉnh', async () => {
    const draft = at(170, 0)
    const route: GpsRouteNode[] = [{ coord: at(0, 0) }, { poleId: 'R1', coord: draft }, { coord: at(400, 0) }]
    const out = await run(route, { R1: loc(draft) })

    const saveRoute = mocked(assetAPI.updateSegment)
    expect(saveRoute).toHaveBeenCalledTimes(1)
    expect(saveRoute.mock.calls[0][1]).toMatchObject({ geom_wkt: wkt(route.map((n) => n.coord)), road_class: 'inter_village' })
    expect(saveRoute.mock.calls[0][1]).not.toHaveProperty('pole_ids')

    const verify = mocked(workScheduleAPI.verifyWorkOrder)
    const setLoc = mocked(assetAPI.setPoleLocation)
    expect(setLoc).toHaveBeenCalledWith('R1', loc(draft))
    expect(saveRoute.mock.invocationCallOrder[0]).toBeLessThan(verify.mock.invocationCallOrder[0])
    expect(verify.mock.invocationCallOrder[0]).toBeLessThan(setLoc.mock.invocationCallOrder[0])

    expect(out).toContainEqual(clearEditedGpsLocations('WO-GPS'))
    expect(out).toContainEqual(verifyWorkOrderSuccess())
  })

  it('chưa mở Xem GIS thì tự chèn cột báo cáo vào tuyến đang lưu', async () => {
    await run()
    const saved = mocked(assetAPI.updateSegment).mock.calls[0][1].geom_wkt as string
    expect(saved).toContain(`${at(160, 5)[0]} ${at(160, 5)[1]}`)
    expect(mocked(assetAPI.setPoleLocation)).not.toHaveBeenCalled()
  })

  it('nghiệm thu lỗi thì khôi phục hình tuyến cũ và không ghi tọa độ', async () => {
    mocked(workScheduleAPI.verifyWorkOrder).mockRejectedValue({ response: { data: { error: 'Từ chối' } } })
    const out = await run(undefined, { R1: loc(at(170, 0)) })

    const saveRoute = mocked(assetAPI.updateSegment)
    expect(saveRoute).toHaveBeenCalledTimes(2)
    expect(saveRoute.mock.calls[1][1]).toMatchObject({ geom_wkt: OLD_WKT, length_m: 400 })
    expect(mocked(assetAPI.setPoleLocation)).not.toHaveBeenCalled()
    expect(out.some((a) => a.type === verifyWorkOrderFailure.type)).toBe(true)
  })

  it('lưu hình tuyến lỗi thì dừng, chưa nghiệm thu', async () => {
    mocked(assetAPI.updateSegment).mockRejectedValue({ response: { data: { error: 'POLE_OFF_SEGMENT' } } })
    const out = await run()
    expect(mocked(workScheduleAPI.verifyWorkOrder)).not.toHaveBeenCalled()
    expect(out.some((a) => a.type === verifyWorkOrderFailure.type)).toBe(true)
  })

  it('GPS kỹ sư cách tuyến mới quá 25 m thì chặn trước khi ghi gì lên máy chủ', async () => {
    const farRoute: GpsRouteNode[] = [{ coord: at(0, 60) }, { poleId: 'R1', coord: at(160, 60) }, { coord: at(400, 60) }]
    const out = await run(farRoute)
    expect(mocked(assetAPI.updateSegment)).not.toHaveBeenCalled()
    expect(mocked(workScheduleAPI.verifyWorkOrder)).not.toHaveBeenCalled()
    const failure = out.find((a) => a.type === verifyWorkOrderFailure.type) as ReturnType<typeof verifyWorkOrderFailure>
    expect(failure.payload).toContain('C03')
  })

  it('cột của tuyến khác quá sát cột báo cáo thì chặn như popup Xem GIS', async () => {
    mocked(assetAPI.getPoles).mockResolvedValue({
      total: 3,
      items: [
        { pole_id: 'S1', segment_id: 'SEG-1', external_ref: 'C01', location: loc(at(80, 2)) },
        { pole_id: 'R1', segment_id: 'SEG-1', external_ref: 'C03', location: loc(at(155, 10)) },
        { pole_id: 'N1', segment_id: 'SEG-2', external_ref: 'H01', location: loc(at(160, 6)) },
      ],
    })
    const out = await run()
    expect(mocked(assetAPI.updateSegment)).not.toHaveBeenCalled()
    expect(mocked(workScheduleAPI.verifyWorkOrder)).not.toHaveBeenCalled()
    const failure = out.find((a) => a.type === verifyWorkOrderFailure.type) as ReturnType<typeof verifyWorkOrderFailure>
    expect(failure.payload).toContain('H01 (tuyến SEG-2)')
  })

  describe('bản tạm đã cũ', () => {
    const draft = at(170, 0)
    const route: GpsRouteNode[] = [{ coord: at(0, 0) }, { poleId: 'R1', coord: draft }, { coord: at(400, 0) }]
    const freshBase: GpsDraftBase = {
      line: [at(0, 0), at(400, 0)],
      poles: [{ id: 'R1', coord: at(160, 5) }],
    }
    const expectRejected = (out: Action[], reason: string) => {
      expect(mocked(workScheduleAPI.confirmAllPendingPolePhotos)).not.toHaveBeenCalled()
      expect(mocked(assetAPI.updateSegment)).not.toHaveBeenCalled()
      expect(mocked(workScheduleAPI.verifyWorkOrder)).not.toHaveBeenCalled()
      expect(mocked(assetAPI.setPoleLocation)).not.toHaveBeenCalled()
      expect(out).toContainEqual(clearEditedGpsLocations('WO-GPS'))
      const failure = out.find((a) => a.type === verifyWorkOrderFailure.type) as ReturnType<typeof verifyWorkOrderFailure>
      expect(failure.payload).toContain(reason)
    }

    it('tuyến và GPS không đổi thì duyệt bản tạm như thường', async () => {
      const out = await run(route, { R1: loc(draft) }, freshBase)
      expect(out).toContainEqual(verifyWorkOrderSuccess())
      expect(mocked(assetAPI.setPoleLocation)).toHaveBeenCalledWith('R1', loc(draft))
    })

    it('tuyến vừa đổi do duyệt phiếu khác: dừng, không ghi đè', async () => {
      const out = await run(route, { R1: loc(draft) }, { ...freshBase, line: [at(0, 0), at(300, 8), at(400, 0)] })
      expectRejected(out, 'hình tuyến đã thay đổi')
    })

    it('kỹ sư nộp lại GPS khác: dừng, không dùng vị trí kéo cũ', async () => {
      const out = await run(route, { R1: loc(draft) }, { ...freshBase, poles: [{ id: 'R1', coord: at(145, 0) }] })
      expectRejected(out, 'kỹ sư đã gửi GPS mới')
    })

    it('kỹ sư nộp lại mà không còn cột trong bản tạm: dừng', async () => {
      const out = await run(undefined, { R9: loc(draft) }, { ...freshBase, poles: [{ id: 'R9', coord: draft }] })
      expectRejected(out, 'kỹ sư đã gửi GPS mới')
    })

    it('tuyến hiện tại chính là tuyến tạm (lần trước lưu tuyến xong, nghiệm thu lỗi): duyệt lại được', async () => {
      const seg = await assetAPI.getSegmentDetail('SEG-1')
      mocked(assetAPI.getSegmentDetail).mockResolvedValue({ ...seg, geom_wkt: wkt(route.map((n) => n.coord)) })
      const out = await run(route, { R1: loc(draft) }, { ...freshBase, line: [] })
      expect(out).toContainEqual(verifyWorkOrderSuccess())
    })
  })

  it('cột tuyến khác cách 2–5 m chỉ cảnh báo trong popup, không chặn Duyệt', async () => {
    mocked(assetAPI.getPoles).mockResolvedValue({
      total: 3,
      items: [
        { pole_id: 'S1', segment_id: 'SEG-1', external_ref: 'C01', location: loc(at(80, 2)) },
        { pole_id: 'R1', segment_id: 'SEG-1', external_ref: 'C03', location: loc(at(155, 10)) },
        { pole_id: 'N1', segment_id: 'SEG-2', external_ref: 'H01', location: loc(at(163, 5)) },
      ],
    })
    const out = await run()
    expect(mocked(workScheduleAPI.verifyWorkOrder)).toHaveBeenCalledTimes(1)
    expect(out).toContainEqual(verifyWorkOrderSuccess())
  })
})
