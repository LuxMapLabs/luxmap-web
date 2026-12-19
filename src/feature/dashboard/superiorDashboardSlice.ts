import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import type { WorkOrderStatusStatistics } from '../../types/statistics/work-orders'

export type SuperiorPeriodDays = 7 | 30 | 90

export type StatisticsCsvType =
  | 'fixture-status'
  | 'repair-timeliness'
  | 'warranty'
  | 'citizen-feedback'
  | 'work-orders'

/** Bộ lọc của dashboard Cấp giám sát: xã, tuyến (null = tất cả) và chu kỳ thống kê */
export interface SuperiorDashboardFilter {
  communeId: string
  segmentId: string | null
  periodDays: SuperiorPeriodDays
}

export interface SuperiorCsvExportRequest extends SuperiorDashboardFilter {
  types: StatisticsCsvType[]
  communeCode: string
}

export interface SuperiorDashboardState {
  /** `scope` = tuyến của số đang giữ (`all` hoặc segment_id); `stats` null khi đang tải hoặc tải lỗi */
  workOrders: { scope: string | null; stats: WorkOrderStatusStatistics | null }
}

const initialState: SuperiorDashboardState = { workOrders: { scope: null, stats: null } }

/** Phần lớn số liệu lấy từ slice `dashboard` dùng chung với Quản lý; ở đây là phần riêng của Cấp giám sát */
const superiorDashboardSlice = createSlice({
  name: 'superiorDashboard',
  initialState,
  reducers: {
    /** payload: segment_id đang lọc, `null` = tất cả tuyến */
    fetchSuperiorWorkOrdersRequest: (state, action: PayloadAction<string | null>) => {
      state.workOrders = { scope: action.payload ?? 'all', stats: null }
    },
    fetchSuperiorWorkOrdersSuccess: (state, action: PayloadAction<WorkOrderStatusStatistics | null>) => {
      state.workOrders.stats = action.payload
    },
    exportSuperiorCsvRequest: (_state, _action: PayloadAction<SuperiorCsvExportRequest>) => {},
  },
})

export const { exportSuperiorCsvRequest, fetchSuperiorWorkOrdersRequest, fetchSuperiorWorkOrdersSuccess } = superiorDashboardSlice.actions

export default superiorDashboardSlice.reducer
