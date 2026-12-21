import axios from 'axios'
import apiClient from '../../config/apiClient'
import type { IotCommandRequest, IotCommandStatus } from '../../types/iot/nodes'
import type { IotPoleControl } from '../../types/iot/poles'
import type { WorkbookImportResult } from '../../types/assets/import'
import type {
  SegmentListItemPagedResult,
  SegmentDetail,
  CreateSegmentRequest,
  UpdateSegmentRequest,
} from '../../types/assets/segments'
import type {
  CabinetListItemPagedResult,
  CreateCabinetRequest,
  UpdateCabinetRequest,
  CabinetDetail,
} from '../../types/assets/cabinets'
import type {
  FeederListItemPagedResult,
  CreateFeederRequest,
  UpdateFeederRequest,
  FeederDetail,
} from '../../types/assets/feeders'
import type {
  PoleListItemPagedResult,
  CreatePoleRequest,
  UpdatePoleRequest,
  SetPoleLocationRequest,
  PoleLocationResponse,
  PoleDetail,
} from '../../types/assets/poles'
import type {
  CreateFixtureRequest,
  RetireFixtureRequest,
  UpdateFixtureRequest,
} from '../../types/assets/fixtures'
import type {
  IotNodeItemPagedResult,
  IotNodeItem,
  CreateIotNodeRequest,
  UpdateIotNodeRequest,
  SetRelayRequest,
  IotNodeCredential,
} from '../../types/assets/iot-nodes'
import type { MaintenanceDueItemPagedResult } from '../../types/assets/maintenance-due'
import type {
  AssetMaintenanceItem,
  AssetMaintenanceItemPagedResult,
  CreateAssetMaintenanceRequest,
} from '../../types/assets/maintenance'
import type { MaintenanceAssetKind } from '../../types/common/enums'

export interface AssetQueryParams {
  page?: number
  page_size?: number
  commune_id?: string[]
}

/** Tham số GET /assets/maintenance-due (status là CSV, bỏ trống thì backend lấy due,overdue) */
export interface MaintenanceDueQueryParams {
  status?: string
  asset_kind?: 'cabinet' | 'iot_node'
  cabinet_id?: string
  page?: number
  page_size?: number
}

