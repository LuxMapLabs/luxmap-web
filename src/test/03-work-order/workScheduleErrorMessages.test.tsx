import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configureStore, type Action } from '@reduxjs/toolkit'
import { runSaga, type Saga } from 'redux-saga'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))
vi.mock('../../hooks/assets/usePoleCode', () => ({
  usePoleCode: () => (id?: string | null) => (id === 'POLE-0002' ? 'PT-02' : id ?? ''),
}))

import { toast } from 'sonner'
import rootReducer from '../../redux/rootReducer'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import {
  extractApiErrorMessage,
  handleApproveCancellationReassign,
  handleCreateWorkOrder,
  handlePatchWorkOrder,
} from '../../feature/work-schedule/workScheduleSaga'
import {
  approveCancellationReassignFailure,
  approveCancellationReassignRequest,
  createWorkOrderFailure,
  createWorkOrderRequest,
  fetchWorkOrderDetailRequest,
  fetchWorkOrderDetailSuccess,
  fetchWorkOrdersRequest,
  patchWorkOrderRequest,
  type ScheduleCase,
  type SchedulePhase,
} from '../../feature/work-schedule/workScheduleSlice'
import { CaseDetailModal } from '../../pages/work-schedule/components/CaseDetailModal'
import { FieldReportDetailModal } from '../../pages/work-schedule/components/FieldReportDetailModal'
import type { WorkOrderDetail } from '../../types/workorders/orders'

const apiError = (code: string, details: Record<string, unknown> = {}) => ({
  message: 'Request failed with status code 409',
  response: { status: 409, data: { error: { code, message: code, details } } },
})

const surveyTaken = apiError('SURVEY_ALREADY_SCHEDULED', {
  segment_id: 'SEG-0001',
  work_order_id: 'WO-0123',
  scheduled_date: '2026-12-25',
})
const SURVEY_TAKEN_TEXT =
  'Tuyến "Đường số 1" đã có phiếu khảo sát WO-0123 vào ngày 25/12/2026. Hãy chọn ngày khác hoặc mở phiếu đó.'

const run = async <A extends Action>(saga: Saga<[A]>, action: A) => {
  const dispatched: Action[] = []
  await runSaga(
    {
      dispatch: (a: Action) => dispatched.push(a),
      getState: () => ({ workSchedule: { segmentNames: { 'SEG-0001': 'Đường số 1' } } }),
    },
    saga,
    action
  ).toPromise()
  return dispatched
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.mocked(toast.error).mockReset()
})

describe('Khảo sát trùng tuyến, trùng ngày', () => {
  it('tạo lịch: nêu tên tuyến, mã phiếu và ngày đang bị giữ', async () => {
    vi.spyOn(workScheduleAPI, 'createWorkOrder').mockRejectedValue(surveyTaken)
    const out = await run(
      handleCreateWorkOrder,
      createWorkOrderRequest({ request: { task_kind: 'survey', title: 'Khảo sát', segment_ids: ['SEG-0001'] } })
    )
    expect(toast.error).toHaveBeenCalledWith(SURVEY_TAKEN_TEXT)
    expect(out).toContainEqual(createWorkOrderFailure(SURVEY_TAKEN_TEXT))
  })

  it('dời ngày: cùng thông báo', async () => {
    vi.spyOn(workScheduleAPI, 'patchWorkOrder').mockRejectedValue(surveyTaken)
    await run(
      handlePatchWorkOrder,
      patchWorkOrderRequest({ workOrderId: 'WO-0049', payload: { scheduled_date: '2026-12-25' } })
    )
    expect(toast.error).toHaveBeenCalledWith(SURVEY_TAKEN_TEXT)
  })

  it('phiếu ở xã không xem được, chưa có tên tuyến: không hiện mã trống', () => {
    const err = apiError('SURVEY_ALREADY_SCHEDULED', {
      segment_id: 'SEG-0001',
      work_order_id: null,
      scheduled_date: '2026-12-25',
    })
    expect(extractApiErrorMessage(err, 'lỗi chung')).toBe(
      'Tuyến được chọn đã có phiếu khảo sát khác vào ngày 25/12/2026. Hãy chọn ngày khác.'
    )
  })
})

