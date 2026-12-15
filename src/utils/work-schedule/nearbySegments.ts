import type { FaultItem } from '../../types/faults/faults'
import { distanceKm } from '../iot/serverCoverage'

/** Bán kính gợi ý ban đầu cho phiếu thủ công (km). */
export const DEFAULT_NEARBY_RADIUS_KM = 3
/** Ngưỡng cũ tham chiếu ca phân lịch tự động; hiện không được luồng auto-dispatch sử dụng. */
export const SOFT_MAX_POLES_PER_ORDER = 8
/** Phiếu thủ công vượt số cột này chỉ được cảnh báo, không chặn tạo. */
export const MANUAL_ORDER_POLE_WARN = 100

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
 * Tuyến đã chọn chưa có sự cố nào có vị trí thì không gợi ý; null là không giới hạn bán kính.
 */
export function rankNearbySegments(
  faults: FaultItem[],
  selectedSegmentIds: string[],
  radiusKm: number | null = DEFAULT_NEARBY_RADIUS_KM
): NearbySegment[] {
  if (selectedSegmentIds.length === 0) return []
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
    .filter((s) => Number.isFinite(s.distanceKm) && s.distanceKm <= (radiusKm ?? Infinity))
    .sort(
      (a, b) =>
        a.distanceKm - b.distanceKm ||
        b.faultCount - a.faultCount ||
        a.segmentId.length - b.segmentId.length ||
        a.segmentId.localeCompare(b.segmentId)
    )
}

export interface NearbyPoleSegment {
  segmentId: string
  distanceKm: number
  poleCount: number
  lengthM: number | null
}

/** Khảo sát: đo cặp cột GPS gần nhất giữa tuyến ứng viên và mọi tuyến đã chọn. */
export function rankNearbySegmentsByPoles(
  poles: { segment_id: string | null; lat?: number | null; lng?: number | null }[],
  segments: { segment_id: string | null; pole_count: number; length_m: number | null }[],
  selectedSegmentIds: string[],
  radiusKm: number | null = DEFAULT_NEARBY_RADIUS_KM
): NearbyPoleSegment[] {
  const selected = new Set(selectedSegmentIds)
  const points = new Map<string, Point[]>()
  for (const pole of poles) {
    const { segment_id: id, lat, lng } = pole
    if (!id || typeof lat !== 'number' || typeof lng !== 'number' ||
      !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue
    const group = points.get(id) ?? []
    group.push({ lat, lng })
    points.set(id, group)
  }
  const anchors = selectedSegmentIds.flatMap((id) => points.get(id) ?? [])
  if (anchors.length === 0) return []

  const ranked: NearbyPoleSegment[] = []
  for (const segment of segments) {
    const id = segment.segment_id
    if (!id || selected.has(id)) continue
    const candidates = points.get(id)
    if (!candidates) continue
    let nearest = Infinity
    for (const point of candidates) {
      for (const anchor of anchors) nearest = Math.min(nearest, distanceKm(anchor, point))
    }
    if (Number.isFinite(nearest) && nearest <= (radiusKm ?? Infinity)) {
      ranked.push({ segmentId: id, distanceKm: nearest, poleCount: segment.pole_count, lengthM: segment.length_m })
    }
  }
  return ranked.sort((a, b) => a.distanceKm - b.distanceKm || b.poleCount - a.poleCount ||
    a.segmentId.length - b.segmentId.length || a.segmentId.localeCompare(b.segmentId))
}

/** Chiều dài tuyến luôn theo km, một chữ số thập phân. */
export const formatSegmentLength = (meters: number): string =>
  `${(meters / 1000).toFixed(1).replace('.', ',')} km`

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
