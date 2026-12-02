import axios from 'axios'
import apiClient from '../../config/apiClient'
import type {
  IotGatewayCredential,
  IotServerStatus,
  RegisterServerRequest,
  RegisteredServer,
  ServerLocationRequest,
} from '../../types/iot/servers'
import type {
  IotCommandRequest,
  IotCommandStatus,
  IotDiagnosticResult,
  IotElectricalResult,
  IotNodeImportResult,
  IotNodeSourceDetails,
  IotNodeStatusPagedResult,
  RegisterNodeRequest,
  RegisteredNode,
  UpdateNodeRequest,
} from '../../types/iot/nodes'
import type {
  IotCommandHistoryItemPagedResult,
  IotDiagnosticHistoryItemPagedResult,
  IotFeederElectricalResult,
  IotFeederHistoryResult,
} from '../../types/iot/feeders'
import type { IotDiagnosticSummaryItemPagedResult } from '../../types/iot/diagnostics'

/**
 * IoT bridge (docs/LUXMAP-IOT-FE.md của backend): gateway ESP32 + node LoRa. Lệnh Bật / Tắt / AUTO và nhật ký lệnh
 * đều qua `/iot/nodes/{nodeId}/command...`; web không còn gọi kênh cũ `/lighting/...`.
 */
export const iotAPI = {
  /** GET /api/v1/iot/servers — gateway trong phạm vi xã, kèm `status` và `location` (có thể null). */
  getServers: async (): Promise<IotServerStatus[]> => {
    const response = await apiClient.get<IotServerStatus[]>('/iot/servers')
    return response.data
  },

  /** GET /api/v1/iot/nodes — node theo xã, phân trang (tối đa 200 mỗi trang). */
  getNodes: async (params?: { page?: number; page_size?: number }): Promise<IotNodeStatusPagedResult> => {
    const response = await apiClient.get<IotNodeStatusPagedResult>('/iot/nodes', { params })
    return response.data
  },

  /** GET /api/v1/iot/nodes/{nodeId} — thông tin nguồn đo (chỉ số danh định) của node; 404 khi chưa gán nguồn. */
  getNodeSource: async (nodeId: string): Promise<IotNodeSourceDetails> => {
    const response = await apiClient.get<IotNodeSourceDetails>(
      `/iot/nodes/${encodeURIComponent(nodeId)}`
    )
    return response.data
  },

  /** GET /api/v1/iot/nodes/{nodeId}/command — trạng thái lệnh điều khiển hiện tại của node. */
  getCommand: async (nodeId: string): Promise<IotCommandStatus> => {
    const response = await apiClient.get<IotCommandStatus>(`/iot/nodes/${encodeURIComponent(nodeId)}/command`)
    return response.data
  },

  /** POST /api/v1/iot/nodes/{nodeId}/command — 202: bridge đã nhận lệnh, node CHƯA xác nhận. */
  sendCommand: async (nodeId: string, body: IotCommandRequest): Promise<IotCommandStatus> => {
    const response = await apiClient.post<IotCommandStatus>(`/iot/nodes/${encodeURIComponent(nodeId)}/command`, body)
    return response.data
  },

  /**
   * GET /api/v1/iot/feeders/{feederId}/command/history — lệnh đã ghi audit của mạch, mới nhất trước, kèm `status`
   * success | pending | expired. Gộp mọi node từng gắn mạch (kể cả node đã xoá); `node_id` từng mục là node thực hiện.
   */
  getCommandHistory: async (
    feederId: string,
    params: { page?: number; page_size?: number } = {}
  ): Promise<IotCommandHistoryItemPagedResult> => {
    const response = await apiClient.get<IotCommandHistoryItemPagedResult>(
      `/iot/feeders/${encodeURIComponent(feederId)}/command/history`,
      { params }
    )
    return response.data
  },

  // ---- Admin (ManageSettings): đăng ký server, tuyến gateway, secret MQTT ----

  /** POST /api/v1/iot/servers — backend tự dùng địa chỉ Bridge cấu hình sẵn, không gửi base_url. */
  registerServer: async (body: RegisterServerRequest): Promise<RegisteredServer> => {
    const response = await apiClient.post<RegisteredServer>('/iot/servers', body)
    return response.data
  },

  /** PUT /api/v1/iot/servers/{serverId}/location — 204. */
  updateServerLocation: async (serverId: string, body: ServerLocationRequest): Promise<void> => {
    await apiClient.put(`/iot/servers/${encodeURIComponent(serverId)}/location`, body)
  },

  /** POST /api/v1/iot/servers/{serverId}/credential — cấp key MQTT cho server (200); đã có key → 409. */
  issueServerCredential: async (serverId: string): Promise<IotGatewayCredential> => {
    const response = await apiClient.post<IotGatewayCredential>(
      `/iot/servers/${encodeURIComponent(serverId)}/credential`
    )
    return response.data
  },

  /** GET /api/v1/iot/servers/{serverId}/credential — xem lại key MQTT của server (200); chưa cấp/đã thu hồi → 404; chỉ có hash → 409 IOT_CREDENTIAL_NOT_RETRIEVABLE. */
  getServerCredential: async (serverId: string): Promise<IotGatewayCredential> => {
    const response = await apiClient.get<IotGatewayCredential>(
      `/iot/servers/${encodeURIComponent(serverId)}/credential`
    )
    return response.data
  },

  /** DELETE /api/v1/iot/servers/{serverId}/credential — 204 (idempotent): thu hồi key MQTT của server và ngắt kết nối. */
  revokeServerCredential: async (serverId: string): Promise<void> => {
    await apiClient.delete(`/iot/servers/${encodeURIComponent(serverId)}/credential`)
  },

  // ---- Dữ liệu điện và chẩn đoán (mục 5) ----

  /** GET /api/v1/iot/feeders/{feederId}/electrical — trạng thái điện và mẫu đo gần nhất của mạch. */
  getFeederElectrical: async (feederId: string): Promise<IotFeederElectricalResult> => {
    const response = await apiClient.get<IotFeederElectricalResult>(
      `/iot/feeders/${encodeURIComponent(feederId)}/electrical`
    )
    return response.data
  },

  /** GET /api/v1/iot/feeders/{feederId}/electrical/history — từng mẫu điện (không trung bình), mới nhất trước; `sort_by` chọn xếp và lọc theo giờ đo hoặc giờ nhận. */
  getFeederElectricalHistory: async (
    feederId: string,
    params: {
      page?: number
      page_size?: number
      sort_by?: 'measured_at' | 'received_at'
      from?: string
      to?: string
    } = {}
  ): Promise<IotFeederHistoryResult> => {
    const response = await apiClient.get<IotFeederHistoryResult>(
      `/iot/feeders/${encodeURIComponent(feederId)}/electrical/history`,
      { params }
    )
    return response.data
  },

  /** GET /api/v1/iot/feeders/{feederId}/diagnostics/history — các đợt lỗi của mạch, mới nhất trước; lọc [from, to) theo UTC. */
  getFeederDiagnosticHistory: async (
    feederId: string,
    params: { page?: number; page_size?: number; from?: string; to?: string } = {}
  ): Promise<IotDiagnosticHistoryItemPagedResult> => {
    const response = await apiClient.get<IotDiagnosticHistoryItemPagedResult>(
      `/iot/feeders/${encodeURIComponent(feederId)}/diagnostics/history`,
      { params }
    )
    return response.data
  },

  /** GET /api/v1/iot/nodes/{nodeId}/electrical — mẫu mới nhất; `status` + `received_at` phân biệt mẫu mới / cũ. */
  getElectrical: async (nodeId: string): Promise<IotElectricalResult> => {
    const response = await apiClient.get<IotElectricalResult>(`/iot/nodes/${encodeURIComponent(nodeId)}/electrical`)
    return response.data
  },

  /** GET /api/v1/iot/nodes/{nodeId}/diagnostics — `anomalies[]` và ước lượng số bóng thiếu. */
  getDiagnostics: async (nodeId: string): Promise<IotDiagnosticResult> => {
    const response = await apiClient.get<IotDiagnosticResult>(`/iot/nodes/${encodeURIComponent(nodeId)}/diagnostics`)
    return response.data
  },

  /** GET /api/v1/iot/diagnostics/summary — tổng hợp chẩn đoán các node từ job nền, phân trang. */
  getDiagnosticsSummary: async (params: { page?: number; page_size?: number } = {}): Promise<IotDiagnosticSummaryItemPagedResult> => {
    const response = await apiClient.get<IotDiagnosticSummaryItemPagedResult>('/iot/diagnostics/summary', {
      params: { page: 1, page_size: 200, ...params },
    })
    return response.data
  },

  // ---- Admin (ManageSettings): đăng ký node ----

  /**
   * POST /api/v1/iot/nodes — tạo node ở tủ, gán mạch vào rơ-le #1, lưu nguồn đo và tuyến MQTT trong một lần.
   * 201 khi tạo mới, 200 khi gửi lại đúng hồ sơ; hồ sơ khác cho cùng mạch / thiết bị → 409.
   */
  registerNode: async (body: RegisterNodeRequest): Promise<RegisteredNode> => {
    const response = await apiClient.post<RegisteredNode>('/iot/nodes', body)
    return response.data
  },

  /**
   * PUT /api/v1/iot/nodes/{nodeId} — cập nhật server, thiết bị, mạch và chỉ số danh định của node.
   * 204 khi thành công; lỗi 400 / 403 / 404 / 409 / 503.
   */
  updateNode: async (nodeId: string, body: UpdateNodeRequest): Promise<void> => {
    await apiClient.put(`/iot/nodes/${encodeURIComponent(nodeId)}`, body)
  },

  /**
   * DELETE /api/v1/iot/nodes/{nodeId}/feeder — gỡ node khỏi mạch hiện tại (không body).
   * 204 khi thành công (gọi lại vẫn 204); lỗi 403 / 404 / 409 / 503.
   */
  detachNodeFeeder: async (nodeId: string): Promise<void> => {
    await apiClient.delete(`/iot/nodes/${encodeURIComponent(nodeId)}/feeder`)
  },

  /**
   * DELETE /api/v1/iot/nodes/{nodeId} — xoá hẳn hồ sơ node, gỡ tủ/mạch và thu hồi quyền MQTT; giữ lịch sử.
   * 204 khi thành công; mã không còn tồn tại → 404. Mã node đã xoá không được tái sử dụng.
   */
  deleteNode: async (nodeId: string): Promise<void> => {
    await apiClient.delete(`/iot/nodes/${encodeURIComponent(nodeId)}`)
  },

  /**
   * DELETE /api/v1/iot/servers/{serverId} — thu hồi key gateway rồi xoá server; giữ lịch sử trên Bridge.
   * 204 khi thành công; còn node dùng server → 409 ASSET_IN_USE; Bridge không xác nhận → 503.
   */
  deleteServer: async (serverId: string): Promise<void> => {
    await apiClient.delete(`/iot/servers/${encodeURIComponent(serverId)}`)
  },

  /**
   * POST /api/v1/iot/nodes/import — nhập danh sách node IoT từ tệp Excel (.xlsx).
   * Trả 200 kèm kết quả từng dòng kể cả khi có dòng lỗi.
   */
  importNodes: async (file: File): Promise<IotNodeImportResult> => {
    const formData = new FormData()
    formData.append('file', file)
    const response = await apiClient.post<IotNodeImportResult>('/iot/nodes/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return response.data
  },

  /**
   * GET /api/v1/iot/nodes/export — xuất node hiện có trong phạm vi xã của người gọi ra Excel (Nodes, Details, Guide).
   * communeIds rỗng: lấy hết phạm vi; có thì gửi lặp commune_id=A&commune_id=B. Quá 5000 node trả 413.
   */
  exportNodes: async (communeIds: string[]): Promise<ArrayBuffer> => {
    const res = await apiClient.get<ArrayBuffer>('/iot/nodes/export', {
      params: communeIds.length > 0 ? { commune_id: communeIds } : undefined,
      paramsSerializer: { indexes: null },
      responseType: 'arraybuffer',
    })
    return res.data
  },

  /**
   * GET /templates/iot-template.xlsx — tải tệp mẫu Excel tĩnh của FE dưới dạng ArrayBuffer.
   */
  getNodeImportTemplate: async (): Promise<ArrayBuffer> => {
    const res = await axios.get<ArrayBuffer>('/templates/iot-template.xlsx', {
      responseType: 'arraybuffer',
    })
    return res.data
  },
}

export default iotAPI
