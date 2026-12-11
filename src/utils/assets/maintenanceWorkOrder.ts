import { NOTIFICATION_TARGET_PARAMS } from '../notifications/notificationRoute'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'
import type { MaintenanceTarget } from '../../types/workorders/orders'

/** Backend nhận 1..200 tài sản cùng xã cho một phiếu bảo dưỡng */
export const MAX_MAINTENANCE_TARGETS = 200

export const maintenanceTargetKey = (t: { asset_kind?: string; asset_id?: string | null }): string =>
  `${t.asset_kind}:${t.asset_id}`

export const toMaintenanceTarget = (item: MaintenanceDueItem): MaintenanceTarget => ({
  asset_kind: item.asset_kind === 'iot_node' ? 'iot_node' : 'cabinet',
  asset_id: item.asset_id,
})

/** Lý do không chọn được tài sản vào phiếu; null = chọn được */
export function maintenancePickBlock(item: MaintenanceDueItem, communeId: string | null): string | null {
  if (item.active_maintenance_work_order_id) return `Đang có phiếu ${item.active_maintenance_work_order_id}`
  if (communeId && item.commune_id !== communeId) return 'Khác xã với tài sản đã chọn'
  return null
}

/** Mở đúng phiếu trên trang Lịch làm việc */
export const workOrderPath = (workOrderId: string): string =>
  `/work-schedule?${NOTIFICATION_TARGET_PARAMS.workOrder}=${encodeURIComponent(workOrderId)}`
