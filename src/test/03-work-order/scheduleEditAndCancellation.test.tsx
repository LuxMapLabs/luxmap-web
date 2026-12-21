import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore, type Action } from '@reduxjs/toolkit'
import { runSaga } from 'redux-saga'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

import { toast } from 'sonner'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { handlePatchWorkOrder } from '../../feature/work-schedule/workScheduleSaga'
import workScheduleReducer, {
  approveCancellationReassignFailure,
  approveCancellationReassignRequest,
  patchWorkOrderFailure,
  patchWorkOrderRequest,
  patchWorkOrderSuccess,
  cancelConflictWorkOrderRequest,
  resolveConflictFinished,
  type ScheduleCase,
  type SchedulePhase,
} from '../../feature/work-schedule/workScheduleSlice'
import { useWaitUntilIdle } from '../../hooks/work-schedule/useWaitUntilIdle'
import { ApproveCancellationModal } from '../../pages/work-schedule/components/ApproveCancellationModal'
import { EditScheduleModal } from '../../pages/work-schedule/components/EditScheduleModal'
import type { WorkOrderDetail } from '../../types/workorders/orders'

const assignees = [
  { user_id: 'USR-004', full_name: 'Kỹ sư A' },
  { user_id: 'USR-005', full_name: 'Kỹ sư B' },
]

beforeEach(() => {
  vi.restoreAllMocks()
  Object.values(toast).forEach((fn) => vi.mocked(fn as () => void).mockReset?.())
})

describe('Lưu sửa lịch', () => {
  const ok = {} as WorkOrderDetail
  const dates = { scheduled_date: '2099-01-12', due_date: '2099-01-13' }
  const run = async (payload: Parameters<typeof patchWorkOrderRequest>[0]) => {
    const dispatched: Action[] = []
    await runSaga(
      { dispatch: (a: Action) => dispatched.push(a), getState: () => ({ workSchedule: { segmentNames: {} } }) },
      handlePatchWorkOrder,
      patchWorkOrderRequest(payload)
    ).toPromise()
    return dispatched
  }

  it('đổi kỹ sư: gửi kỹ sư và ngày trong một request, không gửi ngày riêng', async () => {
    const assign = vi.spyOn(workScheduleAPI, 'assignWorkOrder').mockResolvedValue(ok)
    const patch = vi.spyOn(workScheduleAPI, 'patchWorkOrder').mockResolvedValue(ok)
    const out = await run({ workOrderId: 'WO-1', payload: dates, newAssigneeId: 'USR-005' })
    expect(assign).toHaveBeenCalledWith('WO-1', { assigned_to: 'USR-005', ...dates })
    expect(patch).not.toHaveBeenCalled()
    expect(out).toContainEqual(patchWorkOrderSuccess())
  })

  it('đổi kỹ sư bị từ chối: không có gì được lưu dở', async () => {
    vi.spyOn(workScheduleAPI, 'assignWorkOrder').mockRejectedValue({
      response: { status: 422, data: { error: { code: 'ASSIGNEE_NOT_ELIGIBLE' } } },
    })
    const patch = vi.spyOn(workScheduleAPI, 'patchWorkOrder').mockResolvedValue(ok)
    const out = await run({ workOrderId: 'WO-1', payload: { title: 'Mới', ...dates }, newAssigneeId: 'USR-005' })
    expect(patch).not.toHaveBeenCalled()
    expect(out.map((a) => a.type)).toEqual([patchWorkOrderFailure.type])
  })

  it('đã đổi kỹ sư nhưng tiêu đề lỗi: cảnh báo đúng phần chưa lưu và tải lại phiếu', async () => {
    vi.spyOn(workScheduleAPI, 'assignWorkOrder').mockResolvedValue(ok)
    const patch = vi.spyOn(workScheduleAPI, 'patchWorkOrder').mockRejectedValue(new Error('Network Error'))
    const out = await run({ workOrderId: 'WO-1', payload: { title: 'Mới', ...dates }, newAssigneeId: 'USR-005' })
    expect(patch).toHaveBeenCalledWith('WO-1', { title: 'Mới' })
    expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain('chưa lưu được tiêu đề')
    expect(toast.success).not.toHaveBeenCalled()
    expect(out).toContainEqual(patchWorkOrderSuccess())
  })

  it('không đổi kỹ sư: chỉ một request sửa lịch', async () => {
    const assign = vi.spyOn(workScheduleAPI, 'assignWorkOrder').mockResolvedValue(ok)
    const patch = vi.spyOn(workScheduleAPI, 'patchWorkOrder').mockResolvedValue(ok)
    await run({ workOrderId: 'WO-1', payload: dates })
    expect(patch).toHaveBeenCalledWith('WO-1', dates)
    expect(assign).not.toHaveBeenCalled()
  })
})

