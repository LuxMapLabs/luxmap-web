import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { renderWithSagaStore } from '../utils/sagaStore'
import dashboardReducer, { fetchDashboardDataRequest } from '../../feature/dashboard/dashboardSlice'
import dashboardSaga from '../../feature/dashboard/dashboardSaga'
import { createWorkOrderSuccess } from '../../feature/work-schedule/workScheduleSlice'
import faultReducer from '../../feature/faults/faultSlice'
import iotMonitorReducer from '../../feature/iot/iotMonitorSlice'
import citizenReportsReducer from '../../feature/citizen-reports/citizenReportsSlice'
import { citizenReportsSaga } from '../../feature/citizen-reports/citizenReportsSaga'
import { citizenReportsAPI } from '../../feature/citizen-reports/citizenReportsAPI'
import assetReducer from '../../feature/assets/assetSlice'
import { toast } from 'sonner'
import * as dashboardAPI from '../../feature/dashboard/dashboardAPI'
import iotAPI from '../../feature/iot/iotAPI'
import faultAPI from '../../feature/faults/faultAPI'
import { mapAPI } from '../../feature/map/mapAPI'
import {
  CITIZEN_SCREENING_REFRESH_MS,
  ManagerDashboardPage,
} from '../../pages/dashboard/ManagerDashboardPage'
import type { CitizenScreeningStatistics } from '../../types/statistics/citizen-screening'

