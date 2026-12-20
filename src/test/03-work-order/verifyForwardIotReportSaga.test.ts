import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: { getWorkOrderDetail: vi.fn(), verifyWorkOrder: vi.fn(), confirmAllPendingPolePhotos: vi.fn() },
}))

vi.mock('../../feature/iot/inspectionReportAPI', () => ({
  inspectionReportAPI: { reportToAdmin: vi.fn() },
}))

import { toast } from 'sonner'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { inspectionReportAPI } from '../../feature/iot/inspectionReportAPI'
import { handleVerifyWorkOrder } from '../../feature/work-schedule/workScheduleSaga'
import { verifyWorkOrderRequest, verifyWorkOrderSuccess } from '../../feature/work-schedule/workScheduleSlice'
import type { WorkOrderDetail } from '../../types/workorders/orders'

const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const detail = {
  work_order_id: 'WO-I',
  task_kind: 'inspection',
  wo_status: 'done',
} as unknown as WorkOrderDetail

const verified = {
  ...detail,
  wo_status: 'verified',
  inspection_reports: [
    { report_id: 'r1', fault_id: 'FAULT-1', diagnosis: 'iot_measurement_fault', status: 'pending_review' },
    { report_id: 'r2', fault_id: 'FAULT-2', diagnosis: 'circuit_fault', status: 'reported' },
    { report_id: 'r3', fault_id: 'FAULT-3', diagnosis: 'iot_measurement_fault', status: 'superseded' },
  ],
}

const run = async () => {
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({
        assets: { poles: [], poleCodes: {} },
        workSchedule: { workOrderDetail: detail, editedGpsByWorkOrder: {}, editedRouteByWorkOrder: {} },
      }),
    },
    handleVerifyWorkOrder,
    verifyWorkOrderRequest({ workOrderId: 'WO-I' })
  ).toPromise()
  return dispatched
}

beforeEach(() => {
  vi.clearAllMocks()
  mocked(workScheduleAPI.verifyWorkOrder).mockResolvedValue(verified)
})

describe('handleVerifyWorkOrder — phiếu kiểm tra có kết luận IoT đo sai', () => {
  it('chuyển báo cáo đang chờ lên Admin ngay sau khi duyệt', async () => {
    mocked(inspectionReportAPI.reportToAdmin).mockResolvedValue({})
    await run()
    expect(inspectionReportAPI.reportToAdmin).toHaveBeenCalledTimes(1)
    expect(inspectionReportAPI.reportToAdmin).toHaveBeenCalledWith('r1')
    expect(toast.success).toHaveBeenCalledWith('Đã chuyển 1 báo cáo IoT đo sai lên Admin.')
  })

  it('chuyển lỗi thì vẫn tính là đã duyệt và cảnh báo sự cố nào chưa gửi được', async () => {
    mocked(inspectionReportAPI.reportToAdmin).mockRejectedValue(new Error('409'))
    const dispatched = await run()
    expect(dispatched).toContainEqual(verifyWorkOrderSuccess())
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('FAULT-1'))
  })
})
