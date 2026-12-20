import type { CabinetListItem } from '../types/assets/cabinets'
import type { FeederListItem } from '../types/assets/feeders'
import type { PoleListItem } from '../types/assets/poles'

export interface CabinetSuggestion {
  /** Tủ nên chọn sẵn; '' khi không đủ căn cứ */
  cabinetId: string
  /** Mạch được nhiều cột của tuyến dùng nhất trong tủ đó; '' khi chưa có */
  feederId: string
  /** Số cột của tuyến mà mỗi tủ đang cấp */
  poleCounts: Map<string, number>
  /** Tủ có liên quan tới tuyến đứng trước: đang cấp nhiều cột nhất, rồi tủ đặt trên tuyến */
  sorted: CabinetListItem[]
}

/**
 * Gợi ý tủ cho một tuyến. Ưu tiên tủ đang cấp nhiều cột nhất trên tuyến; tuyến chưa có cột thì lấy tủ đặt
 * trên tuyến, và chỉ khi có đúng một tủ như vậy.
 */
export function suggestCabinet(
  segmentId: string,
  cabinets: CabinetListItem[],
  poles: PoleListItem[],
  feeders: FeederListItem[]
): CabinetSuggestion {
  const cabinetIds = new Set(cabinets.map((c) => c.cabinet_id))
  const cabinetOfFeeder = new Map(feeders.map((f) => [f.feeder_id, f.cabinet?.cabinet_id]))
  const poleCounts = new Map<string, number>()
  const feederCounts = new Map<string, number>()

  if (segmentId) {
    for (const pole of poles) {
      if (pole.segment_id !== segmentId) continue
      const cabinetId = pole.cabinet_id || cabinetOfFeeder.get(pole.feeder_id ?? '')
      if (!cabinetId || !cabinetIds.has(cabinetId)) continue
      poleCounts.set(cabinetId, (poleCounts.get(cabinetId) ?? 0) + 1)
      if (pole.feeder_id) feederCounts.set(pole.feeder_id, (feederCounts.get(pole.feeder_id) ?? 0) + 1)
    }
  }

  const placed = (c: CabinetListItem) => (segmentId && c.segment_id === segmentId ? 1 : 0)
  const count = (c: CabinetListItem) => poleCounts.get(c.cabinet_id ?? '') ?? 0
  const sorted = [...cabinets].sort((a, b) => count(b) - count(a) || placed(b) - placed(a))

  const onSegment = cabinets.filter(placed)
  const top = sorted[0]
  const cabinetId =
    (top && count(top) > 0 ? top.cabinet_id : onSegment.length === 1 ? onSegment[0].cabinet_id : '') || ''

  let feederId = ''
  for (const [id, n] of feederCounts) {
    if (cabinetOfFeeder.get(id) === cabinetId && n > (feederCounts.get(feederId) ?? 0)) feederId = id
  }

  return { cabinetId, feederId, poleCounts, sorted }
}
