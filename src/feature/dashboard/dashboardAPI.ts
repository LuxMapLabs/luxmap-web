import { apiClient } from '../../config/apiClient'
import type { FixtureStatusStatistics } from '../../types/statistics/fixture-status'
import type { RepairTimelinessStatistics } from '../../types/statistics/repair-timeliness'
import type { WarrantyList, WarrantyItem } from '../../types/statistics/warranty'
import type { CitizenFeedbackStatistics } from '../../types/statistics/citizen-feedback'
import type { CitizenScreeningStatistics } from '../../types/statistics/citizen-screening'
import type { WorkOrderStatusStatistics } from '../../types/statistics/work-orders'
import type { FaultItem, FaultItemPagedResult } from '../../types/faults/faults'
import type { ReportEmailResult } from '../../types/statistics/report-email'

export type { WarrantyItem }

import type { SegmentListItem, SegmentListItemPagedResult } from '../../types/assets/segments'
import type { PoleListItem, PoleListItemPagedResult } from '../../types/assets/poles'
import type { WorkOrderItemPagedResult } from '../../types/workorders/orders'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'

// --- CÁC HÀM GỌI API BACKEND THỰC TẾ ---

/**
 * 0. Lấy danh sách tuyến đường thực tế của địa bàn
 * GET /api/v1/assets/segments
 */
export async function fetchSegmentsList(communeId?: string): Promise<SegmentListItem[]> {
  try {
    const params: Record<string, any> = { page_size: 100 }
    if (communeId) params.commune_id = communeId

    const res = await apiClient.get<SegmentListItemPagedResult>('/assets/segments', { params })
    return res.data?.items || []
  } catch (error) {
    console.warn('[DashboardAPI] Fetch segments failed:', error)
    return []
  }
}

/**
 * 1. Thống kê tình trạng bóng đèn (Normal / Dim / Out / Unknown)
 * GET /api/v1/statistics/fixture-status
 */
export async function fetchFixtureStatusStatistics(params: {
  commune_id?: string
  segment_id?: string
  group_by?: string
}): Promise<FixtureStatusStatistics> {
  try {
    // Làm sạch params rỗng
    const cleanParams: Record<string, any> = {}
    if (params.commune_id) cleanParams.commune_id = params.commune_id
    if (params.segment_id) cleanParams.segment_id = params.segment_id
    if (params.group_by) cleanParams.group_by = params.group_by

    const res = await apiClient.get<FixtureStatusStatistics>('/statistics/fixture-status', { params: cleanParams })
    if (res.data && res.data.rows) {
      return res.data
    }
    return { as_of: new Date().toISOString(), group_by: ['data_source', 'segment'], rows: [] }
  } catch (error) {
    console.warn('[DashboardAPI] Fetch fixture status failed:', error)
    return { as_of: new Date().toISOString(), group_by: ['data_source', 'segment'], rows: [] }
  }
}

/**
 * 2. Thống kê độ kịp thời sửa chữa đêm & phiếu quá hạn
 * GET /api/v1/statistics/repair-timeliness
 */
export async function fetchRepairTimelinessStatistics(params: {
  commune_id?: string
  segment_id?: string
  from?: string
  to?: string
  group_by?: string
}): Promise<RepairTimelinessStatistics> {
  try {
    const cleanParams: Record<string, any> = {}
    if (params.commune_id) cleanParams.commune_id = params.commune_id
    if (params.segment_id) cleanParams.segment_id = params.segment_id
    if (params.from) cleanParams.from = params.from
    if (params.to) cleanParams.to = params.to
    if (params.group_by) cleanParams.group_by = params.group_by

    const res = await apiClient.get<RepairTimelinessStatistics>('/statistics/repair-timeliness', { params: cleanParams })
    if (res.data && res.data.rows) {
      return res.data
    }
    return { from: '', to: '', as_of: new Date().toISOString(), group_by: [], rows: [] }
  } catch (error) {
    console.warn('[DashboardAPI] Fetch repair timeliness failed:', error)
    return { from: '', to: '', as_of: new Date().toISOString(), group_by: [], rows: [] }
  }
}

