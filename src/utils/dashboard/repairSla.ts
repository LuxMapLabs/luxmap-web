import type { RepairTimelinessStatistics } from '../../types/statistics/repair-timeliness'
import type { WorkOrderItem } from '../../types/workorders/orders'
import { daysUntilYmd } from './maintenanceList'

export interface RepairSlaSummary {
  completed: number
  onTime: number
  late: number
  noDueDate: number
  openOverdue: number
  /** onTime / (onTime + late), 0..1; null khi chưa có phiếu nào gắn hạn hoàn thành */
  onTimeRate: number | null
}

/**
 * Cộng mọi dòng (không group_by thì backend trả một dòng, nhiều xã thì nhiều dòng) rồi tính lại tỷ lệ
 * theo đúng công thức của backend: phiếu không gắn hạn không tính vào tỷ lệ
 */
export function summarizeRepairSla(stats: RepairTimelinessStatistics): RepairSlaSummary {
  const sum = stats.rows.reduce(
    (acc, r) => ({
      completed: acc.completed + r.completed,
      onTime: acc.onTime + r.on_time,
      late: acc.late + r.late,
      noDueDate: acc.noDueDate + r.no_due_date,
      openOverdue: acc.openOverdue + r.open_overdue,
    }),
    { completed: 0, onTime: 0, late: 0, noDueDate: 0, openOverdue: 0 }
  )
  const judged = sum.onTime + sum.late
  return { ...sum, onTimeRate: judged > 0 ? sum.onTime / judged : null }
}

export interface OverdueRepair {
  order: WorkOrderItem
  lateDays: number
}

/**
 * Phiếu sửa chữa quá hạn, trễ lâu nhất trước; cùng cách tính với `open_overdue` của backend
 * (`due_date` trước đêm nay, đúng tuyến của phiếu) để số phiếu khớp với thẻ KPI
 */
export function listOverdueRepairs(
  openRepairs: WorkOrderItem[],
  tonightYmd: string,
  segmentId: string | null
): OverdueRepair[] {
  return openRepairs
    .filter((order) => order.work_order_id && (!segmentId || order.segment_id === segmentId))
    .map((order) => ({ order, lateDays: -(daysUntilYmd(order.due_date, tonightYmd) ?? 0) }))
    .filter((row) => row.lateDays > 0)
    .sort((a, b) => b.lateDays - a.lateDays)
}
