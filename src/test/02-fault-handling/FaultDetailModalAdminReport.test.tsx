import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithSagaStore } from '../utils/sagaStore'
import faultReducer from '../../feature/faults/faultSlice'
import faultSaga from '../../feature/faults/faultSaga'
import { fetchDashboardDataRequest } from '../../feature/dashboard/dashboardSlice'
import faultAPI from '../../feature/faults/faultAPI'
import { FaultDetailModal } from '../../pages/dashboard/components/FaultDetailModal'
import { getFaultProgressInfo } from '../../pages/dashboard/components/FaultsTableCard'
import type { FaultItem } from '../../types/faults/faults'

vi.mock('../../feature/faults/faultAPI', () => {
  const mocked = { reportToAdmin: vi.fn(), completeAdminReport: vi.fn(), patchFault: vi.fn() }
  return { default: mocked, faultAPI: mocked }
})

const api = vi.mocked(faultAPI)

const baseFault: FaultItem = {
  fault_id: 'FAULT-0034',
  location: {},
  allowed_actions: [],
  needs_inspection: false,
  source_channel: 'iot',
  fault_status: 'detected',
  origin_node_id: 'NODE-01',
  feeder_id: 'FDR-01',
}

const hardwareFault: FaultItem = {
  ...baseFault,
  fault_type: 'iot_hardware_fault',
  iot_anomaly_code: 'ina226_read_failed',
}

const offlineFault: FaultItem = {
  ...baseFault,
  fault_type: 'node_offline',
  iot_anomaly_code: 'telemetry_stale',
  admin_report: { status: 'not_reported' },
}

/** Lỗi điện mà kỹ sư kiểm tra kết luận IoT đo sai */
const measurementFault = (status: string): FaultItem => ({
  ...baseFault,
  fault_type: 'current_anomaly',
  iot_anomaly_code: 'current_drop',
  inspection_reports: [
    { work_order_id: 'WO-1', diagnosis: 'iot_measurement_fault', status, reported_at: '2026-12-18T10:00:00Z' },
  ],
})

const renderAdminModal = (fault: FaultItem) =>
  renderWithSagaStore(
    <FaultDetailModal fault={fault} onClose={() => {}} segmentNameMap={{}} readOnly canCompleteReport />,
    { role: 'admin', reducers: { faults: faultReducer }, sagas: [faultSaga] }
  )

const renderModal = (fault: FaultItem) =>
  renderWithSagaStore(
    <FaultDetailModal
      fault={fault}
      onClose={() => {}}
      segmentNameMap={{}}
      onNavigateToCreateSchedule={() => {}}
    />,
    { role: 'manager', reducers: { faults: faultReducer }, sagas: [faultSaga] }
  )

