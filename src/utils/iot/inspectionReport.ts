import type { IotInspectionReportItem } from '../../types/iot/inspection-reports'
import type { InspectionReportReference } from '../../types/faults/faults'
import type { WorkOrderFaultDetail } from '../../types/workorders/orders'

/** Kết luận của kỹ sư khi kiểm tra lỗi điện IoT (BE: diagnosis) */
const INSPECTION_DIAGNOSIS_LABELS: Record<string, string> = {
  circuit_fault: 'Lỗi mạch điện thật',
  iot_measurement_fault: 'IoT đo sai',
}

export const inspectionDiagnosisLabel = (diagnosis?: string | null): string =>
  (diagnosis && INSPECTION_DIAGNOSIS_LABELS[diagnosis]) || diagnosis || '-'

/** Chờ Admin xử lý: thiết bị đo sai, chưa hoàn thành và phiếu chưa bị trả lại / hủy */
export const isWaitingForAdminCheck = (report: IotInspectionReportItem | InspectionReportReference): boolean =>
  report.diagnosis === 'iot_measurement_fault' && report.status === 'reported'

/** Kết luận còn hiệu lực: bản gửi sau cùng, bỏ bản của lượt đã bị trả lại / hủy (superseded) */
export function currentInspectionReport<T extends IotInspectionReportItem | InspectionReportReference>(
  reports: T[] | undefined
): T | undefined {
  return (reports ?? [])
    .filter((r) => r.status !== 'superseded')
    .sort((a, b) => String(b.reported_at ?? '').localeCompare(String(a.reported_at ?? '')))[0]
}

/** Sự cố của phiếu kiểm tra cần sửa chữa: kỹ sư xác nhận có lỗi và không kết luận IoT đo sai (phần đó Admin xử lý) */
export const repairableInspectionFaults = (
  faults: WorkOrderFaultDetail[],
  reports: IotInspectionReportItem[] | undefined
): WorkOrderFaultDetail[] =>
  faults.filter(
    (f) =>
      f.inspection_outcome === 'fault_present' &&
      currentInspectionReport(reports?.filter((r) => r.fault_id === f.fault_id))?.diagnosis !== 'iot_measurement_fault'
  )

/** "Node … · Server … · Mạch … · Tủ …", thiếu hết thì '-' */
export const inspectionDeviceText = (r: IotInspectionReportItem): string =>
  [
    r.node_id && `Node ${r.node_id}`,
    r.server_id && `Server ${r.server_id}`,
    r.feeder_id && `Mạch ${r.feeder_id}`,
    r.cabinet_id && `Tủ ${r.cabinet_id}`,
  ]
    .filter(Boolean)
    .join(' · ') || '-'
