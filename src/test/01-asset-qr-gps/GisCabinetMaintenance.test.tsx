import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { makeSagaStore, renderWithSagaStore } from '../utils/sagaStore'
import assetReducer, { fetchAssetsSuccess } from '../../feature/assets/assetSlice'
import assetSaga from '../../feature/assets/assetSaga'
import assetAPI from '../../feature/assets/assetAPI'
import mapReducer from '../../feature/map/mapSlice'
import iotMonitorReducer from '../../feature/iot/iotMonitorSlice'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { GisDrawerPanel, type GisDrawerPanelProps } from '../../pages/gis-map/components/GisDrawerPanel'
import type { AssetMaintenanceItem } from '../../types/assets/maintenance'
import type { CabinetListItem } from '../../types/assets/cabinets'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

vi.mock('../../feature/iot/iotAPI', () => ({
  default: {
    getNodes: vi.fn(() => Promise.resolve({ total: 0, items: [] })),
    getServers: vi.fn(() => Promise.resolve([])),
    getFeederElectricalHistory: vi.fn(() => new Promise(() => {})),
    getCommand: vi.fn(() => Promise.resolve({})),
    getCommandHistory: vi.fn(() => Promise.resolve({ items: [] })),
  },
}))

vi.mock('../../feature/assets/assetAPI', () => ({
  default: {
    getMaintenanceHistory: vi.fn(),
    createMaintenance: vi.fn(),
    getSegments: vi.fn(),
    getCabinets: vi.fn(),
    getFeeders: vi.fn(),
    getPoles: vi.fn(),
  },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: { getAssignees: vi.fn() },
}))

const api = vi.mocked(assetAPI)
const wo = vi.mocked(workScheduleAPI)

const makeRecord = (over: Partial<AssetMaintenanceItem>): AssetMaintenanceItem => ({
  maintenance_id: 'AMT-000001',
  asset_kind: 'cabinet',
  asset_id: 'CAB-001',
  commune_id: 'COM-001',
  performed_at: '2026-09-01T03:00:00Z',
  performed_by: 'USR-004',
  performed_by_name: 'Kỹ sư B',
  note: 'Vệ sinh tủ và siết lại đầu nối',
  work_order_id: null,
  ...over,
})

const makeCabinetAsset = (over: Partial<CabinetListItem> = {}): CabinetListItem => ({
  cabinet_id: 'CAB-001',
  external_ref: 'LB-TU-01',
  cabinet_name: 'Tủ điện đầu nhánh Đông',
  commune_id: 'COM-001',
  commune_name: 'Xã Long Bình',
  data_source: 'field',
  location: { lat: 10.8, lng: 106.8 },
  feeder_ids: ['FDR-01'],
  iot_node_ids: [],
  updated_at: null,
  maintenance_interval_months: 6,
  last_maintained_at: '2026-09-01T03:00:00Z',
  next_maintenance_due: '2027-03-01',
  maintenance_status: 'upcoming',
  active_maintenance_work_order_id: null,
  ...over,
})

const selectedCabinetProp = {
  cabinet_id: 'CAB-001',
  external_ref: 'LB-TU-01',
  cabinet_name: 'Tủ điện đầu nhánh Đông',
  commune_id: 'COM-001',
  feeder_ids: [],
  feeders: [],
  iot_node_ids: [],
}

const defaultDrawerProps: GisDrawerPanelProps = {
  selectedPole: null,
  setSelectedPole: vi.fn(),
  setSelectedSegmentId: vi.fn(),
  activeSegmentDetail: {
    id: 'SEG-001',
    name: 'Tuyến Đông',
    cabinet: 'CAB-001',
    road: 'Đường 9A',
    poleCount: 3,
    lengthM: 200,
  },
  handleSelectPole: vi.fn(),
  selectedCabinet: selectedCabinetProp,
  setSelectedCabinet: vi.fn(),
  cabinets: [],
  effectivePoles: [],
}

function renderCabinetDrawer(
  role: 'manager' | 'superior' = 'manager',
  cabinetAsset: CabinetListItem | null = makeCabinetAsset()
) {
  const store = makeSagaStore({
    role,
    reducers: {
      assets: assetReducer,
      map: mapReducer,
      iotMonitor: iotMonitorReducer,
    },
    sagas: [assetSaga],
  })

  if (cabinetAsset) {
    store.dispatch(
      fetchAssetsSuccess({
        poles: [],
        cabinets: [cabinetAsset],
        segments: [],
        feeders: [],
      })
    )
  }

  return renderWithSagaStore(
    <MemoryRouter>
      <GisDrawerPanel {...defaultDrawerProps} />
    </MemoryRouter>,
    { store }
  )
}

