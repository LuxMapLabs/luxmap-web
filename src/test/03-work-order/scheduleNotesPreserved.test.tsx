import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

import workScheduleReducer, {
  fetchWorkOrdersSuccess,
  fetchWorkOrderDetailSuccess,
  fetchAssigneesSuccess,
  type ScheduleCase,
  type SchedulePhase,
} from '../../feature/work-schedule/workScheduleSlice'
import { EditScheduleModal } from '../../pages/work-schedule/components/EditScheduleModal'
import type { WorkOrderDetail, WorkOrderItem } from '../../types/workorders/orders'

const item = (patch: Partial<WorkOrderItem> = {}): WorkOrderItem =>
  ({
    work_order_id: 'WO-0001',
    case_id: 'WO-0001',
    title: 'Kiểm tra tuyến A',
    commune_id: 'COM-001',
    task_kind: 'inspection',
    wo_status: 'assigned',
    assigned_to: 'USR-004',
    scheduled_date: '2099-01-10',
    due_date: '2099-01-10',
    fault_ids: [],
    updated_at: '2099-01-01T00:00:00Z',
    ...patch,
  }) as WorkOrderItem

const detail = (patch: Partial<WorkOrderDetail> = {}): WorkOrderDetail =>
  ({
    ...item(),
    note: 'Ghi chú của Quản lý',
    materials_note: 'Mang thang 12m',
    allowed_actions: ['edit'],
    ...patch,
  }) as WorkOrderDetail

const phaseOf = (state: ReturnType<typeof workScheduleReducer>) =>
  state.cases.find((c) => c.code === 'WO-0001')?.phases[0]

describe('Lịch tải lại từ danh sách vẫn giữ ghi chú của chi tiết phiếu', () => {
  const withDetail = [
    fetchWorkOrdersSuccess({ items: [item()], total: 1 }),
    fetchWorkOrderDetailSuccess(detail()),
  ].reduce(workScheduleReducer, undefined)

  it('danh sách về SAU chi tiết (sau khi bấm Lưu) không xoá ghi chú', () => {
    const next = workScheduleReducer(withDetail, fetchWorkOrdersSuccess({ items: [item()], total: 1 }))
    expect(phaseOf(next)?.notes).toBe('Ghi chú của Quản lý')
    expect(phaseOf(next)?.materialsNote).toBe('Mang thang 12m')
  })

  it('tải danh sách kỹ sư cũng không xoá ghi chú', () => {
    const next = workScheduleReducer(withDetail, fetchAssigneesSuccess([]))
    expect(phaseOf(next)?.materialsNote).toBe('Mang thang 12m')
  })

  it('danh sách MỚI hơn chi tiết thì không kéo trạng thái về giá trị cũ của chi tiết', () => {
    const next = workScheduleReducer(
      withDetail,
      fetchWorkOrdersSuccess({
        items: [item({ wo_status: 'in_progress', updated_at: '2099-01-02T00:00:00Z' })],
        total: 1,
      })
    )
    expect(phaseOf(next)?.rawStatus).toBe('in_progress')
  })
})

describe('Form Chỉnh sửa lịch chỉ gửi ghi chú vật tư khi Quản lý sửa', () => {
  const caseItem = { code: 'WO-0001', title: 'Kiểm tra tuyến A', segment: 'Tuyến A' } as ScheduleCase
  // Phase dựng từ danh sách: KHÔNG có materialsNote (đúng như dữ liệu thật trước khi sửa lỗi)
  const phase = (patch: Partial<SchedulePhase> = {}) =>
    ({
      phaseType: 'inspection',
      workOrderId: 'WO-0001',
      date: '2099-01-10',
      dueDate: '2099-01-10',
      assigneeId: 'USR-004',
      ...patch,
    }) as SchedulePhase

  const renderModal = (currentPhase: SchedulePhase) => {
    const store = configureStore({
      reducer: { workSchedule: workScheduleReducer },
      preloadedState: {
        workSchedule: workScheduleReducer(undefined, fetchWorkOrderDetailSuccess(detail())),
      },
    })
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(
      <Provider store={store}>
        <EditScheduleModal
          isOpen
          onClose={vi.fn()}
          caseItem={caseItem}
          currentPhase={currentPhase}
          assignees={[{ user_id: 'USR-004', full_name: 'Kỹ sư A' }]}
          onSubmit={onSubmit}
        />
      </Provider>
    )
    return onSubmit
  }

  it('hiện ghi chú vật tư lấy từ chi tiết phiếu, và không gửi lại khi không sửa', async () => {
    const onSubmit = renderModal(phase())
    expect(screen.getByDisplayValue('Mang thang 12m')).toBeTruthy()
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].materialsNote).toBeUndefined()
  })

  it('gửi giá trị mới khi Quản lý sửa ô ghi chú vật tư', async () => {
    const onSubmit = renderModal(phase())
    fireEvent.change(screen.getByDisplayValue('Mang thang 12m'), { target: { value: 'Mang thang 9m' } })
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].materialsNote).toBe('Mang thang 9m')
  })

  it('phiếu Cập nhật vị trí cột không bao giờ gửi ghi chú vật tư', async () => {
    const onSubmit = renderModal(phase({ phaseType: 'pole_gps_update' }))
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].materialsNote).toBeUndefined()
  })
})