describe('Popup chờ kết quả từ máy chủ', () => {
  const settle = async (error: string | null) => {
    const { result, rerender } = renderHook(({ busy, err }) => useWaitUntilIdle(busy, err), {
      initialProps: { busy: false, err: null as string | null },
    })
    const promise = result.current()
    rerender({ busy: true, err: null })
    rerender({ busy: false, err: error })
    return promise
  }

  it('báo thành công hay thất bại theo lỗi trong store', async () => {
    expect(await settle(null)).toBe(true)
    expect(await settle('Trùng lịch')).toBe(false)
  })

  it('điều phối lại bị lỗi: tắt cờ chờ và ghi lỗi cùng lúc, lần gửi sau xoá lỗi cũ', () => {
    const request = approveCancellationReassignRequest({
      workOrderId: 'WO-1',
      scheduledDate: '2099-01-12',
      dueDate: '2099-01-12',
    })
    const failed = workScheduleReducer(
      workScheduleReducer(undefined, request),
      approveCancellationReassignFailure('Trùng lịch')
    )
    expect(failed).toMatchObject({ isReassigning: false, actionError: 'Trùng lịch' })
    expect(workScheduleReducer(failed, request)).toMatchObject({ isReassigning: true, actionError: null })
  })

  it('hủy phiếu trùng: lỗi gửi lại được thì ghi lỗi để giữ popup, xong hẳn thì không có lỗi', () => {
    const pending = workScheduleReducer(
      undefined,
      cancelConflictWorkOrderRequest({ workOrderId: 'WO-2', poleId: 'POLE-1', note: 'Trùng' })
    )
    const failed = workScheduleReducer(pending, resolveConflictFinished('Không thể hủy phiếu WO-2.'))
    expect(failed.casePreview.isResolvingConflict).toBe(false)
    expect(failed.actionError).toBe('Không thể hủy phiếu WO-2.')
    expect(workScheduleReducer(pending, resolveConflictFinished()).actionError).toBeNull()
  })
})

describe('Popup sửa lịch', () => {
  const renderEdit = (saved: boolean) => {
    const store = configureStore({ reducer: { workSchedule: workScheduleReducer } })
    const onClose = vi.fn()
    const onSubmit = vi.fn().mockResolvedValue(saved)
    const caseItem = { code: 'WO-1', title: 'Kiểm tra tuyến A', segment: 'Tuyến A' } as ScheduleCase
    const phase = {
      phaseType: 'inspection',
      workOrderId: 'WO-1',
      date: '2099-01-10',
      dueDate: '2099-01-10',
      assigneeId: 'USR-004',
    } as SchedulePhase
    render(
      <Provider store={store}>
        <EditScheduleModal
          isOpen
          onClose={onClose}
          caseItem={caseItem}
          currentPhase={phase}
          assignees={assignees}
          onSubmit={onSubmit}
        />
      </Provider>
    )
    fireEvent.change(screen.getByDisplayValue('Kiểm tra tuyến A'), { target: { value: 'Tiêu đề mới' } })
    return { onClose, onSubmit }
  }

  it('máy chủ từ chối: giữ popup và nội dung đã nhập, bấm lưu lại được', async () => {
    const { onClose, onSubmit } = renderEdit(false)
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('Lưu thay đổi').closest('button')).toBeEnabled())
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Tiêu đề mới')).toBeInTheDocument()
  })

  it('lưu thành công thì đóng', async () => {
    const { onClose } = renderEdit(true)
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})

