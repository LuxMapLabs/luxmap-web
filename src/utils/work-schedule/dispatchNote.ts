import type { DispatchProposal } from '../../types/workorders/orders'
import type { FaultItem } from '../../types/faults/faults'
import { iotAnomalyLabel } from '../../constants/iot'
import { faultTypeLabel } from '../citizen-report/citizenReviewFormat'

/** Ghi chú mặc định backend gán cho mọi đề xuất (AutoDispatchPlanner) — chỉ thay khi còn là chuỗi này */
export const BACKEND_DEFAULT_DISPATCH_NOTE = 'Phân lịch tự động'

/** Bỏ phần đơn vị trong ngoặc ở cuối nhãn ("Điện áp lệch danh định (V)" → "Điện áp lệch danh định") */
const stripUnit = (label: string) => label.replace(/\s*\([^)]*\)\s*$/, '')

const faultLabel = (fault: FaultItem): string =>
  fault.iot_anomaly_code
    ? stripUnit(iotAnomalyLabel(fault.iot_anomaly_code))
    : faultTypeLabel(fault.fault_type)

/**
 * "Mất sáng ×3, Sáng yếu ×2" theo thứ tự xuất hiện; một lần thì không ghi ×1.
 * Dùng thay cho `fault.note` của sự cố IoT: note đó là nhật ký máy (phục hồi / tái phát kèm giờ UTC), không hợp làm ghi chú phiếu.
 */
export const summarizeLabels = (faults: FaultItem[]): string => {
  const counts = new Map<string, number>()
  faults.forEach((f) => {
    const label = faultLabel(f)
    counts.set(label, (counts.get(label) || 0) + 1)
  })
  return Array.from(counts.entries())
    .map(([label, n]) => (n > 1 ? `${label} ×${n}` : label))
    .join(', ')
}

const uniqueValues = (values: Array<string | null | undefined>): string[] =>
  Array.from(new Set(values.filter((v): v is string => Boolean(v))))

/**
 * Ghi chú gợi ý cho một ca phân lịch tự động, để kỹ sư biết cần kiểm tra gì thay vì chỉ "Phân lịch tự động".
 * - Ca theo tủ IoT: "Kiểm tra tủ CAB-014 (Node NODE-007 · Mạch FDR-012): Điện áp lệch danh định, Sụt dòng điện"
 * - Ca theo tuyến: "Kiểm tra 5 cột trên tuyến Đường A: Đèn tắt hoàn toàn ×3, Đèn sáng yếu / chập chờn ×2"
 * Không có thông tin sự cố thì vẫn trả câu mô tả theo tủ / tuyến, không bịa loại lỗi.
 * Ghi chú backend đã khác chuỗi mặc định thì giữ nguyên.
 * `codes` đổi mã nội bộ của tủ / mạch sang mã external_ref (ghi chú được lưu vào phiếu); không truyền thì giữ mã nội bộ.
 */
export function buildDispatchNote(
  proposal: DispatchProposal,
  faultsById: Record<string, FaultItem>,
  codes: { cabinetCode?: (id: string) => string; feederCode?: (id: string) => string } = {}
): string {
  const cabinetCode = codes.cabinetCode || ((id: string) => id)
  const feederCode = codes.feederCode || ((id: string) => id)
  const backendNote = proposal.note || ''
  if (backendNote && backendNote !== BACKEND_DEFAULT_DISPATCH_NOTE) return backendNote

  // Ca cập nhật vị trí: không có sự cố, chỉ có danh sách cột cần định vị trên một tuyến
  if (proposal.task_kind === 'pole_gps_update') {
    const poleCount = proposal.pole_ids?.length || proposal.pole_count || 0
    const road = proposal.segment_name || proposal.segment_id
    return `Cập nhật vị trí và trạng thái đèn ${poleCount} cột${road ? ` trên tuyến ${road}` : ''}`
  }

  const faults = (proposal.fault_ids || [])
    .map((id) => faultsById[id])
    .filter((f): f is FaultItem => Boolean(f))
  const summary = summarizeLabels(faults)
  const action = proposal.task_kind === 'repair' ? 'Sửa chữa' : 'Kiểm tra'

  let head: string
  if (!proposal.segment_id && proposal.cabinet_id) {
    const devices = [
      ...uniqueValues(faults.map((f) => f.origin_node_id)).map((n) => `Node ${n}`),
      ...uniqueValues(faults.map((f) => f.feeder_id)).map((m) => `Mạch ${feederCode(m)}`),
    ]
    head = `${action} tủ ${cabinetCode(proposal.cabinet_id)}${devices.length ? ` (${devices.join(' · ')})` : ''}`
  } else {
    const poleCount = proposal.pole_ids?.length || proposal.pole_count || 0
    const road = proposal.segment_name || proposal.segment_id
    head = `${action} ${poleCount} cột${road ? ` trên tuyến ${road}` : ''}`
  }

  return summary ? `${head}: ${summary}` : head
}
