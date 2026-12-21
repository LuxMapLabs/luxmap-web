import type { FaultItem } from '../../types/faults/faults'
import type { IotDiagnosticSummaryItem } from '../../types/iot/diagnostics'
import { SEVERITY_LABELS_VN } from '../citizen-report/citizenReviewFormat'

/** Màu theo mức độ nghiêm trọng: tiêu chí sắp xếp số 1 của thẻ "Cần xử lý ngay". */
const SEVERITY_STYLES: Record<NonNullable<FaultItem['severity']>, { bar: string; badge: string }> = {
  critical: {
    bar: 'bg-red-600',
    badge: 'bg-red-600 text-white border-red-600',
  },
  high: {
    bar: 'bg-orange-500',
    badge: 'bg-orange-50 text-orange-700 border-orange-200/70',
  },
  medium: {
    bar: 'bg-amber-400',
    badge: 'bg-amber-50 text-amber-700 border-amber-200/70',
  },
  low: {
    bar: 'bg-slate-300',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
  },
}

const UNRATED_SEVERITY_STYLE = {
  bar: 'bg-slate-200',
  badge: 'bg-white text-slate-500 border-slate-200',
}

/** Nhãn và màu mức độ nghiêm trọng; chưa có mức độ thì nhãn là '-'. */
export function getSeverityDisplay(severity?: FaultItem['severity']) {
  // Giá trị lạ ngoài enum (dữ liệu cũ) cũng rơi về kiểu "chưa đánh giá" thay vì badge rỗng
  const style = severity ? SEVERITY_STYLES[severity] : undefined
  if (!severity || !style) return { label: '-', ...UNRATED_SEVERITY_STYLE }
  return { label: SEVERITY_LABELS_VN[severity], ...style }
}

/** Chờ từ lúc này trở lên thì thẻ "Cần xử lý ngay" tô đậm thời gian chờ. */
const LONG_WAIT_MS = 3 * 24 * 60 * 60 * 1000

/**
 * Mốc bắt đầu chờ: lúc sự cố được duyệt (`confirmed_at`), chưa duyệt thì lúc phát hiện. `detected_at` có thể là giờ chụp
 * một ảnh gửi muộn nhiều ngày, nên không dùng để đếm ngày chờ sửa.
 */
export function waitingSince(fault: Pick<FaultItem, 'confirmed_at' | 'detected_at'>) {
  return fault.confirmed_at ?? fault.detected_at
}

