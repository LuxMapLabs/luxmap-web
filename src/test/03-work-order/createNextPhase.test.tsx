import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import rootReducer, { type RootState } from '../../redux/rootReducer'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { WorkSchedulePage } from '../../pages/work-schedule/WorkSchedulePage'
import { CreateNextPhaseModal } from '../../pages/work-schedule/components/CreateNextPhaseModal'
import { workOrderPath } from '../../utils/assets/maintenanceWorkOrder'
import { getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'
import type { WorkOrderFaultDetail } from '../../types/workorders/orders'

// Dựng cả trang Lịch nên chậm khi chạy song song với toàn bộ test
vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 5_000 })

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../config/apiClient', () => ({ default: http, apiClient: http }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

// Lỗi mạch IoT: không gắn cột nào
const fault = {
  fault_id: 'FAULT-1',
  feeder_id: 'FDR-1',
  origin_node_id: 'NODE-1',
  iot_anomaly_code: 'voltage_loss',
  inspection_outcome: 'fault_present',
} as unknown as WorkOrderFaultDetail

const ENGINEERS = [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }]
const SUBMIT = { name: '✓ Mở giai đoạn tiếp theo' }
const noteBox = () => screen.getByPlaceholderText('Ghi chú kỹ thuật hoặc lưu ý an toàn...')

describe('Form phiếu nối tiếp', () => {
  const ui = (assignees: typeof ENGINEERS, onSubmit = vi.fn()) => (
    <CreateNextPhaseModal
      isOpen
      caseCode="WO-1"
      faults={[fault]}
      defaultPoleIds={[]}
      targetNextPhaseType="repair"
      assignees={assignees}
      onRetryAssignees={vi.fn()}
      onClose={vi.fn()}
      onSubmit={onSubmit}
    />
  )

  it('chưa có kỹ sư thì khóa nút; trang vẽ lại không xóa ghi chú đang gõ', () => {
    const store = configureStore({ reducer: rootReducer })
    const onSubmit = vi.fn()
    const wrap = (child: React.ReactElement) => <Provider store={store}>{child}</Provider>
    const { rerender } = render(wrap(ui([], onSubmit)))
    fireEvent.change(noteBox(), { target: { value: 'Mang thang cao' } })
    expect(screen.getByRole('button', SUBMIT)).toBeDisabled()
    fireEvent.submit(document.querySelector('form')!)
    expect(onSubmit).not.toHaveBeenCalled()

    // Danh sách kỹ sư về sau khi đã mở form
    rerender(wrap(ui(ENGINEERS, onSubmit)))
    expect(noteBox()).toHaveValue('Mang thang cao')
    fireEvent.click(screen.getByRole('button', SUBMIT))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: 'USR-004', notes: 'Mang thang cao' }))
  })
})

