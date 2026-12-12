import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithSagaStore } from '../utils/sagaStore'
import faultReducer from '../../feature/faults/faultSlice'
import faultSaga from '../../feature/faults/faultSaga'
import faultAPI from '../../feature/faults/faultAPI'
import { FaultDetailModal } from '../../pages/dashboard/components/FaultDetailModal'
import { getFaultProgressInfo } from '../../pages/dashboard/components/FaultsTableCard'
import type { FaultItem } from '../../types/faults/faults'

vi.mock('../../feature/faults/faultAPI', () => {
  const mocked = { reportToAdmin: vi.fn() }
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

  it('lỗi điện: giữ nút tạo lịch như cũ, không có "Liên hệ Admin"', () => {
    renderModal({ ...baseFault, fault_type: 'voltage_anomaly', iot_anomaly_code: 'voltage_low' })
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Tạo lịch kiểm tra ngay/ })).toBeTruthy()
  })

  it('lỗi phần cứng đã phục hồi hoặc đã đóng: không hiện "Liên hệ Admin"', () => {
    renderModal({ ...hardwareFault, recovered_at: '2026-12-12T10:00:00Z' })
    expect(screen.queryByRole('button', { name: /Liên hệ Admin/ })).toBeNull()
    cleanup()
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

    await waitFor(() => expect(screen.getByText(/Đã báo Admin/)).toBeTruthy())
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
})

describe('getFaultProgressInfo — lỗi phần cứng IoT', () => {
  it('chưa có lịch thì ghi "Chờ Admin xử lý", vẫn tính là chưa phân lịch', () => {
    const info = getFaultProgressInfo(hardwareFault)
    expect(info.label).toBe('Chờ Admin xử lý')
    expect(info.key).toBe('unassigned')
  })

  it('lỗi điện giữ nhãn cũ', () => {
    const info = getFaultProgressInfo({ ...baseFault, fault_type: 'voltage_anomaly' })
    expect(info.label).not.toBe('Chờ Admin xử lý')
  })
})
