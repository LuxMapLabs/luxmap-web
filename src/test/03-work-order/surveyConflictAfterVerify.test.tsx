import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import {
  fetchCasePreviewSuccess,
  type ScheduleCase,
  type SchedulePhase,
} from '../../feature/work-schedule/workScheduleSlice'
import { CaseDetailModal } from '../../pages/work-schedule/components/CaseDetailModal'
import type { FaultItem } from '../../types/faults/faults'
import type { PolePhotoItem, WorkOrderPole, WorkOrderDetail } from '../../types/workorders/orders'
import type { WorkOrderStatus } from '../../types/common/enums'

vi.mock('../../hooks/assets/usePoleCode', () => ({ usePoleCode: () => (id?: string | null) => id ?? '' }))

const phase = (patch: Partial<SchedulePhase>): SchedulePhase => ({
  phaseType: 'survey',
  name: '1. Khảo sát',
  date: '2026-12-18',
  assigneeId: 'USR-004',
  assigneeName: 'Kỹ sư A',
  status: 'reported',
  rawStatus: 'done',
  workOrderId: 'WO-0030',
  report: { submittedAt: '2026-12-18', summary: 'Đã khảo sát 1/1 cột: sáng 0, tắt 1, không rõ 0.' },
  ...patch,
})

const renderCase = (phases: SchedulePhase[], photoPatch: Partial<PolePhotoItem> = {}, conflictStatus: WorkOrderStatus = 'assigned') => {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
  })
  const caseItem: ScheduleCase = {
    code: 'WO-0030',
    title: 'Khảo sát tuyến A',
    segment: 'Tuyến A',
    currentPhaseIndex: phases.length - 1,
    isTerminated: false,
    phases,
  }
  render(
    <Provider store={store}>
      <MemoryRouter>
        <CaseDetailModal
          isOpen
          caseItem={caseItem}
          viewingPhaseIndex={0}
          onClose={vi.fn()}
          onSwitchViewingPhase={vi.fn()}
          onReturnCurrentPhase={vi.fn()}
          onEndNormally={vi.fn()}
          onOpenCreateNextPhaseModal={vi.fn()}
          onSubmitSuperior={vi.fn()}
        />
      </MemoryRouter>
    </Provider>
  )
  act(() => {
    store.dispatch(
      fetchCasePreviewSuccess({
        workOrderId: 'WO-0030',
        poles: [{ pole_id: 'LB-003' } as WorkOrderPole],
        polePhotos: [{ photo_id: 'PPH-1', pole_id: 'LB-003', cv_state: 'off', final_cv_state: 'off', ...photoPatch } as PolePhotoItem],
        evidence: [],
        conflictFaults: [{ pole_id: 'LB-003', work_order_id: 'WO-0036', fault_status: 'confirmed', fault_type: 'lamp_out' } as FaultItem],
        // Phiếu tháng khác: không có trong danh sách lịch, chỉ có ở đây
        conflictOrders: [{ work_order_id: 'WO-0036', wo_status: conflictStatus } as WorkOrderDetail],
        assets: [],
        assetsFailed: false,
      })
    )
  })
}

describe('Duyệt phiếu khảo sát', () => {
  const openVerify = () => fireEvent.click(screen.getByRole('button', { name: 'Duyệt báo cáo khảo sát' }))
  const confirmButton = () => screen.getByRole('button', { name: 'Xác nhận duyệt nghiệm thu' })

  it('còn video chưa xem: nêu đúng cột, khóa nút duyệt', () => {
    renderCase([phase({})], { video: { viewed_by: null } })
    openVerify()
    expect(screen.getByText('Video chưa mở xem: LB-003')).toBeInTheDocument()
    expect(confirmButton()).toBeDisabled()
  })

  it('không còn gì vướng thì duyệt được', () => {
    renderCase([phase({})])
    openVerify()
    expect(confirmButton()).toBeEnabled()
  })
})

const verified = { status: 'ended', rawStatus: 'verified' } as const

describe('Cột khảo sát đang ở phiếu khác, trong popup chi tiết lịch', () => {
  it('chưa duyệt: chỉ nhắc, không có nút hủy phiếu khác', () => {
    renderCase([phase({})])
    expect(screen.getByText(/1 cột đang ở phiếu khác/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hủy phiếu WO-/ })).toBeNull()
  })

  it('đã duyệt: hết nhắc, nút hủy chỉ có sau khi mở popup trùng phiếu để tạo lịch kiểm tra', () => {
    renderCase([phase(verified)])
    expect(screen.getByText('Đã khảo sát 1/1 cột')).toBeInTheDocument()
    expect(screen.queryByText(/đang ở phiếu khác/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Hủy phiếu WO-/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Đang trùng phiếu/ }))
    expect(screen.getByRole('button', { name: 'Hủy phiếu WO-0036' })).toBeInTheDocument()
  })

  it('phiếu giữ cột đang thực hiện: popup trùng phiếu không cho hủy', () => {
    renderCase([phase(verified)], {}, 'in_progress')
    fireEvent.click(screen.getByRole('button', { name: /Đang trùng phiếu/ }))
    expect(screen.queryByRole('button', { name: 'Hủy phiếu WO-0036' })).toBeNull()
    expect(screen.getByText(/Kỹ sư đang thực hiện nên không hủy được/)).toBeInTheDocument()
  })

  it('đã tạo lịch tiếp theo: không coi phiếu của chính sự vụ là phiếu khác', () => {
    renderCase([
      phase(verified),
      phase({ phaseType: 'inspection', name: '2. Kiểm tra', status: 'pending', rawStatus: 'assigned', workOrderId: 'WO-0036', report: undefined }),
    ])
    expect(screen.getByText('Đã khảo sát 1/1 cột')).toBeInTheDocument()
    expect(screen.queryByText(/đang ở phiếu khác/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Đang trùng phiếu|Hủy phiếu WO-/ })).toBeNull()
  })
})