/** Thời gian sự cố đã chờ kể từ mốc `waitingSince`; thiếu hoặc sai mốc thì trả null. */
export function getWaitingDisplay(since: string | null | undefined, now: number) {
  if (!since) return null
  const at = Date.parse(since)
  if (!Number.isFinite(at)) return null
  const ms = Math.max(0, now - at)
  const minutes = Math.floor(ms / 60_000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const text =
    days > 0 ? `Chờ ${days} ngày` : hours > 0 ? `Chờ ${hours} giờ` : minutes > 0 ? `Chờ ${minutes} phút` : 'Vừa phát hiện'
  return { text, isLong: ms >= LONG_WAIT_MS }
}

export type FaultTypeGroup = 'blackout' | 'dim' | 'offline'

/** Nhóm loại sự cố của bảng sự cố và báo cáo PDF; loại lạ thì trả null */
export function faultTypeGroup(faultType?: string | null): FaultTypeGroup | null {
  const type = String(faultType || '').toLowerCase()
  if (
    type.includes('offline') ||
    type.includes('node') ||
    type === 'voltage_anomaly' ||
    type === 'current_anomaly' ||
    type === 'iot_hardware_fault'
  ) {
    return 'offline'
  }
  if (type.includes('out')) return 'blackout'
  if (type.includes('dim') || type.includes('runtime_decline')) return 'dim'
  return null
}

export function countFaultTypes(faults: FaultItem[]): Record<FaultTypeGroup, number> {
  const counts = { blackout: 0, dim: 0, offline: 0 }
  for (const fault of faults) {
    const group = faultTypeGroup(fault.fault_type)
    if (group) counts[group] += 1
  }
  return counts
}

/** Nhóm trạng thái thiết bị IoT trên dashboard (thẻ IoT và báo cáo PDF dùng chung). */
export type IotNodeGroupKey = 'normal' | 'anomaly' | 'stale' | 'nodata'

export function classifyNodeGroup(item: IotDiagnosticSummaryItem): IotNodeGroupKey {
  if (item.diagnostic_status === 'normal') return 'normal'
  if (item.diagnostic_status === 'anomaly') return 'anomaly'
  if (item.diagnostic_status === 'stale' || item.connection_status === 'offline') return 'stale'
  return 'nodata'
}

/** Vị trí, tuyến và loại của một sự cố chưa phân lịch (thẻ "Cần xử lý ngay" và báo cáo PDF dùng chung). */
export function getUrgentFaultDisplay(
  fault: FaultItem,
  segmentNameMap: Record<string, string>,
  code: (poleId?: string | null) => string
) {
  const faultTypeStr = String(fault.fault_type || '').toLowerCase()
  const isOffline = faultTypeStr.includes('offline') || faultTypeStr.includes('node')
  const isVoltageAnomaly = faultTypeStr === 'voltage_anomaly'
  const isCurrentAnomaly = faultTypeStr === 'current_anomaly'
  const isIotHardware = faultTypeStr === 'iot_hardware_fault'
  const isBlackout =
    !isOffline &&
    !isVoltageAnomaly &&
    !isCurrentAnomaly &&
    !isIotHardware &&
    (faultTypeStr.includes('out') ||
      faultTypeStr.includes('blackout') ||
      faultTypeStr.includes('segment_outage'))

  const noteText = (fault.note || fault.review_note || '').trim()
  const iotMatch = noteText.match(/Thiết bị\s+(NODE-[\w-]+)\s+ở tủ\s+(CAB-[\w-]+)/i)
  const iotIdentity = [fault.origin_node_id, fault.cabinet_id].filter(Boolean).join(' • ')

  const primaryText = fault.pole_id
    ? code(fault.pole_id)
    : iotIdentity
    ? iotIdentity
    : iotMatch
    ? `${iotMatch[1]} • ${iotMatch[2]}`
    : fault.fault_id || '-'

  const hasValidSegment = Boolean(fault.segment_id && segmentNameMap[fault.segment_id])
  const secondaryText = hasValidSegment
    ? segmentNameMap[fault.segment_id!]
    : fault.segment_id ||
      // Ghi chú của sự cố IoT là nhật ký kỹ thuật, chỉ dùng khi không còn vị trí nào khác
      (!fault.pole_id && fault.feeder_id ? `Mạch ${fault.feeder_id}` : '') ||
      noteText ||
      [fault.feeder_id, fault.cabinet_id].filter(Boolean).join(' · ') ||
      '-'

  const typeLabel = isOffline
    ? 'Mất kết nối IoT'
    : isVoltageAnomaly
    ? 'Bất thường điện áp'
    : isCurrentAnomaly
    ? 'Bất thường dòng điện'
    : isIotHardware
    ? 'Lỗi phần cứng IoT'
    : isBlackout
    ? 'Mất sáng'
    : 'Sáng yếu'
  const typeBadgeClass = isOffline
    ? 'bg-purple-50 text-purple-700 border-purple-200/70'
    : isVoltageAnomaly || isCurrentAnomaly
    ? 'bg-orange-50 text-orange-700 border-orange-200/70'
    : isIotHardware
    ? 'bg-sky-50 text-sky-700 border-sky-200/70'
    : isBlackout
    ? 'bg-red-50 text-red-700 border-red-200/70'
    : 'bg-amber-50 text-amber-700 border-amber-200/70'

  return { primaryText, secondaryText, typeLabel, typeBadgeClass }
}
