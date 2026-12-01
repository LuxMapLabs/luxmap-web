import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga, type Saga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: {
    getWorkOrderDetail: vi.fn(),
    patchWorkOrder: vi.fn(),
    assignWorkOrder: vi.fn(),
  },
}))

import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import {
  handleCheckWorkOrderFreshness,
  handlePatchWorkOrder,
  extractApiErrorMessage,
} from '../../feature/work-schedule/workScheduleSaga'
import workScheduleReducer, {
  checkWorkOrderFreshnessRequest,
  patchWorkOrderRequest,
  setRemoteWorkOrderChange,
  fetchWorkOrdersRequest,
  fetchWorkOrderDetailRequest,
  fetchWorkOrderDetailSuccess,
  closeCaseDetail,
} from '../../feature/work-schedule/workScheduleSlice'
import type { WorkOrderDetail } from '../../types/workorders/orders'

const detail = (patch: Partial<WorkOrderDetail> = {}): WorkOrderDetail =>
  ({
    work_order_id: 'WO-0049',
    wo_status: 'assigned',
    cancellation_request_status: 'none',
    updated_at: '2026-12-01T05:00:00Z',
    allowed_actions: [],
    ...patch,
  }) as WorkOrderDetail

const run = async <A extends Action>(saga: Saga<[A]>, action: A, shown: WorkOrderDetail | null) => {
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({ workSchedule: { workOrderDetail: shown } }),
    },
    saga,
    action
  ).toPromise()
  return dispatched
}

const conflict409 = {
  response: {
    status: 409,
    data: {
      error: {
        code: 'INVALID_STATE_TRANSITION',
        message: 'x',
        details: { work_order_id: 'WO-0049', wo_status: 'cancelled', action: 'edit' },
      },
    },
  },
}

beforeEach(() => {
  vi.mocked(workScheduleAPI.getWorkOrderDetail).mockReset()
  vi.mocked(workScheduleAPI.patchWorkOrder).mockReset()
})

describe('Kiểm tra phiếu bị đổi ở nơi khác', () => {
  it('báo khi phiếu trên máy chủ đã bị hủy trong lúc popup còn hiện Đã giao việc', async () => {
    vi.mocked(workScheduleAPI.getWorkOrderDetail).mockResolvedValue(
      detail({ wo_status: 'cancelled', updated_at: '2026-12-01T06:00:00Z' })
    )
    const out = await run(handleCheckWorkOrderFreshness, checkWorkOrderFreshnessRequest('WO-0049'), detail())
    expect(out).toContainEqual(setRemoteWorkOrderChange({ workOrderId: 'WO-0049', woStatus: 'cancelled' }))
  })

  it('không báo gì khi phiếu không đổi, và không ghi đè chi tiết đang xem', async () => {
    vi.mocked(workScheduleAPI.getWorkOrderDetail).mockResolvedValue(detail())
    const out = await run(handleCheckWorkOrderFreshness, checkWorkOrderFreshnessRequest('WO-0049'), detail())
    expect(out).toEqual([])
  })

  it('bỏ qua im lặng khi lỗi mạng', async () => {
    vi.mocked(workScheduleAPI.getWorkOrderDetail).mockRejectedValue(new Error('offline'))
    const out = await run(handleCheckWorkOrderFreshness, checkWorkOrderFreshnessRequest('WO-0049'), detail())
    expect(out).toEqual([])
  })
})

describe('Chỉnh sửa lịch bị từ chối vì trạng thái đã đổi', () => {
  it('thông báo kèm trạng thái thật', () => {
    expect(extractApiErrorMessage(conflict409, 'fallback')).toContain('"Đã hủy"')
  })

  it('tự tải lại danh sách và chi tiết phiếu', async () => {
    vi.mocked(workScheduleAPI.patchWorkOrder).mockRejectedValue(conflict409)
    const out = await run(
      handlePatchWorkOrder,
      patchWorkOrderRequest({ workOrderId: 'WO-0049', payload: { title: 'x' } }),
      detail()
    )
    const types = out.map((a) => a.type)
    expect(types).toContain(fetchWorkOrdersRequest.type)
    expect(out).toContainEqual(fetchWorkOrderDetailRequest('WO-0049'))
  })

  it('lỗi khác không tự tải lại', async () => {
    vi.mocked(workScheduleAPI.patchWorkOrder).mockRejectedValue({
      response: { status: 400, data: { error: { code: 'VALIDATION_FAILED', details: { field: 'title' } } } },
    })
    const out = await run(
      handlePatchWorkOrder,
      patchWorkOrderRequest({ workOrderId: 'WO-0049', payload: { title: '' } }),
      detail()
    )
    expect(out.map((a) => a.type)).not.toContain(fetchWorkOrderDetailRequest.type)
  })
})

describe('Cờ phiếu đổi ở nơi khác trong slice', () => {
  const flagged = workScheduleReducer(
    undefined,
    setRemoteWorkOrderChange({ workOrderId: 'WO-0049', woStatus: 'cancelled' })
  )

  it('tải lại chi tiết đúng phiếu thì xoá cờ', () => {
    const next = workScheduleReducer(flagged, fetchWorkOrderDetailSuccess(detail({ wo_status: 'cancelled' })))
    expect(next.remoteWorkOrderChange).toBeNull()
  })

  it('đóng popup thì xoá cờ', () => {
    expect(workScheduleReducer(flagged, closeCaseDetail()).remoteWorkOrderChange).toBeNull()
  })
})
