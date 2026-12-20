import type { FaultItem } from '../../types/faults/faults'

/** Trạng thái sự cố còn mở, cho phép báo / hoàn thành báo Admin (theo BE) */
const OPEN_STATUSES = ['detected', 'confirmed', 'in_progress']

export const isOpenFault = (fault: FaultItem): boolean => OPEN_STATUSES.includes(String(fault.fault_status || ''))

/** Loại sự cố do Admin sửa (lỗi phần cứng IoT, mất kết nối IoT): liên hệ Admin, không tạo lịch */
export const isAdminHandledFault = (fault: FaultItem): boolean =>
  String(fault.source_channel || '').toLowerCase() === 'iot' &&
  (fault.fault_type === 'iot_hardware_fault' || fault.iot_anomaly_code === 'telemetry_stale')

/** Được báo Admin: còn mở và chưa báo; thiết bị tự phục hồi vẫn báo được */
export const canReportFaultToAdmin = (fault: FaultItem): boolean =>
  isAdminHandledFault(fault) &&
  Boolean(fault.iot_anomaly_code) &&
  isOpenFault(fault) &&
  fault.admin_report?.status !== 'reported' &&
  fault.admin_report?.status !== 'completed'

/** BE vẫn cho hoàn thành sự cố đã tự phục hồi, kể cả bản cũ bị hệ thống tự từ chối */
export const canCompleteAdminReport = (fault: FaultItem): boolean =>
  fault.admin_report?.status === 'reported' && (isOpenFault(fault) || Boolean(fault.recovered_at))

/** Nhãn tiến độ phía Admin theo admin_report.status */
export const adminReportLabel = (fault: FaultItem): string => {
  switch (fault.admin_report?.status) {
    case 'reported':
      return 'Đã báo Admin, chờ xử lý'
    case 'completed':
      return 'Admin đã xử lý'
    default:
      return 'Chưa báo Admin'
  }
}
