import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import {
  fetchWorkOrderDetailSuccess,
  verifyWorkOrderFailure,
  verifyWorkOrderRequest,
  type ScheduleCase,
  type SchedulePhase,
} from '../../feature/work-schedule/workScheduleSlice'
import { CaseDetailModal } from '../../pages/work-schedule/components/CaseDetailModal'
import type { WorkOrderDetail } from '../../types/workorders/orders'

vi.mock('../../hooks/assets/usePoleCode', () => ({ usePoleCode: () => (id?: string | null) => id ?? '' }))

const setup = (phaseType: SchedulePhase['phaseType']) => {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
  })
  const phase: SchedulePhase = {
    phaseType,
    name: 'Bước',
    date: '2026-12-20',
    assigneeId: 'USR-004',
    assigneeName: 'Kỹ sư A',
    status: 'reported',
    rawStatus: 'done',
    workOrderId: 'WO-0082',
    report: { submittedAt: '2026-12-20', summary: 'đã cập nhật' },
  }
  const caseItem: ScheduleCase = {
    code: 'WO-0082',
    title: 'Phiếu thử',
    segment: 'Tuyến A',
    currentPhaseIndex: 0,
    isTerminated: false,
    phases: [phase],
  }
  store.dispatch(
    fetchWorkOrderDetailSuccess({
      work_order_id: 'WO-0082',
      case_id: 'WO-0082',
      task_kind: phaseType,
      wo_status: 'done',
      pole_locations: [{ pole_id: 'POLE-0104', lat: 10.97503, lng: 106.49884, accuracy_m: 12.5, observed_lamp_state: 'off' }],
    } as WorkOrderDetail)
  )
  const onApproveGpsUpdate = vi.fn(() => {
    store.dispatch(verifyWorkOrderRequest({ workOrderId: 'WO-0082' }))
  })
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
          onApproveGpsUpdate={onApproveGpsUpdate}
        />
      </MemoryRouter>
    </Provider>
  )
  return { store, onApproveGpsUpdate }
}

describe('Khóa nút Duyệt khi đang xử lý', () => {
  it('bấm Duyệt GPS nhiều lần chỉ gửi một lượt; lỗi thì mở lại nút', () => {
    const { store, onApproveGpsUpdate } = setup('pole_gps_update')
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt & Import GIS' }))
    const busy = screen.getByRole('button', { name: 'Đang xử lý...' })
    expect(busy).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Yêu cầu làm lại' })).toBeDisabled()
    fireEvent.click(busy)
    fireEvent.click(busy)
    expect(onApproveGpsUpdate).toHaveBeenCalledTimes(1)

    act(() => {
      store.dispatch(verifyWorkOrderFailure('lỗi máy chủ'))
    })
    expect(screen.getByRole('button', { name: 'Duyệt & Import GIS' })).toBeEnabled()
  })

  it.each([
    ['survey', 'Duyệt báo cáo khảo sát'],
    ['maintenance', 'Duyệt báo cáo bảo dưỡng'],
    ['repair', 'Duyệt & Gửi lên cấp trên'],
  ] as const)('phiếu %s: khóa nút Duyệt và Yêu cầu làm lại', (kind, label) => {
    const { store } = setup(kind)
    const approve = screen.getByRole('button', { name: label })
    expect(approve).toBeEnabled()
    act(() => {
      store.dispatch(verifyWorkOrderRequest({ workOrderId: 'WO-0082' }))
    })
    expect(approve).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Yêu cầu làm lại' })).toBeDisabled()
  })

  it('chi tiết phiếu GPS: thông báo sự cố ngắn gọn, không còn sai số', () => {
    setup('pole_gps_update')
    expect(screen.getByText(/Duyệt sẽ tạo sự cố Mất sáng nếu cột chưa có/)).toHaveTextContent('1 cột có sự cố (POLE-0104).')
    expect(screen.queryByText(/sai số/i)).toBeNull()
    expect(screen.queryByText(/12[.,]5/)).toBeNull()
  })
})
