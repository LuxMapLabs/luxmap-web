import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import rootReducer, { type RootState } from '../../redux/rootReducer'
import assetSaga from '../../feature/assets/assetSaga'
import dashboardSaga from '../../feature/dashboard/dashboardSaga'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { createMaintenanceRequest } from '../../feature/assets/assetSlice'
import { verifyWorkOrderSuccess } from '../../feature/work-schedule/workScheduleSlice'
import { MAINTENANCE_REFRESH_MS, ManagerDashboardPage } from '../../pages/dashboard/ManagerDashboardPage'
import {
  addDaysYmd,
  daysUntilDue,
  filterMaintenanceItems,
  isShownOnDashboard,
  maintenanceDueLabel,
  maintenanceProgress,
} from '../../utils/dashboard/maintenanceList'
import { getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'

vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 5_000 })

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../config/apiClient', () => ({ default: http, apiClient: http }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
vi.mock('recharts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('recharts')>()),
  ResponsiveContainer: () => null,
}))

const today = getLocalTodayYmd()
const cabinet = (id: string, daysLeft: number, over: Partial<MaintenanceDueItem> = {}): MaintenanceDueItem => ({
  asset_kind: 'cabinet',
  asset_id: id,
  commune_id: 'COM-001',
  next_maintenance_due: addDaysYmd(today, daysLeft),
  last_maintained_at: '2026-01-10T03:00:00Z',
  active_maintenance_work_order_id: null,
  ...over,
})
const overdue = cabinet('CAB-001', -5, { location: { lat: 10.7769, lng: 106.7009 } })
const dueToday = cabinet('NODE-007', 0, { asset_kind: 'iot_node', cabinet_id: 'CAB-001' })
const held = cabinet('CAB-002', 12, { active_maintenance_work_order_id: 'WO-0123' })

describe('maintenanceList', () => {
  const name = (id?: string | null) => (id === 'CAB-001' ? 'Tủ A - Tỉnh Lộ 8' : id || '-')

  it('tính số ngày theo lịch và ghi nhãn', () => {
    expect(addDaysYmd('2026-12-11', 30)).toBe('2027-01-10')
    expect(daysUntilDue({ ...overdue, next_maintenance_due: '2026-12-01' }, '2026-12-11')).toBe(-10)
    expect(daysUntilDue({ ...overdue, next_maintenance_due: null }, '2026-12-11')).toBeNull()
    expect([-3, 0, 7, null].map(maintenanceDueLabel)).toEqual(['Quá hạn 3 ngày', 'Đến hạn hôm nay', 'Còn 7 ngày', '-'])
  })

  it('đến hạn hôm nay thuộc "Sắp tới"; tìm được theo tên tủ không dấu', () => {
    const ids = (tab: 'all' | 'overdue' | 'soon', q = '') =>
      filterMaintenanceItems([overdue, dueToday, held], tab, q, today, name).map((i) => i.asset_id)
    expect(ids('overdue')).toEqual(['CAB-001'])
    expect(ids('soon')).toEqual(['NODE-007', 'CAB-002'])
    expect(ids('all', 'tinh lo 8')).toEqual(['CAB-001', 'NODE-007'])
  })

  it('tab "Sắp tới" lọc theo số ngày chọn; không vượt quá 90 ngày', () => {
    const far = cabinet('CAB-004', 45)
    const ids = (days: number) =>
      filterMaintenanceItems([overdue, dueToday, held, far], 'soon', '', today, name, days).map((i) => i.asset_id)
    expect(ids(30)).toEqual(['NODE-007', 'CAB-002'])
    expect(ids(60)).toEqual(['NODE-007', 'CAB-002', 'CAB-004'])
    expect(ids(10)).toEqual(['NODE-007'])
    expect(filterMaintenanceItems([cabinet('X', 100)], 'soon', '', today, name, 365)).toHaveLength(0)
    // Quá hạn không phụ thuộc mức lọc
    expect(filterMaintenanceItems([overdue], 'overdue', '', today, name, 30)).toHaveLength(1)
  })

  it('chỉ hiện thiết bị có hạn trong 90 ngày, trừ khi đang có phiếu', () => {
    expect([cabinet('A', 90), cabinet('B', 91), cabinet('C', 0, { next_maintenance_due: null })].map((i) => isShownOnDashboard(i, today))).toEqual([true, false, false])
    const far = { ...held, next_maintenance_due: addDaysYmd(today, 180) }
    expect(isShownOnDashboard(far, today)).toBe(true)
    // Hạn mới còn xa thì chỉ nằm ở "Tất cả"
    expect(filterMaintenanceItems([far], 'all', '', today, name)).toHaveLength(1)
    expect(filterMaintenanceItems([far], 'soon', '', today, name)).toHaveLength(0)
  })

  it('nhãn tiến độ theo trạng thái phiếu', () => {
    expect((['open', 'assigned', 'in_progress', 'done', undefined] as const).map((s) => maintenanceProgress(s).label)).toEqual([
      'Chờ giao kỹ sư',
      'Đã phân lịch',
      'Đang bảo dưỡng',
      'Chờ duyệt nghiệm thu',
      'Đang có phiếu',
    ])
  })
})

