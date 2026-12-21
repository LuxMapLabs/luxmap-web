import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import type { SegmentRouteMapProps } from '../../components/SegmentRouteMap'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

let mapProps: SegmentRouteMapProps | null
vi.mock('../../components/SegmentRouteMap', () => ({
  SegmentRouteMap: (props: SegmentRouteMapProps) => {
    mapProps = props
    return null
  },
}))

import rootReducer from '../../redux/rootReducer'
import { fetchAssetsSuccess, fetchSegmentDetailFailure, fetchSegmentDetailSuccess } from '../../feature/assets/assetSlice'
import {
  fetchWorkOrderDetailSuccess,
  type ScheduleCase,
  type SchedulePhase,
} from '../../feature/work-schedule/workScheduleSlice'
import { FieldReportDetailModal } from '../../pages/work-schedule/components/FieldReportDetailModal'
import type { PoleListItem } from '../../types/assets/poles'
import type { WorkOrderDetail } from '../../types/workorders/orders'
import type { LngLat } from '../../utils/work-schedule/gpsReportRoute'

const M_PER_DEG = (6371000 * Math.PI) / 180
const at = (xM: number, yM: number): LngLat => [106.8 + xM / (M_PER_DEG * Math.cos((10.85 * Math.PI) / 180)), 10.85 + yM / M_PER_DEG]
const wkt = (line: LngLat[]) => `LINESTRING(${line.map((c) => `${c[0]} ${c[1]}`).join(', ')})`
const STORED = wkt([at(0, 0), at(400, 0)])

const detailOf = (status: string, gps: LngLat) =>
  ({
    work_order_id: 'WO-1',
    case_id: 'WO-1',
    task_kind: 'pole_gps_update',
    segment_id: 'SEG-1',
    wo_status: status,
    pole_locations: [{ pole_id: 'R1', lng: gps[0], lat: gps[1] }],
  }) as WorkOrderDetail

const setup = (status = 'done') => {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
  })
  const existing = at(80, 2)
  store.dispatch(
    fetchAssetsSuccess({
      poles: [
        { pole_id: 'S1', external_ref: 'S1', segment_id: 'SEG-1', location: { lng: existing[0], lat: existing[1] } } as PoleListItem,
      ],
      cabinets: [],
      segments: [],
    })
  )
  store.dispatch(fetchWorkOrderDetailSuccess(detailOf(status, at(160, 5))))
  const phase: SchedulePhase = {
    phaseType: 'pole_gps_update',
    name: 'Bước',
    date: '2026-12-20',
    assigneeId: 'USR-004',
    assigneeName: 'Kỹ sư A',
    status: status === 'verified' ? 'ended' : 'reported',
    rawStatus: status,
    workOrderId: 'WO-1',
  }
  const caseItem: ScheduleCase = {
    code: 'WO-1',
    title: 'Phiếu thử',
    segment: 'Tuyến A',
    currentPhaseIndex: 0,
    isTerminated: false,
    phases: [phase],
  }
  render(
    <Provider store={store}>
      <FieldReportDetailModal isOpen caseItem={caseItem} phase={phase} onClose={vi.fn()} surveyConflicts={[]} />
    </Provider>
  )
  const setDetail = (s: string, gps: LngLat) => act(() => void store.dispatch(fetchWorkOrderDetailSuccess(detailOf(s, gps))))
  const loadLine = (geomWkt: string | null = STORED) =>
    act(() => void store.dispatch(fetchSegmentDetailSuccess({ segmentId: 'SEG-1', geomWkt })))
  const failLine = () => act(() => void store.dispatch(fetchSegmentDetailFailure('SEG-1')))
  return { store, setDetail, loadLine, failLine }
}

const openGis = () => fireEvent.click(screen.getByRole('button', { name: /Xem GIS/ }))
const saveButton = () => screen.queryByRole('button', { name: /Lưu tuyến/ })
const drag = (c: LngLat) => act(() => mapProps?.onPoleLocationChange?.('R1', c[0], c[1]))
const poleOnMap = () => mapProps?.poles?.find((p) => p.id === 'R1')?.coord

