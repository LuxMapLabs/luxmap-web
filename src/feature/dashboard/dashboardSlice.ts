import type { CitizenPoleState } from '../../types/common/enums'
import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import type { SegmentListItem } from '../../types/assets/segments'
import type { PoleListItem } from '../../types/assets/poles'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'
import type { WorkOrderStatus } from '../../types/common/enums'
import type { WarrantyList } from '../../types/statistics/warranty'
import type { FaultItem } from '../../types/faults/faults'
import type { FaultyPole } from '../../utils/faults/faultyPoles'
import type { FixtureStatusRow } from '../../types/statistics/fixture-status'
import type { IotDiagnosticSummaryItem } from '../../types/iot/diagnostics'
import type { IotServerStatus } from '../../types/iot/servers'
import type { CitizenScreeningStatistics } from '../../types/statistics/citizen-screening'
import type { RepairTimelinessStatistics } from '../../types/statistics/repair-timeliness'
import type { ReportEmailResult, ReportSchedule, ReportScheduleRequest } from '../../types/statistics/report-email'
import type { WorkOrderItem } from '../../types/workorders/orders'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'
import type { UnknownPole } from '../../utils/dashboard/unknownPoles'

export type ReportEmailTarget = 'superiors' | 'self'

export interface ReportPeriodRequest {
  from: string
  to: string
  /** Tuyến đang lọc; `null` = toàn địa bàn */
  segmentId: string | null
}

/** Số liệu theo kỳ của báo cáo PDF. Phần nào tải lỗi thì `null`. */
export interface ReportPeriodData {
  repair: RepairTimelinessStatistics | null
  screening: CitizenScreeningStatistics | null
  /** Sự cố phát hiện trong kỳ, mọi tuyến */
  faults: FaultItem[] | null
}

export interface SendReportEmailPayload {
  file: Blob
  fileName: string
  target: ReportEmailTarget
  /** Tuyến đang lọc; `null` = toàn địa bàn */
  segmentId: string | null
  note: string
}

/** Tab "Bảo dưỡng tủ, node": chỉ Quản lý tải, tách khỏi bộ lọc của trang Quản lý tài sản */
export interface DashboardMaintenance {
  /** Tủ / node quá hạn, đến hạn trong MAINTENANCE_SOON_DAYS ngày tới hoặc đang có phiếu; hạn gần nhất đứng trước */
  items: MaintenanceDueItem[]
  /** Số tủ / node chưa tính được hạn (thiếu chu kỳ, hoặc không có ngày lắp đặt lẫn lần bảo dưỡng nào), tách theo loại */
  unknownCounts: { cabinet: number; iotNode: number } | null
  cabinetNames: Record<string, string>
  /** work_order_id → trạng thái của các phiếu bảo dưỡng chưa nghiệm thu / huỷ */
  orderStatuses: Record<string, WorkOrderStatus>
  /** Đã tải được ít nhất một lần */
  isLoaded: boolean
  isLoading: boolean
  error: string | null
}

/** Cột chưa quét của tuyến vừa bấm trong thẻ "Tình trạng chiếu sáng" */
export interface DashboardUnknownPoles {
  segmentId: string | null
  /** Cột đã có GPS nhưng chưa có trạng thái đèn */
  locatedPoleIds: string[]
  /** Cột chưa có GPS, kể cả cột đang có phiếu */
  unlocatedPoleIds: string[]
  /** Cột đang nằm trong phiếu cập nhật vị trí chưa đóng (mọi tuyến) */
  busyPoleIds: string[]
  isLoading: boolean
  error: boolean
}

/** Mọi cột chưa quét của địa bàn, cho tab "Cột chưa quét"; chỉ tải khi mở tab */
export interface DashboardUnknownPoleList {
  poles: UnknownPole[]
  /** Đã tải được ít nhất một lần */
  isLoaded: boolean
  isLoading: boolean
  error: boolean
}