let items: MaintenanceDueItem[] = []
let failDue = false
let slowMs = 0
let orders: { work_order_id: string; wo_status: string }[] = []
let history: Record<string, unknown>[] = []
// Bảng của Dashboard đọc đủ 4 trạng thái; form tạo phiếu cũng vậy nhưng chỉ khi mở form
const dueCalls = () =>
  http.get.mock.calls.filter(
    ([url, c]) => url === '/assets/maintenance-due' && c?.params?.status === 'overdue,due,upcoming,unknown'
  )

const LocationProbe = () => {
  const { pathname, state } = useLocation()
  return <pre data-testid="location">{JSON.stringify({ pathname, state })}</pre>
}

const renderPage = () => {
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
  ;[assetSaga, dashboardSaga, workScheduleSaga].forEach((s) => saga.run(s))
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<ManagerDashboardPage />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  )
  return store
}

const openTab = async () => fireEvent.click(await screen.findByRole('tab', { name: /Bảo dưỡng tủ, node/ }))

describe('Dashboard · tab Bảo dưỡng tủ, node', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    items = [overdue, dueToday, held]
    failDue = false
    slowMs = 0
    orders = [{ work_order_id: 'WO-0123', wo_status: 'assigned' }]
    history = []
    http.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === '/assets/maintenance-due') {
        if (failDue) throw { response: { data: { error: { message: 'Máy chủ lỗi' } } } }
        if (slowMs) await new Promise((resolve) => setTimeout(resolve, slowMs))
        return { data: { total: items.length, items } }
      }
      if (url === '/work-orders' && config?.params?.task_kind === 'maintenance') {
        return { data: { total: orders.length, items: orders } }
      }
      if (url === '/assets/maintenance') return { data: { total: history.length, items: history } }
      if (url === '/iot/servers') return { data: [] }
      if (url === '/assets/cabinets') {
        return {
          data: {
            total: 2,
            items: [
              { cabinet_id: 'CAB-001', cabinet_name: 'Tủ A - Tỉnh Lộ 8' },
              { cabinet_id: 'CAB-002', cabinet_name: '' },
            ],
          },
        }
      }
      if (url === '/work-orders/assignees') {
        return { data: { total: 1, items: [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }] } }
      }
      return { data: { total: 0, items: [] } }
    })
    http.post.mockResolvedValue({ data: { work_order_id: 'WO-0200' } })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('mở sẵn tab Bảo dưỡng, đứng trước tab Bảo hành; bấm thẻ bảo hành thì chuyển sang tab Bảo hành', async () => {
    renderPage()
    const care = await screen.findByRole('tab', { name: /Bảo dưỡng tủ, node/ })
    const warranty = screen.getByRole('tab', { name: /Bảo hành bóng đèn/ })
    expect(care.getAttribute('aria-selected')).toBe('true')
    expect(care.compareDocumentPosition(warranty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    Element.prototype.scrollIntoView = vi.fn()
    fireEvent.click(screen.getByTitle('Cuộn xuống bảng theo dõi bảo hành'))
    expect(warranty.getAttribute('aria-selected')).toBe('true')
  })

  it('thẻ KPI bảo dưỡng đếm quá hạn + sắp tới, bấm thì quay về tab Bảo dưỡng', async () => {
    renderPage()
    // CAB-001 quá hạn, NODE-007 đến hạn hôm nay; CAB-002 còn 12 ngày cũng là sắp tới
    expect(await screen.findByText('1 quá hạn')).toBeTruthy()
    const card = screen.getByTitle('Cuộn xuống bảng bảo dưỡng tủ điện, IoT node')
    await waitFor(() => expect(card.textContent).toContain('3'))

    Element.prototype.scrollIntoView = vi.fn()
    fireEvent.click(screen.getByTitle('Cuộn xuống bảng theo dõi bảo hành'))
    fireEvent.click(card)
    expect(screen.getByRole('tab', { name: /Bảo dưỡng tủ, node/ }).getAttribute('aria-selected')).toBe('true')
  })

  it('hiện tên tủ, số ngày, tiến độ phiếu; không có nút ghi tay hay nút tạo ở đầu tab', async () => {
    renderPage()
    await openTab()
    const table = within(await screen.findByRole('table', { name: 'Bảo dưỡng tủ điện và IoT node' }))

    expect(table.getAllByText('Tủ A - Tỉnh Lộ 8').length).toBe(2) // tủ, và vị trí của node
    expect(table.getByText('10.776900, 106.700900')).toBeTruthy() // toạ độ của tủ
    expect(table.getAllByText('Chưa định vị').length).toBe(2) // node và tủ chưa có toạ độ
    expect(table.getByText('Quá hạn 5 ngày')).toBeTruthy()
    expect(table.getByText('Đến hạn hôm nay')).toBeTruthy()
    expect(table.getByText('Còn 12 ngày')).toBeTruthy()
    expect(table.getByRole('button', { name: 'Đã phân lịch (WO-0123)' })).toBeTruthy()
    expect(table.queryByRole('button', { name: 'Tạo phiếu bảo dưỡng CAB-002' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Ghi nhận/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tạo lịch bảo dưỡng' })).toBeNull()
  })

  it('bấm nhãn phiếu: mở phiếu ngay trên Tổng quan, không chuyển trang', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Đã phân lịch (WO-0123)' }))
    expect(screen.getByText('Đang mở phiếu WO-0123…', { exact: false })).toBeTruthy()
    expect(screen.queryByTestId('location')).toBeNull()
    expect(screen.queryByText('Lịch sử bảo dưỡng')).toBeNull()
  })

  it('kỹ sư báo xong, hạn mới còn xa: thiết bị vẫn ở lại với nhãn "Chờ duyệt nghiệm thu"', async () => {
    items = [overdue, { ...held, next_maintenance_due: addDaysYmd(today, 180) }]
    orders = [{ work_order_id: 'WO-0123', wo_status: 'done' }]
    renderPage()
    expect(await screen.findByRole('button', { name: 'Chờ duyệt nghiệm thu (WO-0123)' })).toBeTruthy()
  })

  it('bấm vào hàng: hiện mọi lần đã bảo dưỡng, mới nhất đánh dấu "Gần nhất", kèm nguồn từng lần', async () => {
    const entry = { asset_kind: 'cabinet', asset_id: 'CAB-001', performed_by_name: 'Kỹ sư B' }
    history = [
      { ...entry, maintenance_id: 'AMT-000002', performed_at: '2026-01-10T03:00:00Z', note: 'Siết lại đầu cốt', work_order_id: 'WO-0076' },
      { ...entry, maintenance_id: 'AMT-000001', performed_at: '2025-07-10T03:00:00Z', note: 'Lần cũ hơn', work_order_id: null },
    ]
    renderPage()
    fireEvent.click(await screen.findByText('Quá hạn 5 ngày'))
    expect(await screen.findByText('Lịch sử bảo dưỡng')).toBeTruthy()
    const list = within(await screen.findByRole('region', { name: 'Các lần bảo dưỡng' }))
    expect(await list.findByText('Siết lại đầu cốt')).toBeTruthy()
    expect(list.getByText('Lần cũ hơn')).toBeTruthy()
    expect(list.getByText('2 lần')).toBeTruthy()
    const [first, second] = list.getAllByRole('listitem')
    expect(within(first).getByText('Gần nhất')).toBeTruthy()
    expect(within(first).getByRole('link', { name: 'Theo phiếu WO-0076' }).getAttribute('href')).toBe(
      '/work-schedule?work_order=WO-0076'
    )
    expect(within(second).getByText('Ghi tay')).toBeTruthy()
    expect(within(second).queryByText('Gần nhất')).toBeNull()
    expect(screen.queryByRole('button', { name: /Ghi nhận/ })).toBeNull()
  })

  it('popup chia trang: đang tải trang mới thì khoá nút chuyển trang', async () => {
    history = Array.from({ length: 11 }, (_, i) => ({
      maintenance_id: `AMT-${String(i).padStart(6, '0')}`,
      asset_kind: 'cabinet',
      asset_id: 'CAB-001',
      performed_at: '2026-01-10T03:00:00Z',
      performed_by_name: 'Kỹ sư B',
      note: `Lần ${i}`,
      work_order_id: null,
    }))
    renderPage()
    fireEvent.click(await screen.findByText('Quá hạn 5 ngày'))
    const list = within(await screen.findByRole('region', { name: 'Các lần bảo dưỡng' }))
    const next = await list.findByRole('button', { name: 'Trang sau' })
    await waitFor(() => expect((next as HTMLButtonElement).disabled).toBe(false))

    fireEvent.click(next)
    expect((list.getByRole('button', { name: 'Trang trước' }) as HTMLButtonElement).disabled).toBe(true)
    expect((next as HTMLButtonElement).disabled).toBe(true)
    expect(await list.findByText('Trang 2/2')).toBeTruthy()
    await waitFor(() => expect((list.getByRole('button', { name: 'Trang trước' }) as HTMLButtonElement).disabled).toBe(false))
  })

  it('lọc trực tiếp theo mốc 30 / 60 / 90 ngày và thu gọn chân bảng khi chỉ có một trang', async () => {
    items = [overdue, dueToday, held, cabinet('CAB-004', 45), cabinet('CAB-005', 80)]
    renderPage()
    await openTab()
    const table = within(screen.getByRole('table', { name: 'Bảo dưỡng tủ điện và IoT node' }))

    expect(table.getByText('Quá hạn 5 ngày')).toBeTruthy()
    expect(screen.getByText('5 thiết bị')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: /Quá hạn/ }))
    expect(table.getByText('Quá hạn 5 ngày')).toBeTruthy()
    expect(screen.getByText('1 thiết bị')).toBeTruthy()

    fireEvent.click(await screen.findByRole('tab', { name: /Trong 90 ngày/ }))
    expect(table.getByText('Còn 80 ngày')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: /Trong 60 ngày/ }))
    expect(table.queryByText('Còn 80 ngày')).toBeNull()
    expect(table.getByText('Còn 45 ngày')).toBeTruthy()

    const next30Days = screen.getByRole('tab', { name: /Trong 30 ngày/ })
    fireEvent.click(next30Days)
    expect(next30Days).toHaveAttribute('aria-selected', 'true')
    expect(table.queryByText('Còn 45 ngày')).toBeNull()
    expect(table.getByText('Còn 12 ngày')).toBeTruthy()
    expect(table.getByText('Đến hạn hôm nay')).toBeTruthy()
    expect(screen.getByText('2 thiết bị')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull()
  })

  it('popup ghi rõ "Ghi tay", hoặc chưa có lần nào', async () => {
    history = [
      { maintenance_id: 'AMT-000003', asset_kind: 'cabinet', asset_id: 'CAB-001', performed_at: '2026-01-10T03:00:00Z', performed_by_name: 'Quản lý A', note: 'Vệ sinh', work_order_id: null },
    ]
    renderPage()
    fireEvent.click(await screen.findByText('Quá hạn 5 ngày'))
    expect(await screen.findByText('Ghi tay')).toBeTruthy()

    history = []
    fireEvent.click(screen.getByText('Đến hạn hôm nay'))
    expect(await screen.findByText('Chưa có lần bảo dưỡng nào.')).toBeTruthy()
  })

  it('thiết bị chưa từng bảo dưỡng: ghi ngày lắp đặt làm mốc thay cho lần gần nhất', async () => {
    items = [overdue, cabinet('CAB-003', 3, { last_maintained_at: null, install_date: '2026-06-14' })]
    renderPage()
    await openTab()
    expect(await screen.findByText('Lắp đặt: 14/06/2026')).toBeTruthy()
    expect(screen.getByText('Gần nhất: 10/01/2026')).toBeTruthy()
  })

  it('tạo phiếu ngay trên Dashboard: form khoá loại Bảo dưỡng, đóng lại và bảng cập nhật ngay', async () => {
    renderPage()
    await openTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo phiếu bảo dưỡng Tủ A - Tỉnh Lộ 8' }))

    expect(screen.getByRole('heading', { name: 'Tạo lịch bảo dưỡng' })).toBeTruthy()
    // Bấm nút trong hàng thì không mở thêm popup của hàng
    expect(screen.queryByText('Lịch sử bảo dưỡng')).toBeNull()
    expect(screen.queryByText('Khởi động tại giai đoạn (*):')).toBeNull()
    expect(screen.getByDisplayValue('Bảo dưỡng Tủ A - Tỉnh Lộ 8')).toBeTruthy()

    const submit = () => screen.getByRole('button', { name: '+ Tạo sự vụ' }) as HTMLButtonElement
    await waitFor(() => expect(submit().disabled).toBe(false))
    items = [{ ...overdue, active_maintenance_work_order_id: 'WO-0200' }, dueToday, held]
    orders = [...orders, { work_order_id: 'WO-0200', wo_status: 'assigned' }]
    fireEvent.click(submit())

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Tạo lịch bảo dưỡng' })).toBeNull())
    const posts = http.post.mock.calls.filter(([url]) => url === '/work-orders')
    expect(posts).toHaveLength(1)
    const body = JSON.parse(JSON.stringify(posts[0][1]))
    expect(body).toMatchObject({
      task_kind: 'maintenance',
      assigned_to: 'USR-004',
      asset_targets: [{ asset_kind: 'cabinet', asset_id: 'CAB-001' }],
    })
    expect(Object.keys(body)).not.toContain('commune_id')
    // Vẫn ở Dashboard, dòng vừa tạo đổi thành tiến độ phiếu
    expect(await screen.findByRole('button', { name: 'Đã phân lịch (WO-0200)' })).toBeTruthy()
  })

  it('tạo phiếu lỗi thì giữ form và nội dung đã nhập', async () => {
    renderPage()
    await openTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo phiếu bảo dưỡng NODE-007' }))
    const submit = () => screen.getByRole('button', { name: '+ Tạo sự vụ' }) as HTMLButtonElement
    await waitFor(() => expect(submit().disabled).toBe(false))
    http.post.mockRejectedValueOnce({ response: { status: 500, data: {} } })
    fireEvent.click(submit())
    const { toast } = await import('sonner')
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.getByDisplayValue('Bảo dưỡng NODE-007')).toBeTruthy()
  })

  it('ghi tay và duyệt phiếu ở trang khác thì Dashboard tải lại ngay', async () => {
    const store = renderPage()
    await openTab()
    await screen.findByText('Quá hạn 5 ngày')
    let before = dueCalls().length

    items = [dueToday, held]
    act(() => {
      store.dispatch(
        createMaintenanceRequest({
          asset_kind: 'cabinet',
          asset_id: 'CAB-001',
          performed_at: '2026-12-11T02:00:00Z',
          performed_by: 'USR-004',
          note: 'Vệ sinh tủ',
          client_op_id: 'op-1',
        })
      )
    })
    await waitFor(() => expect(screen.queryByText('Quá hạn 5 ngày')).toBeNull())
    expect(dueCalls().length).toBe(before + 1)

    before = dueCalls().length
    act(() => {
      store.dispatch(verifyWorkOrderSuccess())
    })
    await waitFor(() => expect(dueCalls().length).toBe(before + 1))
  })

  it('làm mới không tải lại danh sách tủ, trừ khi gặp tủ chưa biết tên', async () => {
    const cabinetCalls = () => http.get.mock.calls.filter(([url]) => url === '/assets/cabinets').length
    const store = renderPage()
    await openTab()
    await screen.findByText('Quá hạn 5 ngày')
    const before = cabinetCalls()

    act(() => {
      store.dispatch(verifyWorkOrderSuccess())
    })
    await waitFor(() => expect(dueCalls().length).toBeGreaterThan(1))
    await waitFor(() => expect(store.getState().dashboard.maintenance.isLoading).toBe(false))
    expect(cabinetCalls()).toBe(before)

    items = [...items, cabinet('CAB-009', 3)]
    act(() => {
      store.dispatch(verifyWorkOrderSuccess())
    })
    await waitFor(() => expect(cabinetCalls()).toBe(before + 1))
  })

  it('kỹ sư báo xong trên điện thoại: bảng tự đổi ở nhịp làm mới kế tiếp, giữ bộ lọc', async () => {
    vi.useFakeTimers()
    renderPage()
    await act(() => vi.advanceTimersByTimeAsync(50))
    fireEvent.click(screen.getByRole('tab', { name: /Bảo dưỡng tủ, node/ }))
    fireEvent.click(screen.getByRole('tab', { name: /Quá hạn/ }))
    expect(screen.getByText('Quá hạn 5 ngày')).toBeTruthy()

    items = [dueToday, held]
    await act(() => vi.advanceTimersByTimeAsync(MAINTENANCE_REFRESH_MS))
    expect(screen.queryByText('Quá hạn 5 ngày')).toBeNull()
    expect(screen.getByRole('tab', { name: /Quá hạn/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('Không có tủ điện hoặc IoT node nào quá hạn bảo dưỡng')).toBeTruthy()
  })

  it('máy chủ trả chậm hơn một nhịp làm mới: không huỷ lượt đang tải, bảng vẫn hiện', async () => {
    vi.useFakeTimers()
    slowMs = MAINTENANCE_REFRESH_MS * 1.5
    renderPage()
    await act(() => vi.advanceTimersByTimeAsync(MAINTENANCE_REFRESH_MS + 100))
    expect(dueCalls()).toHaveLength(1)
    await act(() => vi.advanceTimersByTimeAsync(MAINTENANCE_REFRESH_MS / 2 + 100))
    expect(screen.getByText('Quá hạn 5 ngày')).toBeTruthy()
  })

  it('lỗi lần đầu thì thử lại được; lỗi khi làm mới thì giữ bảng cũ', async () => {
    failDue = true
    renderPage()
    await openTab()
    await screen.findByText('Máy chủ lỗi')
    // Tab bảo hành không bị ảnh hưởng
    fireEvent.click(screen.getByRole('tab', { name: /Bảo hành bóng đèn/ }))
    expect(screen.getByRole('searchbox', { name: /Tìm bóng/ })).toBeTruthy()

    await openTab()
    failDue = false
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await screen.findByText('Quá hạn 5 ngày')

    failDue = true
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await screen.findByText(/đang hiện dữ liệu của lần tải trước/)
    expect(screen.getByText('Quá hạn 5 ngày')).toBeTruthy()
  })

  it('số thiết bị chưa có hạn tách theo tủ / node, mỗi link mở đúng tab ở Quản lý tài sản, lọc sẵn "Chưa rõ hạn"', async () => {
    const unknown = { next_maintenance_due: null, last_maintained_at: null }
    items = [
      overdue,
      cabinet('CAB-004', 0, unknown),
      cabinet('CAB-005', 0, unknown),
      cabinet('NODE-009', 0, { ...unknown, asset_kind: 'iot_node', cabinet_id: 'CAB-001' }),
    ]
    renderPage()
    await openTab()
    expect(await screen.findByText(/Chưa tính được hạn bảo dưỡng/)).toBeTruthy()
    expect(screen.getByRole('link', { name: '1 IoT node' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: '2 tủ điện' }))
    expect(JSON.parse(screen.getByTestId('location').textContent || '{}')).toEqual({
      pathname: '/assets',
      state: { category: 'cabinets', maintenanceFilter: 'unknown' },
    })
  })
})
