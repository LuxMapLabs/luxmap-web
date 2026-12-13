import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { renderWithSagaStore } from '../utils/sagaStore'
import dashboardReducer from '../../feature/dashboard/dashboardSlice'
import dashboardSaga from '../../feature/dashboard/dashboardSaga'
import faultReducer from '../../feature/faults/faultSlice'
import iotMonitorReducer from '../../feature/iot/iotMonitorSlice'
import * as dashboardAPI from '../../feature/dashboard/dashboardAPI'
import iotAPI from '../../feature/iot/iotAPI'
import {
  CITIZEN_SCREENING_REFRESH_MS,
  ManagerDashboardPage,
} from '../../pages/dashboard/ManagerDashboardPage'
import type { CitizenScreeningStatistics } from '../../types/statistics/citizen-screening'

vi.mock('../../feature/dashboard/dashboardAPI', () => ({
  fetchSegmentsList: vi.fn(),
  fetchWarrantyStatistics: vi.fn(),
  fetchFaultsList: vi.fn(),
  fetchFixtureStatusStatistics: vi.fn(),
  fetchDashboardPoles: vi.fn(),
  fetchDashboardUnlocatedPoles: vi.fn(),
  fetchBusyGpsPoleIds: vi.fn(),
  fetchOpenMaintenanceOrders: async () => ({ total: 0, items: [] }),
  fetchCitizenScreeningStatistics: vi.fn(),
}))
vi.mock('../../feature/iot/iotAPI', () => ({
  default: { getDiagnosticsSummary: vi.fn(), getServers: vi.fn() },
}))
// Tab Bảo dưỡng có test riêng (DashboardMaintenance.test.tsx); ở đây chỉ chặn gọi mạng
vi.mock('../../feature/assets/assetAPI', () => {
  const empty = async () => ({ total: 0, items: [] })
  return { default: { getMaintenanceDue: empty, getCabinets: empty } }
})
// JSDOM không có kích thước thật cho biểu đồ; giữ nguyên trang, thẻ QR, bộ lọc và Saga.
vi.mock('recharts', async (importOriginal) => ({
  ...await importOriginal<typeof import('recharts')>(),
  ResponsiveContainer: () => null,
}))

const api = vi.mocked(dashboardAPI)
const iot = vi.mocked(iotAPI)

const screeningStats = (verdict: 'not_analyzed' | 'cv_off'): CitizenScreeningStatistics => ({
  as_of: '2026-12-02T10:00:00Z',
  from: '2026-11-03',
  to: '2026-12-02',
  sources: [{
    data_source: 'field',
    reports: 1,
    submissions: 1,
    far_from_pole: 0,
    by_status: { pending: 1, accepted: 0, merged: 0, rejected: 0 },
    outcome: { waiting: 0, in_progress: 0, resolved: 0, fault_rejected: 0 },
    by_verdict: {
      cv_off: verdict === 'cv_off' ? 1 : 0,
      cv_on: 0,
      inconclusive: 0,
      not_analyzed: verdict === 'not_analyzed' ? 1 : 0,
      no_photo: 0,
    },
    pending: {
      by_verdict: {
        cv_off: verdict === 'cv_off' ? 1 : 0,
        cv_on: 0,
        inconclusive: 0,
        not_analyzed: verdict === 'not_analyzed' ? 1 : 0,
        no_photo: 0,
      },
      contradicted: 0,
    },
    by_claim: [],
    contradicted: 0,
    agreement: {
      decided: 0,
      cv_off_upheld: 0,
      cv_off_rejected: 0,
      cv_on_upheld: 0,
      cv_on_rejected: 0,
      agreement_rate: 0,
      cv_off_upheld_rate: 0,
      cv_on_rejected_rate: 0,
    },
    by_night: [],
    top_poles: [],
    artifact_versions: verdict === 'cv_off' ? [{ artifact_version: 'test-model', photos: 1 }] : [],
  }],
})

const QueueStub = () => (
  <>
    <h1>Hàng chờ duyệt</h1>
    <p data-testid="queue-query">{useLocation().search}</p>
  </>
)

