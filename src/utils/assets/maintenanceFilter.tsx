import { TriangleAlert, Clock, CircleHelp } from 'lucide-react'
import { OPTION_TONE } from '../../components/ops/optionTone'
import type { OpsSelectOption } from '../../components/ops/OpsSelect'
import { MAINTENANCE_SOON_DAYS, daysUntilYmd } from '../dashboard/maintenanceList'

/**
 * Bộ lọc hạn bảo dưỡng của bảng Tủ điện và IoT, cùng cách chia với Dashboard:
 * Quá hạn, Sắp tới (từ hôm nay đến MAINTENANCE_SOON_DAYS ngày), Chưa rõ (chưa tính được hạn)
 */
export type MaintenanceFilter = 'all' | 'overdue' | 'soon' | 'unknown'

export const MAINTENANCE_FILTERS: readonly MaintenanceFilter[] = ['all', 'overdue', 'soon', 'unknown']

/** Nhóm của một tài sản theo hạn kế tiếp; null khi hạn còn xa hơn MAINTENANCE_SOON_DAYS ngày */
export function maintenanceGroupOf(
  nextDue: string | null | undefined,
  todayYmd: string
): Exclude<MaintenanceFilter, 'all'> | null {
  const days = daysUntilYmd(nextDue, todayYmd)
  if (days === null) return 'unknown'
  if (days < 0) return 'overdue'
  return days <= MAINTENANCE_SOON_DAYS ? 'soon' : null
}

export function matchesMaintenanceFilter(
  nextDue: string | null | undefined,
  filter: MaintenanceFilter,
  todayYmd: string
): boolean {
  return filter === 'all' || maintenanceGroupOf(nextDue, todayYmd) === filter
}

/** Lựa chọn cho ô lọc, kèm số tài sản ở mỗi nhóm */
export function maintenanceFilterOptions(
  dueDates: (string | null | undefined)[],
  todayYmd: string,
  unit: string
): OpsSelectOption[] {
  const count = (filter: MaintenanceFilter) =>
    dueDates.filter((due) => matchesMaintenanceFilter(due, filter, todayYmd)).length
  return [
    { value: 'all', label: 'Tất cả hạn bảo dưỡng', subLabel: 'Không lọc theo hạn', badge: `${count('all')} ${unit}` },
    {
      value: 'overdue',
      label: 'Quá hạn',
      subLabel: 'Đã qua hạn bảo dưỡng',
      icon: <TriangleAlert className="w-3.5 h-3.5" />,
      iconClassName: OPTION_TONE.rose,
      badge: `${count('overdue')} ${unit}`,
    },
    {
      value: 'soon',
      label: `Sắp tới ≤ ${MAINTENANCE_SOON_DAYS} ngày`,
      subLabel: `Đến hạn từ hôm nay tới ${MAINTENANCE_SOON_DAYS} ngày tới`,
      icon: <Clock className="w-3.5 h-3.5" />,
      iconClassName: OPTION_TONE.amber,
      badge: `${count('soon')} ${unit}`,
    },
    {
      value: 'unknown',
      label: 'Chưa rõ hạn',
      subLabel: 'Thiếu chu kỳ hoặc ngày lắp đặt',
      icon: <CircleHelp className="w-3.5 h-3.5" />,
      iconClassName: OPTION_TONE.slate,
      badge: `${count('unknown')} ${unit}`,
    },
  ]
}
