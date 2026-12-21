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
import { checkScheduleModificationAllowed, getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'
import type { EvidenceItem, WorkOrderDetail } from '../../types/workorders/orders'

vi.mock('../../hooks/assets/usePoleCode', () => ({ usePoleCode: () => (id?: string | null) => id ?? '' }))

const iotFault = {
  fault_id: 'FAULT-77483', pole_id: null, origin_node_id: 'NODE-040', fault_type: 'current_anomaly',
  fault_status: 'resolved', inspection_outcome: 'fault_present', location: { lat: 10.856951, lng: 106.837212 },
}
const iotReport = {
  report_id: 'R-1', fault_id: 'FAULT-77483', diagnosis: 'iot_measurement_fault', diagnosis_note: 'cảm biến báo sai số',
  status: 'completed', reported_at: '2026-12-19T08:54:32Z', completed_at: '2026-12-19T08:57:00Z', completion_note: 'đã thay',
}

const renderCase = (
  phasePatch: Partial<SchedulePhase>,
  detailPatch: Record<string, unknown> = {},
  evidence: EvidenceItem[] = []
) => {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
  })
  const phase: SchedulePhase = {
    phaseType: 'inspection',
    name: '2. Kiểm tra',
    date: '2026-12-19',
    assigneeId: 'USR-005',
    assigneeName: 'Kỹ sư A',
    status: 'ended',
    rawStatus: 'verified',
    workOrderId: 'WO-0091',
    report: { submittedAt: '2026-12-19', summary: 'đã hoàn thành lệnh' },
    ...phasePatch,
  }
  const caseItem: ScheduleCase = {
    code: 'WO-0091', title: 'Kiểm tra', segment: '-', currentPhaseIndex: 0, isTerminated: false, phases: [phase],
  }
  const detail = {
    work_order_id: 'WO-0091', case_id: 'WO-0091', task_kind: phase.phaseType, wo_status: phase.rawStatus,
    report_note: 'đã hoàn thành lệnh', completed_at: '2026-12-19T08:54:32Z', faults: [iotFault],
    inspection_reports: [iotReport], ...detailPatch,
  } as unknown as WorkOrderDetail
  store.dispatch(fetchWorkOrderDetailSuccess(detail))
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
  const loaded = { workOrderId: 'WO-0091', poles: [], polePhotos: [], evidence, assets: [], assetsFailed: false }
  act(() => {
    store.dispatch(fetchCasePreviewSuccess({ ...loaded, conflictFaults: [] }))
  })
  return {
    openReport: () => {
      fireEvent.click(screen.getByRole('button', { name: /Xem Báo Cáo Hiện Trường/ }))
      act(() => {
        store.dispatch(fetchWorkOrderDetailSuccess(detail))
        store.dispatch(fetchFieldReportDataSuccess(loaded))
      })
    },
  }
}

