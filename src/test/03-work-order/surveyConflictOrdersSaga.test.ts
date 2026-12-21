import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: { getWorkOrderPoles: vi.fn(), getWorkOrderPolePhotos: vi.fn(), getWorkOrderDetail: vi.fn() },
}))
vi.mock('../../feature/faults/faultAPI', () => ({ faultAPI: { getFaults: vi.fn() } }))

import { faultAPI } from '../../feature/faults/faultAPI'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { handleFetchCasePreview } from '../../feature/work-schedule/workScheduleSaga'
import { fetchCasePreviewRequest, fetchCasePreviewSuccess } from '../../feature/work-schedule/workScheduleSlice'

const fault = (pole_id: string, work_order_id: string | null) => ({
  fault_id: `F-${pole_id}`, pole_id, work_order_id, fault_type: 'lamp_out', fault_status: 'confirmed',
})

const run = async () => {
  const dispatched: Action[] = []
  await runSaga(
    { dispatch: (a: Action) => dispatched.push(a), getState: () => ({}) },
    handleFetchCasePreview,
    fetchCasePreviewRequest({ workOrderId: 'WO-30', isSurvey: true, isMaintenance: false, extraSegmentIds: [] })
  ).toPromise()
  return dispatched.find(fetchCasePreviewSuccess.match)?.payload
}

describe('Xem trước khảo sát: tải trạng thái các phiếu đang giữ cột', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(workScheduleAPI.getWorkOrderPoles).mockResolvedValue({
      items: ['P-1', 'P-2', 'P-3'].map((pole_id) => ({ pole_id, segment_id: 'SEG-1' })),
    } as never)
    vi.mocked(workScheduleAPI.getWorkOrderPolePhotos).mockResolvedValue({
      items: ['P-1', 'P-2', 'P-3'].map((pole_id) => ({ photo_id: pole_id, pole_id, final_cv_state: 'off' })),
    } as never)
  })

  it('mỗi phiếu tải một lần, phiếu tải lỗi thì bỏ qua và phần còn lại vẫn hiện', async () => {
    const items = [fault('P-1', 'WO-36'), fault('P-2', 'WO-36'), fault('P-3', 'WO-40')]
    vi.mocked(faultAPI.getFaults).mockResolvedValue({ items, total: 3, page: 1, page_size: 200 } as never)
    vi.mocked(workScheduleAPI.getWorkOrderDetail).mockImplementation(async (id) => {
      if (id === 'WO-40') throw new Error('500')
      return { work_order_id: id, wo_status: 'in_progress' } as never
    })
    const payload = await run()
    expect(vi.mocked(workScheduleAPI.getWorkOrderDetail).mock.calls.map(([id]) => id)).toEqual(['WO-36', 'WO-40'])
    expect(payload?.conflictOrders).toEqual([{ work_order_id: 'WO-36', wo_status: 'in_progress' }])
    expect(payload?.conflictFaults).toHaveLength(3)
  })

  it('không có cột trùng thì không gọi thêm', async () => {
    vi.mocked(faultAPI.getFaults).mockResolvedValue({ items: [fault('P-1', null)], total: 1, page: 1, page_size: 200 } as never)
    expect((await run())?.conflictOrders).toEqual([])
    expect(workScheduleAPI.getWorkOrderDetail).not.toHaveBeenCalled()
  })
})
