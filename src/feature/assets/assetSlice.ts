import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import type { WorkbookImportResult } from '../../types/assets/import'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'
import type { AssetMaintenanceItem, CreateAssetMaintenanceRequest } from '../../types/assets/maintenance'
import type { WorkOrderAssignee } from '../../types/workorders/orders'
import type { MaintenanceAssetKind, MaintenanceStatus } from '../../types/common/enums'
import type { PoleListItem, CreatePoleRequest, UpdatePoleRequest } from '../../types/assets/poles'
import type { CabinetListItem, CreateCabinetRequest, UpdateCabinetRequest } from '../../types/assets/cabinets'
import type { SegmentListItem, CreateSegmentRequest, UpdateSegmentRequest } from '../../types/assets/segments'
import type { FeederListItem, CreateFeederRequest, UpdateFeederRequest } from '../../types/assets/feeders'
import type { CreateFixtureRequest, RetireFixtureRequest, UpdateFixtureRequest } from '../../types/assets/fixtures'
import type {
  IotNodeItem,
  CreateIotNodeRequest,
  UpdateIotNodeRequest,
  SetRelayRequest,
  IotNodeCredential,
} from '../../types/assets/iot-nodes'

export interface SegmentDetailState {
  segmentId: string | null
  geomWkt: string | null
  isLoading: boolean
  /** true khi đã có kết quả (thành công hoặc lỗi) cho segmentId hiện tại */
  isSettled: boolean
}

export interface IotNodeDetailState {
  nodeId: string | null
  data: IotNodeItem | null
  isLoading: boolean
  error: string | null
}

/** Bộ lọc tab Bảo dưỡng; statuses không bao giờ rỗng */
export interface MaintenanceDueFilter {
  statuses: MaintenanceStatus[]
  assetKind: 'cabinet' | 'iot_node' | ''
  cabinetId: string
  page: number
}

export const MAINTENANCE_DUE_PAGE_SIZE = 50
export const DEFAULT_MAINTENANCE_DUE_FILTER: MaintenanceDueFilter = {
  statuses: ['overdue', 'due'],
  assetKind: '',
  cabinetId: '',
  page: 1,
}

export interface MaintenanceDueState {
  filter: MaintenanceDueFilter
  items: MaintenanceDueItem[]
  total: number
  isLoading: boolean
  error: string | null
  /** Số tài sản Quá hạn + Đến hạn, hiện trên tab; null khi chưa tải được */
  attentionCount: number | null
  isCountLoading: boolean
}

/** Mọi tủ điện + IoT node chọn được cho phiếu bảo dưỡng (form Tạo sự vụ) */
export interface MaintenanceTargetsState {
  items: MaintenanceDueItem[]
  isLoading: boolean
  error: string | null
}

export const MAINTENANCE_HISTORY_PAGE_SIZE = 10

export interface MaintenanceHistoryQuery {
  assetKind: MaintenanceAssetKind
  assetId: string
  page: number
}

export interface MaintenanceHistoryState {
  query: MaintenanceHistoryQuery | null
  items: AssetMaintenanceItem[]
  total: number
  isLoading: boolean
  error: string | null
}

/** Kỹ sư hiện trường của xã, để chọn người thực hiện khi ghi nhận bảo dưỡng */
export interface MaintenancePerformersState {
  communeId: string | null
  items: WorkOrderAssignee[]
  isLoading: boolean
  error: string | null
}

export interface AssetState {
  // Asset Collections from Backend API
  poles: PoleListItem[]
  cabinets: CabinetListItem[]
  segments: SegmentListItem[]
  feeders: FeederListItem[]
  iotNodes: IotNodeItem[]
  isLoadingAssets: boolean
  loadAssetsError: string | null

  /** pole_id → external_ref (mã cột hiển thị cho người dùng), tải đủ mọi trang để lịch và dashboard tra mã */
  poleCodes?: Record<string, string>
  poleCodesLoaded?: boolean
  isLoadingPoleCodes?: boolean