/** Số liệu theo tuyến của báo cáo PDF: tách riêng để chọn tuyến trong báo cáo không làm đổi dashboard */
export interface DashboardReportScope {
  /** `all` hoặc segment_id; null khi chưa yêu cầu lần nào */
  scope: string | null
  isLoading: boolean
  repairSla: RepairTimelinessStatistics | null
  /** Phiếu sửa chữa chưa xong; null khi tải lỗi */
  openOrders: WorkOrderItem[] | null
}

/** Các phần số liệu tải riêng; phần nào lỗi thì giữ số cũ của phần đó */
export type DashboardPart = 'segments' | 'fixtures' | 'warranty' | 'faults' | 'unlocated' | 'iot' | 'feeders'

export interface DashboardPartState {
  /** Đã tải được ít nhất một lần */
  isLoaded: boolean
  /** Số lượt lỗi liên tiếp kể từ lần tải được gần nhất */
  failedCount: number
}

export interface DashboardState {
  loading: boolean
  error: string | null
  parts: Record<DashboardPart, DashboardPartState>
  segmentsList: SegmentListItem[]
  warrantyList: WarrantyList
  faultsList: FaultItem[]
  /** statistics/fixture-status (group_by=segment): số cột theo trạng thái, tính ở backend */
  fixtureStatusRows: FixtureStatusRow[]
  /** Từng cột mất sáng / sáng yếu đã có GPS, để đối chiếu với sự cố và phiếu; null khi chưa tải được */
  faultyPoles: FaultyPole[] | null
  /** Tổng hợp chẩn đoán IoT từ GET /iot/diagnostics/summary */
  iotSummary: IotDiagnosticSummaryItem[]
  /** Trạng thái gateway IoT từ GET /iot/servers */
  iotServers: IotServerStatus[]
  /** Ánh xạ segment_id -> danh sách feeder_id thuộc tuyến */
  segmentFeederMap: Record<string, string[]>
  /** Danh sách cột chưa có toạ độ GPS */
  unlocatedPoles: PoleListItem[]
  /** segment_id của từng cột chưa có toạ độ GPS, kể cả cột đang có phiếu cập nhật vị trí (`unlocatedPoles` đã bỏ các cột này) */
  unlocatedPoleSegments: (string | null)[]
  /** True khi danh sách cột tải về chạm giới hạn page_size 200 */
  polesCapped: boolean
  iotLastUpdated: string | null
  lastUpdated: string | null
  /**
   * statistics/citizen-screening (ST-14): báo cáo QR và kết luận CV, 30 đêm gần nhất; null khi chưa tải được.
   * Tải lại lỗi thì giữ số liệu cũ của cùng phạm vi; đổi phạm vi thì xoá ngay.
   */
  citizenScreening: CitizenScreeningStatistics | null
  /** Phạm vi (`all` hoặc segment_id) của `citizenScreening`; null khi chưa yêu cầu lần nào */
  citizenScreeningScope: string | null
  citizenScreeningLoading: boolean
  /** Cột vừa bấm ở bảng cột bị báo, đang chờ danh sách sự cố của nó; `faults` null khi chưa về */
  citizenPole: { poleId: string; state: CitizenPoleState; faults: FaultItem[] | null } | null
  /**
   * statistics/repair-timeliness: phiếu sửa chữa đúng hạn / trễ hạn trong 30 đêm gần nhất; null khi chưa tải được.
   * Tải lại lỗi thì giữ số liệu cũ của cùng phạm vi; đổi phạm vi thì xoá ngay.
   */
  repairSla: RepairTimelinessStatistics | null
  /** Phạm vi (`all` hoặc segment_id) của `repairSla`; null khi chưa yêu cầu lần nào */
  repairSlaScope: string | null
  /** Lần tải gần nhất bị lỗi */
  repairSlaError: boolean
  /** Phiếu sửa chữa chưa xong của phạm vi đang lọc, tải khi mở hộp thoại "Sửa chữa đúng hạn" */
  openOrders: { scope: string | null; items: WorkOrderItem[]; isLoaded: boolean; isLoading: boolean; error: boolean }
  reportScope: DashboardReportScope
  unknownPoles: DashboardUnknownPoles
  unknownPoleList: DashboardUnknownPoleList
  maintenance: DashboardMaintenance
  /** `request` là kỳ đang tải hoặc đã tải xong; `data` null khi chưa tải xong */
  reportPeriod: { request: ReportPeriodRequest | null; data: ReportPeriodData | null }
  /** Đích đang gửi báo cáo PDF qua email; null khi không gửi */
  reportEmailSending: ReportEmailTarget | null
  /** Kết quả lần gửi gần nhất (từng người nhận); xoá khi gửi lại hoặc đóng hộp thoại */
  reportEmailResult: ReportEmailResult | null
  reportEmailError: string | null
  /** Lịch gửi tự động, kèm tên người nhận và các lần gửi gần đây */
  reportSchedule: { data: ReportSchedule | null; saving: boolean; error: boolean }
}