export const assetAPI = {
  /**
   * Lấy danh sách Tuyến đường
   * GET /api/v1/assets/segments
   */
  getSegments: async (params?: AssetQueryParams): Promise<SegmentListItemPagedResult> => {
    const response = await apiClient.get<SegmentListItemPagedResult>('/assets/segments', { params })
    return response.data
  },

  /**
   * Lấy chi tiết một Tuyến đường (có đường nối geom_wkt)
   * GET /api/v1/assets/segments/{segmentId}
   */
  getSegmentDetail: async (segmentId: string): Promise<SegmentDetail> => {
    const response = await apiClient.get<SegmentDetail>(`/assets/segments/${encodeURIComponent(segmentId)}`)
    return response.data
  },

  /**
   * Lấy danh sách Tủ điện
   * GET /api/v1/assets/cabinets
   */
  getCabinets: async (params?: AssetQueryParams): Promise<CabinetListItemPagedResult> => {
    const response = await apiClient.get<CabinetListItemPagedResult>('/assets/cabinets', {
      params,
      // commune_id=A&commune_id=B (không phải commune_id[]=...), đúng cách backend đọc mảng
      paramsSerializer: { indexes: null },
    })
    return response.data
  },

  /**
   * Lấy chi tiết Tủ điện
   * GET /api/v1/assets/cabinets/{cabinetId}
   */
  getCabinetDetail: async (cabinetId: string): Promise<CabinetDetail> => {
    const response = await apiClient.get<CabinetDetail>(`/assets/cabinets/${encodeURIComponent(cabinetId)}`)
    return response.data
  },

  /**
   * Lấy danh sách Mạch điện (Feeders)
   * GET /api/v1/assets/feeders
   */
  getFeeders: async (params?: AssetQueryParams): Promise<FeederListItemPagedResult> => {
    const response = await apiClient.get<FeederListItemPagedResult>('/assets/feeders', { params })
    return response.data
  },

  /**
   * Lấy chi tiết Mạch điện
   * GET /api/v1/assets/feeders/{feederId}
   */
  getFeederDetail: async (feederId: string): Promise<FeederDetail> => {
    const response = await apiClient.get<FeederDetail>(`/assets/feeders/${encodeURIComponent(feederId)}`)
    return response.data
  },

  /**
   * Thêm mới Mạch điện
   * POST /api/v1/assets/feeders
   */
  createFeeder: async (data: CreateFeederRequest): Promise<void> => {
    await apiClient.post('/assets/feeders', data)
  },

  /**
   * Cập nhật Mạch điện
   * PUT /api/v1/assets/feeders/{feederId}
   */
  updateFeeder: async (feederId: string, data: UpdateFeederRequest): Promise<void> => {
    await apiClient.put(`/assets/feeders/${encodeURIComponent(feederId)}`, data)
  },

  /**
   * Xóa Mạch điện
   * DELETE /api/v1/assets/feeders/{feederId}
   */
  deleteFeeder: async (feederId: string): Promise<void> => {
    await apiClient.delete(`/assets/feeders/${encodeURIComponent(feederId)}`)
  },

  /**
   * Lấy danh sách Cột điện chiếu sáng
   * GET /api/v1/assets/poles
   */
  getPoles: async (params?: AssetQueryParams): Promise<PoleListItemPagedResult> => {
    const response = await apiClient.get<PoleListItemPagedResult>('/assets/poles', { params })
    return response.data
  },

  /**
   * Thêm mới Cột điện
   * POST /api/v1/assets/poles
   */
  createPole: async (data: CreatePoleRequest): Promise<void> => {
    await apiClient.post('/assets/poles', data)
  },

  /**
   * Cập nhật Cột điện
   * PUT /api/v1/assets/poles/{poleId}
   */
  updatePole: async (poleId: string, data: UpdatePoleRequest): Promise<void> => {
    await apiClient.put(`/assets/poles/${encodeURIComponent(poleId)}`, data)
  },

  /**
   * Dời cột tới vị trí mới (chỉ vị trí; backend đo hành lang tuyến của cột và ghi audit)
   * PUT /api/v1/assets/poles/{poleId}/location
   */
  setPoleLocation: async (poleId: string, data: SetPoleLocationRequest): Promise<PoleLocationResponse> => {
    const response = await apiClient.put<PoleLocationResponse>(
      `/assets/poles/${encodeURIComponent(poleId)}/location`,
      data
    )
    return response.data
  },

  /**
   * Xóa Cột điện
   * DELETE /api/v1/assets/poles/{poleId}
   */
  deletePole: async (poleId: string): Promise<void> => {
    await apiClient.delete(`/assets/poles/${encodeURIComponent(poleId)}`)
  },

  /**
   * Thêm mới Tủ điện
   * POST /api/v1/assets/cabinets
   */
  createCabinet: async (data: CreateCabinetRequest): Promise<string | null> => {
    const response = await apiClient.post('/assets/cabinets', data)
    const loc = (response.headers?.location || response.headers?.Location) as string | undefined
    if (loc) {
      const parts = loc.split('/')
      return parts[parts.length - 1] || null
    }
    return null
  },

  /**
   * Cập nhật Tủ điện
   * PUT /api/v1/assets/cabinets/{cabinetId}
   */
  updateCabinet: async (cabinetId: string, data: UpdateCabinetRequest): Promise<void> => {
    await apiClient.put(`/assets/cabinets/${encodeURIComponent(cabinetId)}`, data)
  },

  /**
   * Xóa Tủ điện
   * DELETE /api/v1/assets/cabinets/{cabinetId}
   */
  deleteCabinet: async (cabinetId: string): Promise<void> => {
    await apiClient.delete(`/assets/cabinets/${encodeURIComponent(cabinetId)}`)
  },

  /**
   * Thêm mới Tuyến đường
   * POST /api/v1/assets/segments
   */
  createSegment: async (data: CreateSegmentRequest): Promise<void> => {
    await apiClient.post('/assets/segments', data)
  },

  /**
   * Cập nhật Tuyến đường
   * PUT /api/v1/assets/segments/{segmentId}
   */
  updateSegment: async (segmentId: string, data: UpdateSegmentRequest): Promise<void> => {
    await apiClient.put(`/assets/segments/${encodeURIComponent(segmentId)}`, data)
  },

  /**
   * Xóa Tuyến đường
   * DELETE /api/v1/assets/segments/{segmentId}
   */
  deleteSegment: async (segmentId: string): Promise<void> => {
    await apiClient.delete(`/assets/segments/${encodeURIComponent(segmentId)}`)
  },

  /**
   * Gắn bóng đèn mới lên cột
   * POST /api/v1/assets/fixtures
   */
  createFixture: async (data: CreateFixtureRequest): Promise<void> => {
    await apiClient.post('/assets/fixtures', data)
  },

  /**
   * Tháo gỡ bóng đèn (Retire fixture)
   * PUT /api/v1/assets/fixtures/{fixtureId}/removal
   */
  updateFixture: async (fixtureId: string, data: UpdateFixtureRequest): Promise<void> => {
    // PUT /api/v1/assets/fixtures/{fixtureId} — thay toàn bộ thông số, 204
    await apiClient.put(`/assets/fixtures/${encodeURIComponent(fixtureId)}`, data)
  },

  retireFixture: async (fixtureId: string, data: RetireFixtureRequest): Promise<void> => {
    await apiClient.put(`/assets/fixtures/${encodeURIComponent(fixtureId)}/removal`, data)
  },

  /**
   * Nạp toàn bộ tài sản qua file Excel (.xlsx)
   * POST /api/v1/assets/import/workbook
   */
  importWorkbook: async (file: File): Promise<WorkbookImportResult> => {
    const formData = new FormData()
    formData.append('file', file)
    // Chỉ dùng một nguồn dữ liệu, Backend bắt buộc trường này
    formData.append('data_source', 'field')
    const response = await apiClient.post<WorkbookImportResult>('/assets/import/workbook', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return response.data
  },

  /**
   * Tải toàn bộ tài sản ra file Excel (.xlsx) từ Backend dưới dạng ArrayBuffer
   * GET /api/v1/assets/export/workbook
   */
  exportWorkbook: async (): Promise<ArrayBuffer> => {
    const res = await apiClient.get<ArrayBuffer>('/assets/export/workbook', {
      responseType: 'arraybuffer',
    })
    return res.data
  },

  /**
   * Tải tệp mẫu Excel (.xlsx) tĩnh của FE dưới dạng ArrayBuffer
   * GET /templates/assets-workbook.xlsx
   */
  getTemplateWorkbook: async (): Promise<ArrayBuffer> => {
    const res = await axios.get<ArrayBuffer>('/templates/assets-workbook.xlsx', {
      responseType: 'arraybuffer',
    })
    return res.data
  },

  /**
   * Lấy danh sách Thiết bị IoT
   * GET /api/v1/assets/iot-nodes
   */
  getIotNodes: async (params?: AssetQueryParams): Promise<IotNodeItemPagedResult> => {
    const response = await apiClient.get<IotNodeItemPagedResult>('/assets/iot-nodes', { params })
    return response.data
  },

  /**
   * Danh sách tủ điện + IoT node theo hạn bảo dưỡng (chỉ Quản lý)
   * GET /api/v1/assets/maintenance-due
   */
  getMaintenanceDue: async (params: MaintenanceDueQueryParams): Promise<MaintenanceDueItemPagedResult> => {
    const response = await apiClient.get<MaintenanceDueItemPagedResult>('/assets/maintenance-due', { params })
    return response.data
  },

  /**
   * Lịch sử bảo dưỡng của một tài sản, mới nhất trước
   * GET /api/v1/assets/maintenance
   */
  getMaintenanceHistory: async (params: {
    asset_kind: MaintenanceAssetKind
    asset_id: string
    page: number
    page_size: number
  }): Promise<AssetMaintenanceItemPagedResult> => {
    const response = await apiClient.get<AssetMaintenanceItemPagedResult>('/assets/maintenance', { params })
    return response.data
  },

  /**
   * Ghi nhận một lần bảo dưỡng đã làm (chỉ Quản lý); BE không có API sửa / xoá
   * POST /api/v1/assets/maintenance
   */
  createMaintenance: async (data: CreateAssetMaintenanceRequest): Promise<AssetMaintenanceItem> => {
    const response = await apiClient.post<AssetMaintenanceItem>('/assets/maintenance', data)
    return response.data
  },

  /**
   * Chi tiết một cột kèm bộ đèn đang lắp (popup chi tiết bóng ở Dashboard)
   * GET /api/v1/assets/poles/{poleId}
   */
  getPoleAssetDetail: async (poleId: string): Promise<PoleDetail> => {
    const response = await apiClient.get<PoleDetail>(`/assets/poles/${encodeURIComponent(poleId)}`)
    return response.data
  },

  /**
   * Lấy chi tiết Thiết bị IoT
   * GET /api/v1/assets/iot-nodes/{nodeId}
   */
  getIotNodeDetail: async (nodeId: string): Promise<IotNodeItem> => {
    const response = await apiClient.get<IotNodeItem>(`/assets/iot-nodes/${encodeURIComponent(nodeId)}`)
    return response.data
  },

  /**
   * Đăng ký Thiết bị IoT mới
   * POST /api/v1/assets/iot-nodes
   */
  createIotNode: async (data: CreateIotNodeRequest): Promise<string | null> => {
    const response = await apiClient.post('/assets/iot-nodes', data)
    const loc = (response.headers?.location || response.headers?.Location) as string | undefined
    if (loc) {
      const parts = loc.split('/')
      return parts[parts.length - 1] || null
    }
    return null
  },

  /**
   * Cập nhật Thiết bị IoT
   * PUT /api/v1/assets/iot-nodes/{nodeId}
   */
  updateIotNode: async (nodeId: string, data: UpdateIotNodeRequest): Promise<void> => {
    await apiClient.put(`/assets/iot-nodes/${encodeURIComponent(nodeId)}`, data)
  },

  /**
   * Xóa Thiết bị IoT
   * DELETE /api/v1/assets/iot-nodes/{nodeId}
   */
  deleteIotNode: async (nodeId: string): Promise<void> => {
    await apiClient.delete(`/assets/iot-nodes/${encodeURIComponent(nodeId)}`)
  },

  /**
   * Đấu nối hoặc hủy nối Rơ-le của Thiết bị IoT
   * PUT /api/v1/assets/iot-nodes/{nodeId}/relays/{relayNo}
   */
  setIotNodeRelay: async (nodeId: string, relayNo: number, data: SetRelayRequest): Promise<void> => {
    await apiClient.put(`/assets/iot-nodes/${encodeURIComponent(nodeId)}/relays/${relayNo}`, data)
  },

  sendIotNodeCommand: async (nodeId: string, data: IotCommandRequest, signal?: AbortSignal): Promise<IotCommandStatus> => {
    const response = await apiClient.post<IotCommandStatus>(`/iot/nodes/${encodeURIComponent(nodeId)}/command`, data, { signal })
    return response.data
  },

  getIotNodeCommand: async (nodeId: string, signal?: AbortSignal): Promise<IotCommandStatus> => {
    const response = await apiClient.get<IotCommandStatus>(`/iot/nodes/${encodeURIComponent(nodeId)}/command`, { signal })
    return response.data
  },

  getIotPoleControl: async (poleId: string): Promise<IotPoleControl> => {
    const response = await apiClient.get<IotPoleControl>(`/iot/poles/${encodeURIComponent(poleId)}/control`)
    return response.data
  },

  /**
   * Cấp phát Secret xác thực mới cho Thiết bị IoT
   * POST /api/v1/assets/iot-nodes/{nodeId}/credential
   */
  issueIotNodeCredential: async (nodeId: string): Promise<IotNodeCredential> => {
    const response = await apiClient.post<IotNodeCredential>(`/assets/iot-nodes/${encodeURIComponent(nodeId)}/credential`)
    return response.data
  },
}

export default assetAPI