  // Chi tiết tuyến đang mở ở form sửa (lấy đường nối gốc để biết đúng thứ tự cột)
  segmentDetail?: SegmentDetailState

  // Bản ghi tài sản của node IoT đang mở chi tiết (sổ tài sản + bảo dưỡng; /iot/nodes không có các trường này)
  iotNodeDetail?: IotNodeDetailState

  // Tab Bảo dưỡng: tủ điện + IoT node theo hạn bảo dưỡng (GET /assets/maintenance-due)
  maintenanceDue?: MaintenanceDueState

  // Lịch sử bảo dưỡng của tài sản đang mở chi tiết, và người thực hiện cho form ghi nhận
  maintenanceHistory?: MaintenanceHistoryState
  maintenancePerformers?: MaintenancePerformersState
  maintenanceTargets?: MaintenanceTargetsState

  // Mutation State (Create / Update / Retire)
  isMutating: boolean
  mutationError: string | null

  // Import State
  isImporting: boolean
  importResult: WorkbookImportResult | null
  error: string | null

  // Import Modal State
  isImportModalOpen?: boolean

  // Export State
  isExporting?: boolean

  // Template State
  isDownloadingTemplate?: boolean
}

const initialState: AssetState = {
  poles: [],
  cabinets: [],
  segments: [],
  feeders: [],
  iotNodes: [],
  isLoadingAssets: false,
  loadAssetsError: null,

  poleCodes: {},
  poleCodesLoaded: false,
  isLoadingPoleCodes: false,

  segmentDetail: { segmentId: null, geomWkt: null, isLoading: false, isSettled: false },
  iotNodeDetail: { nodeId: null, data: null, isLoading: false, error: null },
  maintenanceDue: {
    filter: DEFAULT_MAINTENANCE_DUE_FILTER,
    items: [],
    total: 0,
    isLoading: false,
    error: null,
    attentionCount: null,
    isCountLoading: false,
  },
  maintenanceHistory: { query: null, items: [], total: 0, isLoading: false, error: null },
  maintenancePerformers: { communeId: null, items: [], isLoading: false, error: null },
  maintenanceTargets: { items: [], isLoading: false, error: null },

  isMutating: false,
  mutationError: null,

  isImporting: false,
  importResult: null,
  error: null,

  isImportModalOpen: false,
  isExporting: false,
  isDownloadingTemplate: false,
}

export interface ImportAssetPayload {
  file: File
}

export interface FetchAssetsSuccessPayload {
  poles: PoleListItem[]
  cabinets: CabinetListItem[]
  segments: SegmentListItem[]
  feeders?: FeederListItem[]
  iotNodes?: IotNodeItem[]
}

export interface CreatePolePayload {
  pole: CreatePoleRequest
  fixture?: CreateFixtureRequest
  /** Hình tuyến `pole.segment_id` đã uốn tay trên form thêm cột: có thì lưu đúng hình này thay vì tự ghép. */
  routeLine?: [number, number][]
}

export interface UpdatePolePayload {
  poleId: string
  data: UpdatePoleRequest
  /** Sửa từ Bản đồ GIS: tải lại chi tiết cột và lớp bản đồ sau khi lưu. */
  refreshMap?: boolean
  /** Hình tuyến đã uốn tay quanh cột vừa dời: có thì lưu đúng hình này thay vì tự ghép. */
  routeLine?: [number, number][]
}

export interface CreateFixturePayload {
  data: CreateFixtureRequest
  /** Gắn từ Bản đồ GIS: cột đang mở, để tải lại chi tiết cột và lớp bản đồ sau khi gắn. */
  poleId?: string
}

export interface UpdateCabinetPayload {
  cabinetId: string
  data: UpdateCabinetRequest
}

export interface UpdateFeederPayload {
  feederId: string
  data: UpdateFeederRequest
}

export interface UpdateSegmentPayload {
  segmentId: string
  data: UpdateSegmentRequest
}

