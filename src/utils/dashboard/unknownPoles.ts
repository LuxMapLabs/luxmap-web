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
  unlocatedPoleIds: string[],
  locatedPoleIds: string[],
  busyPoleIds: string[]
): UnknownPoleRow[] {
  const busy = new Set(busyPoleIds)
  const missingSet = new Set(unlocatedPoleIds)
  const rows = [...missingSet, ...locatedPoleIds.filter((id) => !missingSet.has(id))].map((poleId) => ({
    poleId,
    missingGps: missingSet.has(poleId),
    busy: busy.has(poleId),
  }))
  return [...rows.filter((r) => !r.busy), ...rows.filter((r) => r.busy)]
}
