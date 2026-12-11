import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { renderWithSagaStore } from '../utils/sagaStore'
import iotMonitorReducer from '../../feature/iot/iotMonitorSlice'
import assetReducer, { DEFAULT_MAINTENANCE_DUE_FILTER } from '../../feature/assets/assetSlice'
import assetSaga, { maintenanceDueParams } from '../../feature/assets/assetSaga'
import assetAPI from '../../feature/assets/assetAPI'
import { MaintenanceDueTab } from '../../pages/assets/components/maintenance/MaintenanceDueTab'
import type { CabinetListItem } from '../../types/assets/cabinets'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))

vi.mock('../../feature/assets/assetAPI', () => ({
  default: {
    getMaintenanceDue: vi.fn(),
    getIotNodeDetail: vi.fn(),
  },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: { getAssignees: vi.fn().mockResolvedValue({ total: 0, items: [] }) },
}))

const api = vi.mocked(assetAPI)

const cabinets = [
  {
    cabinet_id: 'CAB-001',
    external_ref: 'CAB-TL8-A',
    cabinet_name: 'Tủ A - Tỉnh Lộ 8',
    commune_id: 'COM-001',
    install_date: '2024-03-15',
    maintenance_interval_months: 6,
    maintenance_status: 'overdue',
    next_maintenance_due: '2026-07-10',
  },
] as CabinetListItem[]

const overdueCabinet: MaintenanceDueItem = {
  asset_kind: 'cabinet',
  asset_id: 'CAB-001',
  commune_id: 'COM-001',
  install_date: '2024-03-15',
  maintenance_interval_months: 6,
  last_maintained_at: '2026-01-10T03:00:00Z',
  next_maintenance_due: '2026-07-10',
  maintenance_status: 'overdue',
}

const dueNode: MaintenanceDueItem = {
  asset_kind: 'iot_node',
  asset_id: 'NODE-007',
  cabinet_id: 'CAB-001',
  commune_id: 'COM-001',
  location: null,
  install_date: null,
  maintenance_interval_months: 12,
  last_maintained_at: '2025-12-10T03:00:00Z',
  next_maintenance_due: '2026-12-10',
  maintenance_status: 'due',
}

/** Trang đích giả: in ra địa chỉ và state nhận được */
const LocationProbe = () => {
  const { pathname, search, state } = useLocation()
  return <pre data-testid="location">{JSON.stringify({ url: pathname + search, state })}</pre>
}

const renderTab = () =>
  renderWithSagaStore(
    <MemoryRouter initialEntries={['/assets']}>
      <Routes>
        <Route path="/assets" element={<MaintenanceDueTab cabinets={cabinets} feeders={[]} />} />
        <Route path="/work-schedule" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
    {
      role: 'manager',
      reducers: { iotMonitor: iotMonitorReducer, assets: assetReducer },
      sagas: [assetSaga],
    }
  )

const readLocation = () => JSON.parse(screen.getByTestId('location').textContent || '{}')

describe('maintenanceDueParams', () => {
  it('mặc định gửi status=overdue,due và bỏ các bộ lọc trống', () => {
    expect(maintenanceDueParams(DEFAULT_MAINTENANCE_DUE_FILTER)).toEqual({
      status: 'overdue,due',
      page: 1,
      page_size: 50,
    })
  })

  it('gửi loại tài sản, tủ điện và trang khi có chọn', () => {
    expect(
      maintenanceDueParams({ statuses: ['unknown'], assetKind: 'iot_node', cabinetId: 'CAB-001', page: 3 })
    ).toEqual({ status: 'unknown', asset_kind: 'iot_node', cabinet_id: 'CAB-001', page: 3, page_size: 50 })
  })
})