/**
 * 3. Thống kê và danh sách bóng đèn bảo hành (Lọc: Quá hạn hoặc Sắp hết hạn trong WARRANTY_EXPIRING_WITHIN_DAYS ngày)
 * GET /api/v1/statistics/warranty
 */
export async function fetchWarrantyStatistics(params: {
  commune_id?: string
  segment_id?: string
  status?: string
  within_days?: number
  page?: number
  page_size?: number
}): Promise<WarrantyList> {
  try {
    const cleanParams: Record<string, any> = {
      within_days: params.within_days || WARRANTY_EXPIRING_WITHIN_DAYS, // Ngưỡng dùng chung, khớp mặc định backend
      status: params.status || 'expired,expiring', // Chỉ lấy đã quá hạn hoặc sắp hết hạn
      page_size: params.page_size || 100,
    }
    if (params.commune_id) cleanParams.commune_id = params.commune_id
    if (params.segment_id) cleanParams.segment_id = params.segment_id
    if (params.page) cleanParams.page = params.page

    const res = await apiClient.get<WarrantyList>('/statistics/warranty', { params: cleanParams })
    // Người gọi tự chọn status thì nhận nguyên danh sách; bộ lọc ngưỡng ngày chỉ áp cho chế độ mặc định
    if (params.status) return res.data
    if (res.data && res.data.items) {
      // Đảm bảo lọc chuẩn: Chỉ giữ lại bóng đã hết hạn (days_remaining < 0) hoặc sắp hết hạn trong ngưỡng (0 <= days_remaining <= WARRANTY_EXPIRING_WITHIN_DAYS)
      const validFilteredItems = res.data.items.filter(
        (i) => i.days_remaining != null && i.days_remaining <= WARRANTY_EXPIRING_WITHIN_DAYS
      )
      return {
        ...res.data,
        total: validFilteredItems.length,
        items: validFilteredItems,
      }
    }
    return { today: new Date().toISOString().split('T')[0], expiring_within_days: WARRANTY_EXPIRING_WITHIN_DAYS, page: 1, page_size: 50, total: 0, items: [] }
  } catch (error) {
    console.warn('[DashboardAPI] Fetch warranty failed:', error)
    return { today: new Date().toISOString().split('T')[0], expiring_within_days: WARRANTY_EXPIRING_WITHIN_DAYS, page: 1, page_size: 50, total: 0, items: [] }
  }
}

/**
 * 4. Lấy danh sách bóng đèn đang gặp sự cố
 * GET /api/v1/faults
 */
export async function fetchFaultsList(params: {
  commune_id?: string
  segment_id?: string
  status?: string
  data_source?: string
  sort?: string
  page?: number
  page_size?: number
}): Promise<FaultItem[]> {
  try {
    const cleanParams: Record<string, unknown> = {
      page_size: params.page_size || 100,
      sort: params.sort || '-detected_at',
    }
    if (params.commune_id) cleanParams.commune_id = params.commune_id
    if (params.segment_id) cleanParams.segment_id = params.segment_id
    if (params.status) cleanParams.status = params.status
    if (params.data_source) cleanParams.data_source = params.data_source
    if (params.page) cleanParams.page = params.page

    const res = await apiClient.get<FaultItemPagedResult>('/faults', { params: cleanParams })
    return res.data?.items || []
  } catch (error) {
    console.warn('[DashboardAPI] Fetch faults failed:', error)
    return []
  }
}

/**
 * Lấy danh sách cột đèn để ánh xạ tuyến đường (segment_id) -> các mạch điện (feeder_id)
 * GET /api/v1/assets/poles
 */