const initialState: DashboardState = {
  loading: false,
  error: null,
  parts: {
    segments: { isLoaded: false, failedCount: 0 },
    fixtures: { isLoaded: false, failedCount: 0 },
    warranty: { isLoaded: false, failedCount: 0 },
    faults: { isLoaded: false, failedCount: 0 },
    unlocated: { isLoaded: false, failedCount: 0 },
    iot: { isLoaded: false, failedCount: 0 },
    feeders: { isLoaded: false, failedCount: 0 },
  },
  segmentsList: [],
  warrantyList: {
    today: new Date().toISOString().split('T')[0],
    expiring_within_days: WARRANTY_EXPIRING_WITHIN_DAYS,
    page: 1,
    page_size: 100,
    total: 0,
    items: [],
  },
  faultsList: [],
  fixtureStatusRows: [],
  faultyPoles: null,
  iotSummary: [],
  iotServers: [],
  segmentFeederMap: {},
  unlocatedPoles: [],
  unlocatedPoleSegments: [],
  polesCapped: false,
  iotLastUpdated: null,
  lastUpdated: null,
  citizenScreening: null,
  citizenScreeningScope: null,
  citizenScreeningLoading: false,
  citizenPole: null,
  repairSla: null,
  repairSlaScope: null,
  repairSlaError: false,
  openOrders: { scope: null, items: [], isLoaded: false, isLoading: false, error: false },
  reportScope: { scope: null, isLoading: false, repairSla: null, openOrders: null },
  unknownPoles: { segmentId: null, locatedPoleIds: [], unlocatedPoleIds: [], busyPoleIds: [], isLoading: false, error: false },
  unknownPoleList: { poles: [], isLoaded: false, isLoading: false, error: false },
  maintenance: { items: [], unknownCounts: null, cabinetNames: {}, orderStatuses: {}, isLoaded: false, isLoading: false, error: null },
  reportPeriod: { request: null, data: null },
  reportEmailSending: null,
  reportEmailResult: null,
  reportEmailError: null,
  reportSchedule: { data: null, saving: false, error: false },
}

export interface DashboardUnlocated {
  /** Cột chưa có toạ độ và chưa nằm trong phiếu cập nhật vị trí nào */
  poles: PoleListItem[]
  /** segment_id của mọi cột chưa có toạ độ */
  segments: (string | null)[]
  capped: boolean
}

/** Phần nào tải lỗi thì `null` */
export interface FetchDashboardIotSuccessPayload {
  iotSummary: IotDiagnosticSummaryItem[] | null
  iotServers: IotServerStatus[] | null
  faults: FaultItem[] | null
  unlocated: DashboardUnlocated | null
}

export interface FetchDashboardSuccessPayload extends FetchDashboardIotSuccessPayload {
  segments: SegmentListItem[] | null
  warranty: WarrantyList | null
  fixtureStatusRows: FixtureStatusRow[] | null
  faultyPoles: FaultyPole[] | null
  segmentFeederMap: Record<string, string[]> | null
}

