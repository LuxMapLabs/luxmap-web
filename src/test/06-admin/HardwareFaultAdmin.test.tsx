import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderWithSagaStore } from '../utils/sagaStore'
import faultReducer from '../../feature/faults/faultSlice'
import faultSaga from '../../feature/faults/faultSaga'
import faultAPI from '../../feature/faults/faultAPI'
import { MemoryRouter } from 'react-router-dom'
import inspectionReportReducer from '../../feature/iot/inspectionReportSlice'
import inspectionReportSaga from '../../feature/iot/inspectionReportSaga'
import { inspectionReportAPI } from '../../feature/iot/inspectionReportAPI'
import { IotDeviceFaults } from '../../pages/iot-bridge/components/IotDeviceFaults'
import { IncidentBanner } from '../../pages/admin-dashboard/components/IncidentBanner'
import { getIncidentCount, getUnreadFaultNotifications } from '../../utils/admin-dashboard/incidents'
import { getNotificationRoute } from '../../utils/notifications/notificationRoute'
import type { FaultItem } from '../../types/faults/faults'
import type { NotificationItem } from '../../types/notifications/notifications'

vi.mock('../../feature/faults/faultAPI', () => {
  const mocked = { getFaults: vi.fn() }
  return { default: mocked, faultAPI: mocked }
})

vi.mock('../../feature/iot/inspectionReportAPI', () => ({
  inspectionReportAPI: { getMeasurementReports: vi.fn() },
}))

const api = vi.mocked(faultAPI)
const reportApi = vi.mocked(inspectionReportAPI)

const hw = (over: Partial<FaultItem>): FaultItem => ({
  fault_id: 'FAULT-X',
  location: {},
  allowed_actions: [],
  needs_inspection: false,
  source_channel: 'iot',
  fault_type: 'iot_hardware_fault',
  fault_status: 'detected',
  iot_anomaly_code: 'ina226_read_failed',
  origin_node_id: 'NODE-001',
  feeder_id: 'FDR-001',
  detected_at: '2026-12-12T08:00:00Z',
  ...over,
})

