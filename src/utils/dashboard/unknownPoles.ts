import type { PoleListItem } from '../../types/assets/poles'

/** Backend chặn phiếu `pole_gps_update` quá 200 cột (PG-2) */
export const MAX_POLES_PER_GPS_ORDER = 200

export interface UnknownPoleRow {
  poleId: string
  missingGps: boolean
  /** Đang nằm trong một phiếu cập nhật vị trí chưa đóng */
  busy: boolean
}

/**
 * Cột chưa quét của một tuyến. `GET /map/poles` không trả cột thiếu GPS nên phải ghép với danh sách cột thiếu GPS.
 * Thứ tự: thiếu GPS, rồi có GPS nhưng chưa có trạng thái, cột đang có phiếu xuống cuối.
 */
export function buildUnknownPoleRows(
  segmentId: string,
  unlocatedPoles: PoleListItem[],
  locatedPoleIds: string[],
  busyPoleIds: string[]
): UnknownPoleRow[] {
  const busy = new Set(busyPoleIds)
  const missing = unlocatedPoles
    .filter((p) => p.segment_id === segmentId)
    .map((p) => p.pole_id)
    .filter((id): id is string => Boolean(id))
  const missingSet = new Set(missing)
  const rows = [...missingSet, ...locatedPoleIds.filter((id) => !missingSet.has(id))].map((poleId) => ({
    poleId,
    missingGps: missingSet.has(poleId),
    busy: busy.has(poleId),
  }))
  return [...rows.filter((r) => !r.busy), ...rows.filter((r) => r.busy)]
}