export interface UpdateFixturePayload {
  fixtureId: string
  data: UpdateFixtureRequest
  /** Sửa từ Bản đồ GIS: cột đang mở, để tải lại chi tiết cột và lớp bản đồ. */
  poleId?: string
}

export interface RetireFixturePayload {
  fixtureId: string
  data: RetireFixtureRequest
  /** Tháo từ Bản đồ GIS: cột đang mở, để tải lại chi tiết cột và lớp bản đồ sau khi tháo. */
  poleId?: string
}

export interface UpdateIotNodePayload {
  nodeId: string
  data: UpdateIotNodeRequest
}

export interface SetIotNodeRelayPayload {
  nodeId: string
  relayNo: number
  data: SetRelayRequest
}

export interface IssueIotNodeCredentialPayload {
  nodeId: string
  onSuccess?: (credential: IotNodeCredential) => void
  onError?: () => void
}

const assetSlice = createSlice({
  name: 'assets',
  initialState,
  reducers: {
    // --- Fetch Real Assets from Backend ---
    fetchAssetsRequest: (state) => {
      state.isLoadingAssets = true
      state.loadAssetsError = null
    },
    fetchAssetsSuccess: (state, action: PayloadAction<FetchAssetsSuccessPayload>) => {
      state.isLoadingAssets = false
      state.poles = action.payload.poles
      // Cột đã có trong danh sách này thì cập nhật luôn bảng tra mã cột (sửa mã ở trang Tài sản không phải tải lại trang)
      const codes = { ...(state.poleCodes ?? {}) }
      action.payload.poles.forEach((p) => {
        if (p.pole_id && p.external_ref) codes[p.pole_id] = p.external_ref
      })
      state.poleCodes = codes
      state.cabinets = action.payload.cabinets
      state.segments = action.payload.segments
      state.feeders = action.payload.feeders || []
      state.iotNodes = action.payload.iotNodes || []
      state.loadAssetsError = null
    },
    // Bảng tra mã cột: tải đủ mọi trang; lỗi thì giữ bảng cũ (nơi hiển thị rơi về pole_id)
    fetchPoleCodesRequest: (state) => {
      state.isLoadingPoleCodes = true
    },
    fetchPoleCodesSuccess: (state, action: PayloadAction<Record<string, string>>) => {
      state.poleCodes = action.payload
      state.poleCodesLoaded = true
      state.isLoadingPoleCodes = false
    },
    fetchPoleCodesFailure: (state) => {
      state.isLoadingPoleCodes = false
    },
    // Làm mới riêng danh sách mạch (power_state) cho GIS: không bật cờ loading, lỗi thì bỏ qua
    refreshFeedersRequest: () => {},
    refreshFeedersSuccess: (state, action: PayloadAction<FeederListItem[]>) => {
      state.feeders = action.payload
    },
    fetchAssetsFailure: (state, action: PayloadAction<string>) => {
      state.isLoadingAssets = false
      state.loadAssetsError = action.payload
    },

    // --- Mutation Actions (Redux-Saga First) ---
    createPoleRequest: (state, action: PayloadAction<CreatePolePayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    createPolesBulkRequest: (state, action: PayloadAction<CreatePolePayload[]>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    updatePoleRequest: (state, action: PayloadAction<UpdatePolePayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    deletePoleRequest: (state, action: PayloadAction<string>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    createCabinetRequest: (state, action: PayloadAction<CreateCabinetRequest>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    createCabinetsBulkRequest: (state, action: PayloadAction<CreateCabinetRequest[]>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    updateCabinetRequest: (state, action: PayloadAction<UpdateCabinetPayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    deleteCabinetRequest: (state, action: PayloadAction<string>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    createFeederRequest: (state, action: PayloadAction<CreateFeederRequest>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    createFeedersBulkRequest: (state, action: PayloadAction<CreateFeederRequest[]>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    updateFeederRequest: (state, action: PayloadAction<UpdateFeederPayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    deleteFeederRequest: (state, action: PayloadAction<string>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    fetchSegmentDetailRequest: (state, action: PayloadAction<string>) => {
      state.segmentDetail = { segmentId: action.payload, geomWkt: null, isLoading: true, isSettled: false }
    },
    fetchSegmentDetailSuccess: (state, action: PayloadAction<{ segmentId: string; geomWkt: string | null }>) => {
      if (state.segmentDetail?.segmentId !== action.payload.segmentId) return
      state.segmentDetail = { segmentId: action.payload.segmentId, geomWkt: action.payload.geomWkt, isLoading: false, isSettled: true }
    },
    fetchSegmentDetailFailure: (state, action: PayloadAction<string>) => {
      if (state.segmentDetail?.segmentId !== action.payload) return
      state.segmentDetail = { segmentId: action.payload, geomWkt: null, isLoading: false, isSettled: true }
    },
    clearSegmentDetail: (state) => {
      state.segmentDetail = { segmentId: null, geomWkt: null, isLoading: false, isSettled: false }
    },
    fetchIotNodeDetailRequest: (state, action: PayloadAction<string>) => {
      // Tải lại cùng node (sau khi sửa) thì giữ số cũ đến khi có số mới
      const sameNode = state.iotNodeDetail?.nodeId === action.payload
      state.iotNodeDetail = {
        nodeId: action.payload,
        data: sameNode ? state.iotNodeDetail?.data ?? null : null,
        isLoading: true,
        error: null,
      }
    },
    fetchIotNodeDetailSuccess: (state, action: PayloadAction<IotNodeItem>) => {
      if (state.iotNodeDetail?.nodeId !== action.payload.node_id) return
      state.iotNodeDetail = { nodeId: action.payload.node_id, data: action.payload, isLoading: false, error: null }
    },
    fetchIotNodeDetailFailure: (state, action: PayloadAction<{ nodeId: string; error: string }>) => {
      if (state.iotNodeDetail?.nodeId !== action.payload.nodeId) return
      state.iotNodeDetail = { nodeId: action.payload.nodeId, data: null, isLoading: false, error: action.payload.error }
    },
    clearIotNodeDetail: (state) => {
      state.iotNodeDetail = { nodeId: null, data: null, isLoading: false, error: null }
    },
    fetchMaintenanceDueRequest: (state, action: PayloadAction<MaintenanceDueFilter>) => {
      const prev = state.maintenanceDue ?? initialState.maintenanceDue!
      state.maintenanceDue = { ...prev, filter: action.payload, isLoading: true, error: null }
    },
    fetchMaintenanceDueSuccess: (state, action: PayloadAction<{ items: MaintenanceDueItem[]; total: number }>) => {
      const prev = state.maintenanceDue ?? initialState.maintenanceDue!
      state.maintenanceDue = { ...prev, items: action.payload.items, total: action.payload.total, isLoading: false }
    },
    fetchMaintenanceDueFailure: (state, action: PayloadAction<string>) => {
      const prev = state.maintenanceDue ?? initialState.maintenanceDue!
      state.maintenanceDue = { ...prev, items: [], total: 0, isLoading: false, error: action.payload }
    },
    fetchMaintenanceHistoryRequest: (state, action: PayloadAction<MaintenanceHistoryQuery>) => {
      const prev = state.maintenanceHistory
      const sameAsset =
        prev?.query?.assetKind === action.payload.assetKind && prev.query.assetId === action.payload.assetId
      // Cùng tài sản (đổi trang, tải lại sau khi ghi): giữ dòng cũ đến khi có dòng mới
      state.maintenanceHistory = {
        query: action.payload,
        items: sameAsset ? prev.items : [],
        total: sameAsset ? prev.total : 0,
        isLoading: true,
        error: null,
      }
    },
    fetchMaintenanceHistorySuccess: (state, action: PayloadAction<{ items: AssetMaintenanceItem[]; total: number }>) => {
      if (!state.maintenanceHistory?.query) return
      state.maintenanceHistory = { ...state.maintenanceHistory, ...action.payload, isLoading: false, error: null }
    },
    fetchMaintenanceHistoryFailure: (state, action: PayloadAction<string>) => {
      if (!state.maintenanceHistory?.query) return
      state.maintenanceHistory = {
        ...state.maintenanceHistory,
        items: [],
        total: 0,
        isLoading: false,
        error: action.payload,
      }
    },
    fetchMaintenancePerformersRequest: (state, action: PayloadAction<string>) => {
      state.maintenancePerformers = { communeId: action.payload, items: [], isLoading: true, error: null }
    },
    fetchMaintenancePerformersSuccess: (state, action: PayloadAction<WorkOrderAssignee[]>) => {
      state.maintenancePerformers = {
        communeId: state.maintenancePerformers?.communeId ?? null,
        items: action.payload,
        isLoading: false,
        error: null,
      }
    },
    fetchMaintenancePerformersFailure: (state, action: PayloadAction<string>) => {
      state.maintenancePerformers = {
        communeId: state.maintenancePerformers?.communeId ?? null,
        items: [],
        isLoading: false,
        error: action.payload,
      }
    },
    fetchMaintenanceTargetsRequest: (state) => {
      state.maintenanceTargets = { items: state.maintenanceTargets?.items ?? [], isLoading: true, error: null }
    },
    fetchMaintenanceTargetsSuccess: (state, action: PayloadAction<MaintenanceDueItem[]>) => {
      state.maintenanceTargets = { items: action.payload, isLoading: false, error: null }
    },
    fetchMaintenanceTargetsFailure: (state, action: PayloadAction<string>) => {
      state.maintenanceTargets = { items: [], isLoading: false, error: action.payload }
    },
    createMaintenanceRequest: (state, action: PayloadAction<CreateAssetMaintenanceRequest>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    fetchMaintenanceDueCountRequest: (state) => {
      const prev = state.maintenanceDue ?? initialState.maintenanceDue!
      state.maintenanceDue = { ...prev, isCountLoading: true }
    },
    fetchMaintenanceDueCountSuccess: (state, action: PayloadAction<number>) => {
      const prev = state.maintenanceDue ?? initialState.maintenanceDue!
      state.maintenanceDue = { ...prev, attentionCount: action.payload, isCountLoading: false }
    },
    fetchMaintenanceDueCountFailure: (state) => {
      const prev = state.maintenanceDue ?? initialState.maintenanceDue!
      state.maintenanceDue = { ...prev, attentionCount: null, isCountLoading: false }
    },
    createSegmentRequest: (state, action: PayloadAction<CreateSegmentRequest>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    updateSegmentRequest: (state, action: PayloadAction<UpdateSegmentPayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    deleteSegmentRequest: (state, action: PayloadAction<string>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    // Vẽ hình tuyến từ các cột có GPS cho tuyến chưa có hình
    drawSegmentRequest: (state, action: PayloadAction<string>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    createFixtureRequest: (state, action: PayloadAction<CreateFixturePayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    createFixturesBulkRequest: (state, action: PayloadAction<CreateFixtureRequest[]>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    updateFixtureRequest: (state, action: PayloadAction<UpdateFixturePayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    retireFixtureRequest: (state, action: PayloadAction<RetireFixturePayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },

    // --- IoT Nodes Actions ---
    createIotNodeRequest: (state, action: PayloadAction<CreateIotNodeRequest>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    updateIotNodeRequest: (state, action: PayloadAction<UpdateIotNodePayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    deleteIotNodeRequest: (state, action: PayloadAction<string>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    setIotNodeRelayRequest: (state, action: PayloadAction<SetIotNodeRelayPayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },
    issueIotNodeCredentialRequest: (state, action: PayloadAction<IssueIotNodeCredentialPayload>) => {
      void action
      state.isMutating = true
      state.mutationError = null
    },

    mutationSuccess: (state, action: PayloadAction<string | undefined>) => {
      void action
      state.isMutating = false
      state.mutationError = null
    },
    mutationFailure: (state, action: PayloadAction<string>) => {
      state.isMutating = false
      state.mutationError = action.payload
    },

    // --- Import Actions ---
    importAssetRequest: (state, action: PayloadAction<ImportAssetPayload>) => {
      void action
      state.isImporting = true
      state.importResult = null
      state.error = null
    },
    importAssetSuccess: (state, action: PayloadAction<WorkbookImportResult>) => {
      state.isImporting = false
      state.importResult = action.payload
      state.error = null
    },
    importAssetFailure: (state, action: PayloadAction<string>) => {
      state.isImporting = false
      state.error = action.payload
    },
    resetImportState: (state) => {
      state.isImporting = false
      state.importResult = null
      state.error = null
    },

    // --- Import Modal Actions ---
    openImportModal: (state) => {
      state.isImportModalOpen = true
    },
    closeImportModal: (state) => {
      state.isImportModalOpen = false
    },

    // --- Export Workbook Actions ---
    exportWorkbookRequest: (state) => {
      state.isExporting = true
    },
    exportWorkbookSuccess: (state) => {
      state.isExporting = false
    },
    exportWorkbookFailure: (state) => {
      state.isExporting = false
    },

    // --- Download Template Actions ---
    downloadTemplateRequest: (state) => {
      state.isDownloadingTemplate = true
    },
    downloadTemplateSuccess: (state) => {
      state.isDownloadingTemplate = false
    },
    downloadTemplateFailure: (state) => {
      state.isDownloadingTemplate = false
    },
  },
})

export const {
  fetchMaintenanceHistoryRequest,
  fetchMaintenanceHistorySuccess,
  fetchMaintenanceHistoryFailure,
  fetchMaintenancePerformersRequest,
  fetchMaintenancePerformersSuccess,
  fetchMaintenancePerformersFailure,
  fetchMaintenanceTargetsRequest,
  fetchMaintenanceTargetsSuccess,
  fetchMaintenanceTargetsFailure,
  createMaintenanceRequest,
  fetchMaintenanceDueRequest,
  fetchMaintenanceDueSuccess,
  fetchMaintenanceDueFailure,
  fetchMaintenanceDueCountRequest,
  fetchMaintenanceDueCountSuccess,
  fetchMaintenanceDueCountFailure,
  fetchAssetsRequest,
  fetchAssetsSuccess,
  fetchPoleCodesRequest,
  fetchPoleCodesSuccess,
  fetchPoleCodesFailure,
  refreshFeedersRequest,
  refreshFeedersSuccess,
  fetchAssetsFailure,
  createPoleRequest,
  createPolesBulkRequest,
  updatePoleRequest,
  deletePoleRequest,
  createCabinetRequest,
  createCabinetsBulkRequest,
  updateCabinetRequest,
  deleteCabinetRequest,
  createFeederRequest,
  createFeedersBulkRequest,
  updateFeederRequest,
  deleteFeederRequest,
  fetchSegmentDetailRequest,
  fetchSegmentDetailSuccess,
  fetchSegmentDetailFailure,
  clearSegmentDetail,
  fetchIotNodeDetailRequest,
  fetchIotNodeDetailSuccess,
  fetchIotNodeDetailFailure,
  clearIotNodeDetail,
  createSegmentRequest,
  updateSegmentRequest,
  deleteSegmentRequest,
  drawSegmentRequest,
  createFixtureRequest,
  createFixturesBulkRequest,
  updateFixtureRequest,
  retireFixtureRequest,
  createIotNodeRequest,
  updateIotNodeRequest,
  deleteIotNodeRequest,
  setIotNodeRelayRequest,
  issueIotNodeCredentialRequest,
  mutationSuccess,
  mutationFailure,
  importAssetRequest,
  importAssetSuccess,
  importAssetFailure,
  resetImportState,
  openImportModal,
  closeImportModal,
  exportWorkbookRequest,
  exportWorkbookSuccess,
  exportWorkbookFailure,
  downloadTemplateRequest,
  downloadTemplateSuccess,
  downloadTemplateFailure,
} = assetSlice.actions

export default assetSlice.reducer
