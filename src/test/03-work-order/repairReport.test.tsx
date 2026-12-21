import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import {
  fetchCasePreviewSuccess,
  fetchFieldReportDataSuccess,
  fetchWorkOrderDetailSuccess,
  type ScheduleCase,
  type SchedulePhase,
} from '../../feature/work-schedule/workScheduleSlice'
import { CaseDetailModal } from '../../pages/work-schedule/components/CaseDetailModal'
import type { EvidenceItem, WorkOrderDetail } from '../../types/workorders/orders'

vi.mock('../../hooks/assets/usePoleCode', () => ({ usePoleCode: () => (id?: string | null) => id ?? '' }))

const evidence = [
  { evidence_id: 'EV-1', pole_id: 'PTA-01', kind: 'after', captured_at: '2026-12-17T13:21:55Z', uploaded_at: '2026-12-17T13:21:55Z' },
  { evidence_id: 'EV-2', pole_id: 'PTA-01', kind: 'fixture_label', captured_at: '2026-12-17T13:22:10Z', uploaded_at: '2026-12-19T13:22:10Z' },
] as EvidenceItem[]

const detail = (patch: Partial<WorkOrderDetail> = {}) =>
  ({
    work_order_id: 'WO-0085',
    case_id: 'WO-0085',
    task_kind: 'repair',
    wo_status: 'verified',
    report_note: 'đã thay 1 bóng đèn led',
    completed_at: '2026-12-17T13:22:57Z',
    faults: [
      { fault_id: 'FAULT-1', pole_id: 'PTA-01', fault_type: 'lamp_out', fault_status: 'verified' },
      { fault_id: 'FAULT-2', pole_id: 'PTA-02', fault_type: 'lamp_out', fault_status: 'in_progress' },
    ],
    fixture_changes: [
      { pole_id: 'PTA-01', action: 'replaced', manufacturer: 'Rạng Đông', lamp_watt: 100, warranty_months: 0 },
      { pole_id: 'PTA-02', action: 'not_fixed', note: 'Thiếu xe nâng' },
    ],
    ...patch,
  }) as WorkOrderDetail

const renderRepair = (patch: Partial<WorkOrderDetail> = {}) => {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
  })
  const phase: SchedulePhase = {
    phaseType: 'repair',
    name: '3. Sửa chữa',
    date: '2026-12-17',
    assigneeId: 'USR-004',
    assigneeName: 'Kỹ sư A',
    status: 'ended',
    rawStatus: 'verified',
    workOrderId: 'WO-0085',
    report: { submittedAt: '2026-12-17', summary: 'đã thay 1 bóng đèn led' },
  }
  const caseItem: ScheduleCase = {
    code: 'WO-0085',
    title: 'Sửa chữa Phước Thiện 2',
    segment: 'Phước Thiện 2',
    currentPhaseIndex: 0,
    isTerminated: false,
    phases: [phase],
  }
  store.dispatch(fetchWorkOrderDetailSuccess(detail(patch)))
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
  const loaded = { workOrderId: 'WO-0085', poles: [], polePhotos: [], evidence, assets: [], assetsFailed: false }
  act(() => {
    store.dispatch(fetchCasePreviewSuccess({ ...loaded, conflictFaults: [] }))
  })
  const openReport = () => {
    fireEvent.click(screen.getByRole('button', { name: /Xem Báo Cáo Hiện Trường/ }))
    act(() => {
      store.dispatch(fetchWorkOrderDetailSuccess(detail(patch)))
      store.dispatch(fetchFieldReportDataSuccess(loaded))
    })
  }
  return { openReport }
}

describe('Báo cáo sửa chữa', () => {
  it('chi tiết sự vụ: phiếu đã duyệt vẫn ghi đúng cột chưa sửa được', () => {
    renderRepair()
    const rows = within(screen.getByRole('list', { name: 'Kết quả sửa chữa' }))
    expect(rows.getByText('PTA-01').closest('li')).toHaveTextContent('Đã khắc phục')
    expect(rows.getByText('PTA-02').closest('li')).toHaveTextContent('Chưa sửa được')
    expect(rows.getByText('PTA-02').closest('li')).not.toHaveTextContent('Đã khắc phục')
  })

  it('không nhắc tới vật tư khi phiếu không ghi', () => {
    renderRepair()
    expect(screen.queryByText(/vật tư/i)).toBeNull()
  })

  it('phiếu cũ có ghi vật tư thì vẫn hiện', () => {
    const { openReport } = renderRepair({ materials_note: '02 bóng LED', materials_used: '01 aptomat' })
    expect(screen.getByText(/Vật tư Quản lý dặn mang/)).toHaveTextContent('02 bóng LED')
    expect(screen.getByText(/Vật tư kỹ sư đã dùng/)).toHaveTextContent('01 aptomat')
    openReport()
    expect(screen.getAllByText(/Vật tư kỹ sư đã dùng/)).toHaveLength(2)
  })

  it('cửa sổ báo cáo: một trang, mỗi cột một thẻ gồm kết quả, bộ đèn và ảnh', () => {
    const { openReport } = renderRepair()
    openReport()
    expect(screen.getByRole('heading', { name: 'Báo cáo sửa chữa' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nghiệm Thu Kỹ Thuật|Ảnh Trước/ })).toBeNull()

    const fixed = within(screen.getByRole('article', { name: 'Cột PTA-01' }))
    expect(fixed.getByText('Đã khắc phục')).toBeInTheDocument()
    expect(fixed.getByText('Thay bộ đèn')).toBeInTheDocument()
    expect(fixed.getByText('Rạng Đông · 100W')).toBeInTheDocument()
    expect(fixed.getByText('Không bảo hành')).toBeInTheDocument()
    expect(fixed.getByText('Sau sửa')).toBeInTheDocument()
    expect(fixed.getByText('Tem nhãn')).toBeInTheDocument()

    const notFixed = within(screen.getByRole('article', { name: 'Cột PTA-02' }))
    expect(notFixed.getAllByText('Chưa sửa được')).toHaveLength(1)
    expect(notFixed.getByText(/Thiếu xe nâng/)).toBeInTheDocument()
    expect(notFixed.getByText('Chưa có ảnh của cột này.')).toBeInTheDocument()
  })

  it('sự cố IoT không gắn cột có thẻ riêng, ảnh của lần nộp trước để riêng ở cuối', () => {
    const { openReport } = renderRepair({
      faults: [
        { fault_id: 'FAULT-9', pole_id: null, origin_node_id: 'NODE-035', fault_type: 'node_offline', fault_status: 'verified' },
      ],
      fixture_changes: [],
      last_returned_at: '2026-12-18T00:00:00Z',
    })
    openReport()
    expect(screen.getByRole('article', { name: 'NODE-035' })).toHaveTextContent('Đã khắc phục')
    expect(screen.queryByText(/chưa khai báo bộ đèn/)).toBeNull()
    const previous = within(screen.getByRole('article', { name: 'Ảnh lần nộp trước' }))
    expect(previous.getByText('Sau sửa')).toBeInTheDocument()
    expect(previous.queryByText('Tem nhãn')).toBeNull()
  })
})
