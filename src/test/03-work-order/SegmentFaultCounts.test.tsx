import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

vi.mock('../../feature/faults/faultAPI', () => ({
  faultAPI: { getFaults: vi.fn() },
}))

import { faultAPI } from '../../feature/faults/faultAPI'
import faultReducer from '../../feature/faults/faultSlice'
import faultSaga from '../../feature/faults/faultSaga'
import { useSegmentFaultCounts, type FaultCountPhase } from '../../hooks/work-schedule/useSegmentFaultCounts'
import type { FaultItem } from '../../types/faults/faults'

const fault = (id: string, segmentId: string | null, patch: Partial<FaultItem> = {}): FaultItem =>
  ({
    fault_id: id,
    segment_id: segmentId,
    fault_status: 'detected',
    work_order_id: null,
    needs_inspection: false,
    ...patch,
  }) as FaultItem

const renderCounts = (phase: FaultCountPhase | null) => {
  const sagaMiddleware = createSagaMiddleware()
  const store = configureStore({
    reducer: { faults: faultReducer },
    middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sagaMiddleware),
  })
  sagaMiddleware.run(faultSaga)
  const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>
  return { store, ...renderHook((p: FaultCountPhase | null) => useSegmentFaultCounts(p), { wrapper, initialProps: phase }) }
}

beforeEach(() => {
  vi.mocked(faultAPI.getFaults).mockReset()
})

describe('useSegmentFaultCounts — số lỗi theo tuyến ở form Tạo sự vụ', () => {
  it('Kiểm tra: đếm sự cố chờ kiểm tra theo tuyến, tuyến của sự cố mới nhất đứng đầu', async () => {
    vi.mocked(faultAPI.getFaults).mockResolvedValue({
      items: [
        fault('F-3', 'SEG-002'),
        fault('F-2', 'SEG-001'),
        fault('F-1', 'SEG-002'),
        fault('F-0', null), // sự cố IoT không gắn tuyến
        fault('F-9', 'SEG-003', { work_order_id: 'WO-1' }), // đã vào phiếu
        fault('F-8', 'SEG-003', { fault_status: 'confirmed', needs_inspection: false }), // đã xác nhận, không cần kiểm tra
      ],
    })
    const { result } = renderCounts('inspection')

    await waitFor(() => expect(result.current.isLoaded).toBe(true))
    expect(result.current.counts).toEqual({ 'SEG-002': 2, 'SEG-001': 1 })
    expect(result.current.latestSegmentId).toBe('SEG-002')
    expect(faultAPI.getFaults).toHaveBeenCalledWith({ status: 'detected,confirmed', sort: '-detected_at', page_size: 200 })
  })

  it('Sửa chữa: chỉ đếm sự cố đã xác nhận chưa vào phiếu', async () => {
    vi.mocked(faultAPI.getFaults).mockResolvedValue({
      items: [
        fault('F-5', 'SEG-004', { fault_status: 'confirmed', needs_inspection: true }), // còn chờ kiểm tra
        fault('F-4', 'SEG-001', { fault_status: 'confirmed' }),
        fault('F-3', 'SEG-001', { fault_status: 'confirmed' }),
      ],
    })
    const { result } = renderCounts('repair')

    await waitFor(() => expect(result.current.isLoaded).toBe(true))
    expect(result.current.counts).toEqual({ 'SEG-001': 2 })
    expect(result.current.latestSegmentId).toBe('SEG-001')
    expect(faultAPI.getFaults).toHaveBeenCalledWith({ status: 'confirmed,in_progress', sort: '-detected_at', page_size: 200 })
  })

  it('Tắt (giai đoạn khác) thì không tải và xoá danh sách cũ', async () => {
    vi.mocked(faultAPI.getFaults).mockResolvedValue({ items: [fault('F-1', 'SEG-001')] })
    const { result, rerender, store } = renderCounts('inspection')
    await waitFor(() => expect(result.current.isLoaded).toBe(true))

    rerender(null)
    expect(result.current).toEqual({ counts: {}, latestSegmentId: null, isLoaded: false })
    expect(store.getState().faults.lists['segment-fault-counts:inspection']).toBeUndefined()
    expect(faultAPI.getFaults).toHaveBeenCalledTimes(1)
  })
})