/** Ghi phần vừa tải được; lỗi (`null`) thì giữ số cũ và đếm lượt lỗi */
function applyPart<T>(state: DashboardState, part: DashboardPart, value: T | null, apply: (value: T) => void) {
  if (value === null) {
    state.parts[part].failedCount += 1
    return
  }
  state.parts[part] = { isLoaded: true, failedCount: 0 }
  apply(value)
}

/** Các phần làm mới theo nhịp 5 giây, dùng chung cho lượt tải toàn trang */
function applyLiveParts(state: DashboardState, payload: FetchDashboardIotSuccessPayload) {
  applyPart(state, 'iot', payload.iotSummary, (items) => {
    state.iotSummary = items
    state.iotLastUpdated = new Date().toISOString()
  })
  if (payload.iotServers) state.iotServers = payload.iotServers
  applyPart(state, 'faults', payload.faults, (items) => {
    state.faultsList = items
  })
  applyPart(state, 'unlocated', payload.unlocated, (unlocated) => {
    state.unlocatedPoles = unlocated.poles
    state.unlocatedPoleSegments = unlocated.segments
    state.polesCapped = unlocated.capped
  })
}

const dashboardSlice = createSlice({
  name: 'dashboard',
  initialState,
  reducers: {
    fetchDashboardDataRequest: (state) => {
      state.loading = true
      state.error = null
    },
    fetchDashboardDataSuccess: (
      state,
      action: PayloadAction<FetchDashboardSuccessPayload>
    ) => {
      state.loading = false
      applyPart(state, 'segments', action.payload.segments, (items) => {
        state.segmentsList = items
      })
      applyPart(state, 'warranty', action.payload.warranty, (list) => {
        state.warrantyList = list
      })
      applyPart(state, 'fixtures', action.payload.fixtureStatusRows, (rows) => {
        state.fixtureStatusRows = rows
      })
      // Lỗi thì bỏ danh sách cũ, không giải thích số cột mới bằng danh sách của lượt tải trước
      state.faultyPoles = action.payload.faultyPoles
      applyPart(state, 'feeders', action.payload.segmentFeederMap, (map) => {
        state.segmentFeederMap = map
      })
      applyLiveParts(state, action.payload)
      state.lastUpdated = new Date().toISOString()
      state.error = null
    },
    fetchDashboardDataFailure: (state, action: PayloadAction<string>) => {
      state.loading = false
      state.error = action.payload
    },
    fetchDashboardIotRequest: () => {
      // Saga làm mới nhẹ dữ liệu IoT mỗi 30s
    },
    fetchDashboardIotSuccess: (
      state,
      action: PayloadAction<FetchDashboardIotSuccessPayload>
    ) => {
      applyLiveParts(state, action.payload)
    },
    /** payload: segment_id đang lọc, `null` = toàn địa bàn */
    fetchCitizenScreeningRequest: (state, action: PayloadAction<string | null>) => {
      const scope = action.payload ?? 'all'
      if (state.citizenScreeningScope !== scope) {
        state.citizenScreening = null
        state.citizenScreeningScope = scope
      }
      state.citizenScreeningLoading = true
    },
    /** payload `null` = tải lỗi: giữ số liệu cũ của cùng phạm vi (đổi phạm vi đã xoá ở lúc yêu cầu) */
    fetchCitizenScreeningSuccess: (state, action: PayloadAction<CitizenScreeningStatistics | null>) => {
      if (action.payload) state.citizenScreening = action.payload
      state.citizenScreeningLoading = false
    },
    fetchCitizenPoleRequest: (state, action: PayloadAction<{ poleId: string; state: CitizenPoleState }>) => {
      state.citizenPole = { ...action.payload, faults: null }
    },
    fetchCitizenPoleSuccess: (state, action: PayloadAction<{ poleId: string; faults: FaultItem[] }>) => {
      if (state.citizenPole?.poleId === action.payload.poleId) state.citizenPole.faults = action.payload.faults
    },
    clearCitizenPole: (state) => {
      state.citizenPole = null
    },
    /** payload: segment_id đang lọc, `null` = toàn địa bàn */
    fetchRepairSlaRequest: (state, action: PayloadAction<string | null>) => {
      const scope = action.payload ?? 'all'
      if (state.repairSlaScope !== scope) {
        state.repairSla = null
        state.repairSlaError = false
        state.repairSlaScope = scope
      }
    },
    /** payload `null` = tải lỗi: giữ số liệu cũ của cùng phạm vi (đổi phạm vi đã xoá ở lúc yêu cầu) */
    fetchRepairSlaSuccess: (state, action: PayloadAction<RepairTimelinessStatistics | null>) => {
      if (action.payload) state.repairSla = action.payload
      state.repairSlaError = action.payload === null
    },
    /** payload: segment_id đang lọc, `null` = toàn địa bàn */
    fetchOpenOrdersRequest: (state, action: PayloadAction<string | null>) => {
      const scope = action.payload ?? 'all'
      const same = state.openOrders.scope === scope
      state.openOrders = {
        scope,
        items: same ? state.openOrders.items : [],
        isLoaded: same && state.openOrders.isLoaded,
        isLoading: true,
        error: false,
      }
    },
    fetchOpenOrdersSuccess: (state, action: PayloadAction<WorkOrderItem[]>) => {
      state.openOrders = { ...state.openOrders, items: action.payload, isLoaded: true, isLoading: false }
    },
    /** Giữ danh sách cũ của cùng phạm vi để thẻ KPI không mất số khi một lần làm mới bị lỗi */
    fetchOpenOrdersFailure: (state) => {
      state.openOrders = { ...state.openOrders, isLoading: false, error: true }
    },
    /** payload: segment_id của báo cáo, `null` = toàn địa bàn */
    fetchReportScopeRequest: (state, action: PayloadAction<string | null>) => {
      state.reportScope = { scope: action.payload ?? 'all', isLoading: true, repairSla: null, openOrders: null }
    },
    fetchReportScopeSuccess: (
      state,
      action: PayloadAction<Pick<DashboardReportScope, 'repairSla' | 'openOrders'>>
    ) => {
      state.reportScope = { ...state.reportScope, ...action.payload, isLoading: false }
    },
    /** payload: segment_id của tuyến vừa bấm "chưa quét" */
    fetchUnknownPolesRequest: (state, action: PayloadAction<string>) => {
      state.unknownPoles = {
        segmentId: action.payload,
        locatedPoleIds: [],
        unlocatedPoleIds: [],
        busyPoleIds: [],
        isLoading: true,
        error: false,
      }
    },
    fetchUnknownPolesSuccess: (
      state,
      action: PayloadAction<Pick<DashboardUnknownPoles, 'locatedPoleIds' | 'unlocatedPoleIds' | 'busyPoleIds'>>
    ) => {
      state.unknownPoles = { ...state.unknownPoles, ...action.payload, isLoading: false }
    },
    fetchUnknownPolesFailure: (state) => {
      state.unknownPoles.isLoading = false
      state.unknownPoles.error = true
    },
    fetchUnknownPoleListRequest: (state) => {
      state.unknownPoleList.isLoading = true
      state.unknownPoleList.error = false
    },
    fetchUnknownPoleListSuccess: (state, action: PayloadAction<UnknownPole[]>) => {
      state.unknownPoleList = { poles: action.payload, isLoaded: true, isLoading: false, error: false }
    },
    /** Làm mới lỗi thì giữ danh sách của lần tải trước */
    fetchUnknownPoleListFailure: (state) => {
      state.unknownPoleList.isLoading = false
      state.unknownPoleList.error = true
    },
    fetchDashboardMaintenanceRequest: (state) => {
      state.maintenance.isLoading = true
    },
    fetchDashboardMaintenanceSuccess: (
      state,
      action: PayloadAction<Pick<DashboardMaintenance, 'items' | 'unknownCounts' | 'cabinetNames' | 'orderStatuses'>>
    ) => {
      state.maintenance = { ...action.payload, isLoaded: true, isLoading: false, error: null }
    },
    /** Làm mới lỗi thì giữ danh sách của lần tải trước */
    fetchDashboardMaintenanceFailure: (state, action: PayloadAction<string>) => {
      state.maintenance.isLoading = false
      state.maintenance.error = action.payload
    },
    /** Hạn bảo dưỡng của một tủ / node vừa đổi ở trang khác: saga tải lại nếu Dashboard đã từng mở */
    dashboardMaintenanceChanged: () => {},
    fetchReportPeriodRequest: (state, action: PayloadAction<ReportPeriodRequest>) => {
      state.reportPeriod = { request: action.payload, data: null }
    },
    fetchReportPeriodSuccess: (state, action: PayloadAction<ReportPeriodData>) => {
      state.reportPeriod.data = action.payload
    },
    sendReportEmailRequest: (state, action: PayloadAction<SendReportEmailPayload>) => {
      state.reportEmailSending = action.payload.target
      state.reportEmailResult = null
      state.reportEmailError = null
    },
    sendReportEmailSuccess: (state, action: PayloadAction<ReportEmailResult>) => {
      state.reportEmailSending = null
      state.reportEmailResult = action.payload
    },
    sendReportEmailFailure: (state, action: PayloadAction<string>) => {
      state.reportEmailSending = null
      state.reportEmailError = action.payload
    },
    reportEmailProgress: (state, action: PayloadAction<ReportEmailResult>) => {
      state.reportEmailResult = action.payload
    },
    fetchReportScheduleRequest: (state) => {
      state.reportSchedule.error = false
    },
    saveReportScheduleRequest: (state, _action: PayloadAction<ReportScheduleRequest>) => {
      state.reportSchedule.saving = true
    },
    reportScheduleSuccess: (state, action: PayloadAction<ReportSchedule>) => {
      state.reportSchedule = { data: action.payload, saving: false, error: false }
    },
    reportScheduleFailure: (state) => {
      state.reportSchedule.saving = false
      state.reportSchedule.error = true
    },
    resetReportEmail: (state) => {
      state.reportEmailResult = null
      state.reportEmailError = null
    },
    resetDashboardState: () => initialState,
  },
})

