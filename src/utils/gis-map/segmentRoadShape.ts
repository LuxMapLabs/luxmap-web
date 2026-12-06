/**
 * Hình tuyến là con đường thật, không phải dây nối các cột.
 *
 * Tuyến có thể mang một trong hai loại hình:
 * - **Đường nối cột**: bản nháp web dựng từ các cột (mọi cột nằm đúng trên một đỉnh của đường). Web được dựng lại
 *   khi cột đổi, như trước.
 * - **Hình thật**: lấy theo đường của bản đồ nền hoặc vẽ tay, cột đứng bên lề nên không trùng đỉnh. Web không bao giờ
 *   dựng lại hình này từ cột; cột phải nằm trong hành lang khảo sát quanh nó.
 */
import {
  calculateDistanceMeters,
  calculateRouteLengthMeters,
  parseLineStringWkt,
  snapPointToPolyline,
} from './routeUtils'
import { ROUTE_CORRIDOR_M } from './poleMove'
import { polesFarFromLine } from './segmentReshape'
import {
  VERTEX_MATCH_METERS,
  buildSegmentGeometry,
  deriveInitialOrder,
  orderPolesAlongLine,
  reconcileRoute,
  type OrderedPole,
} from './segmentPoleOrder'

type LngLat = [number, number]

/**
 * Hình đang lưu là hình thật (không phải đường nối cột).
 * `poles`: các cột có GPS của tuyến, ở vị trí đang lưu (trước khi sửa). Chưa có hình thì false.
 */
export const isRoadShape = (poles: OrderedPole[], geomWkt: string | null | undefined): boolean => {
  const line = typeof geomWkt === 'string' ? parseLineStringWkt(geomWkt) : []
  if (line.length < 2) return false
  // Dưới 2 cột thì không dựng được đường nào từ cột, nên đường đang có là hình thật
  if (poles.length < 2) return true
  // Đầu / cuối kéo dài ra ngoài cột đầu / cột cuối (đoạn đường không có cột) thì không còn là dây nối cột
  const atPole = (vertex: LngLat) => poles.some((p) => calculateDistanceMeters(p.coord, vertex) <= VERTEX_MATCH_METERS)
  if (!atPole(line[0]) || !atPole(line[line.length - 1])) return true
  return !deriveInitialOrder(poles, geomWkt).exact
}

/**
 * Đường của tuyến sau khi các cột đổi thành `current`: hình thật thì giữ nguyên;
 * đường nối cột (hoặc chưa có hình) thì chạy theo cột, giữ điểm uốn đã đặt. Chưa đủ 2 cột thì rỗng.
 */
export const segmentLineAfter = (
  previous: OrderedPole[],
  geomWkt: string | null | undefined,
  current: OrderedPole[]
): { roadShape: boolean; line: LngLat[] } => {
  if (isRoadShape(previous, geomWkt)) return { roadShape: true, line: parseLineStringWkt(geomWkt) }
  const geometry = buildSegmentGeometry(reconcileRoute(previous, geomWkt, current))
  return { roadShape: false, line: geometry ? parseLineStringWkt(geometry.geomWkt) : [] }
}

/** Mã các cột nằm ngoài hành lang quanh hình thật của tuyến. */
export const polesOffRoadShape = (poles: ReadonlyArray<{ label: string; coord: LngLat }>, line: LngLat[]): string[] =>
  polesFarFromLine(poles, line, ROUTE_CORRIDOR_M)

/** Câu báo khi còn cột nằm xa hình thật của tuyến. */
export const offRoadShapeMessage = (labels: string[]): string => {
  const shown = labels.slice(0, 5).join(', ') + (labels.length > 5 ? '…' : '')
  return (
    `${labels.length} cột nằm cách hình tuyến quá ${ROUTE_CORRIDOR_M} m (${shown}). ` +
    'Tuyến đã có hình theo con đường nên hình không chạy theo cột. Đặt cột sát đường hơn, hoặc uốn lại hình tuyến ở ' +
    'form "Sửa tuyến" (Quản lý tài sản) bằng cách kéo chấm trắng trên bản đồ.'
  )
}

/** Hình dài hơn chuỗi cột nối nhau quá tỉ lệ này (và dư quá ngần này mét) thì nghi đi vòng / quay ngược. */
const DETOUR_RATIO = 1.15
const DETOUR_EXTRA_M = 60

/**
 * Cảnh báo (không chặn) khi hình mới dài hơn nhiều so với chuỗi cột của tuyến: thường là bấm nhầm sang nét đường song song
 * nên máy đi vòng qua ngã tư rồi quay ngược, hoặc kéo một chấm ra xa. Cột vẫn nằm trong 25 m nên luật hành lang không bắt được.
 */
