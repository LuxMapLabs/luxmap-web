import apiClient from '../../config/apiClient'
import type {
  FaultItemPagedResult,
  FaultItem,
  PatchFaultRequest,
  FaultAdminReportRequest,
  FaultAdminReportResult,
  FaultAdminReportState,
} from '../../types/faults/faults'
import { ALL_FAULT_DATA_SOURCES } from '../../constants/enums'

export interface GetFaultsFilter {
  segment_id?: string
  /** CSV nguồn dữ liệu; mặc định đủ 4 nguồn để không ẩn sự cố thiết bị IoT testbed (calibration_rig) */
  data_source?: string
  pole_id?: string
  status?: string
  severity?: string
  fault_type?: string
  commune_id?: string[]
  page?: number
  page_size?: number
  /** Khoá sắp xếp của backend, thêm `-` để giảm dần (vd. `-detected_at`: mới nhất trước) */
  sort?: string
}

export const faultAPI = {
  /**
   * Lấy danh sách sự cố từ Backend API
   * GET /api/v1/faults
   */
  async getFaults(filter?: GetFaultsFilter): Promise<FaultItemPagedResult> {
    const params: Record<string, any> = {}
    if (filter?.segment_id) params.segment_id = filter.segment_id
    if (filter?.pole_id) params.pole_id = filter.pole_id
    if (filter?.status) params.status = filter.status
    if (filter?.severity) params.severity = filter.severity
    if (filter?.fault_type) params.fault_type = filter.fault_type
    if (filter?.commune_id?.length) params.commune_id = filter.commune_id
    params.data_source = filter?.data_source || ALL_FAULT_DATA_SOURCES
    if (filter?.page) params.page = filter.page
    if (filter?.page_size) params.page_size = filter.page_size
    if (filter?.sort) params.sort = filter.sort

    const response = await apiClient.get<FaultItemPagedResult>('/faults', { params })
    return response.data
  },

  /**
   * Lấy chi tiết một sự cố
   * GET /api/v1/faults/{id}
   */
  async getFaultDetail(id: string): Promise<FaultItem> {
    const response = await apiClient.get<FaultItem>(`/faults/${encodeURIComponent(id)}`)
    return response.data
  },

  /**
   * Quản lý duyệt / từ chối / chỉnh sự cố (WSR-6, WSR-7: từ chối sự cố confirmed bắt buộc note)
   * PATCH /api/v1/faults/{id}
   */
  async patchFault(id: string, body: PatchFaultRequest): Promise<FaultItem> {
    const response = await apiClient.patch<FaultItem>(`/faults/${encodeURIComponent(id)}`, body)
    return response.data
  },

  /**
   * Quản lý báo lỗi phần cứng IoT cho Admin (BE tự tạo thông báo + gửi email)
   * POST /api/v1/faults/{id}/report-to-admin
   */
  async reportToAdmin(id: string, body: FaultAdminReportRequest): Promise<FaultAdminReportResult> {
    const response = await apiClient.post<FaultAdminReportResult>(
      `/faults/${encodeURIComponent(id)}/report-to-admin`,
      body
    )
    return response.data
  },

  /**
   * Admin hoàn thành sự cố IoT đã được báo (BE chuyển sự cố sang resolved và báo lại Quản lý)
   * POST /api/v1/faults/{id}/complete-admin-report
   */
  async completeAdminReport(id: string, body: FaultAdminReportRequest): Promise<FaultAdminReportState> {
    const response = await apiClient.post<FaultAdminReportState>(
      `/faults/${encodeURIComponent(id)}/complete-admin-report`,
      body
    )
    return response.data
  },
}

export default faultAPI
