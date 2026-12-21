import apiClient from '../../config/apiClient'
import type {
  CompleteIotInspectionReportRequest,
  IotInspectionReportItem,
  IotInspectionReportItemPagedResult,
} from '../../types/iot/inspection-reports'

/** Backend trả tối đa từng này báo cáo mỗi trang */
const PAGE_SIZE = 200

/** Báo cáo kiểm tra lỗi điện IoT (docs/IOT-ELECTRICAL-INSPECTION-WEB-MOBILE.md của backend) */
export const inspectionReportAPI = {
  /** GET /api/v1/iot/inspection-reports: báo cáo "IoT đo sai", mới nhất trước */
  async getMeasurementReports(page = 1): Promise<IotInspectionReportItemPagedResult> {
    const response = await apiClient.get<IotInspectionReportItemPagedResult>('/iot/inspection-reports', {
      params: { diagnosis: 'iot_measurement_fault', page, page_size: PAGE_SIZE },
    })
    return response.data
  },

  /** GET /api/v1/iot/inspection-reports/{id} */
  async getReport(id: string): Promise<IotInspectionReportItem> {
    const response = await apiClient.get<IotInspectionReportItem>(`/iot/inspection-reports/${encodeURIComponent(id)}`)
    return response.data
  },

  /** POST /api/v1/iot/inspection-reports/{id}/report-to-admin: chỉ Quản lý, sau khi phiếu kiểm tra đã được duyệt */
  async reportToAdmin(id: string): Promise<IotInspectionReportItem> {
    const response = await apiClient.post<IotInspectionReportItem>(
      `/iot/inspection-reports/${encodeURIComponent(id)}/report-to-admin`,
      {}
    )
    return response.data
  },

  /** POST /api/v1/iot/inspection-reports/{id}/complete: chỉ Admin, ghi chú bắt buộc */
  async completeReport(id: string, body: CompleteIotInspectionReportRequest): Promise<IotInspectionReportItem> {
    const response = await apiClient.post<IotInspectionReportItem>(
      `/iot/inspection-reports/${encodeURIComponent(id)}/complete`,
      body
    )
    return response.data
  },
}