/** Mở Xem GIS, kéo cột tới (170, 0) rồi Lưu */
const saveDraft = (loadLine: () => void) => {
  openGis()
  loadLine()
  drag(at(170, 0))
  fireEvent.click(saveButton()!)
}

beforeEach(() => {
  vi.clearAllMocks()
  mapProps = null
})

describe('Xem GIS: tải hình tuyến lỗi', () => {
  it('báo lỗi, không dựng tuyến và không cho lưu; tải lại được thì chỉnh như thường', () => {
    const { store, loadLine, failLine } = setup()
    openGis()
    failLine()
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được hình tuyến')
    expect(mapProps).toBeNull()
    expect(saveButton()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(store.getState().assets.segmentDetail).toMatchObject({ segmentId: 'SEG-1', isLoading: true })
    loadLine()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(saveButton()).toBeEnabled()
  })

  it('tuyến thật sự chưa có hình vẫn chỉnh được', () => {
    const { loadLine } = setup()
    openGis()
    loadLine(null)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(mapProps?.editablePoleIds).toEqual(['R1'])
    expect(saveButton()).toBeInTheDocument()
  })
})

describe('Xem GIS: bản tạm đã cũ', () => {
  it('tuyến và GPS không đổi thì mở lại vẫn giữ bản tạm', () => {
    const { store, loadLine } = setup()
    saveDraft(loadLine)
    openGis()
    loadLine()
    expect(poleOnMap()).toEqual(at(170, 0))
    expect(store.getState().workSchedule.editedRouteByWorkOrder['WO-1']).toBeDefined()
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('tuyến đã đổi thì bỏ bản tạm, dựng lại từ tuyến mới và báo', () => {
    const { store, loadLine } = setup()
    saveDraft(loadLine)
    openGis()
    loadLine(wkt([at(0, 0), at(300, 8), at(400, 0)]))
    expect(store.getState().workSchedule.editedGpsByWorkOrder).toEqual({})
    expect(store.getState().workSchedule.editedRouteByWorkOrder).toEqual({})
    expect(store.getState().workSchedule.editedGpsBaseByWorkOrder).toEqual({})
    expect(poleOnMap()).toEqual(at(160, 5))
    expect(mapProps?.coordinates).toHaveLength(4)
    expect(toast.warning).toHaveBeenCalledTimes(1)
  })

  it('kỹ sư gửi GPS mới thì bỏ bản tạm, hiện GPS mới', () => {
    const { store, setDetail, loadLine } = setup()
    saveDraft(loadLine)
    setDetail('done', at(200, 3))
    openGis()
    loadLine()
    expect(store.getState().workSchedule.editedGpsByWorkOrder).toEqual({})
    expect(poleOnMap()).toEqual(at(200, 3))
    expect(toast.warning).toHaveBeenCalledTimes(1)
  })
})

describe('Xem GIS: chỉ chỉnh khi phiếu đang chờ duyệt', () => {
  it.each(['in_progress', 'assigned'])('phiếu %s: chỉ xem, vẫn hiện GPS kỹ sư gửi', (status) => {
    const { loadLine } = setup(status)
    openGis()
    loadLine()
    expect(screen.getByText('Chờ kỹ sư nộp báo cáo — Chế độ chỉ xem')).toBeInTheDocument()
    expect(mapProps?.onPoleLocationChange).toBeUndefined()
    expect(mapProps?.editablePoleIds).toEqual([])
    expect(poleOnMap()).toEqual(at(160, 5))
    expect(saveButton()).toBeNull()
  })

  it('phiếu đã nghiệm thu: vẫn chỉ xem như cũ', () => {
    const { loadLine } = setup('verified')
    openGis()
    loadLine()
    expect(screen.getByText('Phiếu đã nghiệm thu — Chế độ chỉ xem')).toBeInTheDocument()
    expect(saveButton()).toBeNull()
  })
})