describe('Báo cáo kiểm tra', () => {
  it('chi tiết sự vụ: mỗi sự cố một dòng kết quả, chi tiết để trong cửa sổ báo cáo', () => {
    renderCase({})
    const list = within(screen.getByRole('list', { name: 'Kết quả kiểm tra' }))
    expect(list.getByRole('listitem')).toHaveTextContent('NODE-040')
    expect(list.getByRole('listitem')).toHaveTextContent('Xác nhận có sự cố')
    expect(screen.queryByText(/GPS:/)).toBeNull()
    expect(screen.queryByText(/Admin đã xử lý/)).toBeNull()
  })

  it('cửa sổ báo cáo: một trang, còn kết luận kỹ sư và phần Admin xử lý, bỏ tab, ô đếm và chân trang', () => {
    const { openReport } = renderCase({})
    openReport()
    expect(screen.getByRole('heading', { name: 'Báo cáo kiểm tra' })).toBeInTheDocument()
    const card = within(screen.getByRole('article', { name: 'NODE-040' }))
    expect(card.getByText('Xác nhận có sự cố')).toBeInTheDocument()
    expect(card.getByText('IoT đo sai')).toBeInTheDocument()
    expect(card.getByText('Admin đã xử lý')).toBeInTheDocument()
    expect(card.getByText(/10\.856951, 106\.837212/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Kết Quả Kiểm Tra|Ảnh Hiện Trường|Đóng Báo Cáo/ })).toBeNull()
    expect(screen.queryByText(/Tổng hợp Kết luận|Bằng chứng gốc/)).toBeNull()
  })

  it('sự cố cột: ảnh nằm trong thẻ của cột, không nhắc khai báo bộ đèn', () => {
    const { openReport } = renderCase(
      {},
      { faults: [{ fault_id: 'F-1', pole_id: 'PTA-01', fault_type: 'lamp_out', inspection_outcome: 'fault_absent' }], inspection_reports: [] },
      [{ evidence_id: 'EV-1', pole_id: 'PTA-01', kind: 'observation', captured_at: '2026-12-19T08:00:00Z' } as EvidenceItem]
    )
    openReport()
    const card = within(screen.getByRole('article', { name: 'Cột PTA-01' }))
    expect(card.getByText('Không có sự cố (Bình thường)')).toBeInTheDocument()
    expect(card.getByText('Hiện trường')).toBeInTheDocument()
    expect(screen.queryByText(/khai báo bộ đèn/)).toBeNull()
  })

  it('phiếu giao theo tuyến, không kèm sự cố: vẫn hiện tình trạng cột của tuyến', () => {
    const { openReport } = renderCase({}, { faults: [], inspection_reports: [] })
    openReport()
    expect(screen.getByText(/Chưa có dữ liệu cột đèn cho lệnh này/)).toBeInTheDocument()
    expect(screen.queryByText(/chưa có cột hoặc ảnh nào/)).toBeNull()
  })
})

describe('Nút Chỉnh sửa / Hủy lịch theo trạng thái phiếu', () => {
  const today = getLocalTodayYmd()
  const kinds = ['survey', 'inspection', 'repair', 'maintenance', 'pole_gps_update'] as const
  const open = { status: 'pending', report: undefined } as Partial<SchedulePhase>
  const empty = { report_note: null, completed_at: null, inspection_reports: [] }
  const buttons = () => screen.queryAllByRole('button', { name: /^(Chỉnh sửa lịch|Hủy lịch|Gia hạn \/ Đổi kỹ sư)$/ }).map((b) => b.textContent)

  it.each(kinds)('%s đang thực hiện: ẩn cả hai nút và nêu lý do', (phaseType) => {
    renderCase({ ...open, phaseType, date: today, rawStatus: 'in_progress' }, empty)
    expect(buttons()).toEqual([])
    expect(screen.getByText(/Kỹ sư đang thực hiện phiếu này/)).toBeInTheDocument()
    expect(screen.queryByText(/Đủ điều kiện chỉnh sửa/)).toBeNull()
  })

  it.each(kinds)('%s đã giao, kỹ sư chưa bắt đầu: còn cả hai nút', (phaseType) => {
    renderCase({ ...open, phaseType, date: today, rawStatus: 'assigned' }, empty)
    expect(buttons()).toEqual(['Chỉnh sửa lịch', 'Hủy lịch'])
  })

  it('kỹ sư vừa bắt đầu, danh sách còn cũ: theo chi tiết phiếu mới nhất', () => {
    renderCase({ ...open, date: today, rawStatus: 'assigned' }, { ...empty, wo_status: 'in_progress' })
    expect(buttons()).toEqual([])
  })

  it('đang thực hiện nhưng đã quá hạn: vẫn gia hạn, đổi kỹ sư hoặc hủy được', () => {
    renderCase({ ...open, date: '2020-01-01', rawStatus: 'in_progress' }, empty)
    expect(buttons()).toEqual(['Hủy lịch', 'Gia hạn / Đổi kỹ sư'])
    expect(checkScheduleModificationAllowed('2020-01-01', 'pending', false, 'in_progress', true).canModify).toBe(true)
  })

  it('đang thực hiện trong thời gian gia hạn: vẫn thấy hạn mới', () => {
    renderCase({ ...open, date: '2020-01-01', dueDate: '2099-12-31', rawStatus: 'in_progress' }, empty)
    expect(buttons()).toEqual([])
    expect(screen.getByText('31/12/2099')).toBeInTheDocument()
  })
})