describe('FaultDetailModal — Liên hệ Admin cho lỗi phần cứng IoT', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('lỗi phần cứng đang mở: hiện "Liên hệ Admin", ẩn nút tạo lịch', () => {
    renderModal(hardwareFault)
    expect(screen.getByRole('button', { name: /Liên hệ Admin/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Tạo lịch/ })).toBeNull()
  })

  it('lỗi điện đã kiểm tra: hiện kết luận gần nhất còn hiệu lực, bỏ bản của phiếu đã trả lại', () => {
    const reports = [
      { work_order_id: 'WO-1', diagnosis: 'circuit_fault', status: 'superseded', reported_at: '2026-12-18T09:00:00Z' },
      { work_order_id: 'WO-1', diagnosis: 'iot_measurement_fault', status: 'reported', reported_at: '2026-12-18T10:00:00Z' },
    ]
    renderModal({ ...baseFault, iot_anomaly_code: 'current_drop', inspection_reports: reports })
    expect(screen.getByText('IoT đo sai')).toBeTruthy()
    expect(screen.getByText('Đã báo Admin, đang chờ kiểm tra thiết bị.')).toBeTruthy()
    expect(screen.queryByText('Lỗi mạch điện thật')).toBeNull()
  })

  it('lỗi điện: giữ nút tạo lịch như cũ, không có "Liên hệ Admin"', () => {
    renderModal({ ...baseFault, fault_type: 'voltage_anomaly', iot_anomaly_code: 'voltage_low' })
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Tạo lịch kiểm tra ngay/ })).toBeTruthy()
  })

  it('lỗi phần cứng đã tự phục hồi: vẫn hiện "Liên hệ Admin"', () => {
    renderModal({ ...hardwareFault, recovered_at: '2026-12-12T10:00:00Z' })
    expect(screen.getByRole('button', { name: /Liên hệ Admin/ })).toBeTruthy()
  })

  it('lỗi phần cứng đã đóng: không hiện "Liên hệ Admin"', () => {
    renderModal({ ...hardwareFault, fault_status: 'resolved' })
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
  })

  it('gửi kèm ghi chú, xong hiện "Đã báo Admin"', async () => {
    api.reportToAdmin.mockResolvedValue({
      fault_id: 'FAULT-0034',
      reported_to_admin_at: '2026-12-12T12:00:00Z',
      notification_count: 2,
      email_status: 'queued',
    })
    renderModal(hardwareFault)

    fireEvent.click(screen.getByRole('button', { name: /Liên hệ Admin/ }))
    fireEvent.change(screen.getByPlaceholderText(/Node vẫn online/), {
      target: { value: '  Không đọc được INA226  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Gửi cho Admin/ }))

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Đã báo Admin, chờ xử lý')
    )
    expect(api.reportToAdmin).toHaveBeenCalledWith('FAULT-0034', { note: 'Không đọc được INA226' })
    expect(screen.getByText('Email đang chờ gửi hoặc chờ thử lại')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
  })

  it('không có Admin nhận: báo lỗi trong hộp xác nhận', async () => {
    api.reportToAdmin.mockRejectedValue({
      response: { status: 409, data: { error: { code: 'FAULT_ADMIN_NO_RECIPIENT' } } },
    })
    renderModal(hardwareFault)

    fireEvent.click(screen.getByRole('button', { name: /Liên hệ Admin/ }))
    fireEvent.click(screen.getByRole('button', { name: /Gửi cho Admin/ }))

    await waitFor(() =>
      expect(screen.getByText('Chưa có Admin đang hoạt động để nhận báo cáo.')).toBeTruthy()
    )
    expect(api.reportToAdmin).toHaveBeenCalledWith('FAULT-0034', {})
  })

  it('mất kết nối IoT: có "Liên hệ Admin", không tạo lịch', () => {
    renderModal(offlineFault)
    expect(screen.getByRole('button', { name: /Liên hệ Admin/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Tạo lịch/ })).toBeNull()
  })

  it.each([
    ['reported', 'detected', 'Đã báo Admin, chờ xử lý'],
    ['completed', 'resolved', 'Admin đã xử lý'],
  ])('đã %s (tải lại trang): ẩn "Liên hệ Admin", hiện trạng thái', (status, faultStatus, label) => {
    renderModal({
      ...hardwareFault,
      fault_status: faultStatus as FaultItem['fault_status'],
      admin_report: { status, reported_at: '2026-12-12T12:00:00Z' },
    })
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
    expect(screen.getByRole('status').textContent).toBe(label)
  })
})

describe('FaultDetailModal — kỹ sư kết luận IoT đo sai', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('đang chờ Admin: không tạo lịch, không "Liên hệ Admin", không từ chối', () => {
    renderModal({ ...measurementFault('reported'), allowed_actions: ['confirm', 'set_severity', 'edit_note'] })
    expect(screen.queryByRole('button', { name: /Tạo lịch/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Từ chối sự cố/ })).toBeNull()
  })

  it.each([
    ['phiếu bị trả lại', 'superseded'],
    ['Admin đã xử lý mà sự cố vẫn mở (dữ liệu cũ)', 'completed'],
  ])('%s: tạo lịch kiểm tra lại được', (_name, status) => {
    renderModal(measurementFault(status))
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Tạo lịch kiểm tra ngay/ })).toBeTruthy()
  })

  it('từ chối khi vừa chuyển Admin: báo rõ lý do và tải lại dữ liệu', async () => {
    api.patchFault.mockRejectedValue({
      response: { status: 409, data: { error: { code: 'FAULT_REPORTED_TO_ADMIN' } } },
    })
    const dispatched: string[] = []
    renderWithSagaStore(
      <FaultDetailModal
        fault={{ ...baseFault, iot_anomaly_code: 'current_drop', allowed_actions: ['reject'] }}
        onClose={() => {}}
        segmentNameMap={{}}
      />,
      {
        role: 'manager',
        reducers: {
          faults: faultReducer,
          log: (state = null, action: { type: string }) => {
            dispatched.push(action.type)
            return state
          },
        },
        sagas: [faultSaga],
      }
    )

    fireEvent.click(screen.getByRole('button', { name: /Từ chối sự cố/ }))
    fireEvent.change(screen.getByPlaceholderText(/AI nhận nhầm/), { target: { value: 'Nhầm' } })
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận từ chối/ }))

    expect(await screen.findByText(/đã chuyển cho Admin xử lý/)).toBeTruthy()
    await waitFor(() => expect(dispatched).toContain(fetchDashboardDataRequest.type))
  })
})