vi.mock('../../feature/dashboard/dashboardAPI', () => ({
  fetchSegmentsListOrNull: vi.fn(),
  fetchWarrantyOrNull: vi.fn(),
  fetchFaultsListOrNull: vi.fn(),
  fetchFixtureStatusOrNull: vi.fn(),
  fetchDashboardPoles: vi.fn(),
  fetchDashboardUnlocatedPoles: vi.fn(),
  fetchBusyGpsPoleIds: vi.fn(),
  fetchOpenMaintenanceOrders: async () => ({ total: 0, items: [] }),
  fetchCitizenScreeningStatistics: vi.fn(),
  fetchRepairTimelinessOrNull: vi.fn(),
  fetchOpenWorkOrders: vi.fn(),
}))
vi.mock('../../feature/iot/iotAPI', () => ({
  default: { getDiagnosticsSummary: vi.fn(), getServers: vi.fn() },
}))
vi.mock('../../feature/map/mapAPI', () => ({ mapAPI: { getPoles: vi.fn() } }))
// Tab Bảo dưỡng có test riêng (DashboardMaintenance.test.tsx); ở đây chỉ chặn gọi mạng
vi.mock('../../feature/assets/assetAPI', () => {
  const empty = async () => ({ total: 0, items: [] })
  return { default: { getMaintenanceDue: empty, getCabinets: empty } }
})
// Popup phiếu nhúng có test riêng (openWorkOrderFromLink); ở đây chỉ kiểm tra mở đúng phiếu
vi.mock('../../pages/work-schedule/WorkSchedulePage', () => ({
  WorkSchedulePage: ({ embeddedOrder }: { embeddedOrder: { workOrderId: string } }) => (
    <p data-testid="opened-order">{embeddedOrder.workOrderId}</p>
  ),
}))
// Form tạo phiếu có test riêng (createSchedule.test.tsx); ở đây chỉ kiểm tra dữ liệu Dashboard điền sẵn
vi.mock('../../pages/work-schedule/components/CreateScheduleDialog', () => ({
  CreateScheduleDialog: ({ prefill, onClose }: { prefill: unknown; onClose: () => void }) => (
    <div role="dialog" aria-label="Tạo sự vụ">
      <p data-testid="prefill">{JSON.stringify(prefill)}</p>
      <button type="button" onClick={onClose}>Đóng form</button>
    </div>
  ),
}))
vi.mock('../../feature/citizen-reports/citizenReportsAPI', () => ({
  citizenReportsAPI: { list: vi.fn(), detail: vi.fn(), accept: vi.fn(), merge: vi.fn(), reject: vi.fn() },
}))
// Popup duyệt có test riêng (CitizenReviewPage.test.tsx); ở đây chỉ kiểm tra Dashboard mở đúng báo cáo và nhận quyết định
vi.mock('../../pages/citizen-review/components/CitizenReviewDetailModal', () => ({
  CitizenReviewDetailModal: ({
    isOpen,
    detail,
    onReject,
  }: {
    isOpen: boolean
    detail: { report_id: string | null } | null
    onReject: (data: { reason: string }) => void
  }) =>
    isOpen ? (
      <div role="dialog" aria-label="Duyệt báo cáo">
        <p data-testid="review-report">{detail?.report_id}</p>
        <button type="button" onClick={() => onReject({ reason: 'trùng' })}>Từ chối báo cáo</button>
      </div>
    ) : null,
}))
vi.mock('../../feature/faults/faultAPI', () => ({ default: { getFaults: vi.fn() }, faultAPI: {} }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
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

const ScheduleStub = () => {
  const { state, search } = useLocation()
  return (
    <>
      <p data-testid="schedule-state">{JSON.stringify(state)}</p>
      <p data-testid="schedule-query">{search}</p>
    </>
  )
}

const renderDashboard = () => renderWithSagaStore(
  <MemoryRouter initialEntries={['/dashboard']}>
    <Routes>
      <Route path="/dashboard" element={<ManagerDashboardPage />} />
      <Route path="/citizen-reports" element={<QueueStub />} />
      <Route path="/work-schedule" element={<ScheduleStub />} />
    </Routes>
  </MemoryRouter>,
  {
    reducers: {
      dashboard: dashboardReducer,
      faults: faultReducer,
      iotMonitor: iotMonitorReducer,
      citizenReports: citizenReportsReducer,
      assets: assetReducer,
    },
    sagas: [dashboardSaga, citizenReportsSaga],
  }
)

// Trang lớn: máy tải nặng thì quá 5 giây mặc định, và một test quá giờ kéo hỏng các test sau
vi.setConfig({ testTimeout: 20_000 })

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('Dashboard Quản lý · tự cập nhật báo cáo QR', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const slot = document.createElement('div')
    slot.id = 'ops-topbar-slot'
    document.body.appendChild(slot)
    api.fetchSegmentsListOrNull.mockResolvedValue(['seg-1', 'seg-2'].map((segment_id) => ({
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
    api.fetchWarrantyOrNull.mockResolvedValue({
      today: '2026-12-02', expiring_within_days: 30, page: 1, page_size: 100, total: 0, items: [],
    })
    api.fetchFaultsListOrNull.mockResolvedValue([])
    api.fetchFixtureStatusOrNull.mockResolvedValue({
      as_of: '2026-12-02T10:00:00Z', as_of_night: null, group_by: ['segment'], rows: [],
    })
    api.fetchDashboardPoles.mockResolvedValue([])
    api.fetchDashboardUnlocatedPoles.mockResolvedValue({ page: 1, page_size: 200, total: 0, items: [] })
    api.fetchBusyGpsPoleIds.mockResolvedValue([])
    api.fetchRepairTimelinessOrNull.mockResolvedValue(null)
    api.fetchOpenWorkOrders.mockReset().mockResolvedValue({ total: 0, items: [] })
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
    expect(screen.getByText(/30 ngày gần nhất, Tuyến seg-2/)).toBeInTheDocument()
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

  it('bấm tiêu đề bảng cột bị báo thì xếp lại, bấm lần ba về thứ tự backend', async () => {
    const stats = screeningStats('cv_off')
    stats.sources[0] = {
      ...stats.sources[0],
      top_poles: ['2026-11-30', '2026-12-20', '2026-12-06'].map((last_night_of, i) => ({
        pole_id: `POLE-000${i + 1}`,
        segment_id: null,
        reports: 1,
        submissions: 1,
        contradicted: 0,
        last_night_of,
        state: 'no_work_order' as const,
      })),
    }
    api.fetchCitizenScreeningStatistics.mockResolvedValue(stats)
    renderDashboard()
    await tick(0)
    const header = () => screen.getByRole('button', { name: 'Đêm gần nhất' })
    const table = () => header().closest('table')!
    const rows = () => Array.from(table().querySelectorAll('tbody tr td:first-child'), (td) => td.textContent)

    fireEvent.click(header())
    expect(rows()).toEqual(['POLE-0002', 'POLE-0003', 'POLE-0001'])
    expect(header().closest('th')).toHaveAttribute('aria-sort', 'descending')
    fireEvent.click(header())
    expect(rows()).toEqual(['POLE-0001', 'POLE-0003', 'POLE-0002'])
    expect(header().closest('th')).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(header())
    expect(rows()).toEqual(['POLE-0001', 'POLE-0002', 'POLE-0003'])
    expect(header().closest('th')).not.toHaveAttribute('aria-sort')
  })

  const clickPoleRow = async (state: string) => {
    const stats = screeningStats('cv_off')
    stats.sources[0] = {
      ...stats.sources[0],
      top_poles: [{
        pole_id: 'POLE-0001', segment_id: null, reports: 1, submissions: 1, contradicted: 0,
        last_night_of: '2026-12-01', state: state as never,
      }],
    }
    api.fetchCitizenScreeningStatistics.mockResolvedValue(stats)
    renderDashboard()
    await tick(0)
    fireEvent.click(screen.getByRole('button', { name: 'POLE-0001' }))
    await tick(0)
  }
  const poleFault = (fault_id: string, over: object) => ({
    fault_id, pole_id: 'POLE-0001', fault_type: 'lamp_out', severity: 'high',
    detected_at: '2026-12-01T12:00:00Z', work_order_id: null, ...over,
  })
  const poleFaults = (...items: object[]) =>
    vi.mocked(faultAPI.getFaults).mockReset().mockResolvedValue({ page: 1, page_size: 200, total: items.length, items } as never)

  const poleReport = (report_id: string, over: object = {}) => ({
    report_id, pole_id: 'POLE-0001', status: 'pending', night_of: '2026-12-01',
    submission_count: 1, photo_count: 1, kinds: ['lamp_out'], ...over,
  })
  const poleReports = (...items: object[]) =>
    vi.mocked(citizenReportsAPI.list).mockReset().mockResolvedValue({ page: 1, page_size: 200, total: items.length, items } as never)

  it('bấm cột chờ duyệt có một báo cáo thì mở thẳng popup duyệt, không rời Dashboard', async () => {
    poleReports(poleReport('CR-0001'))
    vi.mocked(citizenReportsAPI.detail).mockResolvedValue({ report_id: 'CR-0001' } as never)
    await clickPoleRow('awaiting_review')
    expect(citizenReportsAPI.list).toHaveBeenCalledWith(
      expect.objectContaining({ pole_id: 'POLE-0001', status: 'pending' })
    )
    expect(screen.getByRole('dialog', { name: 'Duyệt báo cáo' })).toBeInTheDocument()
    expect(screen.getByTestId('review-report')).toHaveTextContent('CR-0001')
    expect(screen.queryByTestId('queue-query')).not.toBeInTheDocument()
  })

  it('cột chờ duyệt có hai báo cáo thì cho chọn trước khi mở popup', async () => {
    poleReports(poleReport('CR-0001'), poleReport('CR-0002', { night_of: '2026-12-02' }))
    vi.mocked(citizenReportsAPI.detail).mockResolvedValue({ report_id: 'CR-0002' } as never)
    await clickPoleRow('awaiting_review')
    const picker = screen.getByRole('dialog', { name: 'Chọn báo cáo' })
    fireEvent.click(within(picker).getByText(/CR-0002/))
    await tick(0)
    expect(screen.queryByRole('dialog', { name: 'Chọn báo cáo' })).not.toBeInTheDocument()
    expect(screen.getByTestId('review-report')).toHaveTextContent('CR-0002')
  })

  it('bấm cột không có sự cố thì mở các báo cáo đã quyết của cột đó', async () => {
    poleReports(poleReport('CR-0009', { status: 'rejected' }))
    vi.mocked(citizenReportsAPI.detail).mockResolvedValue({ report_id: 'CR-0009' } as never)
    await clickPoleRow('no_fault')
    expect(citizenReportsAPI.list).toHaveBeenCalledWith(
      expect.objectContaining({ pole_id: 'POLE-0001', status: 'accepted,merged,rejected' })
    )
    expect(screen.getByTestId('review-report')).toHaveTextContent('CR-0009')
  })

  it('duyệt xong trong popup thì tải lại số liệu báo cáo QR', async () => {
    poleReports(poleReport('CR-0001'))
    vi.mocked(citizenReportsAPI.detail).mockResolvedValue({ report_id: 'CR-0001' } as never)
    vi.mocked(citizenReportsAPI.reject).mockResolvedValue({ report_id: 'CR-0001' } as never)
    await clickPoleRow('awaiting_review')
    const before = api.fetchCitizenScreeningStatistics.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối báo cáo' }))
    await tick(0)
    expect(citizenReportsAPI.reject).toHaveBeenCalledWith('CR-0001', { reason: 'trùng' })
    expect(api.fetchCitizenScreeningStatistics.mock.calls.length).toBeGreaterThan(before)
  })

  it('cột chờ duyệt mà báo cáo đã được xử lý ở nơi khác thì báo và tải lại số liệu', async () => {
    vi.mocked(toast.info).mockClear()
    poleReports()
    await clickPoleRow('awaiting_review')
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('vừa đổi'))
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(2)
  })

  it('bấm cột đã có phiếu thì mở đúng phiếu, kể cả khi nhiều sự cố chung một phiếu', async () => {
    poleFaults(
      poleFault('FAULT-0001', { fault_status: 'confirmed', work_order_id: 'WO-0007' }),
      poleFault('FAULT-0002', { fault_status: 'detected', work_order_id: 'WO-0007' }),
      poleFault('FAULT-0003', { fault_status: 'resolved', work_order_id: 'WO-0001' }),
    )
    await clickPoleRow('has_work_order')
    expect(screen.getByTestId('opened-order')).toHaveTextContent('WO-0007')
    expect(faultAPI.getFaults).toHaveBeenCalledWith(expect.objectContaining({ pole_id: 'POLE-0001' }))
  })

  it('bấm cột chưa có phiếu mà có hai sự cố thì cho chọn, chỉ gồm sự cố chưa vào phiếu', async () => {
    poleFaults(
      poleFault('FAULT-0001', { fault_status: 'detected' }),
      poleFault('FAULT-0002', { fault_status: 'confirmed' }),
      poleFault('FAULT-0003', { fault_status: 'confirmed', work_order_id: 'WO-0007' }),
    )
    await clickPoleRow('no_work_order')
    const picker = screen.getByRole('dialog', { name: 'Chọn sự cố' })
    expect(within(picker).getByText(/FAULT-0001/)).toBeInTheDocument()
    expect(within(picker).getByText(/FAULT-0002/)).toBeInTheDocument()
    expect(within(picker).queryByText(/FAULT-0003/)).not.toBeInTheDocument()
    fireEvent.click(within(picker).getByText(/FAULT-0002/))
    await tick(0)
    expect(screen.queryByRole('dialog', { name: 'Chọn sự cố' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Tạo lịch (kiểm tra|sửa chữa) ngay/ })).toBeInTheDocument()
  })

  it('tình trạng đã đổi ở nơi khác thì báo và tải lại số liệu', async () => {
    vi.mocked(toast.info).mockClear()
    poleFaults()
    await clickPoleRow('no_work_order')
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('vừa đổi'))
    expect(api.fetchCitizenScreeningStatistics).toHaveBeenCalledTimes(2)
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

  const fixtureRow = (counts: object) => ({
    as_of: '2026-12-02T10:00:00Z',
    group_by: ['segment'],
    rows: [{
      data_source: 'field', commune_id: null, segment_id: 'seg-1', pole_count: 5, normal: 0, dim: 0, out: 0,
      unknown: 0, never_surveyed: 0, unassigned_segment_pole_count: 0, ...counts,
    }],
  })
  const prefill = () => JSON.parse(screen.getByTestId('prefill').textContent!)

  it('bấm "chưa quét" mở form ngay trên Dashboard, chọn sẵn mọi cột chưa có phiếu; tải lỗi thì báo và bấm lại được', async () => {
    vi.mocked(toast.error).mockClear()
    vi.mocked(toast.info).mockClear()
    api.fetchFixtureStatusOrNull.mockResolvedValue(fixtureRow({ normal: 1, unknown: 4, never_surveyed: 4 }) as never)
    const noGps = (pole_id: string, segment_id: string | null) => ({ pole_id, segment_id, location: null })
    api.fetchDashboardUnlocatedPoles.mockResolvedValue({
      page: 1, page_size: 200, total: 2, items: [noGps('POLE-1', 'seg-1'), noGps('POLE-9', null)],
    } as never)
    api.fetchBusyGpsPoleIds.mockResolvedValue(['POLE-3'])
    const getPoles = vi.mocked(mapAPI.getPoles)
    let unknownCalls = 0
    getPoles.mockReset().mockImplementation(async ({ status }) => {
      if (status !== 'unknown') return { features: [] }
      if (unknownCalls++ === 0) throw new Error('500')
      return { features: ['POLE-2', 'POLE-3'].map((pole_id) => ({ properties: { pole_id } })) } as never
    })

    renderDashboard()
    await tick(0)
    expect(screen.getByText('1 cột thiếu GPS chưa gán tuyến')).toBeInTheDocument()
    expect(unknownCalls).toBe(0)

    const chip = screen.getByRole('button', { name: '4 chưa quét' })
    fireEvent.click(chip)
    expect(chip).toBeDisabled()
    await tick(0)
    expect(getPoles).toHaveBeenLastCalledWith(expect.objectContaining({ segment_id: 'seg-1', status: 'unknown' }))
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Không tải được danh sách cột chưa quét'))
    expect(screen.queryByRole('dialog', { name: 'Tạo sự vụ' })).toBeNull()

    fireEvent.click(chip)
    await tick(0)
    expect(prefill()).toEqual({
      initialPhase: 'pole_gps_update',
      initialSegmentId: 'seg-1',
      initialPoleIds: ['POLE-1', 'POLE-2'],
    })
    expect(toast.info).toHaveBeenCalledWith('Đã bỏ qua 1 cột đang có phiếu cập nhật.')
    expect(screen.queryByTestId('schedule-state')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng form' }))
    expect(screen.queryByRole('dialog', { name: 'Tạo sự vụ' })).toBeNull()
  })

  it('"chưa quét": cột thiếu GPS nằm ngoài 200 cột đầu của xã vẫn được chọn; tuyến thật sự hết cột thì mới báo hết', async () => {
    vi.mocked(toast.info).mockClear()
    api.fetchFixtureStatusOrNull.mockResolvedValue(fixtureRow({ unknown: 2, never_surveyed: 2 }) as never)
    const noGps = (n: number, segment_id: string) => ({ pole_id: `POLE-${n}`, segment_id, location: null })
    const all = [...Array.from({ length: 200 }, (_, i) => noGps(i, 'seg-2')), noGps(900, 'seg-1'), noGps(901, 'seg-1')]
    api.fetchDashboardUnlocatedPoles.mockImplementation(async (page = 1) =>
      ({ page, page_size: 200, total: all.length, items: all.slice((page - 1) * 200, page * 200) }) as never
    )
    vi.mocked(mapAPI.getPoles).mockReset().mockResolvedValue({ features: [] } as never)
    renderDashboard()
    await tick(0)
    fireEvent.click(screen.getByRole('button', { name: '2 chưa quét' }))
    await tick(0)
    expect(prefill().initialPoleIds).toEqual(['POLE-900', 'POLE-901'])
    fireEvent.click(screen.getByRole('button', { name: 'Đóng form' }))

    api.fetchDashboardUnlocatedPoles.mockResolvedValue({ page: 1, page_size: 200, total: 0, items: [] })
    fireEvent.click(screen.getByRole('button', { name: '2 chưa quét' }))
    await tick(0)
    expect(toast.info).toHaveBeenLastCalledWith(expect.stringContaining('không còn cột chưa quét'))
    expect(screen.queryByRole('dialog', { name: 'Tạo sự vụ' })).toBeNull()
  })

  it('tab "Cột chưa quét": liệt kê theo tuyến, tạo lịch cả tuyến hoặc một cột, không tính vào "Tất cả"', async () => {
    api.fetchFixtureStatusOrNull.mockResolvedValue(fixtureRow({ unknown: 3 }) as never)
    const noGps = (pole_id: string, segment_id: string | null) => ({ pole_id, segment_id, location: null })
    api.fetchDashboardUnlocatedPoles.mockResolvedValue({
      page: 1, page_size: 200, total: 2, items: [noGps('POLE-1', 'seg-1'), noGps('POLE-9', null)],
    } as never)
    api.fetchBusyGpsPoleIds.mockResolvedValue(['POLE-3'])
    let isDown = true
    vi.mocked(mapAPI.getPoles).mockReset().mockImplementation(async ({ status }) => {
      if (status !== 'unknown') return { features: [] }
      if (isDown) throw new Error('500')
      return { features: ['POLE-2', 'POLE-3'].map((pole_id) => ({ properties: { pole_id, segment_id: 'seg-1' } })) } as never
    })
    renderDashboard()
    await tick(0)
    expect(screen.queryByRole('tab', { name: /Sáng yếu/ })).toBeNull()
    const tab = screen.getByRole('tab', { name: /Cột chưa quét/ })
    expect(tab).toHaveTextContent('Cột chưa quét3')
    expect(mapAPI.getPoles).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'unknown' }))

    fireEvent.click(tab)
    await tick(0)
    expect(screen.getByText(/Không tải được danh sách cột chưa quét/)).toBeInTheDocument()
    isDown = false
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    await tick(0)

    expect(tab).toHaveTextContent('Cột chưa quét4')
    expect(within(tab.parentElement!).getByRole('tab', { name: /Tất cả/ })).toHaveTextContent('Tất cả0')
    const route = within(screen.getByRole('region', { name: 'Tuyến seg-1' }))
    const sectionOf = (poleId: string) => route.getByText(poleId).closest('ul')?.parentElement
    expect(sectionOf('POLE-1')).toHaveTextContent('Thiếu GPS (1)')
    expect(sectionOf('POLE-2')).toHaveTextContent('Có GPS, chưa có trạng thái đèn (1)')
    expect(sectionOf('POLE-3')).toHaveTextContent('Đang có phiếu (1)')
    expect(route.queryByRole('button', { name: 'POLE-3' })).toBeNull()

    // Không chọn cột nào thì tạo lịch cho mọi cột chưa có phiếu
    fireEvent.click(route.getByRole('button', { name: 'Tạo lịch 2 cột' }))
    expect(prefill()).toEqual({
      initialPhase: 'pole_gps_update', initialSegmentId: 'seg-1', initialPoleIds: ['POLE-1', 'POLE-2'],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Đóng form' }))
    fireEvent.click(route.getByRole('button', { name: 'POLE-2' }))
    expect(route.getByRole('button', { name: 'POLE-2' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(route.getByRole('button', { name: 'Tạo lịch 1 cột' }))
    expect(prefill().initialPoleIds).toEqual(['POLE-2'])
    fireEvent.click(screen.getByRole('button', { name: 'Đóng form' }))
    fireEvent.click(route.getByRole('button', { name: 'Bỏ chọn' }))
    expect(route.getByRole('button', { name: 'Tạo lịch 2 cột' })).toBeInTheDocument()

    // Cột chưa gán tuyến: chỉ xem, không tạo lịch được
    fireEvent.click(screen.getByRole('button', { name: /Chưa gán tuyến/ }))
    const unassigned = within(screen.getByRole('region', { name: 'Chưa gán tuyến' }))
    expect(unassigned.getByText(/Cần gán tuyến trước khi lập lịch/)).toBeInTheDocument()
    expect(unassigned.getByText('POLE-9')).toBeInTheDocument()
    expect(unassigned.queryByRole('button')).toBeNull()
  })

  it('tab "Cột chưa quét": vừa tạo phiếu thì cột chuyển sang "Đang có phiếu"', async () => {
    vi.mocked(mapAPI.getPoles).mockReset().mockImplementation(async ({ status }) =>
      ({ features: status === 'unknown' ? [{ properties: { pole_id: 'POLE-2', segment_id: 'seg-1' } }] : [] }) as never
    )
    const { store } = renderDashboard()
    await tick(0)
    fireEvent.click(screen.getByRole('tab', { name: /Cột chưa quét/ }))
    await tick(0)
    expect(screen.getByRole('button', { name: 'Tạo lịch 1 cột' })).toBeInTheDocument()
    api.fetchBusyGpsPoleIds.mockResolvedValue(['POLE-2'])
    act(() => {
      store.dispatch(createWorkOrderSuccess({} as never))
    })
    await tick(0)
    expect(screen.getByText('Các cột này đều đã có phiếu.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tạo lịch 1 cột/ })).toBeNull()
  })

  const faultyPole = (pole_id: string, fixture_status: 'out' | 'dim') => ({
    properties: { pole_id, segment_id: 'seg-1', fixture_status },
  })

  it('có cột mất sáng nhưng chưa ghi nhận sự cố nào: mở phiếu khảo sát cho tuyến đó', async () => {
    vi.mocked(toast.info).mockClear()
    api.fetchFixtureStatusOrNull.mockResolvedValue(fixtureRow({ out: 2 }) as never)
    vi.mocked(mapAPI.getPoles).mockReset().mockResolvedValue({
      features: [faultyPole('POLE-1', 'out'), faultyPole('POLE-2', 'out')],
    } as never)
    renderDashboard()
    await tick(0)
    expect(screen.getByText(/^2 mất sáng/)).toHaveTextContent('2 mất sáng (2 chưa có sự cố)')
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phiếu khảo sát' }))
    expect(prefill()).toEqual({ initialPhase: 'survey', initialSegmentId: 'seg-1' })
    // Nút đã ghi rõ "Tạo phiếu khảo sát" nên không bật thêm thông báo
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('nút cạnh "mất sáng" / "sáng yếu": ghi đúng số cột sẽ chọn sẵn và giải thích phần còn lại; hết việc thì mở phiếu', async () => {
    vi.mocked(toast.info).mockClear()
    api.fetchFixtureStatusOrNull.mockResolvedValue(fixtureRow({ out: 4, dim: 1 }) as never)
    const fault = (n: number, over: object) => ({
      fault_id: `F-${n}`, pole_id: `POLE-${n}`, segment_id: 'seg-1', fault_type: 'lamp_out', fault_status: 'confirmed',
      severity: 'high', detected_at: '2026-12-01T10:00:00Z', ...over,
    })
    api.fetchFaultsListOrNull.mockResolvedValue([
      fault(1, {}),
      fault(2, {}),
      fault(3, { fault_status: 'detected' }),
      fault(4, { work_order_id: 'WO-1' }),
      fault(5, { segment_id: 'seg-2' }),
      fault(6, { fault_type: 'lamp_dim', work_order_id: 'WO-2' }),
    ] as never)
    vi.mocked(mapAPI.getPoles).mockReset().mockResolvedValue({
      features: [1, 2, 3, 4].map((n) => faultyPole(`POLE-${n}`, 'out')).concat(faultyPole('POLE-6', 'dim')),
    } as never)
    renderDashboard()
    await tick(0)

    expect(screen.getByText(/^4 mất sáng/)).toHaveTextContent('4 mất sáng (1 đã có phiếu, 1 chờ kiểm tra)')
    expect(mapAPI.getPoles).toHaveBeenCalledWith(expect.objectContaining({ status: 'out,dim', segment_id: undefined }))
    fireEvent.click(screen.getByRole('button', { name: 'Tạo lịch 2 cột' }))
    expect(prefill()).toMatchObject({
      initialPhase: 'repair',
      initialSegmentId: 'seg-1',
      initialPoleIds: ['POLE-1', 'POLE-2'],
      initialFaultIds: ['F-1', 'F-2'],
    })
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('Còn 1 sự cố mất sáng phải kiểm tra trước'))
    fireEvent.click(screen.getByRole('button', { name: 'Đóng form' }))

    expect(screen.getByText(/^1 sáng yếu/)).toHaveTextContent('1 sáng yếu (1 đã có phiếu)')
    // Đã có nút "Xem phiếu" thì chữ "1 đã có phiếu" không bấm được, tránh hai lối giống nhau
    expect(screen.getAllByRole('button', { name: '1 đã có phiếu' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Xem phiếu' }))
    expect(screen.getByTestId('opened-order')).toHaveTextContent('WO-2')
  })

  it('cột đã có phiếu vẫn mở được phiếu khi còn cột phải lập lịch; hai phiếu thì chọn trong menu', async () => {
    api.fetchFixtureStatusOrNull.mockResolvedValue(fixtureRow({ out: 3 }) as never)
    const fault = (n: number, over: object) => ({
      fault_id: `F-${n}`, pole_id: `POLE-${n}`, segment_id: 'seg-1', fault_type: 'lamp_out', fault_status: 'confirmed',
      severity: 'high', detected_at: '2026-12-01T10:00:00Z', ...over,
    })
    api.fetchFaultsListOrNull.mockResolvedValue([
      fault(1, {}),
      fault(2, { work_order_id: 'WO-1' }),
      fault(3, { work_order_id: 'WO-2' }),
    ] as never)
    vi.mocked(mapAPI.getPoles).mockReset().mockResolvedValue({
      features: [1, 2, 3].map((n) => faultyPole(`POLE-${n}`, 'out')),
    } as never)
    renderDashboard()
    await tick(0)

    expect(screen.getByRole('button', { name: 'Tạo lịch 1 cột' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '2 đã có phiếu' }))
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Phiếu WO-1', 'Phiếu WO-2'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Phiếu WO-2' }))
    expect(screen.getByTestId('opened-order')).toHaveTextContent('WO-2')
  })

  it('"Cần xử lý ngay": bấm một sự cố thì mở form ngay trên Dashboard, không chuyển trang', async () => {
    api.fetchFaultsListOrNull.mockResolvedValue([{
      fault_id: 'F-1', pole_id: 'POLE-1', segment_id: 'seg-1', fault_type: 'lamp_out', fault_status: 'detected',
      severity: 'high', detected_at: '2026-12-01T10:00:00Z', note: 'Tắt cả đêm',
    }] as never)
    renderDashboard()
    await tick(0)
    fireEvent.click(screen.getAllByTitle('Tạo lịch kiểm tra ngay')[0])
    expect(prefill()).toEqual({
      initialPhase: 'inspection',
      initialSegmentId: 'seg-1',
      initialPoleIds: ['POLE-1'],
      initialFaultIds: ['F-1'],
      initialTitle: 'Kiểm tra sự cố mất sáng - Cột POLE-1',
      initialNotes: '[Khảo sát hiện trường ghi nhận]: Tắt cả đêm',
    })
    expect(screen.queryByTestId('schedule-state')).toBeNull()
  })

  it('thẻ "Phiếu quá hạn" mở danh sách phiếu quá hạn, tải lỗi thì tải lại được, bấm phiếu thì mở đúng phiếu trên lịch', async () => {
    api.fetchRepairTimelinessOrNull.mockResolvedValue({
      from: '2026-11-03', to: '2026-12-02', as_of: '2026-12-02T10:00:00Z', group_by: [],
      rows: [{
        commune_id: null, completed: 7, on_time: 6, late: 1, no_due_date: 0, on_time_rate: 0.8571, open_overdue: 2,
      }],
    })
    const order = (work_order_id: string, due_date: string, scheduled_date: string | null) => ({
      work_order_id, due_date, scheduled_date, title: `Sửa ${work_order_id}`, segment_id: 'seg-1', wo_status: 'assigned',
      assigned_to: 'u1', assigned_to_name: 'Kỹ sư A',
    })
    api.fetchOpenWorkOrders.mockRejectedValueOnce(new Error('500')).mockRejectedValueOnce(new Error('500')).mockResolvedValue({
      total: 3,
      items: [
        order('WO-1', '2026-12-01', '2026-12-01'),
        order('WO-2', '2026-11-20', null),
        order('WO-3', '2026-12-02', '2026-12-02'),
      ],
    } as never)
    renderDashboard()
    await tick(0)
    expect(screen.getByRole('button', { name: /Phiếu quá hạn/ })).toHaveTextContent('Không tải được')

    fireEvent.click(screen.getByRole('button', { name: /Phiếu quá hạn/ }))
    await tick(0)
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại phiếu' }))
    await tick(0)

    expect(screen.getByText('Đang quá hạn').parentElement).toHaveTextContent('2phiếuPhạm vi: tất cả tuyến')
    expect(screen.getByText('Trễ lâu nhất').parentElement).toHaveTextContent('12ngày')
    expect(screen.getByText('6 đúng hạn · 1 trễ · 0 không gắn hạn')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Sửa WO-/ }).map((b) => b.textContent)).toEqual([
      expect.stringContaining('12ngày trễ'),
      expect.stringContaining('1ngày trễ'),
    ])
    // Phiếu chưa xếp ngày trễ lâu nhất vẫn mở được
    const unscheduled = screen.getByRole('button', { name: /Sửa WO-2/ })
    expect(unscheduled).toHaveTextContent('Chưa xếp ngày')
    fireEvent.click(unscheduled)
    expect(screen.getByTestId('opened-order')).toHaveTextContent('WO-2')
  })

  it('danh sách tuyến: tuyến cần chú ý lên đầu, hiện 8 tuyến, bấm "Xem thêm" thì hiện hết', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `seg-${i + 1}`)
    const [template] = (await api.fetchSegmentsListOrNull())!
    api.fetchSegmentsListOrNull.mockResolvedValue(
      ids.map((segment_id) => ({ ...template, segment_id, segment_name: `Tuyến ${segment_id}` }))
    )
    const problems: Record<string, object> = { 'seg-8': { unknown: 5 }, 'seg-9': { dim: 1 }, 'seg-10': { out: 1 } }
    api.fetchFixtureStatusOrNull.mockResolvedValue({
      as_of: '2026-12-02T10:00:00Z',
      as_of_night: null,
      group_by: ['segment'],
      rows: ids.map((segment_id) => ({
        data_source: 'field', commune_id: null, segment_id, pole_count: 6, normal: 1, dim: 0, out: 0,
        unknown: 0, never_surveyed: 0, unassigned_segment_pole_count: 0, ...problems[segment_id],
      })),
    })
    const { container } = renderDashboard()
    await tick(0)
    const rows = () =>
      Array.from(container.querySelectorAll('#dashboard-charts ul.space-y-4 > li')).map(
        (li) => li.querySelector('span')?.textContent
      )
    // Giữa vòng tròn: 10 cột sáng trên tổng 60 cột
    expect(screen.getByText('sáng bình thường').previousElementSibling).toHaveTextContent('17%')
    expect(rows()).toHaveLength(8)
    expect(rows().slice(0, 4)).toEqual(['Tuyến seg-10', 'Tuyến seg-9', 'Tuyến seg-8', 'Tuyến seg-1'])
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 2 tuyến' }))
    expect(rows()).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn' }))
    expect(rows()).toHaveLength(8)
  })

  it('báo cáo PDF: chỉ tính sự cố còn mở, có phiếu quá hạn, cột thiếu GPS kể cả cột đang có phiếu; đổi tuyến chỉ đổi báo cáo, không đổi dashboard', async () => {
    const fault = (fault_id: string, fault_type: string, fault_status: string) => ({
      fault_id, fault_type, fault_status, segment_id: 'seg-1', severity: 'high', detected_at: '2026-12-01T10:00:00Z',
    })
    api.fetchFaultsListOrNull.mockResolvedValue([
      fault('F-1', 'lamp_out', 'detected'),
      fault('F-2', 'lamp_out', 'in_progress'),
      fault('F-3', 'lamp_out', 'verified'),
      fault('F-4', 'lamp_dim', 'rejected'),
    ] as never)
    api.fetchDashboardUnlocatedPoles.mockResolvedValue({
      page: 1, page_size: 200, total: 2,
      items: ['POLE-1', 'POLE-2'].map((pole_id) => ({ pole_id, segment_id: 'seg-1', location: null })),
    } as never)
    api.fetchBusyGpsPoleIds.mockResolvedValue(['POLE-2'])
    api.fetchRepairTimelinessOrNull.mockResolvedValue({
      from: '2026-11-03', to: '2026-12-02', as_of: '2026-12-02T10:00:00Z', group_by: [],
      rows: [{
        commune_id: null, completed: 4, on_time: 3, late: 1, no_due_date: 0, on_time_rate: 0.75, open_overdue: 1,
      }],
    })
    let finishOrders = (_: unknown) => {}
    const { store } = renderDashboard()
    await tick(0)

    api.fetchOpenWorkOrders.mockReturnValueOnce(new Promise((resolve) => { finishOrders = resolve }) as never)
    fireEvent.click(screen.getByRole('button', { name: /Xuất báo cáo/ }))
    await tick(0)
    expect(screen.getByRole('button', { name: 'Tải PDF' })).toBeDisabled()
    finishOrders({
      total: 1,
      items: [{ work_order_id: 'WO-1', title: 'Sửa WO-1', due_date: '2026-12-01', segment_id: 'seg-1', wo_status: 'open' }],
    })
    await tick(0)
    expect(screen.getByRole('button', { name: 'Tải PDF' })).toBeEnabled()

    const report = within(screen.getByRole('region', { name: 'Xem trước báo cáo' }))
    // "Đang sửa" còn có ở mục báo cáo QR phía sau, nên lấy ô đầu tiên
    const value = (label: string) => report.getAllByText(label)[0].nextElementSibling
    expect(value('Đang mở')).toHaveTextContent('2')
    expect(value('Chờ xác nhận')).toHaveTextContent('1')
    expect(value('Đang sửa')).toHaveTextContent('1')
    expect(report.getByText('2 cột chưa có tọa độ GPS.')).toBeInTheDocument()
    expect(report.getByText('Sửa WO-1').closest('tr')).toHaveTextContent('1 ngày')
    expect(report.getByText(/Tỷ lệ đúng hạn: 75%/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Tuyến báo cáo'), { target: { value: 'seg-2' } })
    await tick(0)
    expect(api.fetchOpenWorkOrders).toHaveBeenLastCalledWith(expect.objectContaining({ segment_id: 'seg-2' }))
    expect(report.getByText('Không có phiếu nào quá hạn.')).toBeInTheDocument()
    expect(value('Đang mở')).toHaveTextContent('0')
    // Dashboard phía sau vẫn ở "Tất cả các tuyến" với số liệu cũ
    expect(screen.getByTitle('Lọc theo tuyến đường')).toHaveTextContent('Tất cả các tuyến')
    expect(screen.getByRole('button', { name: /Sự cố đang mở/ })).toHaveTextContent('1 chưa phân lịch')
    expect(store.getState().dashboard).toMatchObject({ repairSlaScope: 'all', citizenScreeningScope: 'all' })
  })

  it('hơn 100 sự cố: tải thêm sự cố còn mở cũ hơn, không đếm trùng', async () => {
    const fault = (n: number, fault_status: string) => ({
      fault_id: `F-${n}`, fault_type: 'lamp_out', fault_status, segment_id: 'seg-1', detected_at: '2026-11-20T10:00:00Z',
    })
    const recent = Array.from({ length: 100 }, (_, i) => fault(i, i < 98 ? 'verified' : 'detected'))
    api.fetchFaultsListOrNull.mockImplementation(async (params) =>
      (params.status ? [recent[98], recent[99], fault(500, 'detected')] : recent) as never
    )
    renderDashboard()
    await tick(0)
    expect(api.fetchFaultsListOrNull).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'detected,confirmed,in_progress', page: 1, page_size: 200 })
    )
    expect(screen.getByRole('button', { name: /Sự cố đang mở/ })).toHaveTextContent('3 chưa phân lịch')
  })

  const openFault = (fault_id: string) =>
    ({
      fault_id, fault_type: 'lamp_out', fault_status: 'detected', segment_id: 'seg-1', detected_at: '2026-12-01T10:00:00Z',
    }) as never
  const faultKpi = () => screen.getByRole('button', { name: /Sự cố đang mở/ })

  it('API chậm hơn nhịp 5 giây thì dashboard vẫn cập nhật, không gọi chồng lượt', async () => {
    api.fetchFaultsListOrNull.mockResolvedValue([openFault('A')])
    renderDashboard()
    await tick(0)
    expect(faultKpi()).toHaveTextContent('1 chưa phân lịch')

    api.fetchFaultsListOrNull.mockResolvedValue([openFault('A'), openFault('B')])
    api.fetchBusyGpsPoleIds.mockClear()
    api.fetchBusyGpsPoleIds.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve([]), 6000)))
    await tick(5000)
    await tick(5000)
    expect(api.fetchBusyGpsPoleIds).toHaveBeenCalledTimes(1)
    await tick(1000)
    expect(faultKpi()).toHaveTextContent('2 chưa phân lịch')
  })

  it('làm mới lỗi thì giữ số cũ, lỗi 3 lượt liên tiếp mới báo, tải được lại thì hết báo', async () => {
    api.fetchFaultsListOrNull.mockResolvedValue([openFault('A')])
    renderDashboard()
    await tick(0)
    api.fetchFaultsListOrNull.mockResolvedValue(null)
    await tick(5000)
    expect(faultKpi()).toHaveTextContent('1 chưa phân lịch')
    expect(screen.queryByText(/Đang hiện số cũ/)).not.toBeInTheDocument()
    await tick(5000)
    await tick(5000)
    expect(screen.getByText(/Đang hiện số cũ/).closest('p')).toHaveTextContent('sự cố')
    expect(faultKpi()).toHaveTextContent('1 chưa phân lịch')

    api.fetchFaultsListOrNull.mockResolvedValue([])
    await tick(5000)
    expect(screen.queryByText(/Đang hiện số cũ/)).not.toBeInTheDocument()
    expect(faultKpi()).toHaveTextContent('không có sự cố')
  })

  it('lỗi ngay lần tải đầu thì không hiện số 0, bấm "Tải lại số liệu" thì có số', async () => {
    api.fetchFaultsListOrNull.mockResolvedValue(null)
    renderDashboard()
    await tick(0)
    expect(faultKpi()).toHaveTextContent('-Không tải được')
    expect(screen.queryByText('Không có sự cố cần xử lý')).not.toBeInTheDocument()
    expect(screen.getByText(/Chưa tải được:/).closest('p')).toHaveTextContent('sự cố')

    api.fetchFaultsListOrNull.mockResolvedValue([openFault('A')])
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại số liệu' }))
    await tick(0)
    expect(faultKpi()).toHaveTextContent('1 chưa phân lịch')
    expect(screen.queryByText(/Chưa tải được:/)).not.toBeInTheDocument()
  })

  it('modal chi tiết đang mở cập nhật theo dữ liệu mới: kỹ sư vừa kết luận IoT đo sai thì hết nút từ chối và tạo lịch', async () => {
    const fault = {
      fault_id: 'FAULT-1', fault_type: 'current_anomaly', fault_status: 'detected', source_channel: 'iot',
      iot_anomaly_code: 'current_drop', origin_node_id: 'NODE-035', allowed_actions: ['confirm', 'reject'],
    }
    api.fetchFaultsListOrNull.mockResolvedValue([fault] as never)
    const { store } = renderDashboard()
    await tick(0)
    fireEvent.click(screen.getByTitle('Bấm vào hàng để xem chi tiết sự cố'))
    expect(screen.getByRole('button', { name: 'Từ chối sự cố' })).toBeInTheDocument()

    api.fetchFaultsListOrNull.mockResolvedValue([{
      ...fault,
      allowed_actions: ['confirm'],
      inspection_reports: [{ work_order_id: 'WO-1', diagnosis: 'iot_measurement_fault', status: 'reported' }],
    }] as never)
    act(() => {
      store.dispatch(fetchDashboardDataRequest())
    })
    await tick(0)
    expect(screen.getByText('Đã báo Admin, đang chờ kiểm tra thiết bị.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Từ chối sự cố' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Tạo lịch/ })).toBeNull()
    expect(screen.queryByTitle('Tạo lịch kiểm tra ngay')).toBeNull()
  })

  it('"Cần xử lý ngay": sự cố IoT hiện mạch điện, không hiện nhật ký kỹ thuật trong ghi chú', async () => {
    api.fetchFaultsListOrNull.mockResolvedValue([{
      fault_id: 'FAULT-1', fault_type: 'current_anomaly', fault_status: 'detected', severity: 'high',
      origin_node_id: 'NODE-035', cabinet_id: 'CAB-016', feeder_id: 'FDR-014', detected_at: '2026-11-20T10:00:00Z',
      note: 'IoT NODE-035, feeder FDR-014: current_when_off',
    }] as never)
    renderDashboard()
    await tick(0)
    const row = screen.getByTitle('Tạo lịch kiểm tra ngay')
    expect(row).toHaveTextContent('NODE-035 • CAB-016')
    expect(row).toHaveTextContent('Mạch FDR-014')
    expect(row).toHaveTextContent('Chờ 12 ngày')
    expect(row).not.toHaveTextContent('current_when_off')
  })
})