export const {
  fetchDashboardDataRequest,
  fetchDashboardDataSuccess,
  fetchDashboardDataFailure,
  fetchDashboardIotRequest,
  fetchDashboardIotSuccess,
  fetchCitizenScreeningRequest,
  fetchCitizenScreeningSuccess,
  fetchCitizenPoleRequest,
  fetchCitizenPoleSuccess,
  clearCitizenPole,
  fetchRepairSlaRequest,
  fetchRepairSlaSuccess,
  fetchOpenOrdersRequest,
  fetchOpenOrdersSuccess,
  fetchOpenOrdersFailure,
  fetchReportScopeRequest,
  fetchReportScopeSuccess,
  fetchUnknownPolesRequest,
  fetchUnknownPolesSuccess,
  fetchUnknownPolesFailure,
  fetchUnknownPoleListRequest,
  fetchUnknownPoleListSuccess,
  fetchUnknownPoleListFailure,
  fetchDashboardMaintenanceRequest,
  fetchDashboardMaintenanceSuccess,
  fetchDashboardMaintenanceFailure,
  dashboardMaintenanceChanged,
  fetchReportPeriodRequest,
  fetchReportPeriodSuccess,
  sendReportEmailRequest,
  sendReportEmailSuccess,
  sendReportEmailFailure,
  resetReportEmail,
  reportEmailProgress,
  fetchReportScheduleRequest,
  saveReportScheduleRequest,
  reportScheduleSuccess,
  reportScheduleFailure,
  resetDashboardState,
} = dashboardSlice.actions

export default dashboardSlice.reducer
