import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { toast } from 'sonner'
import apiClient from '../../config/apiClient'
import { renderWithSagaStore } from '../utils/sagaStore'
import inspectionReportReducer from '../../feature/iot/inspectionReportSlice'
import inspectionReportSaga from '../../feature/iot/inspectionReportSaga'
import faultReducer from '../../feature/faults/faultSlice'
import faultSaga from '../../feature/faults/faultSaga'
import { IotDeviceFaults } from '../../pages/iot-bridge/components/IotDeviceFaults'
import { IncidentBanner } from '../../pages/admin-dashboard/components/IncidentBanner'
import { IotInspectionConclusion } from '../../components/IotInspectionConclusion'
import { getNotificationRoute } from '../../utils/notifications/notificationRoute'
import type { IotInspectionReportItem } from '../../types/iot/inspection-reports'
import type { NotificationItem } from '../../types/notifications/notifications'

vi.mock('../../config/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const http = vi.mocked(apiClient)

const report = (n: number, over: Partial<IotInspectionReportItem> = {}): IotInspectionReportItem => ({
  report_id: `R-${n}`,
  work_order_id: `WO-${n}`,
  fault_id: `FAULT-${n}`,
  revision: 1,
  commune_id: 'COM-1',
  diagnosis: 'iot_measurement_fault',
  diagnosis_note: `Đo tay bình thường ${n}`,
  status: 'reported',
  reported_at: `2026-12-18T08:0${n % 10}:00Z`,
  node_id: `NODE-${n}`,
  anomaly_code: 'current_when_off',
  ...over,
})

let reports: IotInspectionReportItem[]

beforeEach(() => {
  reports = [report(1), report(2, { status: 'completed', completion_note: 'Đã hiệu chuẩn' }), report(3, { status: 'superseded' })]
  http.get.mockImplementation(async (url: string, config) => {
    // Lỗi Quản lý báo nằm ở test HardwareFaultAdmin, ở đây để trống
    if (url === '/faults') return { data: { total: 0, items: [] } }
    if (url === '/iot/inspection-reports') {
      const { page = 1, page_size = 200 } = (config?.params ?? {}) as { page?: number; page_size?: number }
      return { data: { total: reports.length, items: reports.slice((page - 1) * page_size, page * page_size) } }
    }
    const found = reports.find((r) => url === `/iot/inspection-reports/${r.report_id}`)
    if (!found) throw { response: { status: 404, data: { error: { code: 'IOT_INSPECTION_REPORT_NOT_FOUND' } } } }
    return { data: found }
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderReports = (entry = '/admin/iot-bridge') =>
  renderWithSagaStore(
    <MemoryRouter initialEntries={[entry]}>
      <IotDeviceFaults communeName={() => 'Xã A'} onSelectFault={() => {}} />
    </MemoryRouter>,
    {
      reducers: { inspectionReports: inspectionReportReducer, faults: faultReducer },
      sagas: [inspectionReportSaga, faultSaga],
    }
  )

describe('Admin xử lý báo cáo "IoT đo sai"', () => {
  it('đếm báo cáo đang chờ, bắt buộc ghi kết quả, hoàn thành xong thì chuyển sang "Đã xử lý"', async () => {
    http.post.mockImplementation(async (_url: string, body: unknown) => {
      reports[0] = report(1, { status: 'completed', completion_note: (body as { note: string }).note })
      return { data: reports[0] }
    })
    renderReports()
    fireEvent.click(await screen.findByRole('button', { name: 'Lỗi thiết bị IoT, 1 đang chờ xử lý' }))
    expect(screen.getByRole('tab', { name: 'Đã xử lý (2)' })).toBeInTheDocument()
    expect(screen.getByText('Vẫn có điện khi đã tắt đèn')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Đo tay bình thường 1'))

    const done = await screen.findByRole('button', { name: 'Hoàn thành' })
    const note = screen.getByLabelText('Kết quả xử lý (*)')
    expect(done).toBeDisabled()
    fireEvent.change(note, { target: { value: '   ' } })
    expect(done).toBeDisabled()
    fireEvent.change(note, { target: { value: ' Đã thay INA226 ' } })
    fireEvent.click(done)

    expect(await screen.findByText(/Admin đã xử lý lúc/)).toBeInTheDocument()
    expect(screen.getByText('Đã thay INA226')).toBeInTheDocument()
    expect(http.post).toHaveBeenCalledWith('/iot/inspection-reports/R-1/complete', { note: 'Đã thay INA226' })
    expect(screen.queryByRole('button', { name: 'Hoàn thành' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Lỗi thiết bị IoT' })).toBeInTheDocument()
  })

  it('báo cáo cũ còn chờ nằm ngoài 200 báo cáo đầu vẫn được đếm', async () => {
    reports = [...Array.from({ length: 200 }, (_, i) => report(i + 10, { status: 'completed' })), report(1)]
    renderReports()
    expect(await screen.findByRole('button', { name: 'Lỗi thiết bị IoT, 1 đang chờ xử lý' })).toBeInTheDocument()
  })

  it('phiếu vừa bị trả lại: báo lỗi, tải lại và khoá nút hoàn thành', async () => {
    http.post.mockImplementation(async () => {
      reports = [report(1, { status: 'superseded' })]
      throw { response: { status: 409, data: { error: { code: 'IOT_INSPECTION_REPORT_NOT_ALLOWED' } } } }
    })
    renderReports('/admin/iot-bridge?inspection_report=R-1')
    fireEvent.change(await screen.findByLabelText('Kết quả xử lý (*)'), { target: { value: 'Đã thay' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn thành' }))
    expect(await screen.findByText(/kết luận trên không còn hiệu lực/)).toBeInTheDocument()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('đã bị trả lại hoặc hủy'))
    expect(screen.queryByRole('button', { name: 'Hoàn thành' })).toBeNull()
  })

  it('link email mở thẳng báo cáo; mã sai thì báo không tìm thấy', async () => {
    const { unmount } = renderReports('/admin/iot-bridge?inspection_report=R-2')
    expect(await screen.findByText('Đã hiệu chuẩn')).toBeInTheDocument()
    unmount()
    renderReports('/admin/iot-bridge?inspection_report=R-404')
    expect(await screen.findByText('Không tìm thấy báo cáo này.')).toBeInTheDocument()
  })

  it('thông báo của Admin mở đúng báo cáo của phiếu; Quản lý vẫn vào lịch làm việc', async () => {
    const n = { entity_type: 'work_order', entity_id: 'WO-2' } as NotificationItem
    expect(getNotificationRoute(n)).toBe('/work-schedule?work_order=WO-2')
    const route = getNotificationRoute(n, { admin: true })!
    renderReports(route)
    expect(await screen.findByText('Đo tay bình thường 2')).toBeInTheDocument()
    expect(screen.queryByText('Đo tay bình thường 1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Xem tất cả' }))
    expect(screen.getByText('Đo tay bình thường 1')).toBeInTheDocument()
  })

  it('đang ở trang IoT mà có báo cáo mới thì số đang chờ tự tăng; đang mở danh sách thì không tự tải', async () => {
    vi.useFakeTimers()
    try {
      renderReports()
      await act(() => vi.advanceTimersByTimeAsync(0))
      reports = [...reports, report(4)]
      await act(() => vi.advanceTimersByTimeAsync(45_000))
      const button = screen.getByRole('button', { name: 'Lỗi thiết bị IoT, 2 đang chờ xử lý' })
      fireEvent.click(button)
      await act(() => vi.advanceTimersByTimeAsync(0))
      http.get.mockClear()
      await act(() => vi.advanceTimersByTimeAsync(90_000))
      expect(http.get).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('lượt tải danh sách về trễ không làm báo cáo vừa hoàn thành hiện lại là đang chờ', async () => {
    const { store } = renderReports('/admin/iot-bridge?inspection_report=R-1')
    await screen.findByRole('button', { name: 'Lỗi thiết bị IoT, 1 đang chờ xử lý' })
    let sendStale: (value: unknown) => void = () => {}
    const stale = { data: { total: 1, items: [report(1)] } }
    http.get.mockImplementationOnce(() => new Promise((resolve) => (sendStale = resolve)))
    act(() => {
      store.dispatch({ type: 'inspectionReports/fetchInspectionReportsRequest' })
    })
    http.post.mockImplementation(async () => {
      reports[0] = report(1, { status: 'completed', completion_note: 'Đã thay' })
      return { data: reports[0] }
    })
    fireEvent.change(screen.getByLabelText('Kết quả xử lý (*)'), { target: { value: 'Đã thay' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn thành' }))
    expect(await screen.findByText(/Admin đã xử lý lúc/)).toBeInTheDocument()
    await act(async () => sendStale(stale))
    expect(screen.getByRole('button', { name: 'Lỗi thiết bị IoT' })).toBeInTheDocument()
  })

  it('"Cần chú ý" ở Tổng quan có link mở thẳng từng báo cáo; tải lỗi thì không nói là an toàn', () => {
    const { rerender } = render(<IncidentBanner jobs={[]} inspectionReports={[report(1)]} />, { wrapper: MemoryRouter })
    expect(screen.getByText('IoT đo sai: Vẫn có điện khi đã tắt đèn')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Xử lý' })).toHaveAttribute(
      'href',
      '/admin/iot-bridge?inspection_report=R-1'
    )
    rerender(<IncidentBanner jobs={[]} inspectionReportsError="Mất mạng" />)
    expect(screen.getByText('Chưa tải được báo cáo IoT đo sai')).toBeInTheDocument()
    expect(screen.queryByText('Không có mục nào cần xử lý')).toBeNull()
  })

  it('tải danh sách lỗi thì báo và tải lại được', async () => {
    const ok = http.get.getMockImplementation()!
    let fails = 2
    http.get.mockImplementation(async (url: string, config) => {
      if (url === '/iot/inspection-reports' && fails-- > 0) throw new Error('500')
      return ok(url, config)
    })
    renderReports()
    fireEvent.click(screen.getByRole('button', { name: 'Lỗi thiết bị IoT' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Chờ xử lý (1)' })).toBeInTheDocument())
  })
})

describe('Kết luận của kỹ sư trong phiếu kiểm tra', () => {
  it('hiện bản mới nhất còn hiệu lực của đúng sự cố, bỏ bản đã trả lại', () => {
    const rows = [
      report(1, { report_id: 'OLD', status: 'superseded', diagnosis_note: 'Kết luận cũ' }),
      report(1, {
        report_id: 'NEW',
        diagnosis: 'circuit_fault',
        diagnosis_note: 'Dây dẫn bị đứt',
        reported_at: '2026-12-18T09:00:00Z',
      }),
      report(2),
    ]
    render(<IotInspectionConclusion reports={rows} faultId="FAULT-1" />)
    expect(screen.getByText('Lỗi mạch điện thật')).toBeInTheDocument()
    expect(screen.getByText('Dây dẫn bị đứt')).toBeInTheDocument()
    expect(screen.queryByText('Kết luận cũ')).toBeNull()
    expect(screen.queryByText(/Đã báo Admin/)).toBeNull()

    cleanup()
    const { container } = render(<IotInspectionConclusion reports={[rows[0]]} faultId="FAULT-1" />)
    expect(container).toBeEmptyDOMElement()
  })
})
