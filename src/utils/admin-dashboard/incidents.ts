import type { JobStatusItem, StorageSummary } from '../../types/admin/system'
import type { NotificationItem } from '../../types/notifications/notifications'

/** Thông báo sự cố chưa đọc (Manager báo lỗi phần cứng IoT) cần Admin xem */
export const getUnreadFaultNotifications = (items: NotificationItem[]): NotificationItem[] =>
  items.filter((n) => n.entity_type === 'fault' && Boolean(n.entity_id) && !n.read_at)

/**
 * Đếm số mục cần chú ý trên Tổng quan Admin:
 * worker thất bại, worker bị kẹt, ổ cứng sắp đầy, sự cố phần cứng được báo chưa xem, báo cáo IoT đo sai đang chờ.
 */
export const getIncidentCount = (
  jobs: JobStatusItem[],
  storage?: StorageSummary,
  faultNotificationCount = 0,
  inspectionReportCount = 0
): number => {
  const failing = jobs.filter((j) => j.state === 'failing').length
  const stalled = jobs.filter((j) => j.state === 'stalled').length
  const diskLow = storage?.disk?.low ? 1 : 0
  return failing + stalled + diskLow + faultNotificationCount + inspectionReportCount
}
