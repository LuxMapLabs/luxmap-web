import type { FaultItem } from '../../types/faults/faults'
import type { PolePhotoItem, WorkOrderPole } from '../../types/workorders/orders'

/** Cột đèn bị sự cố trong ca khảo sát nhưng đang nằm trong một phiếu công tác khác chưa đóng */
export interface SurveyPoleConflict {
  poleId: string
  workOrderId: string
  faultId: string
  photoId?: string | null
  canRejectPhoto: boolean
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
export function surveyFaultPoleIds(poles: WorkOrderPole[], photos: PolePhotoItem[]): string[] {
  if (photos.length === 0) return Array.from(new Set(abnormalPoleIds(poles)))

  const latestByPole = new Map<string, PolePhotoItem>()
  for (const item of photos) {
    if (item.pole_id && item.decision !== 'reject') {
      latestByPole.set(item.pole_id, item)
    }
  }
  const offPoles: string[] = []
  latestByPole.forEach((photo, poleId) => {
    const effectiveState = photo.final_cv_state || photo.cv_state
    // Đèn tắt (off) sinh lamp_out; đèn sáng nhưng lux xếp mờ sinh lamp_dim (backend ReviewedPolePhotoPublisher)
    const isLuxDim = effectiveState === 'on' && photo.lux_classified_as === 'dim'
    if (effectiveState === 'off' || isLuxDim) offPoles.push(poleId)
  })
  return Array.from(new Set(offPoles))
}

/** Mã các tuyến cần kiểm tra trùng phiếu: tuyến của các cột và tuyến của chính lệnh */
export function surveyConflictSegmentIds(poles: WorkOrderPole[], extraSegmentIds: string[]): string[] {
  return Array.from(
    new Set([...poles.map((p) => p.segment_id), ...extraSegmentIds].filter(Boolean) as string[])
  )
}

/** Các cột sự cố của ca khảo sát đang nằm trong phiếu công tác khác chưa đóng */
export function buildSurveyConflicts(args: {
  faults: FaultItem[]
  targetPoleIds: string[]
  photos: PolePhotoItem[]
  currentWorkOrderId: string
}): SurveyPoleConflict[] {
  const { faults, targetPoleIds, photos, currentWorkOrderId } = args
  const targetSet = new Set(targetPoleIds)
  const undecidedPhotoByPole = new Map<string, string>()
  for (const ph of photos) {
    if (ph.pole_id && ph.photo_id && !ph.decision) {
      undecidedPhotoByPole.set(ph.pole_id, ph.photo_id)
    }
  }
  const conflicts: SurveyPoleConflict[] = []
  const seenPairs = new Set<string>()
  for (const f of faults) {
    if (
      f.pole_id &&
      targetSet.has(f.pole_id) &&
      f.work_order_id &&
      f.work_order_id !== currentWorkOrderId &&
      (f.fault_status === 'detected' ||
        f.fault_status === 'confirmed' ||
        f.fault_status === 'in_progress')
    ) {
      const pairKey = `${f.pole_id}__${f.work_order_id}`
      if (seenPairs.has(pairKey)) continue
      seenPairs.add(pairKey)
      const undecidedPhotoId = undecidedPhotoByPole.get(f.pole_id) || null
      conflicts.push({
        poleId: f.pole_id,
        workOrderId: f.work_order_id,
        faultId: f.fault_id || '',
        photoId: undecidedPhotoId,
        canRejectPhoto: Boolean(undecidedPhotoId),
      })
    }
  }
  return conflicts
}