export const roadShapeDetourMessage = (line: LngLat[], poles: OrderedPole[]): string | null => {
  if (line.length < 2 || poles.length < 2) return null
  const ordered = orderPolesAlongLine(poles, line)
  let chain = 0
  for (let i = 1; i < ordered.length; i++) chain += calculateDistanceMeters(ordered[i - 1].coord, ordered[i].coord)
  const shape = calculateRouteLengthMeters(line)
  if (shape <= chain * DETOUR_RATIO || shape - chain < DETOUR_EXTRA_M) return null
  const fmt = (m: number) => `${Math.round(m).toLocaleString('vi-VN')} m`
  return (
    `Hình dài ${fmt(shape)} nhưng các cột của tuyến nối nhau chỉ dài ${fmt(chain)}. Có thể hình đi vòng hoặc quay ngược ` +
    '(bấm nhầm sang nét đường song song, hoặc kéo một chấm ra xa). Xem lại trên bản đồ; đúng rồi thì cứ lưu.'
  )
}

/**
 * Tính vị trí dọc tuyến `base` của `coord` (m), có mở rộng tuyến tính ra ngoài 2 đầu mút
 * để phân biệt điểm nằm trước `base[0]` hoặc sau `base[last]` khi đỉnh cột đầu/cuối vừa bị lược khỏi `base`.
 */
const alongLineExtended = (coord: LngLat, base: LngLat[], totalLen: number): {
  along: number
  snappedPoint: LngLat
} => {
  const snap = snapPointToPolyline(coord, base)
  if (snap.accumulatedDist <= 1e-6) {
    const a = base[0]
    const b = base[1]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const lenSq = dx * dx + dy * dy
    if (lenSq > 0) {
      const t = ((coord[0] - a[0]) * dx + (coord[1] - a[1]) * dy) / lenSq
      if (t < 0) {
        return {
          along: t * calculateDistanceMeters(a, b),
          snappedPoint: snap.snappedPoint,
        }
      }
    }
  }
  if (snap.accumulatedDist >= totalLen - 1e-6) {
    const a = base[base.length - 2]
    const b = base[base.length - 1]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const lenSq = dx * dx + dy * dy
    if (lenSq > 0) {
      const t = ((coord[0] - b[0]) * dx + (coord[1] - b[1]) * dy) / lenSq
      if (t > 0) {
        return {
          along: totalLen + t * calculateDistanceMeters(a, b),
          snappedPoint: snap.snappedPoint,
        }
      }
    }
  }
  return { along: snap.accumulatedDist, snappedPoint: snap.snappedPoint }
}

/**
 * Cập nhật hình tuyến khi dời cột `poleId` tới `newCoord`:
 * - Nếu tuyến có đỉnh trùng cột đang dời (<= VERTEX_MATCH_METERS) và chấm đích chưa vượt qua cột kề:
 *   chỉ thay đỉnh đó bằng `newCoord`, giữ nguyên mọi đỉnh và điểm uốn khác trên tuyến.
 * - Ngược lại (tuyến hình thật không có đỉnh trùng cột, hoặc kéo vượt qua cột kề):
 *   thay đoạn tuyến nằm giữa hai cột kề MỚI bằng 2 đoạn đi qua `newCoord`, giữ nguyên phần ngoài.
 * Trả `null` nếu tuyến < 2 đỉnh, không tìm thấy `poleId` trong `poles`, hoặc không cắt được.
 */