export async function fetchDashboardPoles(): Promise<PoleListItem[]> {
  try {
    const res = await apiClient.get<PoleListItemPagedResult>('/assets/poles', {
      params: { page: 1, page_size: 200 },
    })
    return res.data?.items || []
  } catch (error) {
    console.warn('[DashboardAPI] Fetch poles failed:', error)
    return []
  }
}

/**
 * Lấy danh sách toàn bộ các cột chưa có tọa độ GPS (missing_location=true)
 * GET /api/v1/assets/poles?missing_location=true
 */
export async function fetchDashboardUnlocatedPoles(): Promise<PoleListItemPagedResult> {
  try {
    const res = await apiClient.get<PoleListItemPagedResult>('/assets/poles', {
      params: { page: 1, page_size: 200, missing_location: true },
    })
    return (
      res.data || {
        page: 1,
        page_size: 200,
        total: 0,
        items: [],
      }
    )
  } catch (error) {
    console.warn('[DashboardAPI] Fetch unlocated poles failed:', error)
    return {
      page: 1,
      page_size: 200,
      total: 0,
      items: [],
    }
  }
}

/** Một trang phiếu bảo dưỡng chưa nghiệm thu / huỷ, để biết tiến độ của phiếu đang giữ từng tủ / node */
export async function fetchOpenMaintenanceOrders(paging: { page?: number; page_size?: number }): Promise<WorkOrderItemPagedResult> {
  const res = await apiClient.get<WorkOrderItemPagedResult>('/work-orders', {
    params: { task_kind: 'maintenance', wo_status: 'open,assigned,in_progress,done', ...paging },
  })
  return res.data
}

/**
 * Lấy tập các pole_id đang nằm trong lệnh pole_gps_update chưa đóng (open, assigned, in_progress, done)
 * để loại trừ khỏi thẻ "Cần xử lý ngay" (Sự cố chưa có lịch công tác)
 */
export async function fetchBusyGpsPoleIds(): Promise<string[]> {
  try {
    const busy = new Set<string>()
    let page = 1
    while (page <= 10) {
      const res = await apiClient.get<WorkOrderItemPagedResult>('/work-orders', {
        params: { task_kind: 'pole_gps_update', page, page_size: 100 },
      })
      const items = res.data?.items || []
      for (const wo of items) {
        if (wo.wo_status !== 'verified' && wo.wo_status !== 'cancelled') {
          for (const pid of wo.pole_ids || []) {
            if (pid) busy.add(pid)
          }
        }
      }
      const pageSize = res.data?.page_size || 100
      const total = res.data?.total ?? 0
      if (items.length === 0 || page * pageSize >= total) break
      page += 1
    }
    return Array.from(busy)
  } catch (error) {
    console.warn('[DashboardAPI] Fetch busy GPS pole IDs failed:', error)
    return []
  }
}

/**
 * 5. Thống kê phản ánh người dân (Citizen Feedback)
 * GET /api/v1/statistics/citizen-feedback
 */
export async function fetchCitizenFeedbackStatistics(params: {
  commune_id?: string
  segment_id?: string
  data_source?: string
  from?: string
  to?: string
  group_by?: string
}): Promise<CitizenFeedbackStatistics> {
  try {
    const cleanParams: Record<string, any> = {}
    if (params.commune_id) cleanParams.commune_id = params.commune_id
    if (params.segment_id) cleanParams.segment_id = params.segment_id
    if (params.data_source) cleanParams.data_source = params.data_source
    if (params.from) cleanParams.from = params.from
    if (params.to) cleanParams.to = params.to
    if (params.group_by) cleanParams.group_by = params.group_by

    const res = await apiClient.get<CitizenFeedbackStatistics>('/statistics/citizen-feedback', { params: cleanParams })
    if (res.data && res.data.rows) {
      return res.data
    }
    return { as_of: new Date().toISOString(), group_by: [], rows: [] }
  } catch (error) {
    console.warn('[DashboardAPI] Fetch citizen feedback failed:', error)
    return { as_of: new Date().toISOString(), group_by: [], rows: [] }
  }
}

