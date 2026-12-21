import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SurveyConflictModal } from '../../pages/work-schedule/components/SurveyConflictModal'
import { getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'
import type { WorkOrderItem } from '../../types/workorders/orders'

vi.mock('../../hooks/assets/usePoleCode', () => ({ usePoleCode: () => (id?: string | null) => id ?? '' }))

const renderModal = (order?: Partial<WorkOrderItem>) =>
  render(
    <SurveyConflictModal
      isOpen
      conflicts={[{ poleId: 'PTA-01', workOrderIds: ['WO-9'] }]}
      faults={[]}
      workOrders={order ? [{ work_order_id: 'WO-9', scheduled_date: getLocalTodayYmd(), ...order } as WorkOrderItem] : []}
      freePoleIds={['PTA-02']}
      isProcessing={false}
      onClose={vi.fn()}
      onRequestCancelOtherOrder={vi.fn()}
      onProceedWithFreePoles={vi.fn()}
    />
  )
const cancelButton = () => screen.queryByRole('button', { name: 'Hủy phiếu WO-9' })

describe('Cột khảo sát đang nằm trong phiếu khác: xét theo trạng thái phiếu đó', () => {
  it.each(['open', 'assigned'] as const)('%s: kỹ sư chưa bắt đầu thì hủy được', (wo_status) => {
    renderModal({ wo_status })
    expect(cancelButton()).toBeInTheDocument()
  })

  it('đang thực hiện: không hủy được, vẫn tạo lịch cho cột còn lại', () => {
    renderModal({ wo_status: 'in_progress' })
    expect(cancelButton()).toBeNull()
    expect(screen.getByText(/Kỹ sư đang thực hiện nên không hủy được/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /tạo lịch cho 1 cột còn lại/ })).toBeEnabled()
  })

  it('đang thực hiện nhưng đã quá hạn: hủy được', () => {
    renderModal({ wo_status: 'in_progress', scheduled_date: '2020-01-01' })
    expect(cancelButton()).toBeInTheDocument()
    expect(screen.getByText(/đã quá hạn \d+ ngày/)).toBeInTheDocument()
  })

  it('đã có báo cáo: phải duyệt hoặc yêu cầu làm lại', () => {
    renderModal({ wo_status: 'done' })
    expect(cancelButton()).toBeNull()
    expect(screen.getByText(/Cần duyệt hoặc yêu cầu làm lại/)).toBeInTheDocument()
  })

  it('không có phiếu trong danh sách: không cho hủy khi chưa rõ trạng thái', () => {
    renderModal()
    expect(cancelButton()).toBeNull()
    expect(screen.getByText(/Chưa tải được trạng thái phiếu này/)).toBeInTheDocument()
  })
})
