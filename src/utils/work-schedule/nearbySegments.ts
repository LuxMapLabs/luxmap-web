import type { FaultItem } from '../../types/faults/faults'
import { distanceKm } from '../iot/serverCoverage'

/** Một phiếu sửa chữa / kiểm tra gắn tối đa từng này tuyến (tuyến chính + tuyến thêm) */
export const MAX_WORK_ORDER_SEGMENTS = 3
/** Chỉ gợi ý tuyến có sự cố cách sự cố của các tuyến đã chọn không quá từng này km */
export const NEARBY_SEGMENT_RADIUS_KM = 3
/** Quá số cột này thì cảnh báo (không chặn), khớp giới hạn của phân lịch tự động */
export const SOFT_MAX_POLES_PER_ORDER = 8

/** Sự cố chọn được cho phiếu sửa chữa: đã xác nhận / đang sửa, chưa vào phiếu, không còn chờ kiểm tra (WSR-2) */
export const isRepairCandidate = (f: FaultItem): boolean =>
  !f.work_order_id &&
  !f.needs_inspection &&
  (f.fault_status === 'confirmed' || f.fault_status === 'in_progress')

/** Sự cố chọn được cho phiếu kiểm tra: mới phát hiện, hoặc QR đã xác nhận nhưng chưa qua kiểm tra (WSR-7) */
export const isInspectionCandidate = (f: FaultItem): boolean =>
  !f.work_order_id &&
  (f.fault_status === 'detected' || (f.fault_status === 'confirmed' && Boolean(f.needs_inspection)))

export interface NearbySegment {
  segmentId: string
  /** Khoảng cách gần nhất (km) giữa một sự cố của tuyến này và một sự cố của các tuyến đã chọn */
  distanceKm: number
  faultCount: number
}

type Point = { lat: number; lng: number }

const pointOf = (f: FaultItem): Point | null => {
  const { lat, lng } = f.location || {}
  return typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
    ? { lat, lng }
    : null
}

/**
 * Tuyến khác có sự cố gần các tuyến đã chọn, gần nhất trước (cùng khoảng cách thì nhiều sự cố trước).
 * Đo theo vị trí sự cố — nơi kỹ sư thật sự phải tới — nên không cần hình học tuyến.
 * Đã đủ MAX_WORK_ORDER_SEGMENTS tuyến, hoặc tuyến đã chọn chưa có sự cố nào có vị trí, thì không gợi ý.
 */
export function rankNearbySegments(
  faults: FaultItem[],
  selectedSegmentIds: string[],
  radiusKm: number = NEARBY_SEGMENT_RADIUS_KM
): NearbySegment[] {
  if (selectedSegmentIds.length === 0 || selectedSegmentIds.length >= MAX_WORK_ORDER_SEGMENTS)
    return []
  const selected = new Set(selectedSegmentIds)
  const anchors = faults
    .filter((f) => f.segment_id && selected.has(f.segment_id))
    .map(pointOf)
    .filter((p): p is Point => p !== null)
  if (anchors.length === 0) return []

  const bySegment = new Map<string, NearbySegment>()
  for (const f of faults) {
    const segmentId = f.segment_id
    if (!segmentId || selected.has(segmentId)) continue
    const entry = bySegment.get(segmentId) ?? {
      segmentId,
      distanceKm: Number.POSITIVE_INFINITY,
      faultCount: 0,
    }
    entry.faultCount += 1
    const p = pointOf(f)
    if (p) {
      for (const a of anchors) entry.distanceKm = Math.min(entry.distanceKm, distanceKm(a, p))
    }
    bySegment.set(segmentId, entry)
  }
  return [...bySegment.values()]
    .filter((s) => s.distanceKm <= radiusKm)
    .sort(
      (a, b) =>
        a.distanceKm - b.distanceKm ||
        b.faultCount - a.faultCount ||
        a.segmentId.length - b.segmentId.length ||
        a.segmentId.localeCompare(b.segmentId)
    )
}

/** "~1,2 km" (dưới 1 km ghi theo mét, làm tròn 50 m) */
export function formatDistanceKm(km: number): string {
  if (km < 1) return `~${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`
  return `~${km.toFixed(1).replace('.', ',')} km`
}

/** Tiêu đề tự sinh: "Tuyến A, Tuyến B" hoặc "Tuyến A, Tuyến B +1 tuyến" */
export function segmentTitleList(names: string[]): string {
  const unique = [...new Set(names.filter(Boolean))]
  if (unique.length <= 2) return unique.join(', ')
  return `${unique.slice(0, 2).join(', ')} +${unique.length - 2} tuyến`
}