const renderDashboard = () => renderWithSagaStore(
  <MemoryRouter initialEntries={['/dashboard']}>
    <Routes>
      <Route path="/dashboard" element={<ManagerDashboardPage />} />
      <Route path="/citizen-reports" element={<QueueStub />} />
    </Routes>
  </MemoryRouter>,
  {
    reducers: { dashboard: dashboardReducer, faults: faultReducer, iotMonitor: iotMonitorReducer },
    sagas: [dashboardSaga],
  }
)

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('Dashboard Quản lý · tự cập nhật báo cáo QR', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const slot = document.createElement('div')
    slot.id = 'ops-topbar-slot'
    document.body.appendChild(slot)
    api.fetchSegmentsList.mockResolvedValue(['seg-1', 'seg-2'].map((segment_id) => ({
      segment_id,
      segment_name: `Tuyến ${segment_id}`,
      road_class: 'inter_village',
      length_m: 100,
      commune_id: null,
      commune_name: null,
      data_source: 'field',
      pole_count: 0,
      has_geometry: false,
      updated_at: null,
    })))
    api.fetchWarrantyStatistics.mockResolvedValue({
      today: '2026-12-02', expiring_within_days: 30, page: 1, page_size: 100, total: 0, items: [],
    })
    api.fetchFaultsList.mockResolvedValue([])
    api.fetchFixtureStatusStatistics.mockResolvedValue({
      as_of: '2026-12-02T10:00:00Z', group_by: ['segment'], rows: [],
    })
    api.fetchDashboardPoles.mockResolvedValue([])
    api.fetchDashboardUnlocatedPoles.mockResolvedValue({ page: 1, page_size: 200, total: 0, items: [] })
    api.fetchBusyGpsPoleIds.mockResolvedValue([])
    api.fetchCitizenScreeningStatistics.mockReset().mockResolvedValue(screeningStats('not_analyzed'))
    iot.getDiagnosticsSummary.mockResolvedValue({ page: 1, page_size: 200, total: 0, items: [] })
    iot.getServers.mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    document.getElementById('ops-topbar-slot')?.remove()
    vi.useRealTimers()
  })

  it('hiện gợi ý nền sau 60 giây mà không chuyển trang, giữ nhịp IoT 5 giây', async () => {
    api.fetchCitizenScreeningStatistics
      .mockResolvedValueOnce(screeningStats('not_analyzed'))
      .mockResolvedValue(screeningStats('cv_off'))
    renderDashboard()
    await tick(0)
    expect(screen.getByTitle('CV chưa chạy xong hoặc không chạy được')).toHaveTextContent('1 (100%)')

    await tick(5_000)
    expect(iot.getDiagnosticsSummary).toHaveBeenCalledTimes(2)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(1)
    await tick(CITIZEN_SCREENING_REFRESH_MS - 5_001)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(1)
    await tick(1)

    expect(CITIZEN_SCREENING_REFRESH_MS).toBe(60_000)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(2)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenLastCalledWith({
      from: '2026-11-03', to: '2026-12-02', segment_id: undefined,
    })
    expect(screen.getByTitle('CV thấy đèn tắt trên ảnh, chỉ là gợi ý')).toHaveTextContent('1 (100%)')
    expect(screen.queryByText(/nằm ở "Chưa phân tích"/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Báo cáo QR của người dân · sàng lọc bằng CV' })).toBeInTheDocument()
  })

  it('giữ tuyến đang chọn và huỷ lịch cũ khi đổi tuyến', async () => {
    renderDashboard()
    await tick(0)
    fireEvent.click(screen.getByTitle('Lọc theo tuyến đường'))
    fireEvent.click(screen.getByRole('option', { name: 'Tuyến seg-1 0 cột' }))
    await tick(0)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenLastCalledWith(expect.objectContaining({ segment_id: 'seg-1' }))

    await tick(CITIZEN_SCREENING_REFRESH_MS / 2)
    fireEvent.click(screen.getByTitle('Lọc theo tuyến đường'))
    fireEvent.click(screen.getByRole('option', { name: 'Tuyến seg-2 0 cột' }))
    await tick(0)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(3)
    await tick(CITIZEN_SCREENING_REFRESH_MS / 2)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(3)
    await tick(CITIZEN_SCREENING_REFRESH_MS / 2)

    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(4)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenLastCalledWith(expect.objectContaining({ segment_id: 'seg-2' }))
    expect(screen.getByTitle('Lọc theo tuyến đường')).toHaveTextContent('Tuyến seg-2')
    expect(screen.getByText(/30 đêm gần nhất, Tuyến seg-2/)).toBeInTheDocument()
  })

  it('dừng polling khi unmount', async () => {
    const { unmount } = renderDashboard()
    await tick(CITIZEN_SCREENING_REFRESH_MS)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(2)
    unmount()
    await tick(CITIZEN_SCREENING_REFRESH_MS * 2)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('không gọi khi tab ẩn, tiếp tục ở nhịp 60 giây khi tab hiện', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    renderDashboard()
    await tick(CITIZEN_SCREENING_REFRESH_MS * 2)
    expect(api.fetchCitizenScreeningStatistics).not.toHaveBeenCalled()

    visibility.mockReturnValue('visible')
    await tick(CITIZEN_SCREENING_REFRESH_MS)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(1)
    visibility.mockReturnValue('hidden')
    await tick(CITIZEN_SCREENING_REFRESH_MS * 2)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(1)
    visibility.mockReturnValue('visible')
    await tick(CITIZEN_SCREENING_REFRESH_MS)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(2)
  })

  it('mở khi tab ẩn thì quay lại tab tải ngay, không chờ 60 giây', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    renderDashboard()
    await tick(5_000)
    expect(api.fetchCitizenScreeningStatistics).not.toHaveBeenCalled()

    visibility.mockReturnValue('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await tick(0)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Đang tải số liệu báo cáo QR…')).not.toBeInTheDocument()
    expect(screen.getByTitle('CV chưa chạy xong hoặc không chạy được')).toBeInTheDocument()
  })

  it('hai thẻ CV chỉ đếm báo cáo đang chờ, phần cơ cấu vẫn gồm cả đã quyết', async () => {
    const stats = screeningStats('cv_off')
    stats.sources[0] = {
      ...stats.sources[0],
      reports: 5,
      by_status: { pending: 2, accepted: 1, merged: 0, rejected: 2 },
      by_verdict: { cv_off: 3, cv_on: 2, inconclusive: 0, not_analyzed: 0, no_photo: 0 },
      contradicted: 2,
      pending: {
        by_verdict: { cv_off: 1, cv_on: 0, inconclusive: 0, not_analyzed: 0, no_photo: 1 },
        contradicted: 1,
      },
    }
    api.fetchCitizenScreeningStatistics.mockResolvedValue(stats)
    renderDashboard()
    await tick(0)
    expect(screen.getByText('trong 2 báo cáo đang chờ · 1 không có ảnh').previousElementSibling).toHaveTextContent('1')
    expect(screen.getByText('Đang chờ duyệt, nên xem kỹ ảnh').previousElementSibling).toHaveTextContent('1')
    expect(screen.getByText('Dân báo tắt, CV thấy sáng')).toBeInTheDocument()
    expect(screen.getByText('(gồm cả đã quyết)')).toBeInTheDocument()
    expect(screen.getByTitle('CV thấy đèn tắt trên ảnh, chỉ là gợi ý')).toHaveTextContent('3 (60%)')
    // Số đo CV so với quyết định của Quản lý không nằm trên dashboard vận hành
    expect(document.body).not.toHaveTextContent(/Mức khớp|CV so với quyết định|spam|Nghi nhầm/)
  })

  it('báo cáo đã xử lý: số đã quyết và trạng thái sự cố, mở hàng chờ đúng bộ lọc đã nhận', async () => {
    const stats = screeningStats('cv_off')
    stats.sources[0] = {
      ...stats.sources[0],
      reports: 13,
      by_status: { pending: 1, accepted: 7, merged: 3, rejected: 2 },
      outcome: { waiting: 4, in_progress: 1, resolved: 3, fault_rejected: 2 },
    }
    api.fetchCitizenScreeningStatistics.mockResolvedValue(stats)
    renderDashboard()
    await tick(0)
    expect(screen.getByText('Đã xử lý 12 báo cáo')).toBeInTheDocument()
    expect(screen.getByText('7 nhận · 3 gộp · 2 từ chối')).toBeInTheDocument()
    expect(screen.getByText('Sự cố của 10 báo cáo đã nhận hoặc gộp:')).toBeInTheDocument()
    expect(screen.getByTitle('Sự cố chưa được bắt đầu xử lý')).toHaveTextContent('Chờ sửa4')
    expect(screen.getByTitle('Sự cố đang được xử lý')).toHaveTextContent('Đang sửa1')
    expect(screen.getByTitle('Sự cố đã khắc phục hoặc đã nghiệm thu')).toHaveTextContent('Đã sửa3')
    expect(screen.getByTitle('Đã nhận báo cáo, sau đó sự cố bị từ chối')).toHaveTextContent('Sự cố bị bác2')

    fireEvent.click(screen.getByRole('button', { name: 'Xem báo cáo đã nhận' }))
    expect(screen.getByTestId('queue-query')).toHaveTextContent('?status=accepted,merged')
  })

  it('backend chưa trả outcome thì vẫn hiện số đã quyết, không vỡ thẻ', async () => {
    const stats = screeningStats('cv_off')
    stats.sources[0] = {
      ...stats.sources[0],
      reports: 2,
      by_status: { pending: 1, accepted: 1, merged: 0, rejected: 0 },
      outcome: undefined as never,
    }
    api.fetchCitizenScreeningStatistics.mockResolvedValue(stats)
    renderDashboard()
    await tick(0)
    expect(screen.getByText('Đã xử lý 1 báo cáo')).toBeInTheDocument()
    expect(screen.queryByText(/Sự cố của/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mở hàng chờ duyệt' }))
    expect(screen.getByTestId('queue-query')).toHaveTextContent('?status=pending')
  })

  it('bảng cột bị báo nhiều hiện tình trạng từng cột, backend chưa trả thì hiện dấu gạch', async () => {
    const states = ['awaiting_review', 'no_work_order', 'has_work_order', 'in_repair', 'repaired', 'no_fault', undefined] as const
    const stats = screeningStats('cv_off')
    stats.sources[0] = {
      ...stats.sources[0],
      top_poles: states.map((state, i) => ({
        pole_id: `POLE-000${i + 1}`,
        segment_id: null,
        reports: 1,
        submissions: 1,
        contradicted: 0,
        last_night_of: '2026-12-01',
        state: state as never,
      })),
    }
    api.fetchCitizenScreeningStatistics.mockResolvedValue(stats)
    renderDashboard()
    await tick(0)
    const stateOf = (pole: string) =>
      screen.getByText(pole).closest('tr')!.querySelector('[data-label="Tình trạng"]')
    expect(['1', '2', '3', '4', '5', '6', '7'].map((n) => stateOf(`POLE-000${n}`)?.textContent)).toEqual([
      'Chờ duyệt', 'Chưa có phiếu', 'Đã có phiếu', 'Đang sửa', 'Đã sửa', 'Không có sự cố', '-',
    ])
  })

  it('tải lại lỗi cùng tuyến thì giữ số liệu cũ, lần sau tải được lại thì cập nhật', async () => {
    api.fetchCitizenScreeningStatistics
      .mockResolvedValueOnce(screeningStats('not_analyzed'))
      .mockResolvedValueOnce(null)
      .mockResolvedValue(screeningStats('cv_off'))
    renderDashboard()
    await tick(0)
    expect(screen.getByTitle('CV chưa chạy xong hoặc không chạy được')).toBeInTheDocument()

    await tick(CITIZEN_SCREENING_REFRESH_MS)
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(2)
    expect(screen.getByTitle('CV chưa chạy xong hoặc không chạy được')).toBeInTheDocument()
    expect(screen.queryByText('Không tải được số liệu báo cáo QR từ máy chủ.')).not.toBeInTheDocument()
    expect(screen.queryByText('Đang tải số liệu báo cáo QR…')).not.toBeInTheDocument()

    await tick(CITIZEN_SCREENING_REFRESH_MS)
    expect(screen.getByTitle('CV thấy đèn tắt trên ảnh, chỉ là gợi ý')).toBeInTheDocument()
  })

  it('đổi tuyến thì không hiện số liệu của tuyến cũ, kể cả khi tuyến mới tải lỗi', async () => {
    renderDashboard()
    await tick(0)
    expect(screen.getByTitle('CV chưa chạy xong hoặc không chạy được')).toBeInTheDocument()

    api.fetchCitizenScreeningStatistics.mockReturnValueOnce(new Promise(() => {}))
    fireEvent.click(screen.getByTitle('Lọc theo tuyến đường'))
    fireEvent.click(screen.getByRole('option', { name: 'Tuyến seg-1 0 cột' }))
    await tick(0)
    expect(screen.getByText('Đang tải số liệu báo cáo QR…')).toBeInTheDocument()
    expect(screen.queryByTitle('CV chưa chạy xong hoặc không chạy được')).not.toBeInTheDocument()

    api.fetchCitizenScreeningStatistics.mockResolvedValueOnce(null)
    fireEvent.click(screen.getByTitle('Lọc theo tuyến đường'))
    fireEvent.click(screen.getByRole('option', { name: 'Tuyến seg-2 0 cột' }))
    await tick(0)
    expect(screen.getByText('Không tải được số liệu báo cáo QR từ máy chủ.')).toBeInTheDocument()
    expect(screen.queryByTitle('CV chưa chạy xong hoặc không chạy được')).not.toBeInTheDocument()
  })

  it('giải thích CV chưa hoàn tất hoặc không chạy được, chỉ là gợi ý và vẫn mở hàng chờ được', async () => {
    renderDashboard()
    await tick(0)
    const pending = screen.getByTitle('CV chưa chạy xong hoặc không chạy được')
    expect(within(pending).getByText('Chưa phân tích')).toBeInTheDocument()
    expect(screen.getByText('Báo cáo có ảnh nhưng CV chưa chạy xong hoặc không chạy được nằm ở "Chưa phân tích".')).toBeInTheDocument()
    expect(screen.getAllByText('CV thấy đèn tắt')).toHaveLength(2)
    expect(screen.getByTitle('CV thấy đèn tắt trên ảnh, chỉ là gợi ý')).toBeInTheDocument()
    expect(screen.getByTitle('CV thấy đèn sáng trên ảnh, chỉ là gợi ý')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/xác nhận|mở báo cáo lần đầu|báo cáo chưa ai mở|ảnh cho thấy/i)
    fireEvent.click(screen.getByRole('button', { name: 'Mở hàng chờ duyệt' }))
    expect(screen.getByRole('heading', { name: 'Hàng chờ duyệt' })).toBeInTheDocument()
  })
})
