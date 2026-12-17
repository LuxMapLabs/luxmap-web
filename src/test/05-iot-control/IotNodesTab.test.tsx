import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, within, waitFor } from '@testing-library/react'
import { renderWithSagaStore } from '../utils/sagaStore'
import iotMonitorReducer from '../../feature/iot/iotMonitorSlice'
import iotMonitorSaga from '../../feature/iot/iotMonitorSaga'
import { IotNodesTab } from '../../pages/assets/components/iot/IotNodesTab'
import iotAPI from '../../feature/iot/iotAPI'
import assetReducer, {
  createIotNodeRequest,
  updateIotNodeRequest,
  deleteIotNodeRequest,
  setIotNodeRelayRequest,
  issueIotNodeCredentialRequest,
} from '../../feature/assets/assetSlice'
import assetSaga from '../../feature/assets/assetSaga'
import assetAPI from '../../feature/assets/assetAPI'
import type { CabinetListItem } from '../../types/assets/cabinets'
import type { IotNodeItem } from '../../types/assets/iot-nodes'
import type { FeederListItem } from '../../types/assets/feeders'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))

vi.mock('../../feature/iot/iotAPI', () => ({
  default: {
    getNodes: vi.fn(),
    getServers: vi.fn(),
    getElectrical: vi.fn(),
    getDiagnostics: vi.fn(),
  },
}))

// Khối bảo dưỡng đọc bản ghi tài sản của node (/assets/iot-nodes/{id}) và sửa qua PUT cùng đường dẫn
vi.mock('../../feature/assets/assetAPI', () => ({
  default: {
    getIotNodeDetail: vi.fn(),
    updateIotNode: vi.fn(),
    // Hạn bảo dưỡng của node trong bảng (GET /assets/maintenance-due)
    getMaintenanceDue: vi.fn(),
  },
}))

const api = vi.mocked(iotAPI)
const assetsApi = vi.mocked(assetAPI)

// Ô Bảo dưỡng có link tới phiếu đang mở nên cần router
const renderTab = (ui: React.ReactElement) =>
  renderWithSagaStore(<MemoryRouter>{ui}</MemoryRouter>, {
    reducers: { iotMonitor: iotMonitorReducer, assets: assetReducer },
    sagas: [iotMonitorSaga, assetSaga],
  })