describe('FaultDetailModal — Admin hoàn thành sự cố đã báo', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  const reported: FaultItem = { ...hardwareFault, admin_report: { status: 'reported' } }

  it('chỉ hiện nút khi đã báo và chưa đóng', () => {
    renderAdminModal({ ...hardwareFault, admin_report: { status: 'not_reported' } })
    expect(screen.queryByRole('button', { name: /Hoàn thành xử lý/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
    cleanup()
    renderModal(reported)
    expect(screen.queryByRole('button', { name: /Hoàn thành xử lý/ })).toBeNull()
  })

  it('gửi kèm ghi chú', async () => {
    api.completeAdminReport.mockResolvedValue({ status: 'completed' })
    renderAdminModal(reported)

    fireEvent.click(screen.getByRole('button', { name: /Hoàn thành xử lý/ }))
    fireEvent.change(screen.getByPlaceholderText(/Đã thay cảm biến/), { target: { value: '  Đã thay  ' } })
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận hoàn thành/ }))

    await waitFor(() =>
      expect(api.completeAdminReport).toHaveBeenCalledWith('FAULT-0034', { note: 'Đã thay' })
    )
  })

  it('đang có phiếu sửa chữa: báo lỗi trong hộp xác nhận', async () => {
    api.completeAdminReport.mockRejectedValue({
      response: { status: 409, data: { error: { code: 'FAULT_IN_ACTIVE_REPAIR' } } },
    })
    renderAdminModal(reported)

    fireEvent.click(screen.getByRole('button', { name: /Hoàn thành xử lý/ }))
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận hoàn thành/ }))

    await waitFor(() => expect(screen.getByText(/phiếu sửa chữa chưa đóng/)).toBeTruthy())
  })
})

describe('getFaultProgressInfo — lỗi phần cứng IoT', () => {
  it.each([
    ['not_reported', 'detected', 'Chưa báo Admin', 'admin_not_reported'],
    ['reported', 'detected', 'Đã báo Admin, chờ xử lý', 'admin_reported'],
    ['completed', 'resolved', 'Admin đã xử lý', 'all'],
  ])('admin_report %s ghi đúng nhãn', (status, faultStatus, label, key) => {
    const info = getFaultProgressInfo({
      ...hardwareFault,
      fault_status: faultStatus as FaultItem['fault_status'],
      admin_report: { status },
    })
    expect(info.label).toBe(label)
    expect(info.key).toBe(key)
  })

  it('mất kết nối IoT cũng ghi theo admin_report', () => {
    expect(getFaultProgressInfo(offlineFault).label).toBe('Chưa báo Admin')
    expect(getFaultProgressInfo({ ...offlineFault, admin_report: { status: 'reported' } }).label).toBe(
      'Đã báo Admin, chờ xử lý'
    )
  })

  it.each([
    ['reported', 'detected', undefined, 'Đã báo Admin, chờ xử lý', 'admin_reported'],
    ['reported', 'detected', 'WO-1', 'Đã phân lịch kiểm tra (WO-1)', 'waiting_repair'],
    ['completed', 'resolved', 'WO-1', 'Admin đã xử lý', 'all'],
    ['completed', 'detected', undefined, 'Chưa phân lịch kiểm tra', 'unassigned'],
    ['superseded', 'detected', undefined, 'Chưa phân lịch kiểm tra', 'unassigned'],
  ])('kỹ sư kết luận IoT đo sai: báo cáo %s, sự cố %s, phiếu %s', (status, faultStatus, workOrderId, label, key) => {
    const info = getFaultProgressInfo({
      ...measurementFault(status),
      fault_status: faultStatus as FaultItem['fault_status'],
      work_order_id: workOrderId,
    })
    expect(info.label).toBe(label)
    expect(info.key).toBe(key)
  })

  it('kiểm tra lại ra lỗi mạch thật: theo kết luận mới nhất, vẫn phân lịch sửa chữa', () => {
    const info = getFaultProgressInfo({
      ...measurementFault('reported'),
      fault_status: 'confirmed',
      inspection_reports: [
        ...(measurementFault('reported').inspection_reports ?? []),
        { work_order_id: 'WO-2', diagnosis: 'circuit_fault', status: 'reported', reported_at: '2026-12-19T10:00:00Z' },
      ],
    })
    expect(info.key).toBe('unassigned')
  })

  it('lỗi điện giữ nhãn cũ', () => {
    const info = getFaultProgressInfo({ ...baseFault, fault_type: 'voltage_anomaly' })
    expect(info.label).toBe('Chưa phân lịch kiểm tra')
  })
})
