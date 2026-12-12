import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'
import { render as rtlRender, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer, { type RootState } from '../../redux/rootReducer'
import type { CabinetListItem } from '../../types/assets/cabinets'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: {
    getWorkOrderAssets: vi.fn(),
    getWorkOrderPoles: vi.fn(),
    getWorkOrderEvidence: vi.fn(),
    getAllWorkOrderEvidence: vi.fn(),
    getWorkOrderPolePhotos: vi.fn(),
  },
}))

import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { handleFetchCasePreview, handleFetchFieldReportData } from '../../feature/work-schedule/workScheduleSaga'
import {
  fetchCasePreviewRequest,
  fetchCasePreviewSuccess,
  fetchFieldReportDataRequest,
  fetchFieldReportDataSuccess,
} from '../../feature/work-schedule/workScheduleSlice'
import { MaintenanceTargetList } from '../../pages/work-schedule/components/MaintenanceTargetList'
import {
  NODE_IN_MAINTENANCE_BACKEND_MESSAGE,
  NODE_IN_MAINTENANCE_MESSAGE,
  nodeDeleteErrorMessage,
} from '../../utils/iot/apiError'
import type { WorkOrderAssetItem } from '../../types/workorders/orders'

const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const cabinet: WorkOrderAssetItem = {
  work_order_id: 'WO-M1',
  position: 0,
  asset_kind: 'cabinet',
  asset_id: 'CAB-001',
  commune_id: 'COM-001',
  location: { lat: 21.0123456, lng: 105.8123456 },
  install_date: '2024-03-15',
  maintenance_interval_months: 6,
  last_maintained_at: '2026-01-10T03:00:00Z',
  next_maintenance_due: '2026-07-10',
  maintenance_status: 'overdue',
  deleted_at: null,
}

const deletedNode: WorkOrderAssetItem = {
  work_order_id: 'WO-M1',
  position: 1,
  asset_kind: 'iot_node',
  asset_id: 'NODE-009',
  commune_id: 'COM-001',
  cabinet_id: null,
  cabinet_name: null,
  location: null,
  install_date: null,
  maintenance_interval_months: null,
  last_maintained_at: null,
  next_maintenance_due: null,
  maintenance_status: 'unknown',
  deleted_at: '2026-12-01T02:00:00Z',
}

async function runWith<A extends Action>(saga: (action: A) => Generator, action: A) {
  const dispatched: Action[] = []
  await runSaga({ dispatch: (a: Action) => dispatched.push(a), getState: () => ({}) }, saga, action).toPromise()
  return dispatched
}

describe('Phiếu bảo dưỡng — tải danh sách tài sản', () => {
  beforeEach(() => vi.clearAllMocks())

  it('Chi tiết sự vụ: gọi /assets thay cho /poles', async () => {
    mocked(workScheduleAPI.getWorkOrderAssets).mockResolvedValue({ items: [cabinet, deletedNode] })
    mocked(workScheduleAPI.getWorkOrderEvidence).mockResolvedValue({ items: [] })

    const out = await runWith(
      handleFetchCasePreview,
      fetchCasePreviewRequest({ workOrderId: 'WO-M1', isSurvey: false, isMaintenance: true, extraSegmentIds: [] })
    )

    expect(workScheduleAPI.getWorkOrderAssets).toHaveBeenCalledWith('WO-M1')
    expect(workScheduleAPI.getWorkOrderPoles).not.toHaveBeenCalled()
    expect(out).toContainEqual(
      fetchCasePreviewSuccess({
        workOrderId: 'WO-M1',
        poles: [],
        polePhotos: [],
        evidence: [],
        conflictFaults: [],
        assets: [cabinet, deletedNode],
        assetsFailed: false,
      })
    )
  })

  it('Chi tiết sự vụ: /assets lỗi thì đánh dấu assetsFailed, phần khác vẫn tải', async () => {
    mocked(workScheduleAPI.getWorkOrderAssets).mockRejectedValue(new Error('boom'))
    mocked(workScheduleAPI.getWorkOrderEvidence).mockResolvedValue({ items: [] })

    const out = await runWith(
      handleFetchCasePreview,
      fetchCasePreviewRequest({ workOrderId: 'WO-M1', isSurvey: false, isMaintenance: true, extraSegmentIds: [] })
    )

    const success = out.find((a) => a.type === fetchCasePreviewSuccess.type) as ReturnType<
      typeof fetchCasePreviewSuccess
    >
    expect(success.payload.assets).toEqual([])
    expect(success.payload.assetsFailed).toBe(true)
  })

  it('Báo cáo hiện trường: gọi /assets thay cho /poles', async () => {
    mocked(workScheduleAPI.getAllWorkOrderEvidence).mockResolvedValue([])
    mocked(workScheduleAPI.getWorkOrderAssets).mockResolvedValue({ items: [cabinet] })

    const out = await runWith(
      handleFetchFieldReportData,
      fetchFieldReportDataRequest({ workOrderId: 'WO-M1', isSurvey: false, isMaintenance: true })
    )

    expect(workScheduleAPI.getWorkOrderPoles).not.toHaveBeenCalled()
    expect(out).toContainEqual(
      fetchFieldReportDataSuccess({
        workOrderId: 'WO-M1',
        evidence: [],
        poles: [],
        polePhotos: [],
        assets: [cabinet],
        assetsFailed: false,
      })
    )
  })

  it('Phiếu loại khác vẫn gọi /poles, không gọi /assets', async () => {
    mocked(workScheduleAPI.getWorkOrderPoles).mockResolvedValue({ items: [] })
    mocked(workScheduleAPI.getWorkOrderEvidence).mockResolvedValue({ items: [] })

    await runWith(
      handleFetchCasePreview,
      fetchCasePreviewRequest({ workOrderId: 'WO-R1', isSurvey: false, extraSegmentIds: [] })
    )

    expect(workScheduleAPI.getWorkOrderPoles).toHaveBeenCalledWith('WO-R1')
    expect(workScheduleAPI.getWorkOrderAssets).not.toHaveBeenCalled()
  })
})