describe('IotNodesTab (GET /iot/nodes)', () => {
  const cabinets = [
    { cabinet_id: 'CAB-001', external_ref: 'CAB-TL8-A', cabinet_name: 'Tủ A - Tỉnh Lộ 8', commune_id: 'COM-001', commune_name: 'Phường Long Bình' },
    { cabinet_id: 'CAB-002', external_ref: 'CAB-TL8-B', cabinet_name: 'Tủ B - Tỉnh Lộ 8', commune_id: 'COM-002' },
  ] as CabinetListItem[]

  // FDR-001 đang gắn IOT-NODE-001; FDR-002 chưa gắn node nên IOT-NODE-002 chưa có mạch.
  const feeders = [
    { feeder_id: 'FDR-001', external_ref: 'FDR-CAB-TL8-A', node_id: 'IOT-NODE-001' },
    { feeder_id: 'FDR-002', node_id: null },
  ] as FeederListItem[]

  const nodes = [
    {
      node_id: 'IOT-NODE-001',
      server_id: 'iot-server-01',
      status: 'online' as const,
      last_received_at: '2026-11-13T02:00:00Z',
      cabinet_id: 'CAB-001',
      commune_id: 'COM-001',
    },
    {
      node_id: 'IOT-NODE-002',
      server_id: null,
      status: 'unconfigured' as const,
      last_received_at: null,
      cabinet_id: 'CAB-002',
      commune_id: 'COM-002',
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    api.getNodes.mockResolvedValue({ page: 1, page_size: 200, total: 2, items: nodes })
    api.getServers.mockResolvedValue([])
    api.getElectrical.mockResolvedValue({ node_id: 'IOT-NODE-001', status: 'online' as const })
    api.getDiagnostics.mockResolvedValue({ node_id: 'IOT-NODE-001', anomalies: [] })
    assetsApi.getIotNodeDetail.mockResolvedValue(nodeRecord)
    assetsApi.updateIotNode.mockResolvedValue(undefined)
    assetsApi.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 200, total: dueItems.length, items: dueItems })
  })

  const dueItems = [
    {
      asset_kind: 'iot_node',
      asset_id: 'IOT-NODE-001',
      cabinet_id: 'CAB-001',
      commune_id: 'COM-001',
      next_maintenance_due: '2026-12-01',
      maintenance_status: 'overdue',
      active_maintenance_work_order_id: 'WO-0200',
    },
    { asset_kind: 'iot_node', asset_id: 'IOT-NODE-002', cabinet_id: 'CAB-002', commune_id: 'COM-002', next_maintenance_due: null, maintenance_status: 'unknown' },
    // Tủ cùng danh sách không ảnh hưởng bảng node
    { asset_kind: 'cabinet', asset_id: 'CAB-001', commune_id: 'COM-001', next_maintenance_due: null, maintenance_status: 'unknown' },
  ] as MaintenanceDueItem[]

  const nodeRecord = {
    node_id: 'IOT-NODE-001',
    cabinet_id: 'CAB-001',
    commune_id: 'COM-001',
    node_role: 'segment_controller',
    data_source: 'field',
    supports_remote_control: true,
    has_credential: true,
    relays: [],
    updated_at: '2026-11-13T02:00:00Z',
    install_date: '2025-01-10',
    maintenance_interval_months: 6,
    last_maintained_at: '2026-06-01T03:00:00Z',
    next_maintenance_due: '2026-12-01',
    maintenance_status: 'overdue',
  } as IotNodeItem

  it('lists the nodes from /iot/nodes with bridge status, server and the attached feeder', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)

    const row1 = (await screen.findByText('IOT-NODE-001')).closest('tr')!
    expect(api.getNodes).toHaveBeenCalledWith({ page: 1, page_size: 200 })
    expect(within(row1).getByText('Tủ A - Tỉnh Lộ 8')).toBeInTheDocument()
    expect(within(row1).getByText('iot-server-01')).toBeInTheDocument()
    expect(within(row1).getByText('Node online')).toBeInTheDocument()
    // Hiện mã mạch hiển thị, không hiện mã nội bộ FDR-001
    expect(within(row1).getByText('FDR-CAB-TL8-A')).toBeInTheDocument()
    expect(within(row1).queryByText('FDR-001')).not.toBeInTheDocument()

    // Node chưa gắn mạch nào.
    const row2 = screen.getByText('IOT-NODE-002').closest('tr')!
    expect(within(row2).getByText('Chưa gán nguồn đo')).toBeInTheDocument()
    expect(within(row2).getByText('Chưa đấu nối')).toBeInTheDocument()
    expect(within(row2).getByText('Chưa có mẫu đo')).toBeInTheDocument()

    // Không còn thao tác của /assets/iot-nodes.
    expect(screen.queryByText('Thêm thiết bị IoT')).not.toBeInTheDocument()
  })

  it('cột Bảo dưỡng đọc hạn của node; lọc theo hạn; mở sẵn "Chưa rõ hạn"', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
    const row1 = (await screen.findByText('IOT-NODE-001')).closest('tr')!
    expect(await within(row1).findByText('01/12/2026')).toBeInTheDocument()
    expect(within(row1).getByRole('link', { name: 'Đang có phiếu WO-0200' })).toBeInTheDocument()
    expect(within(screen.getByText('IOT-NODE-002').closest('tr')!).getByText('Chưa rõ')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Hạn bảo dưỡng'), { target: { value: 'unknown' } })
    expect(screen.queryByText('IOT-NODE-001')).not.toBeInTheDocument()
    expect(screen.getByText('IOT-NODE-002')).toBeInTheDocument()
  })

  it('mở từ Dashboard với bộ lọc "Chưa rõ hạn" thì chỉ hiện node chưa tính được hạn', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} initialMaintenanceFilter="unknown" />)
    expect(await screen.findByText('IOT-NODE-002')).toBeInTheDocument()
    expect(screen.queryByText('IOT-NODE-001')).not.toBeInTheDocument()
  })

  it('lọc không ra node nào thì báo "không khớp", tải hạn lỗi thì có cảnh báo', async () => {
    assetsApi.getMaintenanceDue.mockRejectedValue(new Error('Network Error'))
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
    await screen.findByText('IOT-NODE-001')
    expect(await screen.findByText(/Không tải được hạn bảo dưỡng của node/)).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/Tìm theo mã thiết bị/), { target: { value: 'khong-co' } })
    expect(screen.getByText('Không có thiết bị IoT nào khớp với bộ lọc hoặc từ khóa tìm kiếm.')).toBeInTheDocument()
    expect(screen.queryByText('Chưa có thiết bị IoT nào')).not.toBeInTheDocument()
  })

  it.each(['iot-server-01', ' CAB-TL8-A ', 'tu a - tinh lo 8', 'FDR-CAB-TL8-A', 'phuong long binh'])(
    'filters by %s',
    async (query) => {
      renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
      await screen.findByText('IOT-NODE-001')

      fireEvent.change(screen.getByPlaceholderText(/Tìm theo mã thiết bị/), { target: { value: query } })

      expect(screen.getByText('IOT-NODE-001')).toBeInTheDocument()
      expect(screen.queryByText('IOT-NODE-002')).not.toBeInTheDocument()
    }
  )

  it('shows the API error message', async () => {
    api.getNodes.mockRejectedValue({ response: { data: { error: { message: 'Bạn không có quyền.' } } } })
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)

    expect(await screen.findByText('Bạn không có quyền.')).toBeInTheDocument()
  })

  it('manager cannot create / edit / delete nodes; the detail only edits the maintenance fields', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
    const row1 = (await screen.findByText('IOT-NODE-001')).closest('tr')!

    expect(within(row1).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Chi tiết'])
    expect(screen.queryByRole('button', { name: /Nguồn đo|Thêm|Sửa|Xoá|Xóa|Đăng ký/ })).not.toBeInTheDocument()

    fireEvent.click(within(row1).getByRole('button', { name: /Chi tiết/ }))

    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết node IOT-NODE-001' })
    await waitFor(() => expect(api.getElectrical).toHaveBeenCalledWith('IOT-NODE-001'))
    expect(assetsApi.getIotNodeDetail).toHaveBeenCalledWith('IOT-NODE-001')

    // Khối bảo dưỡng đọc từ bản ghi tài sản
    expect(await within(dialog).findByText('Quá hạn')).toBeInTheDocument()
    expect(within(dialog).getByText('10/01/2025')).toBeInTheDocument()
    expect(within(dialog).getByText('6 tháng')).toBeInTheDocument()
    expect(within(dialog).getByText('01/12/2026')).toBeInTheDocument()

    // Chưa bấm Sửa thì không có ô nhập; nút Sửa duy nhất là của khối bảo dưỡng
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(dialog).getAllByRole('button', { name: /Sửa/ })).toHaveLength(1)
  })

  it('saves install date and interval, keeping the node data source and remote-control flag', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
    const row1 = (await screen.findByText('IOT-NODE-001')).closest('tr')!
    fireEvent.click(within(row1).getByRole('button', { name: /Chi tiết/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết node IOT-NODE-001' })

    fireEvent.click(await within(dialog).findByRole('button', { name: /Sửa/ }))
    fireEvent.click(within(dialog).getByTitle('Xóa ngày'))
    fireEvent.change(within(dialog).getByLabelText('Chu kỳ bảo dưỡng (tháng)'), { target: { value: '12' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }))

    await waitFor(() =>
      expect(assetsApi.updateIotNode).toHaveBeenCalledWith('IOT-NODE-001', {
        data_source: 'field',
        supports_remote_control: true,
        install_date: null,
        maintenance_interval_months: 12,
      })
    )
  })

  it('blocks an interval outside 1..120 months', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
    const row1 = (await screen.findByText('IOT-NODE-001')).closest('tr')!
    fireEvent.click(within(row1).getByRole('button', { name: /Chi tiết/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết node IOT-NODE-001' })

    fireEvent.click(await within(dialog).findByRole('button', { name: /Sửa/ }))
    fireEvent.change(within(dialog).getByLabelText('Chu kỳ bảo dưỡng (tháng)'), { target: { value: '200' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }))

    expect(within(dialog).getByRole('alert')).toHaveTextContent(/1 đến 120 tháng/)
    expect(assetsApi.updateIotNode).not.toHaveBeenCalled()
  })
})

describe('assetSlice IoT node actions', () => {
  it('sets isMutating for the IoT node CRUD actions', () => {
    const initialState = {
      poles: [],
      cabinets: [],
      segments: [],
      feeders: [],
      iotNodes: [],
      isLoadingAssets: false,
      loadAssetsError: null,
      isMutating: false,
      mutationError: null,
      isImporting: false,
      importResult: null,
      error: null,
    }

    const stateCreating = assetReducer(
      initialState,
      createIotNodeRequest({
        cabinet_id: 'CAB-001',
        data_source: 'simulated',
        supports_remote_control: true,
      })
    )
    expect(stateCreating.isMutating).toBe(true)

    const stateUpdating = assetReducer(
      initialState,
      updateIotNodeRequest({
        nodeId: 'IOT-001',
        data: { data_source: 'calibration_rig', supports_remote_control: false },
      })
    )
    expect(stateUpdating.isMutating).toBe(true)

    const stateDeleting = assetReducer(initialState, deleteIotNodeRequest('IOT-001'))
    expect(stateDeleting.isMutating).toBe(true)

    const stateRelay = assetReducer(
      initialState,
      setIotNodeRelayRequest({
        nodeId: 'IOT-001',
        relayNo: 1,
        data: { feeder_id: 'FDR-001' },
      })
    )
    expect(stateRelay.isMutating).toBe(true)

    const stateCred = assetReducer(
      initialState,
      issueIotNodeCredentialRequest({
        nodeId: 'IOT-001',
      })
    )
    expect(stateCred.isMutating).toBe(true)
  })
})
