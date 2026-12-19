import type { RepairTimelinessStatistics } from '../../types/statistics/repair-timeliness'

export interface RepairSlaSummary {
  completed: number
  onTime: number
  late: number
  noDueDate: number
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
    }),
    { completed: 0, onTime: 0, late: 0, noDueDate: 0 }
  )
  const judged = sum.onTime + sum.late
  return { ...sum, onTimeRate: judged > 0 ? sum.onTime / judged : null }
}