const notification = (over: Partial<NotificationItem>): NotificationItem =>
  ({
    notification_id: 'NTF-1',
    type: 'fault_reported',
    title: 'Manager báo lỗi phần cứng IoT',
    body: 'Sự cố: FAULT-0034 · Không đọc được cảm biến INA226 (ina226_read_failed)',
    entity_type: 'fault',
    entity_id: 'FAULT-0034',
    created_at: '2026-12-12T12:00:00Z',
    read_at: null,
    ...over,
  }) as NotificationItem

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('IotDeviceFaults — nút "Lỗi thiết bị IoT" ở trang IoT', () => {
  beforeEach(() => reportApi.getMeasurementReports.mockResolvedValue({ total: 0, items: [] }))

  const renderButton = (onSelect = vi.fn()) =>
    renderWithSagaStore(
      <MemoryRouter>
        <IotDeviceFaults communeName={() => 'Xã A'} onSelectFault={onSelect} />
      </MemoryRouter>,
      {
        reducers: { faults: faultReducer, inspectionReports: inspectionReportReducer },
        sagas: [faultSaga, inspectionReportSaga],
      }
    )

  const reported = { status: 'reported' }
  const offline = { fault_type: 'node_offline' as const, iot_anomaly_code: 'telemetry_stale' }

  it('đếm lỗi đang chờ, bấm nút mới mở danh sách; không hiện lỗi chưa báo', async () => {
    api.getFaults.mockResolvedValue({
      items: [
        hw({ fault_id: 'FAULT-HW', admin_report: reported }),
        hw({ ...offline, fault_id: 'FAULT-SENT', admin_report: reported }),
        hw({ fault_id: 'FAULT-QUIET', admin_report: { status: 'not_reported' } }),
        hw({ fault_id: 'FAULT-RECOVERED', admin_report: reported, recovered_at: '2026-12-12T09:00:00Z' }),
        hw({ ...offline, fault_id: 'FAULT-DONE', fault_status: 'resolved', admin_report: { status: 'completed' } }),
      ],
    })
    const onSelect = vi.fn()
    renderButton(onSelect)

    const button = await screen.findByRole('button', { name: 'Lỗi thiết bị IoT, 3 đang chờ xử lý' })
    expect(api.getFaults).toHaveBeenCalledWith(
      expect.objectContaining({ fault_type: 'iot_hardware_fault,node_offline' })
    )
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(button)
    expect((await screen.findAllByText(/FAULT-SENT/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/FAULT-HW/).length).toBeGreaterThan(0)
    expect(screen.queryAllByText(/FAULT-QUIET/)).toHaveLength(0)

    fireEvent.click(screen.getByRole('tab', { name: 'Đã xử lý (1)' }))
    expect(screen.queryAllByText(/FAULT-HW/)).toHaveLength(0)
    // Tự phục hồi mà Admin chưa hoàn thành thì vẫn là đang chờ
    expect(screen.queryAllByText(/FAULT-RECOVERED/)).toHaveLength(0)
    expect(screen.getAllByText('Đã xử lý').length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByText(/FAULT-DONE/)[0])
    expect(onSelect).toHaveBeenCalledWith('FAULT-DONE')
  })

  it('không có lỗi đang chờ: nút không có số, mở ra hiện câu trống', async () => {
    api.getFaults.mockResolvedValue({ page: 1, page_size: 100, total: 0, items: [] })
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Lỗi thiết bị IoT' }))
    expect(await screen.findByText('Không có lỗi thiết bị nào đang chờ xử lý.')).toBeTruthy()
  })
})

describe('IotDeviceFaults — gộp hai nguồn', () => {
  it('đếm chung, mỗi dòng ghi rõ nguồn, mới nhất nằm trên', async () => {
    api.getFaults.mockResolvedValue({ items: [hw({ fault_id: 'FAULT-HW', admin_report: { status: 'reported' } })] })
    reportApi.getMeasurementReports.mockResolvedValue({
      total: 1,
      items: [
        {
          report_id: 'R-1',
          diagnosis: 'iot_measurement_fault',
          status: 'reported',
          diagnosis_note: 'Đo tay bình thường',
          reported_at: '2026-12-13T08:00:00Z',
        },
      ],
    })
    renderWithSagaStore(
      <MemoryRouter>
        <IotDeviceFaults communeName={() => 'Xã A'} onSelectFault={vi.fn()} />
      </MemoryRouter>,
      {
        reducers: { faults: faultReducer, inspectionReports: inspectionReportReducer },
        sagas: [faultSaga, inspectionReportSaga],
      }
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Lỗi thiết bị IoT, 2 đang chờ xử lý' }))
    const sources = await screen.findAllByText(/^(Quản lý báo|Kỹ sư kết luận đo sai)$/)
    expect(sources.map((el) => el.textContent)).toEqual(['Kỹ sư kết luận đo sai', 'Quản lý báo'])
  })
})

describe('Admin — thông báo lỗi phần cứng ở "Cần chú ý" và chuông', () => {
  it('chỉ đếm thông báo sự cố chưa đọc', () => {
    const items = [
      notification({}),
      notification({ notification_id: 'NTF-2', read_at: '2026-12-12T12:05:00Z' }),
      notification({ notification_id: 'NTF-3', entity_type: 'work_order' }),
    ]
    const unread = getUnreadFaultNotifications(items)
    expect(unread.map((n) => n.notification_id)).toEqual(['NTF-1'])
    expect(getIncidentCount([], undefined, unread.length)).toBe(1)
    // Cộng thêm báo cáo "IoT đo sai" đang chờ
    expect(getIncidentCount([], undefined, unread.length, 2)).toBe(3)
  })

  it('"Cần chú ý" hiện thông báo và bấm Xem gọi đúng thông báo', () => {
    const onSelectFault = vi.fn()
    const n = notification({})
    render(<IncidentBanner jobs={[]} faultNotifications={[n]} onSelectFault={onSelectFault} />)

    expect(screen.getByText('Manager báo lỗi phần cứng IoT')).toBeTruthy()
    expect(screen.queryByText('Không có mục nào cần xử lý')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Xem' }))
    expect(onSelectFault).toHaveBeenCalledWith(n)
  })

  it('Admin bấm thông báo sự cố thì sang tab IoT; Manager giữ dashboard', () => {
    const n = notification({})
    expect(getNotificationRoute(n, { admin: true })).toBe('/admin/iot-bridge?fault=FAULT-0034')
    expect(getNotificationRoute(n)).toBe('/dashboard?fault=FAULT-0034')
  })
})