describe('Duyệt yêu cầu hủy và điều phối lại bị lỗi', () => {
  const request = approveCancellationReassignRequest({
    workOrderId: 'WO-0049',
    newAssigneeId: 'USR-005',
    scheduledDate: '2026-12-25',
    dueDate: '2026-12-25',
  })

  it('hiện lý do tiếng Việt thay cho thông báo kỹ thuật, không tải lại khi phiếu chưa đổi', async () => {
    vi.spyOn(workScheduleAPI, 'approveCancellationReassign').mockRejectedValue(apiError('ASSIGNEE_NOT_ELIGIBLE'))
    const out = await run(handleApproveCancellationReassign, request)
    const message = 'Kỹ sư được chọn không phụ trách xã / tuyến này. Hãy chọn kỹ sư khác.'
    expect(toast.error).toHaveBeenCalledWith(message)
    expect(out).toEqual([approveCancellationReassignFailure(message)])
  })

  it('phiếu đã đổi trạng thái: báo trạng thái thật và tải lại phiếu', async () => {
    vi.spyOn(workScheduleAPI, 'approveCancellationReassign').mockRejectedValue(
      apiError('INVALID_STATE_TRANSITION', { wo_status: 'cancelled' })
    )
    const out = await run(handleApproveCancellationReassign, request)
    expect(vi.mocked(toast.error).mock.calls[0][0]).toContain('"Đã hủy"')
    expect(out.map((a) => a.type)).toContain(fetchWorkOrdersRequest.type)
    expect(out).toContainEqual(fetchWorkOrderDetailRequest('WO-0049'))
  })

  it('mất mạng: báo lỗi chung bằng tiếng Việt', async () => {
    vi.spyOn(workScheduleAPI, 'approveCancellationReassign').mockRejectedValue(new Error('Network Error'))
    await run(handleApproveCancellationReassign, request)
    expect(toast.error).toHaveBeenCalledWith('Không thể điều phối lại lịch công tác trên máy chủ')
  })
})

describe('Phiếu GPS báo cáo thiếu cột', () => {
  const phase: SchedulePhase = {
    phaseType: 'pole_gps_update',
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

  const renderWithReport = (ui: React.ReactElement) => {
    const store = configureStore({
      reducer: rootReducer,
      middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
    })
    store.dispatch(
      fetchWorkOrderDetailSuccess({
        work_order_id: 'WO-0082',
        case_id: 'WO-0082',
        task_kind: 'pole_gps_update',
        wo_status: 'done',
        pole_ids: ['POLE-0001', 'POLE-0002'],
        pole_locations: [{ pole_id: 'POLE-0001', lat: 10.975, lng: 106.498, observed_lamp_state: 'on' }],
      } as WorkOrderDetail)
    )
    render(
      <Provider store={store}>
        <MemoryRouter>{ui}</MemoryRouter>
      </Provider>
    )
  }

  it('chi tiết phiếu hiện mã cột, không hiện mã nội bộ', () => {
    renderWithReport(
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
    )
    expect(screen.getByText(/Kỹ sư chưa báo cáo cột/)).toHaveTextContent('Kỹ sư chưa báo cáo cột PT-02.')
  })

  it('báo cáo hiện trường hiện mã cột, không hiện mã nội bộ', () => {
    renderWithReport(
      <FieldReportDetailModal isOpen caseItem={caseItem} phase={phase} onClose={vi.fn()} surveyConflicts={[]} />
    )
    expect(screen.getByText(/chưa được kỹ sư báo cáo/)).toHaveTextContent('chưa được kỹ sư báo cáo (PT-02).')
  })
})
