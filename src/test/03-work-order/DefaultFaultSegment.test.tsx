import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import createSagaMiddleware from 'redux-saga'
import rootReducer from '../../redux/rootReducer'
import { CreateManualModal } from '../../pages/work-schedule/components/CreateManualModal'
import { fetchFaultListSuccess, faultFilterKey } from '../../feature/faults/faultSlice'
import { fetchAssetsSuccess } from '../../feature/assets/assetSlice'
import {
  clearAutoDispatchKindCounts,
  fetchAutoDispatchKindCountsRequest,
} from '../../feature/work-schedule/workScheduleSlice'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import type { SegmentListItem } from '../../types/assets/segments'
import type { FaultItem } from '../../types/faults/faults'

vi.mock('../../hooks/work-schedule/usePoleQrLabelsPdf', () => ({
  usePoleQrLabelsPdf: () => ({ generate: vi.fn(), isGenerating: false }),
}))

const segments = ['A', 'B', 'C'].map((id) => ({
  segment_id: `SEG-${id}`,
  segment_name: `Tuyến ${id}`,
  commune_id: 'COM-1',
})) as SegmentListItem[]

const fault = (id: string, segmentId: string): FaultItem =>
  ({ fault_id: id, segment_id: segmentId, fault_status: 'detected', work_order_id: null, needs_inspection: false }) as FaultItem

const COUNT_KEY = 'segment-fault-counts:inspection'
const countFilterKey = faultFilterKey({ status: 'detected,confirmed', sort: '-detected_at', page_size: 200 })

// Không chạy saga: số đếm "về" khi test tự dispatch kết quả, để dựng đúng thứ tự mạng chậm / nhanh
const setup = (withSegments = true) => {
  const initial = rootReducer(undefined, { type: '@@INIT' })
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: {
      ...initial,
      assets: { ...initial.assets, segments: withSegments ? segments : [], poles: [], assetsLoaded: withSegments },
    },
  })
  render(
    <Provider store={store}>
      <CreateManualModal isOpen initialPhase="inspection" assignees={[]} onClose={vi.fn()} onSubmit={vi.fn()} />
    </Provider>
  )
  const countsArrive = (faults: FaultItem[]) =>
    act(() => {
      store.dispatch(fetchFaultListSuccess({ key: COUNT_KEY, filterKey: countFilterKey, faults }))
    })
  return { store, countsArrive }
}

const routeSelect = () => screen.getByLabelText('Tuyến đường') as HTMLSelectElement

afterEach(cleanup)

describe('Tạo sự vụ Kiểm tra — tuyến mặc định có sự cố mới nhất', () => {
  it('chọn sẵn tuyến có sự cố mới nhất và hiện số lỗi từng tuyến', () => {
    const { countsArrive } = setup()
    expect(routeSelect().value).toBe('Tuyến A (SEG-A)')

    countsArrive([fault('F-3', 'SEG-B'), fault('F-2', 'SEG-C'), fault('F-1', 'SEG-B')])
    expect(routeSelect().value).toBe('Tuyến B (SEG-B)')
    expect(screen.getByRole('option', { name: 'Tuyến B (SEG-B), 2 lỗi' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Tuyến C (SEG-C), 1 lỗi' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Tuyến A (SEG-A)' })).toBeTruthy()
  })

  it('số đếm về trước danh sách tuyến: vẫn chọn đúng khi danh sách tuyến tải xong', () => {
    const { store, countsArrive } = setup(false)
    countsArrive([fault('F-1', 'SEG-C')])

    act(() => {
      store.dispatch(fetchAssetsSuccess({ poles: [], cabinets: [], segments }))
    })
    expect(routeSelect().value).toBe('Tuyến C (SEG-C)')
  })

  it('Quản lý đã tự chọn tuyến trước khi số đếm về thì không bị ghi đè', () => {
    const { countsArrive } = setup()
    fireEvent.change(routeSelect(), { target: { value: 'Tuyến A (SEG-A)' } })
    fireEvent.change(routeSelect(), { target: { value: 'Tuyến C (SEG-C)' } })

    countsArrive([fault('F-1', 'SEG-B')])
    expect(routeSelect().value).toBe('Tuyến C (SEG-C)')
  })
})

describe('Popup phân lịch — số ca trên tab', () => {
  it('đóng popup khi đang đếm thì kết quả về muộn bị bỏ, lần mở sau không thấy số cũ', async () => {
    let resolve: (counts: Record<string, number>) => void = () => {}
    const spy = vi
      .spyOn(workScheduleAPI, 'getAutoDispatchKindCounts')
      .mockImplementation(() => new Promise((r) => { resolve = r }))
    const sagaMiddleware = createSagaMiddleware()
    const store = configureStore({
      reducer: rootReducer,
      middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }).concat(sagaMiddleware),
    })
    sagaMiddleware.run(workScheduleSaga)

    store.dispatch(fetchAutoDispatchKindCountsRequest({ communeId: 'COM-1' }))
    store.dispatch(clearAutoDispatchKindCounts())
    resolve({ inspection: 4, repair: 1, pole_gps_update: 0 })
    await new Promise((r) => setTimeout(r, 0))

    expect(store.getState().workSchedule.autoDispatch.kindCounts).toBeNull()
    spy.mockRestore()
  })
})
