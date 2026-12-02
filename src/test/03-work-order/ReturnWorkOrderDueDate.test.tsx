import { describe, it, expect, vi, beforeEach } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: {
    returnWorkOrder: vi.fn(),
    patchWorkOrder: vi.fn(),
    getWorkOrders: vi.fn(),
    getWorkOrderDetail: vi.fn(),
  },
}))

vi.mock('../../feature/dashboard/dashboardAPI', () => ({
  fetchSegmentsList: vi.fn().mockResolvedValue([]),
  fetchFaultsList: vi.fn().mockResolvedValue([]),
}))

import { toast } from 'sonner'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import workScheduleReducer, { returnWorkOrderRequest } from '../../feature/work-schedule/workScheduleSlice'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'

const setup = () => {
  const sagaMiddleware = createSagaMiddleware()
  const store = configureStore({
    reducer: { workSchedule: workScheduleReducer },
    middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sagaMiddleware),
  })
  sagaMiddleware.run(workScheduleSaga)
  return store
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

beforeEach(() => {
  vi.mocked(workScheduleAPI.returnWorkOrder).mockReset().mockResolvedValue({} as never)
  vi.mocked(workScheduleAPI.patchWorkOrder).mockReset().mockResolvedValue({} as never)
  vi.mocked(workScheduleAPI.getWorkOrders).mockReset().mockResolvedValue({ items: [], total: 0 } as never)
  vi.mocked(toast.success).mockReset()
  vi.mocked(toast.warning).mockReset()
})

describe('Yêu cầu làm lại — hạn hoàn thành mới', () => {
  it('có chọn hạn mới: trả về phiếu rồi đổi hạn của chính phiếu đó', async () => {
    const store = setup()
    store.dispatch(returnWorkOrderRequest({ workOrderId: 'WO-0007', note: 'Chụp lại ảnh', dueDate: '2026-12-09' }))
    await settle()
    expect(workScheduleAPI.returnWorkOrder).toHaveBeenCalledWith('WO-0007', { note: 'Chụp lại ảnh' })
    expect(workScheduleAPI.patchWorkOrder).toHaveBeenCalledWith('WO-0007', { due_date: '2026-12-09' })
    const returnOrder = vi.mocked(workScheduleAPI.returnWorkOrder).mock.invocationCallOrder[0]
    const patchOrder = vi.mocked(workScheduleAPI.patchWorkOrder).mock.invocationCallOrder[0]
    expect(returnOrder).toBeLessThan(patchOrder)
    expect(String(vi.mocked(toast.success).mock.calls[0][0])).toContain('09/12/2026')
  })

  it('không chọn hạn mới: chỉ trả về, không đổi hạn', async () => {
    const store = setup()
    store.dispatch(returnWorkOrderRequest({ workOrderId: 'WO-0007', note: 'Chụp lại ảnh' }))
    await settle()
    expect(workScheduleAPI.returnWorkOrder).toHaveBeenCalledTimes(1)
    expect(workScheduleAPI.patchWorkOrder).not.toHaveBeenCalled()
  })

  it('đổi hạn lỗi: yêu cầu làm lại vẫn đã gửi và có cảnh báo', async () => {
    vi.mocked(workScheduleAPI.patchWorkOrder).mockRejectedValue({
      response: { data: { error: { code: 'VALIDATION_FAILED', message: 'Hạn không hợp lệ' } } },
    })
    const store = setup()
    store.dispatch(returnWorkOrderRequest({ workOrderId: 'WO-0007', note: 'Chụp lại ảnh', dueDate: '2026-12-09' }))
    await settle()
    expect(workScheduleAPI.returnWorkOrder).toHaveBeenCalledTimes(1)
    expect(toast.warning).toHaveBeenCalled()
    expect(String(vi.mocked(toast.warning).mock.calls[0][0])).toContain('Đã gửi yêu cầu làm lại')
    expect(store.getState().workSchedule.isSubmitting).toBe(false)
  })

  it('trả về lỗi: không đổi hạn', async () => {
    vi.mocked(workScheduleAPI.returnWorkOrder).mockRejectedValue({
      response: { data: { error: { code: 'INVALID_STATE_TRANSITION' } } },
    })
    const store = setup()
    store.dispatch(returnWorkOrderRequest({ workOrderId: 'WO-0007', note: 'x', dueDate: '2026-12-09' }))
    await settle()
    expect(workScheduleAPI.patchWorkOrder).not.toHaveBeenCalled()
  })
})
