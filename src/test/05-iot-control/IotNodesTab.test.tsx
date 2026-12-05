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
import type { CabinetListItem } from '../../types/assets/cabinets'
import type { FeederListItem } from '../../types/assets/feeders'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))

vi.mock('../../feature/iot/iotAPI', () => ({
  default: {
    getNodes: vi.fn(),
    getServers: vi.fn(),
    getElectrical: vi.fn(),
    getDiagnostics: vi.fn(),
  },
}))

const api = vi.mocked(iotAPI)

const renderTab = (ui: React.ReactElement) =>
  renderWithSagaStore(ui, {
    reducers: { iotMonitor: iotMonitorReducer },
    sagas: [iotMonitorSaga],
  })

describe('IotNodesTab (GET /iot/nodes)', () => {
  const cabinets = [
    { cabinet_id: 'CAB-001', external_ref: 'CAB-TL8-A', cabinet_name: 'Tủ A - Tỉnh Lộ 8', commune_id: 'COM-001' },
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
  })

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

  it('filters by server id', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
    await screen.findByText('IOT-NODE-001')

    fireEvent.change(screen.getByPlaceholderText(/Tìm theo mã thiết bị/), { target: { value: 'iot-server-01' } })

    expect(screen.getByText('IOT-NODE-001')).toBeInTheDocument()
    expect(screen.queryByText('IOT-NODE-002')).not.toBeInTheDocument()
  })

  it('shows the API error message', async () => {
    api.getNodes.mockRejectedValue({ response: { data: { error: { message: 'Bạn không có quyền.' } } } })
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)

    expect(await screen.findByText('Bạn không có quyền.')).toBeInTheDocument()
  })

  it('is view-only for the manager: each row offers only a read-only detail, no create / edit / delete', async () => {
    renderTab(<IotNodesTab cabinets={cabinets} feeders={feeders} />)
    const row1 = (await screen.findByText('IOT-NODE-001')).closest('tr')!

    expect(within(row1).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Chi tiết'])
    expect(screen.queryByRole('button', { name: /Nguồn đo|Thêm|Sửa|Xoá|Xóa|Đăng ký/ })).not.toBeInTheDocument()

    fireEvent.click(within(row1).getByRole('button', { name: /Chi tiết/ }))

    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết node IOT-NODE-001' })
    await waitFor(() => expect(api.getElectrical).toHaveBeenCalledWith('IOT-NODE-001'))
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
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
