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

/** Cột chưa quét kèm tuyến; `segmentId` null là cột chưa gán tuyến, backend không cho lập phiếu */
export interface UnknownPole extends UnknownPoleRow {
  segmentId: string | null
}

export interface UnknownPoleGroup {
  segmentId: string | null
  poles: UnknownPole[]
  /** Cột chưa nằm trong phiếu nào, đưa được vào phiếu mới */
  freePoleIds: string[]
}

/** Gom theo tuyến: tuyến nhiều cột chưa có phiếu đứng trước, cột chưa gán tuyến xuống cuối */
export function groupUnknownPoles(poles: UnknownPole[]): UnknownPoleGroup[] {
  const bySegment = new Map<string | null, UnknownPole[]>()
  for (const pole of poles) bySegment.set(pole.segmentId, [...(bySegment.get(pole.segmentId) ?? []), pole])
  return [...bySegment]
    .map(([segmentId, rows]) => ({
      segmentId,
      poles: rows,
      freePoleIds: rows.filter((p) => !p.busy).map((p) => p.poleId),
    }))
    .sort(
      (a, b) => Number(a.segmentId === null) - Number(b.segmentId === null) || b.freePoleIds.length - a.freePoleIds.length
    )
}
