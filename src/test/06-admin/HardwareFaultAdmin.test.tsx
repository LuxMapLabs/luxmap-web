import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderWithSagaStore } from '../utils/sagaStore'
import faultReducer from '../../feature/faults/faultSlice'
import faultSaga from '../../feature/faults/faultSaga'
import faultAPI from '../../feature/faults/faultAPI'
import { HardwareFaultHistory } from '../../pages/iot-bridge/components/HardwareFaultHistory'
import { IncidentBanner } from '../../pages/admin-dashboard/components/IncidentBanner'
import { getIncidentCount, getUnreadFaultNotifications } from '../../utils/admin-dashboard/incidents'
import { getNotificationRoute } from '../../utils/notifications/notificationRoute'
import type { FaultItem } from '../../types/faults/faults'
import type { NotificationItem } from '../../types/notifications/notifications'

vi.mock('../../feature/faults/faultAPI', () => {
  const mocked = { getFaults: vi.fn() }
  return { default: mocked, faultAPI: mocked }
})

const api = vi.mocked(faultAPI)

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

describe('HardwareFaultHistory — lịch sử lỗi phần cứng ở tab IoT', () => {
  const renderHistory = (onSelect = vi.fn()) =>
    renderWithSagaStore(<HardwareFaultHistory onSelectFault={onSelect} />, {
      reducers: { faults: faultReducer },
      sagas: [faultSaga],
    })

  it('chỉ tải lỗi phần cứng, tách "Chưa xử lý" và "Đã xử lý"', async () => {
    api.getFaults.mockResolvedValue({
      page: 1,
      page_size: 100,
      total: 3,
      items: [
        hw({ fault_id: 'FAULT-OPEN' }),
        hw({ fault_id: 'FAULT-RECOVERED', recovered_at: '2026-12-12T09:00:00Z' }),
        hw({ fault_id: 'FAULT-CLOSED', fault_status: 'resolved' }),
      ],
    })
    const onSelect = vi.fn()
    renderHistory(onSelect)

    expect((await screen.findAllByText('FAULT-OPEN')).length).toBeGreaterThan(0)
    expect(api.getFaults).toHaveBeenCalledWith(
      expect.objectContaining({ fault_type: 'iot_hardware_fault' })
    )
    expect(screen.queryAllByText('FAULT-RECOVERED')).toHaveLength(0)
    expect(screen.getByRole('tab', { name: 'Chưa xử lý (1)' })).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'Đã xử lý (2)' }))
    expect(screen.queryAllByText('FAULT-OPEN')).toHaveLength(0)
    expect(screen.getAllByText('FAULT-RECOVERED').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Đã đóng').length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByText('FAULT-CLOSED')[0])
    expect(onSelect).toHaveBeenCalledWith('FAULT-CLOSED')
  })

  it('không có lỗi đang chờ: hiện câu trống', async () => {
    api.getFaults.mockResolvedValue({ page: 1, page_size: 100, total: 0, items: [] })
    renderHistory()
    expect(await screen.findByText('Không có lỗi phần cứng nào đang chờ xử lý.')).toBeTruthy()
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
