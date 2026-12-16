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
  const api = { getSegmentDetail: vi.fn(), getPoles: vi.fn(), updateSegment: vi.fn(), setPoleLocation: vi.fn() }
  return { default: api, assetAPI: api }
})

import { toast } from 'sonner'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { handleVerifyWorkOrder } from '../../feature/work-schedule/workScheduleSaga'
import {
  setVerifyFixtureIssue,
  verifyWorkOrderFailure,
  verifyWorkOrderRequest,
  verifyWorkOrderSuccess,
} from '../../feature/work-schedule/workScheduleSlice'
import { fetchAssetsRequest } from '../../feature/assets/assetSlice'
import type { WorkOrderDetail } from '../../types/workorders/orders'

const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const detail = {
  work_order_id: 'WO-R',
  task_kind: 'repair',
  wo_status: 'done',
  fixture_changes: [
    { pole_id: 'POLE-12', action: 'replaced', replaced_on: '2026-12-10', lamp_watt: 100, lamp_count: 1 },
    { pole_id: 'POLE-15', action: 'not_fixed', note: 'thiếu xe nâng' },
  ],
} as unknown as WorkOrderDetail

const run = async () => {
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({
        assets: { poles: [], poleCodes: { 'POLE-12': 'CT-012', 'POLE-15': 'CT-015' } },
        workSchedule: { workOrderDetail: detail, editedGpsByWorkOrder: {}, editedRouteByWorkOrder: {} },
      }),
    },
    handleVerifyWorkOrder,
    verifyWorkOrderRequest({ workOrderId: 'WO-R', note: 'ok' })
  ).toPromise()
  return dispatched
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('handleVerifyWorkOrder — phiếu sửa chữa có khai báo bộ đèn', () => {
  it('chỉ gửi ghi chú duyệt, không gửi materials_note', async () => {
    mocked(workScheduleAPI.verifyWorkOrder).mockResolvedValue({ ...detail, wo_status: 'verified' })
    const dispatched = await run()
    expect(workScheduleAPI.verifyWorkOrder).toHaveBeenCalledWith('WO-R', { note: 'ok' })
    expect(dispatched.some((a) => a.type === verifyWorkOrderSuccess.type)).toBe(true)
    // Tải lại tài sản để tab Quản lý tài sản hiện bộ đèn mới
    expect(dispatched.some((a) => a.type === fetchAssetsRequest.type)).toBe(true)
  })

  it('duyệt xong nhắc cột chưa sửa được vẫn còn sự cố', async () => {
    mocked(workScheduleAPI.verifyWorkOrder).mockResolvedValue({ ...detail, wo_status: 'verified' })
    await run()
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Còn 1 cột chưa sửa được (POLE-15)'))
  })

  it('lỗi theo cột thì báo đúng mã cột và lưu ghi chú gợi ý để trả lại', async () => {
    mocked(workScheduleAPI.verifyWorkOrder).mockRejectedValue({
      response: { data: { error: { code: 'FIXTURE_STATE_CHANGED', message: 'x', details: { pole_ids: ['POLE-12'] } } } },
    })
    const dispatched = await run()
    const failure = dispatched.find((a) => a.type === verifyWorkOrderFailure.type) as ReturnType<typeof verifyWorkOrderFailure>
    expect(failure.payload).toContain('Cột POLE-12: bộ đèn trên cột đã thay đổi')
    const issue = dispatched.find((a) => a.type === setVerifyFixtureIssue.type) as ReturnType<typeof setVerifyFixtureIssue>
    expect(issue.payload).toMatchObject({ workOrderId: 'WO-R' })
    expect(issue.payload?.returnNote).toContain('Cột POLE-12:')
  })

  it('lỗi không gắn với cột thì giữ thông báo chung, không lưu lỗi theo cột', async () => {
    mocked(workScheduleAPI.verifyWorkOrder).mockRejectedValue({
      response: { data: { error: { code: 'CONCURRENT_MODIFICATION', message: 'x' } } },
    })
    const dispatched = await run()
    expect(dispatched.some((a) => a.type === setVerifyFixtureIssue.type)).toBe(false)
    expect(dispatched.some((a) => a.type === verifyWorkOrderFailure.type)).toBe(true)
  })
})