describe('GIS Drawer Tủ điện - Lịch sử bảo dưỡng', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.getMaintenanceHistory.mockResolvedValue({ page: 1, page_size: 10, total: 0, items: [] })
    api.getSegments.mockResolvedValue({ items: [], total: 0 })
    api.getCabinets.mockResolvedValue({ items: [], total: 0 })
    api.getFeeders.mockResolvedValue({ items: [], total: 0 })
    api.getPoles.mockResolvedValue({ items: [], total: 0 })
    wo.getAssignees.mockResolvedValue({ total: 1, items: [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }] })
  })

  afterEach(() => {
    cleanup()
  })

  it('tự động tải lịch sử bảo dưỡng tủ, hiển thị dải hạn định kỳ và phân biệt phiếu với ghi nhận thủ công', async () => {
    api.getMaintenanceHistory.mockResolvedValue({
      page: 1,
      page_size: 10,
      total: 2,
      items: [
        makeRecord({
          maintenance_id: 'AMT-000002',
          performed_at: '2026-10-15T04:30:00Z',
          work_order_id: 'WO-0123',
          note: 'Thay aptomat nhánh Đông',
        }),
        makeRecord({
          maintenance_id: 'AMT-000001',
          work_order_id: null,
          note: 'Vệ sinh định kỳ tủ điện',
        }),
      ],
    })

    renderCabinetDrawer('manager')

    const section = screen.getByRole('region', { name: 'Lịch sử bảo dưỡng' })
    expect(within(section).getByText('6 tháng')).toBeInTheDocument()
    expect(within(section).getByText('Sắp tới')).toBeInTheDocument()
    expect(within(section).getByText('01/03/2027')).toBeInTheDocument()

    expect(await within(section).findByText('Lịch sử bảo dưỡng (2)')).toBeInTheDocument()
    expect(within(section).getByText('Thay aptomat nhánh Đông')).toBeInTheDocument()
    expect(within(section).getByText('Vệ sinh định kỳ tủ điện')).toBeInTheDocument()

    const woLink = within(section).getByRole('link', { name: 'Phiếu WO-0123' })
    expect(woLink).toHaveAttribute('href', '/work-schedule?work_order=WO-0123')
    expect(within(section).getByText('Ghi nhận thủ công')).toBeInTheDocument()

    expect(api.getMaintenanceHistory).toHaveBeenCalledWith({
      asset_kind: 'cabinet',
      asset_id: 'CAB-001',
      page: 1,
      page_size: 10,
    })
  })

  it('xử lý đủ trạng thái Loading, Rỗng, Lỗi (tải lại được) và Phân trang', async () => {
    let resolveFirst!: (v: { page: number; page_size: number; total: number; items: AssetMaintenanceItem[] }) => void
    api.getMaintenanceHistory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        })
    )

    renderCabinetDrawer('manager')
    const section = screen.getByRole('region', { name: 'Lịch sử bảo dưỡng' })
    expect(within(section).getByText('Đang tải lịch sử bảo dưỡng…')).toBeInTheDocument()

    resolveFirst({ page: 1, page_size: 10, total: 0, items: [] })
    expect(await within(section).findByText('Chưa có lần bảo dưỡng nào.')).toBeInTheDocument()

    cleanup()

    api.getMaintenanceHistory
      .mockRejectedValueOnce({ response: { data: { error: { message: 'Mất kết nối máy chủ' } } } })
      .mockResolvedValueOnce({
        page: 1,
        page_size: 10,
        total: 12,
        items: [makeRecord({ maintenance_id: 'AMT-000012', note: 'Bản ghi trang 1' })],
      })
      .mockResolvedValueOnce({
        page: 2,
        page_size: 10,
        total: 12,
        items: [makeRecord({ maintenance_id: 'AMT-000001', note: 'Bản ghi trang 2' })],
      })

    renderCabinetDrawer('manager')
    const sectionErr = screen.getByRole('region', { name: 'Lịch sử bảo dưỡng' })
    const alert = await within(sectionErr).findByRole('alert')
    expect(alert).toHaveTextContent('Mất kết nối máy chủ')

    fireEvent.click(within(alert).getByRole('button', { name: 'Tải lại' }))
    expect(await within(sectionErr).findByText('Bản ghi trang 1')).toBeInTheDocument()
    expect(within(sectionErr).getByText('1 / 2')).toBeInTheDocument()

    fireEvent.click(within(sectionErr).getByRole('button', { name: 'Trang lịch sử sau' }))
    expect(await within(sectionErr).findByText('Bản ghi trang 2')).toBeInTheDocument()
    expect(within(sectionErr).getByText('2 / 2')).toBeInTheDocument()
  })

  it('Quản lý: ghi nhận bảo dưỡng thành công thì đóng modal và tải lại lịch sử + tủ', async () => {
    api.createMaintenance.mockResolvedValue(makeRecord({ maintenance_id: 'AMT-000099' }))
    renderCabinetDrawer('manager')

    const section = screen.getByRole('region', { name: 'Lịch sử bảo dưỡng' })
    await within(section).findByText('Chưa có lần bảo dưỡng nào.')

    fireEvent.click(within(section).getByRole('button', { name: 'Ghi nhận bảo dưỡng' }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('option', { name: 'Kỹ sư B' })

    fireEvent.change(within(dialog).getByLabelText('Ngày giờ thực hiện'), { target: { value: '2026-09-01T10:00' } })
    fireEvent.change(within(dialog).getByLabelText('Người thực hiện'), { target: { value: 'USR-004' } })
    fireEvent.change(within(dialog).getByLabelText('Nội dung'), { target: { value: 'Siết lại cầu đấu dây' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))

    await within(dialog).findByText('Sau khi lưu sẽ không sửa hoặc xoá được.')
    const beforeCalls = api.getMaintenanceHistory.mock.calls.length
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.createMaintenance).toHaveBeenCalledWith({
      asset_kind: 'cabinet',
      asset_id: 'CAB-001',
      performed_at: new Date(2026, 8, 1, 10, 0).toISOString(),
      performed_by: 'USR-004',
      note: 'Siết lại cầu đấu dây',
      client_op_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
    await waitFor(() => {
      expect(api.getMaintenanceHistory.mock.calls.length).toBe(beforeCalls + 1)
      expect(api.getCabinets).toHaveBeenCalled()
    })
  })

  it('Quản lý: khi tủ đang có phiếu bảo dưỡng thì ẩn nút ghi nhận và hiện link tới phiếu', async () => {
    renderCabinetDrawer('manager', makeCabinetAsset({ active_maintenance_work_order_id: 'WO-0076' }))
    const section = screen.getByRole('region', { name: 'Lịch sử bảo dưỡng' })
    await within(section).findByText('Chưa có lần bảo dưỡng nào.')

    expect(within(section).queryByRole('button', { name: 'Ghi nhận bảo dưỡng' })).toBeNull()
    const link = within(section).getByRole('link', { name: 'Đang có phiếu WO-0076' })
    expect(link).toHaveAttribute('href', '/work-schedule?work_order=WO-0076')
  })

  it('Cấp giám sát: xem được lịch sử nhưng ẩn nút ghi nhận và không gắn link tới lịch làm việc', async () => {
    api.getMaintenanceHistory.mockResolvedValue({
      page: 1,
      page_size: 10,
      total: 1,
      items: [makeRecord({ maintenance_id: 'AMT-000010', work_order_id: 'WO-0555', note: 'Kiểm tra định kỳ' })],
    })

    renderCabinetDrawer('superior', makeCabinetAsset({ active_maintenance_work_order_id: 'WO-0556' }))
    const section = screen.getByRole('region', { name: 'Lịch sử bảo dưỡng' })

    expect(await within(section).findByText('Kiểm tra định kỳ')).toBeInTheDocument()
    expect(within(section).queryByRole('button', { name: 'Ghi nhận bảo dưỡng' })).toBeNull()
    expect(within(section).getByText('Đang có phiếu WO-0556')).toBeInTheDocument()
    expect(within(section).getByText('Phiếu WO-0555')).toBeInTheDocument()
    expect(within(section).queryByRole('link')).toBeNull()
  })
})
