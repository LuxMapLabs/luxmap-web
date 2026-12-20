import type { FaultItem } from '../../types/faults/faults'
import { currentInspectionReport } from '../iot/inspectionReport'

/** Trạng thái sự cố còn mở, cho phép báo / hoàn thành báo Admin (theo BE) */
const OPEN_STATUSES = ['detected', 'confirmed', 'in_progress']

export const isOpenFault = (fault: FaultItem): boolean => OPEN_STATUSES.includes(String(fault.fault_status || ''))

/**
 * Tiến độ phía Admin: Quản lý báo trực tiếp (admin_report), hoặc kỹ sư kiểm tra kết luận "IoT đo sai" (inspection_reports).
 * undefined = chưa giao cho Admin.
 */
export const adminHandoffStatus = (fault: FaultItem): 'reported' | 'completed' | undefined => {
  const direct = fault.admin_report?.status
  if (direct === 'reported' || direct === 'completed') return direct
  const inspection = currentInspectionReport(fault.inspection_reports)
  if (inspection?.diagnosis !== 'iot_measurement_fault') return undefined
  return inspection.status === 'completed' ? 'completed' : 'reported'
}

/**
 * Sự cố do Admin sửa (lỗi phần cứng IoT, mất kết nối IoT, kỹ sư kết luận IoT đo sai): không tạo lịch.
 * Admin xử lý xong IoT đo sai mà sự cố vẫn mở (dữ liệu cũ) thì không tính: Quản lý cần tạo phiếu kiểm tra lại để đóng.
 */
export const isAdminHandledFault = (fault: FaultItem): boolean =>
  (String(fault.source_channel || '').toLowerCase() === 'iot' &&
    (fault.fault_type === 'iot_hardware_fault' || fault.iot_anomaly_code === 'telemetry_stale')) ||
  adminHandoffStatus(fault) === 'reported'

/** Được báo Admin: còn mở và chưa báo; thiết bị tự phục hồi vẫn báo được */
export const canReportFaultToAdmin = (fault: FaultItem): boolean =>
  isAdminHandledFault(fault) &&
  Boolean(fault.iot_anomaly_code) &&
  isOpenFault(fault) &&
  adminHandoffStatus(fault) === undefined

/** BE vẫn cho hoàn thành sự cố đã tự phục hồi, kể cả bản cũ bị hệ thống tự từ chối */
export const canCompleteAdminReport = (fault: FaultItem): boolean =>
  fault.admin_report?.status === 'reported' && (isOpenFault(fault) || Boolean(fault.recovered_at))

/** Nhãn tiến độ phía Admin */
export const adminReportLabel = (fault: FaultItem): string => {
  switch (adminHandoffStatus(fault)) {
    case 'reported':
      return 'Đã báo Admin, chờ xử lý'
    case 'completed':
      return 'Admin đã xử lý'
    default:
      return 'Chưa báo Admin'
  }
}
