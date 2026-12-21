import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { toast } from 'sonner'
import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import rootReducer, { type RootState } from '../../redux/rootReducer'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { closeCaseDetail, fetchWorkOrdersRequest } from '../../feature/work-schedule/workScheduleSlice'
import { WorkSchedulePage } from '../../pages/work-schedule/WorkSchedulePage'
import { workOrderPath } from '../../utils/assets/maintenanceWorkOrder'
import { getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'

// Dựng cả trang Lịch nên chậm khi chạy song song với toàn bộ test
vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 5_000 })

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../config/apiClient', () => ({ default: http, apiClient: http }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

let order: Record<string, unknown>

const openOrder = (patch: Record<string, unknown>, page = <WorkSchedulePage />) => {
  order = {
    work_order_id: 'WO-0009',
    case_id: 'WO-0009',
    task_kind: 'repair',
    title: 'Thay bóng 3 cột Tuyến A',
    wo_status: 'in_progress',
    assigned_to: 'USR-004',
    created_at: '2026-01-05T02:00:00Z',
    due_date: '2026-01-08',
    fault_ids: [],
    pole_ids: [],
    allowed_actions: ['edit'],
    ...patch,
  }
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
  const wrap = (child: React.ReactElement) => (
    <Provider store={store}>
      <MemoryRouter initialEntries={[workOrderPath('WO-0009')]}>{child}</MemoryRouter>
    </Provider>
  )
  const view = render(wrap(page))
  return Object.assign(store, { rerenderPage: (child: React.ReactElement) => view.rerender(wrap(child)) })
}

