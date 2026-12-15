import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'
import type { WorkOrderStatus } from '../../types/common/enums'
import { normalizeSearchText } from './warrantyList'

/** "Sắp tới" trên Dashboard: tủ / node đến hạn bảo dưỡng trong số ngày này (tính cả hôm nay) */
export const MAINTENANCE_SOON_DAYS = 90

export type MaintenanceListTab = 'all' | 'overdue' | 'soon'

/** Các mức lọc của tab "Sắp tới" trên Dashboard; mức lớn nhất bằng MAINTENANCE_SOON_DAYS */
export const MAINTENANCE_SOON_OPTIONS = [30, 60, MAINTENANCE_SOON_DAYS] as const

const DAY_MS = 86_400_000

/** YYYY-MM-DD → mốc UTC, để cộng trừ ngày không lệch múi giờ */
const ymdToUtc = (ymd: string): number => {
  const [y, m, d] = ymd.substring(0, 10).split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export const addDaysYmd = (ymd: string, days: number): string =>
  new Date(ymdToUtc(ymd) + days * DAY_MS).toISOString().substring(0, 10)

/** Số ngày từ hôm nay tới ngày hạn YYYY-MM-DD; số âm là đã quá hạn, null khi chưa có hạn */
export function daysUntilYmd(dueYmd: string | null | undefined, todayYmd: string): number | null {
  if (!dueYmd) return null
  return Math.round((ymdToUtc(dueYmd) - ymdToUtc(todayYmd)) / DAY_MS)
}

/** Số ngày tới hạn bảo dưỡng; số âm là đã quá hạn, null khi chưa có hạn */
export function daysUntilDue(item: MaintenanceDueItem, todayYmd: string): number | null {
  return daysUntilYmd(item.next_maintenance_due, todayYmd)
}

export function maintenanceDueLabel(days: number | null): string {
  if (days === null) return '-'
  if (days < 0) return `Quá hạn ${-days} ngày`
  return days === 0 ? 'Đến hạn hôm nay' : `Còn ${days} ngày`
}

/**
 * Thiết bị hiện trên Dashboard: quá hạn, đến hạn trong MAINTENANCE_SOON_DAYS ngày, hoặc đang có phiếu.
 * Hạn mới tính ngay khi kỹ sư báo xong, nên phải giữ thiết bị đang có phiếu thì Quản lý mới thấy "Chờ duyệt nghiệm thu".
 */
export function isShownOnDashboard(item: MaintenanceDueItem, todayYmd: string): boolean {
  if (item.active_maintenance_work_order_id) return true
  const days = daysUntilDue(item, todayYmd)
  return days !== null && days <= MAINTENANCE_SOON_DAYS
}

/** Nhãn tiến độ của phiếu đang giữ thiết bị, cùng màu với bảng sự cố; chưa đọc được trạng thái thì ghi chung */
export function maintenanceProgress(status?: WorkOrderStatus): { label: string; className: string; dotClass: string } {
  switch (status) {
    case 'open':
    case 'assigned':
      return {
        label: status === 'open' ? 'Chờ giao kỹ sư' : 'Đã phân lịch',
        className: 'bg-purple-50 text-purple-700 border-purple-200/70',
        dotClass: 'bg-purple-500',
      }
    case 'in_progress':
    case 'done':
      return {
        label: status === 'done' ? 'Chờ duyệt nghiệm thu' : 'Đang bảo dưỡng',
        className: 'bg-amber-50 text-amber-700 border-amber-200/70',
        dotClass: 'bg-amber-500 animate-pulse',
      }
    default:
      return {
        label: 'Đang có phiếu',
        className: 'bg-slate-100 text-slate-600 border-slate-200/70',
        dotClass: 'bg-slate-400',
      }
  }
}

export function filterMaintenanceItems(
  items: MaintenanceDueItem[],
  tab: MaintenanceListTab,
  query: string,
  todayYmd: string,
  cabinetName: (cabinetId?: string | null) => string,
  /** Tab "Sắp tới": chỉ giữ thiết bị đến hạn trong số ngày này (không quá MAINTENANCE_SOON_DAYS) */
  soonDays: number = MAINTENANCE_SOON_DAYS
): MaintenanceDueItem[] {
  const q = normalizeSearchText(query)
  const maxSoonDays = Math.min(soonDays, MAINTENANCE_SOON_DAYS)
  return items.filter((item) => {
    if (tab !== 'all') {
      const days = daysUntilDue(item, todayYmd)
      const maxDays = tab === 'soon' ? maxSoonDays : MAINTENANCE_SOON_DAYS
      if (days === null || days > maxDays || days < 0 !== (tab === 'overdue')) return false
    }
    if (!q) return true
    const cabinetId = item.asset_kind === 'iot_node' ? item.cabinet_id : item.asset_id
    return [item.asset_id, cabinetId, cabinetName(cabinetId)].some((text) => text && normalizeSearchText(text).includes(q))
  })
}

/** Số thiết bị quá hạn và sắp tới (trong MAINTENANCE_SOON_DAYS ngày) cho thẻ KPI; thiết bị chưa có hạn không tính */
export function countMaintenanceDue(items: MaintenanceDueItem[], todayYmd: string): { overdue: number; soon: number } {
  let overdue = 0
  let soon = 0
  for (const item of items) {
    const days = daysUntilDue(item, todayYmd)
    if (days === null || days > MAINTENANCE_SOON_DAYS) continue
    if (days < 0) overdue++
    else soon++
  }
  return { overdue, soon }
}