describe('Duyệt phiếu kiểm tra rồi tạo lịch sửa chữa', () => {
  const verified = {
    work_order_id: 'WO-0009',
    case_id: 'WO-0009',
    task_kind: 'inspection',
    title: 'Kiểm tra mạch',
    wo_status: 'verified',
    assigned_to: 'USR-004',
    scheduled_date: getLocalTodayYmd(),
    fault_ids: ['FAULT-1'],
    faults: [fault],
    pole_ids: [],
    allowed_actions: ['follow_up'],
  }
  let order: Record<string, unknown>

  beforeEach(() => {
    vi.clearAllMocks()
    order = verified
    http.get.mockImplementation(async (url: string) => {
      if (url === '/work-orders/WO-0009') return { data: order }
      if (url === '/work-orders/assignees') return { data: { total: 1, items: ENGINEERS } }
      if (url === '/work-orders') return { data: { total: 1, items: [order] } }
      return { data: { total: 0, items: [] } }
    })
  })

  const openOrder = () => {
    const saga = createSagaMiddleware()
    const base = rootReducer(undefined, { type: '@@init' })
    const store = configureStore({
      reducer: rootReducer,
      preloadedState: {
        ...base,
        auth: {
          ...base.auth,
          user: { user_id: 'USR-001', full_name: 'Quản lý A', role: 'manager', commune_ids: ['COM-001'] },
        },
      } as unknown as RootState,
      middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }).concat(saga),
    })
    saga.run(workScheduleSaga)
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={[workOrderPath('WO-0009')]}>
          <WorkSchedulePage />
        </MemoryRouter>
      </Provider>
    )
  }

  it('duyệt bị lỗi thì không báo đã nghiệm thu, bấm duyệt lại được', async () => {
    const APPROVE = { name: 'Duyệt báo cáo kiểm tra' }
    order = { ...verified, wo_status: 'done', completed_at: new Date().toISOString(), allowed_actions: ['verify', 'return'] }
    openOrder()

    http.post.mockRejectedValueOnce(new Error('500'))
    fireEvent.click(await screen.findByRole('button', APPROVE))
    expect(screen.getByRole('button', { name: 'Đang duyệt...' })).toBeDisabled()
    expect(screen.queryByText(/Đã nghiệm thu kiểm tra/)).toBeNull()
    expect(await screen.findByRole('button', APPROVE)).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Yêu cầu làm lại' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Tạo lịch sửa chữa' })).toBeNull()

    http.post.mockImplementationOnce(async () => {
      order = verified
      return { data: verified }
    })
    fireEvent.click(screen.getByRole('button', APPROVE))
    expect(await screen.findByText(/Đã nghiệm thu kiểm tra/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tạo lịch sửa chữa' })).toBeEnabled()
    expect(screen.queryByRole('button', APPROVE)).toBeNull()
  })

  // FAULT-2: kỹ sư xác nhận có lỗi nhưng do thiết bị IoT đo sai, Admin xử lý
  const measured = { ...fault, fault_id: 'FAULT-2', origin_node_id: 'NODE-2' }
  const inspection_reports = [
    { fault_id: 'FAULT-1', diagnosis: 'circuit_fault', status: 'reported', reported_at: '2026-12-19T08:00:00Z' },
    { fault_id: 'FAULT-2', diagnosis: 'iot_measurement_fault', status: 'reported', reported_at: '2026-12-19T08:00:00Z' },
  ]

  it('chỉ có lỗi IoT đo sai: không cho tạo lịch sửa chữa, ghi rõ Admin xử lý', async () => {
    order = { ...verified, fault_ids: ['FAULT-2'], faults: [measured], inspection_reports }
    openOrder()
    const button = await screen.findByRole('button', { name: 'Không có sự cố cần sửa chữa' })
    expect(button).toBeDisabled()
    expect(button.title).toContain('IoT đo sai: Admin xử lý')
  })

  it('vừa có lỗi mạch vừa có IoT đo sai: form sửa chữa chỉ gồm thiết bị lỗi mạch', async () => {
    order = { ...verified, fault_ids: ['FAULT-1', 'FAULT-2'], faults: [fault, measured], inspection_reports }
    openOrder()
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo lịch sửa chữa' }))
    const form = noteBox().closest('form')
    expect(form).toHaveTextContent('NODE-1')
    expect(form).not.toHaveTextContent('NODE-2')
  })

  it('máy chủ từ chối thì giữ form và ghi chú, gửi lại được thì mới đóng', async () => {
    openOrder()
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo lịch sửa chữa' }))
    fireEvent.change(noteBox(), { target: { value: 'Cắt điện trước khi làm' } })

    http.post.mockRejectedValueOnce(new Error('500'))
    fireEvent.click(screen.getByRole('button', SUBMIT))
    expect(screen.getByRole('button', { name: 'Đang tạo lịch...' })).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('button', SUBMIT)).toBeEnabled())
    expect(noteBox()).toHaveValue('Cắt điện trước khi làm')

    http.post.mockResolvedValueOnce({ data: { ...order, work_order_id: 'WO-0010', task_kind: 'repair' } })
    fireEvent.click(screen.getByRole('button', SUBMIT))
    await waitFor(() => expect(screen.queryByRole('button', SUBMIT)).toBeNull())
    await waitFor(() => expect(screen.queryByPlaceholderText('Ghi chú kỹ thuật hoặc lưu ý an toàn...')).toBeNull())
    expect(http.post).toHaveBeenLastCalledWith(
      '/work-orders/WO-0009/follow-up',
      expect.objectContaining({ task_kind: 'repair', assigned_to: 'USR-004', note: 'Cắt điện trước khi làm' })
    )
  })
})