describe('Mở thẳng một phiếu trên Lịch làm việc (?work_order=)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    http.get.mockImplementation(async (url: string, config?: { params?: Record<string, string> }) => {
      if (url === '/work-orders/WO-0009') return { data: order }
      if (url === '/work-orders/assignees') {
        return { data: { total: 1, items: [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }] } }
      }
      if (url === '/work-orders') {
        // Như backend: lọc theo scheduled_date, phiếu chưa xếp ngày không thuộc tháng nào
        const { scheduled_from = '', scheduled_to = '' } = config?.params ?? {}
        const date = order.scheduled_date as string | null
        const items = date && date >= scheduled_from && date <= scheduled_to ? [order] : []
        return { data: { total: items.length, items } }
      }
      return { data: { total: 0, items: [] } }
    })
  })

  it('phiếu ở tháng cũ: nhảy đúng tháng rồi mở chi tiết', async () => {
    const store = openOrder({ scheduled_date: '2026-01-07' })
    await waitFor(() => expect(store.getState().workSchedule.selectedCaseCode).toBe('WO-0009'))
    expect(store.getState().workSchedule).toMatchObject({ currentMonth: 0, currentYear: 2026 })
    expect(await screen.findByText('Phiếu công tác đã quá hạn hoàn thành')).toBeInTheDocument()
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('phiếu chưa xếp ngày vẫn mở được, ô ngày thực hiện không bị khoá và mặc định là hôm nay', async () => {
    openOrder({ scheduled_date: null })
    fireEvent.click(await screen.findByRole('button', { name: 'Gia hạn / Đổi kỹ sư' }))
    expect(screen.getByText('Chưa xếp ngày')).toBeInTheDocument()
    expect(screen.queryByText('Ngày thực hiện (Đã khóa)')).not.toBeInTheDocument()

    http.patch.mockResolvedValue({ data: order })
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(http.patch).toHaveBeenCalled())
    const today = getLocalTodayYmd()
    expect(http.patch.mock.calls[0][1]).toMatchObject({ scheduled_date: today, due_date: today })
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('không tải được chi tiết phiếu thì báo lỗi, không đứng im', async () => {
    const original = http.get.getMockImplementation()!
    http.get.mockImplementation(async (url: string, config?: { params?: Record<string, string> }) => {
      if (url === '/work-orders/WO-0009') throw new Error('mất mạng')
      return original(url, config)
    })
    openOrder({ scheduled_date: '2026-01-07' })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Không mở được phiếu: /)))
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('lịch tải lại khi đang mở phiếu chưa xếp ngày thì phiếu không tự đóng', async () => {
    const store = openOrder({ scheduled_date: null })
    await waitFor(() => expect(store.getState().workSchedule.selectedCaseCode).toBe('WO-0009'))
    await waitFor(() => expect(store.getState().workSchedule.workOrderDetail?.work_order_id).toBe('WO-0009'))
    store.dispatch(fetchWorkOrdersRequest(undefined))
    await waitFor(() => expect(store.getState().workSchedule.isLoadingWorkOrders).toBe(false))
    expect(store.getState().workSchedule.selectedCaseCode).toBe('WO-0009')
    expect(store.getState().workSchedule.cases).toHaveLength(1)
  })

  it('phiếu chưa giao ai: chỉ đổi ngày thì không tự giao cho kỹ sư đầu danh sách, chọn kỹ sư thì mới giao', async () => {
    const store = openOrder({ scheduled_date: null, assigned_to: null, wo_status: 'open' })
    http.patch.mockResolvedValue({ data: order })
    http.put.mockResolvedValue({ data: order })
    // Máy chủ nhận thì popup tự đóng
    const save = async () => {
      fireEvent.click(await screen.findByText('Lưu thay đổi'))
      await waitFor(() => expect(screen.queryByText('Chỉnh Sửa Lịch Công Tác')).not.toBeInTheDocument())
    }
    const openForm = async () => fireEvent.click(await screen.findByRole('button', { name: 'Gia hạn / Đổi kỹ sư' }))
    await waitFor(() => expect(store.getState().workSchedule.assignees).toHaveLength(1))

    await openForm()
    expect(screen.getByLabelText('Kỹ sư hiện trường phụ trách')).toHaveValue('')
    await save()
    expect(http.patch).toHaveBeenCalledTimes(1)
    expect(http.put).not.toHaveBeenCalled()

    await openForm()
    fireEvent.change(screen.getByLabelText('Kỹ sư hiện trường phụ trách'), { target: { value: 'USR-004' } })
    await save()
    // Kỹ sư và ngày đi chung một request, không gửi ngày riêng lần nữa
    const today = getLocalTodayYmd()
    expect(http.put).toHaveBeenCalledWith('/work-orders/WO-0009/assignee', {
      assigned_to: 'USR-004',
      scheduled_date: today,
      due_date: today,
    })
    expect(http.patch).toHaveBeenCalledTimes(1)
  })

  const rejected = (code: string, details: Record<string, unknown> = {}) => ({
    response: { status: 409, data: { error: { code, details } } },
  })

  it('sửa lịch bị trùng khảo sát: popup giữ nguyên nội dung, sửa rồi lưu lại được', async () => {
    openOrder({ scheduled_date: null })
    fireEvent.click(await screen.findByRole('button', { name: 'Gia hạn / Đổi kỹ sư' }))
    fireEvent.change(screen.getByDisplayValue('Thay bóng 3 cột Tuyến A'), { target: { value: 'Tiêu đề mới' } })
    http.patch.mockRejectedValueOnce(rejected('SURVEY_ALREADY_SCHEDULED', { scheduled_date: '2099-01-10' }))
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('Lưu thay đổi').closest('button')).toBeEnabled())
    expect(screen.getByDisplayValue('Tiêu đề mới')).toBeInTheDocument()

    http.patch.mockResolvedValue({ data: order })
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(screen.queryByText('Chỉnh Sửa Lịch Công Tác')).not.toBeInTheDocument())
    expect(http.patch.mock.calls[1][1]).toMatchObject({ title: 'Tiêu đề mới' })
  })

  it('sửa lịch bị từ chối vì phiếu đã đổi trạng thái ở nơi khác: đóng popup sửa, hiện trạng thái mới', async () => {
    openOrder({ scheduled_date: '2026-01-07', wo_status: 'assigned' })
    fireEvent.click(await screen.findByRole('button', { name: 'Gia hạn / Đổi kỹ sư' }))
    http.patch.mockImplementation(async () => {
      order = { ...order, wo_status: 'done', updated_at: '2099-01-01T00:00:00Z' }
      throw rejected('INVALID_STATE_TRANSITION', { wo_status: 'done' })
    })
    fireEvent.click(screen.getByText('Lưu thay đổi'))
    await waitFor(() => expect(screen.queryByText('Chỉnh Sửa Lịch Công Tác')).not.toBeInTheDocument())
    expect(toast.error).toHaveBeenCalled()
  })

  it('duyệt xin hủy: máy chủ lỗi thì popup còn đó, duyệt lại thành công thì hủy phiếu', async () => {
    const store = openOrder({
      scheduled_date: '2026-01-07',
      wo_status: 'assigned',
      cancellation_request_status: 'pending',
      cancellation_request_note: 'Bận việc',
    })
    fireEvent.click(await screen.findByRole('button', { name: /Duyệt yêu cầu/ }))
    http.post.mockRejectedValueOnce(new Error('Network Error'))
    fireEvent.click(screen.getByText('Xác nhận hủy lịch'))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('Xác nhận hủy lịch').closest('button')).toBeEnabled())

    http.post.mockResolvedValue({ data: order })
    fireEvent.click(screen.getByText('Xác nhận hủy lịch'))
    await waitFor(() => expect(store.getState().workSchedule.selectedCaseCode).toBeNull())
    expect(http.post.mock.calls[1][0]).toBe('/work-orders/WO-0009/cancel')
    expect(screen.queryByText('Xác nhận hủy lịch')).not.toBeInTheDocument()
  })

  it('hủy lịch: máy chủ lỗi thì popup giữ lý do, gửi lại thành công thì đóng', async () => {
    const store = openOrder({ scheduled_date: '2026-01-07', wo_status: 'assigned' })
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy lịch' }))
    const title = 'Hủy Lịch Công Tác'
    const form = screen.getByText(title).closest('.max-w-md')!.querySelector('form')!
    fireEvent.change(form.querySelector('textarea')!, { target: { value: 'Mưa bão' } })
    const submit = form.querySelector('button[type="submit"]')!
    http.post.mockRejectedValueOnce(new Error('Network Error'))
    fireEvent.click(submit)
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await waitFor(() => expect(submit).toBeEnabled())
    expect(screen.getByDisplayValue('Mưa bão')).toBeInTheDocument()

    http.post.mockResolvedValue({ data: order })
    fireEvent.click(submit)
    await waitFor(() => expect(store.getState().workSchedule.selectedCaseCode).toBeNull())
    expect(http.post.mock.calls[1][1]).toEqual({ note: 'Mưa bão' })
    expect(screen.queryByText(title)).not.toBeInTheDocument()
  })

  it('từ chối xin hủy: máy chủ lỗi thì popup giữ lý do, gửi lại thành công thì đóng', async () => {
    openOrder({
      scheduled_date: '2026-01-07',
      wo_status: 'assigned',
      cancellation_request_status: 'pending',
      cancellation_request_note: 'Bận việc',
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Không duyệt (Từ chối)' }))
    const text = Array.from(document.querySelectorAll('textarea')).pop()!
    fireEvent.change(text, { target: { value: 'Không có người thay' } })
    const submit = text.closest('form')!.querySelector('button[type="submit"]')!
    http.post.mockRejectedValueOnce(new Error('Network Error'))
    fireEvent.click(submit)
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await waitFor(() => expect(submit).toBeEnabled())
    expect(text).toHaveValue('Không có người thay')

    http.post.mockResolvedValue({ data: order })
    fireEvent.click(submit)
    await waitFor(() => expect(text).not.toBeInTheDocument())
    expect(http.post).toHaveBeenCalledTimes(2)
  })

  it('duyệt xin hủy rồi điều phối lại bị trùng lịch: popup giữ ngày đã chọn, đổi ngày khác thì xong', async () => {
    openOrder({
      scheduled_date: '2026-01-07',
      wo_status: 'assigned',
      cancellation_request_status: 'pending',
      cancellation_request_note: 'Bận việc',
    })
    fireEvent.click(await screen.findByRole('button', { name: /Duyệt yêu cầu/ }))
    fireEvent.click(screen.getByText(/Phân công lại/))
    fireEvent.change(screen.getByLabelText('Chỉ định Kỹ sư hiện trường tiếp quản'), {
      target: { value: '__current__' },
    })
    expect(screen.getByText('Xác nhận điều phối lại').closest('button')).toBeDisabled()
    fireEvent.change(screen.getByDisplayValue('2026-01-07'), { target: { value: '2099-01-10' } })
    http.put.mockRejectedValueOnce(rejected('SURVEY_ALREADY_SCHEDULED', { scheduled_date: '2099-01-10' }))
    fireEvent.click(screen.getByText('Xác nhận điều phối lại'))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('Xác nhận điều phối lại').closest('button')).toBeEnabled())

    http.put.mockResolvedValue({ data: order })
    fireEvent.change(screen.getByDisplayValue('2099-01-10'), { target: { value: '2099-01-11' } })
    fireEvent.click(screen.getByText('Xác nhận điều phối lại'))
    await waitFor(() => expect(screen.queryByText('Xác nhận điều phối lại')).not.toBeInTheDocument())
    expect(http.put.mock.calls[1][1]).toMatchObject({ assigned_to: 'USR-004', scheduled_date: '2099-01-11' })
  })

  it('popup nhúng đóng thì chỉ báo trang chứa một lần, dù trang chứa vẽ lại', async () => {
    const onClose = vi.fn()
    const embedded = () => <WorkSchedulePage embeddedOrder={{ workOrderId: 'WO-0009', onClose }} />
    const store = openOrder({ scheduled_date: '2026-01-07' }, embedded())
    await waitFor(() => expect(store.getState().workSchedule.selectedCaseCode).toBe('WO-0009'))
    await screen.findByText('Phiếu công tác đã quá hạn hoàn thành')
    act(() => void store.dispatch(closeCaseDetail()))
    store.rerenderPage(embedded())
    store.rerenderPage(embedded())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('phiếu chưa xếp ngày đã huỷ thì báo không tìm thấy', async () => {
    const store = openOrder({ scheduled_date: null, wo_status: 'cancelled' })
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Không tìm thấy lệnh công tác này trên lịch.'))
    expect(store.getState().workSchedule.selectedCaseCode).toBeNull()
  })
})
