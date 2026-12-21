import type { WorkOrderItem } from '../../types/workorders/orders'
import { getLocalTodayYmd, getPhaseOverdueInfo } from '../work-schedule/scheduleRules'

export interface OverdueOrder {
  order: WorkOrderItem
  lateDays: number
}

export const TASK_KIND_LABELS_VN: Record<string, string> = {
  survey: 'Khảo sát',
  inspection: 'Kiểm tra',
  repair: 'Sửa chữa',
  maintenance: 'Bảo dưỡng',
  pole_gps_update: 'Cập nhật vị trí cột',
}

/**
 * Phiếu quá hạn mọi loại, trễ lâu nhất trước; cùng luật với Lịch làm việc: hạn là `due_date`, trống thì lấy ngày
 * trên lịch, và phiếu đang chờ duyệt hủy không tính
 */
export function listOverdueOrders(
  openOrders: WorkOrderItem[],
  segmentId: string | null,
  todayYmd: string = getLocalTodayYmd()
): OverdueOrder[] {
  return openOrders
    .filter(
      (order) =>
        order.work_order_id &&
        (!segmentId || order.segment_id === segmentId) &&
        order.cancellation_request_status !== 'pending'
    )
    .map((order) => {
      const phase = {
        date: order.scheduled_date || order.created_at || undefined,
        dueDate: order.due_date || undefined,
        rawStatus: order.wo_status,
      }
      return { order, lateDays: getPhaseOverdueInfo(phase, false, undefined, todayYmd).overdueDays }
    })
    .filter((row) => row.lateDays > 0)
    .sort((a, b) => b.lateDays - a.lateDays)
}

/** Số phiếu quá hạn theo loại, nhiều nhất trước */
export function countOverdueByKind(rows: OverdueOrder[]): { label: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const { order } of rows) {
    const label = TASK_KIND_LABELS_VN[order.task_kind ?? ''] ?? 'Khác'
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)
}