describe('Popup duyệt yêu cầu xin hủy', () => {
  const renderApprove = (result = true) => {
    const onClose = vi.fn()
    const onApproveReassign = vi.fn().mockResolvedValue(result)
    const onApproveCancel = vi.fn().mockResolvedValue(result)
    const { container } = render(
      <ApproveCancellationModal
        isOpen
        caseCode="WO-1"
        workOrderId="WO-1"
        currentAssigneeName="Kỹ sư A"
        currentAssigneeId="USR-004"
        currentScheduledDate="2099-01-10"
        currentDueDate="2099-01-15"
        cancellationReason="Bận việc"
        assignees={assignees}
        onClose={onClose}
        onApproveReassign={onApproveReassign}
        onApproveCancel={onApproveCancel}
      />
    )
    const pickReassign = () => fireEvent.click(screen.getByText(/Phân công lại/))
    const pickAssignee = (name: RegExp) => {
      const select = container.querySelector('select')
      if (select) {
        const option = Array.from(select.options).find((o) => name.test(o.textContent || ''))
        fireEvent.change(select, { target: { value: option?.value } })
        return
      }
      fireEvent.click(screen.getByLabelText('Chỉ định Kỹ sư hiện trường tiếp quản'))
      const matches = screen.getAllByText(name)
      fireEvent.click(matches[matches.length - 1])
    }
    const setDate = (value: string) =>
      fireEvent.change(container.querySelector('input[type="date"]') as HTMLInputElement, { target: { value } })
    const submit = () => screen.getByText('Xác nhận điều phối lại').closest('button') as HTMLButtonElement
    return { onClose, onApproveReassign, onApproveCancel, pickReassign, pickAssignee, setDate, submit }
  }

  it('mở ra chọn sẵn hủy lịch, xác nhận là hủy', async () => {
    const m = renderApprove()
    fireEvent.click(screen.getByText('Xác nhận hủy lịch'))
    await waitFor(() => expect(m.onClose).toHaveBeenCalled())
    expect(m.onApproveCancel).toHaveBeenCalled()
    expect(m.onApproveReassign).not.toHaveBeenCalled()
  })

  it('giữ nguyên kỹ sư và ngày: khóa nút và nói rõ lý do', () => {
    const m = renderApprove()
    m.pickReassign()
    expect(m.submit()).toBeDisabled()
    m.pickAssignee(/Giữ nguyên:/)
    expect(m.submit()).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('chưa đổi kỹ sư hay ngày')
  })

  it('giữ kỹ sư, dời ngày: gửi được', async () => {
    const m = renderApprove()
    m.pickReassign()
    m.pickAssignee(/Giữ nguyên:/)
    m.setDate('2099-01-12')
    fireEvent.click(m.submit())
    await waitFor(() => expect(m.onClose).toHaveBeenCalled())
    expect(m.onApproveReassign.mock.calls[0][0]).toMatchObject({
      newAssigneeId: 'USR-004',
      scheduledDate: '2099-01-12',
      dueDate: '2099-01-12',
    })
  })

  it('đổi kỹ sư, chọn lại đúng ngày cũ: giữ hạn cũ', async () => {
    const m = renderApprove()
    m.pickReassign()
    m.pickAssignee(/Kỹ sư B/)
    m.setDate('2099-01-12')
    m.setDate('2099-01-10')
    fireEvent.click(m.submit())
    await waitFor(() => expect(m.onApproveReassign).toHaveBeenCalled())
    expect(m.onApproveReassign.mock.calls[0][0]).toMatchObject({ newAssigneeId: 'USR-005', dueDate: '2099-01-15' })
  })

  it('máy chủ từ chối: giữ popup và lựa chọn', async () => {
    const m = renderApprove(false)
    m.pickReassign()
    m.pickAssignee(/Kỹ sư B/)
    await act(async () => {
      fireEvent.click(m.submit())
    })
    expect(m.onApproveReassign).toHaveBeenCalled()
    expect(m.onClose).not.toHaveBeenCalled()
    expect(m.submit()).toBeEnabled()
  })
})