export const spliceRouteAroundPole = (
  line: LngLat[],
  poles: OrderedPole[],
  poleId: string,
  newCoord: LngLat
): LngLat[] | null => {
  if (line.length < 2 || !poleId) return null
  const oldPole = poles.find((p) => p.id === poleId)
  if (!oldPole) return null

  const ownIdxSet = new Set<number>()
  line.forEach((v, i) => {
    if (calculateDistanceMeters(v, oldPole.coord) <= VERTEX_MATCH_METERS) {
      ownIdxSet.add(i)
    }
  })

  // Bỏ đỉnh của chính cột đang dời trên tuyến nối cột (tuyến hình thật không có đỉnh trùng cột nên giữ nguyên)
  const base = line.filter((_, i) => !ownIdxSet.has(i))
  if (base.length < 2) return null

  const vertexAlong: number[] = [0]
  for (let i = 1; i < base.length; i++) {
    vertexAlong.push(vertexAlong[i - 1] + calculateDistanceMeters(base[i - 1], base[i]))
  }
  const totalLen = vertexAlong[vertexAlong.length - 1]

  const others = poles
    .filter((p) => p.id !== poleId)
    .map((p) => {
      const proj = alongLineExtended(p.coord, base, totalLen)
      return {
        pole: p,
        along: proj.along,
        snappedPoint: proj.snappedPoint,
      }
    })
    .sort((a, b) => a.along - b.along)

  const dAlong = alongLineExtended(newCoord, base, totalLen).along

  let prev: (typeof others)[number] | null = null
  let next: (typeof others)[number] | null = null
  for (const item of others) {
    if (item.along <= dAlong) {
      prev = item
    } else if (!next) {
      next = item
    }
  }

  // Nhánh giữ điểm uốn: có đỉnh của chính cột trên tuyến và không kéo vượt qua cột kề
  if (ownIdxSet.size > 0) {
    const oldOrdered = orderPolesAlongLine(poles, line)
    const oldIdx = oldOrdered.findIndex((p) => p.id === poleId)
    const oldPrevId = oldIdx > 0 ? oldOrdered[oldIdx - 1].id : null
    const oldNextId =
      oldIdx !== -1 && oldIdx < oldOrdered.length - 1 ? oldOrdered[oldIdx + 1].id : null

    if ((prev?.pole.id ?? null) === oldPrevId && (next?.pole.id ?? null) === oldNextId) {
      const firstOwnIdx = Math.min(...ownIdxSet)
      const replaced: LngLat[] = []
      const pushReplaced = (pt: LngLat) => {
        if (
          replaced.length === 0 ||
          calculateDistanceMeters(replaced[replaced.length - 1], pt) >= 0.5
        ) {
          replaced.push(pt)
        }
      }
      for (let i = 0; i < line.length; i++) {
        if (i === firstOwnIdx) {
          pushReplaced(newCoord)
        } else if (!ownIdxSet.has(i)) {
          pushReplaced(line[i])
        }
      }
      if (replaced.length >= 2) return replaced
    }
  }

  const aPoint: LngLat = prev ? prev.snappedPoint : base[0]
  const aAlong = prev ? Math.max(0, Math.min(totalLen, prev.along)) : 0

  const bPoint: LngLat = next ? next.snappedPoint : base[base.length - 1]
  const bAlong = next ? Math.max(0, Math.min(totalLen, next.along)) : totalLen

  if (prev && next && aAlong >= bAlong) return null

  const result: LngLat[] = []
  const pushDedup = (pt: LngLat) => {
    if (result.length === 0 || calculateDistanceMeters(result[result.length - 1], pt) >= 0.5) {
      result.push(pt)
    }
  }

  if (prev) {
    for (let i = 0; i < base.length; i++) {
      if (vertexAlong[i] < aAlong) {
        pushDedup(base[i])
      } else {
        break
      }
    }
    pushDedup(aPoint)
  }

  pushDedup(newCoord)

  if (next) {
    pushDedup(bPoint)
    for (let i = 0; i < base.length; i++) {
      if (vertexAlong[i] > bAlong) {
        pushDedup(base[i])
      }
    }
  }

  return result.length >= 2 ? result : null
}

/**
 * Thêm cột mới vào tuyến hình thật: ghép lần lượt từng cột vào khúc giữa hai cột kề (như dời cột ở form sửa),
 * phần còn lại của hình giữ nguyên. Cột mới nằm ngoài cột đầu / cột cuối mà còn sát đường (<= 25 m) thì không ghép,
 * để không cắt mất phần đường phía ngoài; xa hơn thì ghép (đường đi tới cột), vì backend chặn lưu tuyến khi
 * có cột cách hình quá 25 m.
 * `poles`: cột đang có của tuyến; `added`: cột mới (id tạm, khác id cột cũ).
 * Trả `null` nếu không ghép được cột nào, để giữ nguyên hình.
 */
export const spliceNewPolesIntoRoute = (
  line: LngLat[],
  poles: OrderedPole[],
  added: OrderedPole[]
): LngLat[] | null => {
  let current = line
  let spliced = false
  const known = [...poles]
  for (const pole of added) {
    const order = orderPolesAlongLine([...known, pole], current)
    const idx = order.findIndex((p) => p.id === pole.id)
    const atEnd = idx <= 0 || idx >= order.length - 1
    const nearLine = snapPointToPolyline(pole.coord, current).distMeters <= ROUTE_CORRIDOR_M
    if (!(atEnd && nearLine)) {
      const next = spliceRouteAroundPole(current, [...known, pole], pole.id, pole.coord)
      if (next) {
        current = next
        spliced = true
      }
    }
    known.push(pole)
  }
  return spliced ? current : null
}
