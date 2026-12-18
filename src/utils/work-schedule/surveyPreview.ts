import type { DataSource, FaultType } from '../../types/common/enums'
import type { FaultItem } from '../../types/faults/faults'
import type { PolePhotoItem, WorkOrderPole } from '../../types/workorders/orders'

/** Cột đèn bị sự cố trong ca khảo sát nhưng đang nằm trong một phiếu công tác khác chưa đóng */
export interface SurveyPoleConflict {
  poleId: string
  /** Một cột có thể bị nhiều phiếu giữ cùng lúc (mỗi sự cố một phiếu) */
  workOrderIds: string[]
}

/** Cột khảo sát thấy có sự cố. Thiếu loại và nguồn khi mới chỉ là đề xuất theo tuyến (kỹ sư chưa gửi ảnh) */
export interface SurveyFaultTarget {
  poleId: string
  faultType?: FaultType
  dataSource?: DataSource
}

/** Cột đèn của tuyến đang có trạng thái bất thường hoặc có sự cố mở */
export function abnormalPoleIds(poles: WorkOrderPole[]): string[] {
  return poles
    .filter(
      (p) =>
        (p.fixture_status && p.fixture_status !== 'normal' && p.fixture_status !== 'unknown') ||
        (p.open_fault_count && p.open_fault_count > 0)
    )
    .map((p) => p.pole_id)
    .filter(Boolean) as string[]
}

/**
 * Các cột ghi nhận sự cố của ca khảo sát.
 * Có ảnh/video của kỹ sư: chỉ lấy cột có bản ghi mới nhất chưa bị từ chối và kỹ sư/AI xác định đèn tắt
 * (khớp với danh sách cột kế thừa ở BE khi tạo ca Kiểm tra).
 * Chưa có ảnh nào: đề xuất các cột đang có sự cố trên tuyến.
 */
export function surveyFaultTargets(poles: WorkOrderPole[], photos: PolePhotoItem[]): SurveyFaultTarget[] {
  if (photos.length === 0) return Array.from(new Set(abnormalPoleIds(poles)), (poleId) => ({ poleId }))

  const latestByPole = new Map<string, PolePhotoItem>()
  for (const item of photos) {
    if (item.pole_id && item.decision !== 'reject') {
      latestByPole.set(item.pole_id, item)
    }
  }
  const targets: SurveyFaultTarget[] = []
  latestByPole.forEach((photo, poleId) => {
    const effectiveState = photo.final_cv_state || photo.cv_state
    // Đèn tắt (off) sinh lamp_out; đèn sáng nhưng lux xếp mờ sinh lamp_dim (backend ReviewedPolePhotoPublisher)
    const isLuxDim = effectiveState === 'on' && photo.lux_classified_as === 'dim'
    if (effectiveState === 'off' || isLuxDim) {
      targets.push({ poleId, faultType: isLuxDim ? 'lamp_dim' : 'lamp_out', dataSource: photo.data_source })
    }
  })
  return targets
}

/** pole_id của các cột ghi nhận sự cố trong ca khảo sát */
export function surveyFaultPoleIds(poles: WorkOrderPole[], photos: PolePhotoItem[]): string[] {
  return surveyFaultTargets(poles, photos).map((t) => t.poleId)
}

/** Mã các tuyến cần kiểm tra trùng phiếu: tuyến của các cột và tuyến của chính lệnh */
export function surveyConflictSegmentIds(poles: WorkOrderPole[], extraSegmentIds: string[]): string[] {
  return Array.from(
    new Set([...poles.map((p) => p.segment_id), ...extraSegmentIds].filter(Boolean) as string[])
  )
}

const OPEN_FAULT_STATUSES = new Set<FaultItem['fault_status']>(['detected', 'confirmed', 'in_progress'])

/** Sự cố mà backend mang sang phiếu tiếp theo: cùng cột, cùng loại và cùng nguồn với kết quả khảo sát (WSC-2…WSC-4) */
function isCarriedFault(fault: FaultItem, target: SurveyFaultTarget): boolean {
  if (fault.pole_id !== target.poleId || !OPEN_FAULT_STATUSES.has(fault.fault_status)) return false
  if (!target.faultType) return fault.fault_type === 'lamp_out' || fault.fault_type === 'lamp_dim'
  return fault.fault_type === target.faultType && (!target.dataSource || fault.data_source === target.dataSource)
}

/**
 * Các cột không đưa được vào lịch kiểm tra mới vì sự cố khảo sát thấy đang nằm trong phiếu khác, mỗi cột một phần tử.
 * Phiếu giữ sự cố khác của cột (ví dụ lỗi IoT) không tính: backend vẫn mang sự cố của khảo sát sang bình thường.
 */
export function buildSurveyConflicts(args: {
  faults: FaultItem[]
  targets: SurveyFaultTarget[]
  currentWorkOrderId: string
}): SurveyPoleConflict[] {
  const { faults, targets, currentWorkOrderId } = args
  return targets.flatMap((target) => {
    const carried = faults.filter((f) => isCarriedFault(f, target))
    const workOrderIds = new Set<string>()
    for (const f of carried) {
      if (!f.work_order_id) return []
      if (f.work_order_id !== currentWorkOrderId) workOrderIds.add(f.work_order_id)
    }
    return workOrderIds.size > 0 ? [{ poleId: target.poleId, workOrderIds: Array.from(workOrderIds) }] : []
  })
}