describe('MaintenanceDueTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('tải danh sách mặc định và hiện tủ / node với tên tủ, ngày và trạng thái', async () => {
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 2, items: [overdueCabinet, dueNode] })
    renderTab()

    await screen.findByText('NODE-007')
    expect(api.getMaintenanceDue).toHaveBeenCalledWith({ status: 'overdue,due', page: 1, page_size: 50 })
    // Tủ hiện tên thay cho mã nội bộ; node hiện tên tủ đang gắn
    expect(within(screen.getByRole('table')).getAllByText('Tủ A - Tỉnh Lộ 8').length).toBe(2)
    expect(screen.getByText('10/07/2026')).toBeTruthy()
    expect(screen.getByText('10/12/2026')).toBeTruthy()
    expect(screen.getAllByText('Quá hạn').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Đến hạn').length).toBeGreaterThanOrEqual(2)
  })

  it('trang đang xem hết dòng thì lùi về trang cuối còn dữ liệu', async () => {
    let total = 51
    api.getMaintenanceDue.mockImplementation(async (params) => {
      const page = params.page ?? 1
      const items = page === 1 ? [overdueCabinet] : total > 50 ? [dueNode] : []
      return { page, page_size: 50, total, items }
    })
    renderTab()
    await within(await screen.findByRole('table')).findByText('Tủ A - Tỉnh Lộ 8')
    const buttons = screen.getAllByRole('button')
    fireEvent.click(buttons[buttons.length - 1]) // nút sang trang sau
    await screen.findByText('NODE-007')

    total = 50
    fireEvent.click(screen.getByTitle('Tải lại'))
    await waitFor(() => expect(screen.queryByText('NODE-007')).toBeNull())
    expect(within(await screen.findByRole('table')).getByText('Tủ A - Tỉnh Lộ 8')).toBeTruthy()
    expect(api.getMaintenanceDue).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }))
  })

  it('bật thêm trạng thái "Chưa rõ" thì tải lại từ trang 1', async () => {
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 0, items: [] })
    renderTab()
    await screen.findByText('Không có tài sản nào ở trạng thái đã chọn')

    fireEvent.click(screen.getByRole('button', { name: 'Chưa rõ' }))
    await waitFor(() =>
      expect(api.getMaintenanceDue).toHaveBeenLastCalledWith({ status: 'overdue,due,unknown', page: 1, page_size: 50 })
    )
  })

  it('không cho bỏ trạng thái cuối cùng', async () => {
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 0, items: [] })
    renderTab()
    await screen.findByText('Không có tài sản nào ở trạng thái đã chọn')

    fireEvent.click(screen.getByRole('button', { name: 'Quá hạn' }))
    await waitFor(() =>
      expect(api.getMaintenanceDue).toHaveBeenLastCalledWith({ status: 'due', page: 1, page_size: 50 })
    )
    const calls = api.getMaintenanceDue.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Đến hạn' }))
    expect(api.getMaintenanceDue.mock.calls.length).toBe(calls)
    expect(screen.getByRole('button', { name: 'Đến hạn' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('lọc theo loại tài sản', async () => {
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 0, items: [] })
    renderTab()
    await screen.findByText('Không có tài sản nào ở trạng thái đã chọn')

    fireEvent.change(screen.getByLabelText('Loại tài sản'), { target: { value: 'cabinet' } })
    await waitFor(() =>
      expect(api.getMaintenanceDue).toHaveBeenLastCalledWith({
        status: 'overdue,due',
        asset_kind: 'cabinet',
        page: 1,
        page_size: 50,
      })
    )
  })

  it('tải lỗi thì báo lỗi và có nút Tải lại', async () => {
    api.getMaintenanceDue.mockRejectedValueOnce({
      response: { data: { error: { code: 'INTERNAL', message: 'Máy chủ lỗi' } } },
    })
    renderTab()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Máy chủ lỗi')

    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 1, items: [overdueCabinet] })
    fireEvent.click(within(alert).getByRole('button', { name: 'Tải lại' }))
    await screen.findByText('10/07/2026')
  })

  it('bấm Ghi nhận trên dòng node mở form của đúng node', async () => {
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 1, items: [dueNode] })
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Ghi nhận bảo dưỡng NODE-007' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ghi nhận bảo dưỡng' })
    expect(dialog.textContent).toContain('IoT node · NODE-007')
  })

  it('tick tài sản rồi chuyển sang Lịch làm việc với form điền sẵn', async () => {
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 2, items: [overdueCabinet, dueNode] })
    renderTab()
    const create = await screen.findByRole('button', { name: 'Tạo phiếu bảo dưỡng' })
    expect((create as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn Tủ A - Tỉnh Lộ 8' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn NODE-007' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phiếu bảo dưỡng (2)' }))

    expect(readLocation()).toEqual({
      url: '/work-schedule',
      state: {
        openCreateModal: true,
        initialTaskKind: 'maintenance',
        prefillTitle: 'Bảo dưỡng 2 tài sản',
        prefillMaintenanceTargets: [
          { asset_kind: 'cabinet', asset_id: 'CAB-001' },
          { asset_kind: 'iot_node', asset_id: 'NODE-007' },
        ],
      },
    })
  })

  it('tài sản đang có phiếu thì không tick được, bấm vào mở đúng phiếu', async () => {
    api.getMaintenanceDue.mockResolvedValue({
      total: 1,
      items: [{ ...dueNode, active_maintenance_work_order_id: 'WO-0123' }],
    })
    renderTab()
    const box = await screen.findByRole('checkbox', { name: 'Chọn NODE-007' })
    expect((box as HTMLInputElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Ghi nhận bảo dưỡng NODE-007' })).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Đang có phiếu WO-0123' }))
    expect(readLocation().url).toBe('/work-schedule?work_order=WO-0123')
  })

  it('bấm Xem trên dòng tủ mở chi tiết tủ', async () => {
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 1, items: [overdueCabinet] })
    renderTab()
    await screen.findByText('10/07/2026')

    fireEvent.click(screen.getByRole('button', { name: 'Xem Tủ A - Tỉnh Lộ 8' }))
    await screen.findByText('CAB-TL8-A')
  })
})