/** Store đã có danh sách tủ: CAB-001 có mã external_ref TU-A1 */
const render = (ui: ReactElement) => {
  const base = rootReducer(undefined, { type: '@@init' })
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: {
      ...base,
      assets: {
        ...base.assets,
        assetsLoaded: true,
        cabinets: [{ cabinet_id: 'CAB-001', external_ref: 'TU-A1', cabinet_name: 'Tủ chợ' } as CabinetListItem],
      },
    } as RootState,
  })
  return rtlRender(<Provider store={store}>{ui}</Provider>)
}

describe('MaintenanceTargetList', () => {
  it('hiện chi tiết tủ, node đã xoá và vị trí thiếu là "-"', () => {
    render(<MaintenanceTargetList assets={[cabinet, deletedNode]} isLoading={false} failed={false} />)

    // Tủ hiện mã external_ref, không hiện mã nội bộ
    expect(screen.getByText('TU-A1')).toBeTruthy()
    expect(screen.queryByText('CAB-001')).toBeNull()
    expect(screen.getByText('21.012346, 105.812346')).toBeTruthy()
    expect(screen.getByText('15/03/2024')).toBeTruthy()
    expect(screen.getByText('6 tháng')).toBeTruthy()
    expect(screen.getByText('10/07/2026')).toBeTruthy()
    expect(screen.getByText('Quá hạn')).toBeTruthy()

    expect(screen.getByText('NODE-009')).toBeTruthy()
    expect(screen.getByText(/^Đã xoá /)).toBeTruthy()
    expect(screen.getByText('Chưa rõ')).toBeTruthy()
    // Node đã xoá: tủ gắn kèm và vị trí đều là '-'
    expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(2)
  })

  it('tải lỗi thì quay về chip mã tài sản', () => {
    render(
      <MaintenanceTargetList
        assets={[]}
        targets={[
          { asset_kind: 'iot_node', asset_id: 'NODE-001' },
          { asset_kind: 'cabinet', asset_id: 'CAB-001' },
        ]}
        isLoading={false}
        failed
      />
    )
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText('NODE-001')).toBeTruthy()
    expect(screen.getByText('TU-A1')).toBeTruthy()
  })

  it('đang tải và rỗng', () => {
    const { rerender } = render(<MaintenanceTargetList assets={[]} isLoading failed={false} />)
    expect(screen.getByText('Đang tải thông tin tài sản…')).toBeTruthy()
    rerender(<MaintenanceTargetList assets={[]} isLoading={false} failed={false} />)
    expect(screen.getByText('Chưa có thông tin tài sản')).toBeTruthy()
  })
})

describe('Lỗi xoá node đang thuộc phiếu bảo dưỡng', () => {
  const apiError = (code: string, message: string) => ({ response: { data: { error: { code, message } } } })

  it('409 ASSET_IN_USE vì phiếu bảo dưỡng → câu tiếng Việt', () => {
    expect(nodeDeleteErrorMessage(apiError('ASSET_IN_USE', NODE_IN_MAINTENANCE_BACKEND_MESSAGE), 'x')).toBe(
      NODE_IN_MAINTENANCE_MESSAGE
    )
  })

  it('ASSET_IN_USE vì lý do khác giữ nguyên thông báo của backend', () => {
    const other = 'That device still has relays wired or commands recorded, so it cannot be deleted. Unwire its relays first.'
    expect(nodeDeleteErrorMessage(apiError('ASSET_IN_USE', other), 'x')).toBe(other)
    expect(nodeDeleteErrorMessage(new Error('network'), 'Không xoá được node IoT.')).toBe('Không xoá được node IoT.')
  })
})
