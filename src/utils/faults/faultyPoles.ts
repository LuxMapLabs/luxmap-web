import type { FaultItem } from '../../types/faults/faults'
import { buildSegmentFaultsPrefill } from '../work-schedule/createSchedule'
import { isInspectionCandidate, isRepairCandidate } from '../work-schedule/nearbySegments'
import { isOpenFault } from './adminReport'

/** Cột có trạng thái đèn là mất sáng / sáng yếu, dù đã ghi nhận sự cố hay chưa */
export interface FaultyPole {
  poleId: string
  segmentId: string
  status: 'out' | 'dim'
}

/** Lý do một cột mất sáng / sáng yếu không chọn được vào phiếu đang lập */
export type BlockedReason =
  | { kind: 'scheduled'; workOrderId: string }
  /** Có sự cố chưa vào phiếu nào, nhưng thuộc loại phiếu còn lại (kiểm tra / sửa chữa) */
  | { kind: 'other_phase' }
  | { kind: 'no_fault' }

export interface BlockedPole extends FaultyPole {
  reason: BlockedReason
}

/** Các cột mất sáng / sáng yếu không chọn được vào phiếu `phase`, kèm lý do */
export function listBlockedPoles(
  poles: FaultyPole[],
  faults: FaultItem[],
  phase: 'inspection' | 'repair'
): BlockedPole[] {
  const isCandidate = phase === 'repair' ? isRepairCandidate : isInspectionCandidate
  return poles.flatMap((pole): BlockedPole[] => {
    const open = faults.filter((f) => f.pole_id === pole.poleId && isOpenFault(f))
    if (open.some(isCandidate)) return []
    if (open.some((f) => !f.work_order_id)) return [{ ...pole, reason: { kind: 'other_phase' } }]
    const workOrderId = open[0]?.work_order_id
    return [{ ...pole, reason: workOrderId ? { kind: 'scheduled', workOrderId } : { kind: 'no_fault' } }]
  })
}

/** Số liệu và việc cần làm với các cột mất sáng (hoặc sáng yếu) của một tuyến */
export interface SegmentFaultPlan {
  /** Giải thích phần chênh giữa số cột và số cột lập lịch được, ví dụ "1 đã có phiếu" */
  details: string[]
  /** Phiếu đang giữ các cột "đã có phiếu" trong `details`, để mở thẳng từ thẻ */
  scheduledOrderIds: string[]
  action:
    | { kind: 'schedule'; poleCount: number; isRepair: boolean }
    | { kind: 'survey' }
    | { kind: 'view'; workOrderIds: string[] }
}

/** `poles` là null khi chưa tải được danh sách cột: vẫn biết việc cần làm, chỉ không giải thích được phần chênh */
export function planSegmentFaults(
  segmentId: string,
  faultType: 'lamp_out' | 'lamp_dim',
  faults: FaultItem[],
  poles: FaultyPole[] | null
): SegmentFaultPlan {
  const status = faultType === 'lamp_out' ? 'out' : 'dim'
  const segmentPoles = (poles ?? []).filter((p) => p.segmentId === segmentId && p.status === status)
  const prefill = buildSegmentFaultsPrefill(segmentId, '', faultType, faults)?.prefill
  const planned = prefill?.initialPoleIds ?? []
  const isRepair = prefill?.initialPhase === 'repair'

  const blocked = listBlockedPoles(segmentPoles, faults, isRepair ? 'repair' : 'inspection')
  const count = (kind: BlockedReason['kind']) => blocked.filter((p) => p.reason.kind === kind).length
  const scheduled = count('scheduled')
  const scheduledOrderIds = [
    ...new Set(blocked.flatMap((p) => (p.reason.kind === 'scheduled' ? [p.reason.workOrderId] : []))),
  ]
  const otherPhase = count('other_phase')
  const noFault = count('no_fault')

  // Cột vừa được báo hỏng: có sự cố để lập lịch nhưng trạng thái đèn chưa đổi nên chưa nằm trong số cột đang đếm.
  // Cột chưa có GPS không có trong `poles` nên không kết luận được
  const segmentPoleIds = new Set(segmentPoles.map((p) => p.poleId))
  const locatedPoleIds = new Set(faults.filter((f) => typeof f.location?.lat === 'number').map((f) => f.pole_id))
  const newlyReported = poles ? planned.filter((id) => locatedPoleIds.has(id) && !segmentPoleIds.has(id)).length : 0

  const details = [
    scheduled > 0 && `${scheduled} đã có phiếu`,
    otherPhase > 0 && `${otherPhase} ${isRepair ? 'chờ kiểm tra' : 'chờ sửa chữa'}`,
    noFault > 0 && `${noFault} chưa có sự cố`,
    newlyReported > 0 && `thêm ${newlyReported} cột mới báo`,
  ].filter((d): d is string => Boolean(d))

  if (planned.length > 0) return { details, scheduledOrderIds, action: { kind: 'schedule', poleCount: planned.length, isRepair } }

  const workOrderIds = [
    ...new Set(
      faults
        .filter((f) => f.segment_id === segmentId && f.fault_type === faultType && isOpenFault(f))
        .map((f) => f.work_order_id)
        .filter((id): id is string => Boolean(id))
    ),
  ]
  // Còn cột chưa ghi nhận sự cố thì khảo sát trước; chỉ xem phiếu khi mọi cột đều đã có phiếu
  return {
    details,
    scheduledOrderIds,
    action: noFault === 0 && workOrderIds.length > 0 ? { kind: 'view', workOrderIds } : { kind: 'survey' },
  }
}