/**
 * 5b. CV ON/OFF sàng lọc báo cáo QR của người dân (drift ST-14)
 * GET /api/v1/statistics/citizen-screening — chỉ đọc gợi ý đã lưu, không chạy model.
 * Trả `null` khi lỗi để khối dashboard báo "không tải được" thay vì hiện toàn số 0.
 */
export async function fetchCitizenScreeningStatistics(params: {
  segment_id?: string
  from?: string
  to?: string
}): Promise<CitizenScreeningStatistics | null> {
  try {
    const cleanParams: Record<string, string> = {}
    if (params.segment_id) cleanParams.segment_id = params.segment_id
    if (params.from) cleanParams.from = params.from
    if (params.to) cleanParams.to = params.to

    const res = await apiClient.get<CitizenScreeningStatistics>('/statistics/citizen-screening', { params: cleanParams })
    return res.data?.sources ? res.data : null
  } catch (error) {
    console.warn('[DashboardAPI] Fetch citizen screening failed:', error)
    return null
  }
}

/**
 * 6. Thống kê phiếu công việc (Work Orders) theo phân loại và trạng thái
 * GET /api/v1/statistics/work-orders
 */
export async function fetchWorkOrderStatistics(params: {
  commune_id?: string
  segment_id?: string
  from?: string
  to?: string
  group_by?: string
}): Promise<WorkOrderStatusStatistics> {
  try {
    const cleanParams: Record<string, any> = {}
    if (params.commune_id) cleanParams.commune_id = params.commune_id
    if (params.segment_id) cleanParams.segment_id = params.segment_id
    if (params.from) cleanParams.from = params.from
    if (params.to) cleanParams.to = params.to
    if (params.group_by) cleanParams.group_by = params.group_by

    const res = await apiClient.get<WorkOrderStatusStatistics>('/statistics/work-orders', { params: cleanParams })
    if (res.data && res.data.rows) {
      return res.data
    }
    return { as_of: new Date().toISOString(), group_by: [], rows: [] }
  } catch (error) {
    console.warn('[DashboardAPI] Fetch work orders statistics failed:', error)
    return { as_of: new Date().toISOString(), group_by: [], rows: [] }
  }
}

/**
 * 6b. Gửi báo cáo PDF của dashboard qua email (DASHBOARD-REPORT-PDF)
 * POST /api/v1/statistics/report-email — người nhận do backend xác định theo `target`.
 */
export async function sendDashboardReportEmail(params: {
  file: Blob
  fileName: string
  target: 'superiors' | 'self'
  segmentId?: string | null
  note?: string
}): Promise<ReportEmailResult> {
  const form = new FormData()
  form.append('file', params.file, params.fileName)
  form.append('target', params.target)
  if (params.segmentId) form.append('segment_id', params.segmentId)
  if (params.note) form.append('note', params.note)

  // khai báo multipart để giữ nguyên FormData (trình duyệt tự thêm boundary)
  const res = await apiClient.post<ReportEmailResult>('/statistics/report-email', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return res.data
}

/**
 * 7. Tải file báo cáo CSV từ Backend (tận dụng format=csv)
 */
export async function downloadStatisticsCsv(
  endpoint: 'fixture-status' | 'repair-timeliness' | 'warranty' | 'citizen-feedback' | 'work-orders',
  params: Record<string, any>,
  fileName: string
): Promise<void> {
  try {
    const res = await apiClient.get(`/statistics/${endpoint}`, {
      params: { ...params, format: 'csv' },
      responseType: 'blob',
    })
    const url = window.URL.createObjectURL(new Blob([res.data]))
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', fileName)
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  } catch (error) {
    console.error('[DashboardAPI] Download CSV failed:', error)
    throw error
  }
}
