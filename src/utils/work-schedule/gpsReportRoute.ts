/**
 * Hình tuyến khi Quản lý duyệt báo cáo GPS cột (phiếu `pole_gps_update`).
 *
 * Hình tuyến là chuỗi điểm; mỗi điểm hoặc gắn với một cột báo cáo (`poleId`), hoặc là điểm uốn.
 * Kéo cột thì điểm của cột di chuyển, tuyến đi theo. Khi Duyệt, hình tuyến được lưu TRƯỚC rồi mới nghiệm thu,
 * nên các quy tắc của backend được đo trên tuyến mới này.
 */
import type { PoleListItem } from '../../types/assets/poles'
import type { SegmentListItem } from '../../types/assets/segments'
import { calculateDistanceMeters } from '../gis-map/routeUtils'
import { orderPolesByChain, VERTEX_MATCH_METERS } from '../gis-map/segmentPoleOrder'
import { ROUTE_CORRIDOR_M } from '../gis-map/poleMove'

export type LngLat = [number, number]

export interface GpsRouteNode {
  /** Có giá trị khi điểm này là một cột báo cáo; không có là điểm uốn. */
  poleId?: string
  coord: LngLat
}

export interface PoleRef {
  id: string
  coord: LngLat
}

/** Dữ liệu gốc lúc Quản lý lưu bản tạm trong Xem GIS; gốc đổi thì bản tạm không còn dùng được. */
export interface GpsDraftBase {
  /** Hình tuyến đang lưu trên hệ thống lúc đó (rỗng nếu tuyến chưa có hình) */
  line: LngLat[]
  /** GPS kỹ sư gửi lúc đó */
  poles: PoleRef[]
}

/** Cột báo cáo: GPS kỹ sư gửi và vị trí hiện tại (đã kéo hoặc chưa). */
export interface ReportedPoleRef {
  id: string
  engineerCoord: LngLat
  coord: LngLat
}

export interface GpsRouteIssue {
  poleId: string
  kind: 'engineer_off_route' | 'pole_off_route' | 'too_close' | 'near_pole' | 'far_moved'
  distM: number
  otherId?: string
}

export const MIN_POLE_CLEARANCE_M = 2
/** Hai cột cách nhau từ `MIN_POLE_CLEARANCE_M` tới dưới mức này thì cảnh báo (không chặn): trên bản đồ trông như chồng nhau. */
export const NEAR_POLE_WARNING_M = 5
/** Cột bị dời xa hơn mức này so với GPS kỹ sư thì cảnh báo (không chặn). */
export const FAR_MOVE_WARNING_M = 30
const DUPLICATE_VERTEX_M = 0.05

const M_PER_DEG = (6371000 * Math.PI) / 180

/** Chiếu `p` lên đoạn `ab` trong hệ mét cục bộ; `t` không bị kẹp để biết điểm nằm ngoài hai đầu. */
const projectOnEdge = (p: LngLat, a: LngLat, b: LngLat): { t: number; distM: number } => {
  const kx = M_PER_DEG * Math.cos((a[1] * Math.PI) / 180)
  const dx = (b[0] - a[0]) * kx
  const dy = (b[1] - a[1]) * M_PER_DEG
  const px = (p[0] - a[0]) * kx
  const py = (p[1] - a[1]) * M_PER_DEG
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : (px * dx + py * dy) / len2
  const tc = Math.max(0, Math.min(1, t))
  return { t, distM: Math.hypot(px - tc * dx, py - tc * dy) }
}

/** Khoảng cách (mét) từ một điểm tới đường gấp khúc. */
export const distanceToLineM = (p: LngLat, line: LngLat[]): number => {
  if (line.length === 0) return Infinity
  if (line.length === 1) return calculateDistanceMeters(p, line[0])
  let best = Infinity
  for (let i = 0; i < line.length - 1; i++) {
    best = Math.min(best, projectOnEdge(p, line[i], line[i + 1]).distM)
  }
  return best
}

const SAME_COORD_M = 0.01
const isSameCoords = (a: LngLat[], b: LngLat[]): boolean =>
  a.length === b.length && a.every((c, i) => calculateDistanceMeters(c, b[i]) < SAME_COORD_M)

/** Kỹ sư đã gửi GPS khác với lúc lưu bản tạm (nộp lại sau yêu cầu làm lại). */
export const isGpsReportChanged = (base: GpsDraftBase, reported: PoleRef[]): boolean =>
  base.poles.length !== reported.length ||
  base.poles.some((p) => {
    const now = reported.find((r) => r.id === p.id)
    return !now || !isSameCoords([p.coord], [now.coord])
  })

/**
 * Hình tuyến trên hệ thống đã khác lúc lưu bản tạm (vừa duyệt phiếu khác cùng tuyến).
 * Trùng với chính tuyến tạm thì không tính: lần Duyệt trước đã lưu được tuyến nhưng nghiệm thu lỗi.
 */
export const isStoredLineChanged = (base: GpsDraftBase, line: LngLat[], draftRoute?: GpsRouteNode[]): boolean =>
  !isSameCoords(base.line, line) && !(draftRoute && isSameCoords(routeLine(draftRoute), line))

/** Cột của tuyến khác trong bán kính này quanh tuyến hoặc quanh GPS kỹ sư gửi thì hiện và đưa vào kiểm tra khoảng cách. */
export const NEIGHBOR_RADIUS_M = 50

export interface NearbyPole extends PoleRef {
  segmentId: string | null
}

/**
 * Cột đã có GPS thuộc tuyến khác (hoặc chưa phân tuyến) nằm gần tuyến `line` hoặc gần một trong các `anchors`
 * (GPS kỹ sư gửi). Dùng chung cho popup Xem GIS và bước Duyệt để hai nơi chặn giống nhau.
 */
export const nearbyOtherSegmentPoles = (params: {
  assetPoles: PoleListItem[]
  segmentId: string
  excludeIds: ReadonlySet<string>
  anchors: LngLat[]
  line: LngLat[]
  radiusM?: number
}): NearbyPole[] => {
  const { assetPoles, segmentId, excludeIds, anchors, line, radiusM = NEIGHBOR_RADIUS_M } = params
  if (anchors.length === 0 && line.length === 0) return []
  return assetPoles.flatMap((p) => {
    if (!p.pole_id || p.segment_id === segmentId || excludeIds.has(p.pole_id)) return []
    const lat = p.location?.lat
    const lng = p.location?.lng
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return []
    const coord: LngLat = [lng, lat]
    const isNear =
      anchors.some((a) => calculateDistanceMeters(a, coord) <= radiusM) ||
      (line.length > 0 && distanceToLineM(coord, line) <= radiusM)
    return isNear ? [{ id: p.pole_id, coord, segmentId: p.segment_id }] : []
  })
}

/** Mã cột kèm tuyến của nó, để thông báo về cột tuyến khác nói rõ đó là cột nào. */
export const withSegmentLabel = (poleCode: string, segmentId: string | null, segments: SegmentListItem[]): string => {
  if (!segmentId) return `${poleCode} (chưa phân tuyến)`
  const seg = segments.find((s) => s.segment_id === segmentId)
  return `${poleCode} (tuyến ${seg?.external_ref || seg?.segment_name || segmentId})`
}

export const movePoleNode = (nodes: GpsRouteNode[], poleId: string, coord: LngLat): GpsRouteNode[] =>
  nodes.map((n) => (n.poleId === poleId ? { poleId, coord } : n))

/**
 * Đưa một cột báo cáo vào tuyến. Tuyến có đỉnh ở vị trí cũ của cột thì thay đỉnh đó;
 * không thì chèn vào chỗ gần nhất (nằm ngoài hai đầu tuyến thì nối dài tuyến).
 */
export const insertPoleNode = (
  nodes: GpsRouteNode[],
  poleId: string,
  coord: LngLat,
  oldCoord?: LngLat
): GpsRouteNode[] => {
  if (nodes.some((n) => n.poleId === poleId)) return movePoleNode(nodes, poleId, coord)
  if (nodes.length < 2) return [...nodes, { poleId, coord }]

  if (oldCoord) {
    const at = nodes.findIndex(
      (n) => !n.poleId && calculateDistanceMeters(n.coord, oldCoord) <= VERTEX_MATCH_METERS
    )
    if (at >= 0) return nodes.map((n, i) => (i === at ? { poleId, coord } : n))
  }

  let bestEdge = 0
  let bestT = 0
  let bestDist = Infinity
  for (let i = 0; i < nodes.length - 1; i++) {
    const { t, distM } = projectOnEdge(coord, nodes[i].coord, nodes[i + 1].coord)
    if (distM < bestDist) {
      bestDist = distM
      bestEdge = i
      bestT = t
    }
  }
  if (bestEdge === 0 && bestT < 0) return [{ poleId, coord }, ...nodes]
  if (bestEdge === nodes.length - 2 && bestT > 1) return [...nodes, { poleId, coord }]
  return [...nodes.slice(0, bestEdge + 1), { poleId, coord }, ...nodes.slice(bestEdge + 1)]
}

/**
 * Tuyến ban đầu khi mở Xem GIS (hoặc khi Duyệt mà Quản lý chưa mở): tuyến đang lưu có chèn các cột báo cáo.
 * Tuyến chưa có hình thì nối các cột của tuyến (cột khác có GPS + cột báo cáo) theo chuỗi gần nhất.
 * `reported[].oldCoord`: vị trí đang lưu trên bản đồ của cột báo cáo (nếu có).
 */
export const buildInitialRoute = (
  baseLine: LngLat[],
  otherPoles: PoleRef[],
  reported: Array<PoleRef & { oldCoord?: LngLat }>
): GpsRouteNode[] => {
  if (baseLine.length >= 2) {
    let nodes: GpsRouteNode[] = dedupeLine(baseLine).map((coord) => ({ coord }))
    reported.forEach((r) => {
      nodes = insertPoleNode(nodes, r.id, r.coord, r.oldCoord)
    })
    return nodes
  }
  const reportedIds = new Set(reported.map((r) => r.id))
  const ordered = orderPolesByChain([
    ...otherPoles.filter((p) => !reportedIds.has(p.id)),
    ...reported.map((r) => ({ id: r.id, coord: r.coord })),
  ])
  return ordered.map((p) => (reportedIds.has(p.id) ? { poleId: p.id, coord: p.coord } : { coord: p.coord }))
}

/** Bỏ đỉnh trùng liên tiếp để WKT hợp lệ. */
export const dedupeLine = (line: LngLat[]): LngLat[] =>
  line.filter((pt, i) => i === 0 || calculateDistanceMeters(line[i - 1], pt) >= DUPLICATE_VERTEX_M)

export const routeLine = (nodes: GpsRouteNode[]): LngLat[] => dedupeLine(nodes.map((n) => n.coord))

/** Góc quay đầu (giữa hướng cạnh trước và cạnh sau) lớn hơn ~150° là tuyến đi lùi. */
const REVERSAL_COS = -0.866
/** Cạnh ngắn hơn mức này không xét hướng (nhiễu khi đặt hai đỉnh gần trùng). */
const MIN_EDGE_FOR_TURN_M = 1
/** Hai cạnh không liền nhau cách nhau dưới mức này là cắt nhau hoặc đè lên nhau. */
const OVERLAP_M = 0.5
/** Bỏ qua cặp cạnh chỉ cách nhau một quãng tuyến ngắn hơn mức này (góc cua gắt hợp lệ). */
const OVERLAP_SKIP_PATH_M = 2

type XY = [number, number]

const toLocalXY = (line: LngLat[]): XY[] => {
  if (line.length === 0) return []
  const kx = M_PER_DEG * Math.cos((line[0][1] * Math.PI) / 180)
  return line.map((p) => [(p[0] - line[0][0]) * kx, (p[1] - line[0][1]) * M_PER_DEG])
}

const pointSegDist = (p: XY, a: XY, b: XY): number => {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

const segSegDist = (a: XY, b: XY, c: XY, d: XY): number => {
  const d1 = cross(c, d, a)
  const d2 = cross(c, d, b)
  const d3 = cross(a, b, c)
  const d4 = cross(a, b, d)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0
  return Math.min(pointSegDist(a, c, d), pointSegDist(b, c, d), pointSegDist(c, a, b), pointSegDist(d, a, b))
}

/**
 * Tuyến "rối": có chỗ quay đầu đi lùi, hoặc hai cạnh không liền nhau cắt / đè lên nhau.
 * Hay gặp khi hình tuyến đang lưu được vẽ bằng cách bấm điểm lệch thứ tự (đoạn bám đường phải đi vào rồi quay ra).
 */
export const isTangledRoute = (line: LngLat[]): boolean => {
  const pts = toLocalXY(dedupeLine(line))
  if (pts.length < 3) return false
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))

  for (let i = 1; i < pts.length - 1; i++) {
    const l1 = lens[i - 1]
    const l2 = lens[i]
    if (l1 < MIN_EDGE_FOR_TURN_M || l2 < MIN_EDGE_FOR_TURN_M) continue
    const dot =
      (pts[i][0] - pts[i - 1][0]) * (pts[i + 1][0] - pts[i][0]) + (pts[i][1] - pts[i - 1][1]) * (pts[i + 1][1] - pts[i][1])
    if (dot / (l1 * l2) < REVERSAL_COS) return true
  }

  for (let i = 0; i < lens.length; i++) {
    let between = 0
    for (let j = i + 2; j < lens.length; j++) {
      between += lens[j - 1]
      if (between < OVERLAP_SKIP_PATH_M) continue
      if (segSegDist(pts[i], pts[i + 1], pts[j], pts[j + 1]) < OVERLAP_M) return true
    }
  }
  return false
}

const pathLength = (pts: LngLat[]): number =>
  pts.slice(1).reduce((sum, p, i) => sum + calculateDistanceMeters(pts[i], p), 0)

/**
 * Nối lại tuyến từ đầu: bỏ mọi điểm uốn, nối các cột báo cáo theo đường ngắn nhất giữa hai đầu mút.
 * Hai đầu mút là hai điểm xa nhau nhất trong các đỉnh hiện có (điểm uốn lẫn cột), đầu nào gần đầu tuyến cũ thì làm đầu:
 * tuyến vẽ đi lùi thường có đỉnh đầu / cuối đang lưu nằm giữa đường, giữ nguyên chúng thì tuyến gọn vẫn phải quay đầu.
 * Thứ tự cột: láng giềng gần nhất từ đầu mút, rồi gỡ chỗ cắt nhau bằng 2-opt (hai đầu cố định).
 */
const rejoinRoute = (nodes: GpsRouteNode[]): GpsRouteNode[] => {
  let ia = 0
  let ib = nodes.length - 1
  let farthest = -1
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const dist = calculateDistanceMeters(nodes[i].coord, nodes[j].coord)
      if (dist > farthest) {
        farthest = dist
        ia = i
        ib = j
      }
    }
  }
  const head = nodes[0].coord
  if (calculateDistanceMeters(nodes[ib].coord, head) < calculateDistanceMeters(nodes[ia].coord, head)) {
    ;[ia, ib] = [ib, ia]
  }
  const start = nodes[ia]
  const end = nodes[ib]
  const remaining = nodes.filter((n, i) => i !== ia && i !== ib && n.poleId)

  const ordered: GpsRouteNode[] = []
  let cur = start.coord
  while (remaining.length > 0) {
    let best = 0
    remaining.forEach((n, i) => {
      if (calculateDistanceMeters(cur, n.coord) < calculateDistanceMeters(cur, remaining[best].coord)) best = i
    })
    const [next] = remaining.splice(best, 1)
    ordered.push(next)
    cur = next.coord
  }

  const path = [start, ...ordered, end]
  const d = (a: GpsRouteNode, b: GpsRouteNode) => calculateDistanceMeters(a.coord, b.coord)
  for (let improved = true, guard = 0; improved && guard < 100; guard++) {
    improved = false
    for (let i = 1; i < path.length - 2; i++) {
      for (let k = i + 1; k < path.length - 1; k++) {
        const delta = d(path[i - 1], path[k]) + d(path[i], path[k + 1]) - d(path[i - 1], path[i]) - d(path[k], path[k + 1])
        if (delta < -1e-6) {
          path.splice(i, k - i + 1, ...path.slice(i, k + 1).reverse())
          improved = true
        }
      }
    }
  }
  return path
}

/** Cho tuyến đi qua từng cột đang cách tuyến quá `limitM`, cột xa nhất trước, tới khi mọi cột đều nằm trong mức đó. */
const followPoles = (nodes: GpsRouteNode[], poles: PoleRef[], limitM: number): GpsRouteNode[] => {
  let route = nodes
  for (let i = 0; i < poles.length; i++) {
    const line = routeLine(route)
    const [farthest] = poles
      .map((p) => ({ ...p, distM: distanceToLineM(p.coord, line) }))
      .sort((a, b) => b.distM - a.distM)
    if (farthest.distM <= limitM) break
    // Cột có sẵn chỉ thành điểm uốn, không thành cột báo cáo
    route = insertPoleNode(route, farthest.id, farthest.coord).map((n) => (n.poleId === farthest.id ? { coord: n.coord } : n))
  }
  return route
}

/** Khi nối lại tuyến từ đầu, cột khác của tuyến cách đường nối quá mức này thì tuyến phải đi qua cột đó. */
const REJOIN_TOLERANCE_M = 10

/**
 * Làm gọn tuyến theo cột. Thường tuyến rối vì cột báo cáo bị kéo vượt qua đỉnh bên cạnh: gỡ các cột đó ra rồi đặt lại
 * vào đúng chỗ dọc đường, giữ nguyên các điểm uốn. Nếu bản thân hình tuyến đã đi lùi thì nối lại từ đầu.
 * Cả hai cách đều cho tuyến đi theo các cột có sẵn (`otherPoles`), để đoạn đường cong không bị nối tắt.
 */
export const tidyRoute = (nodes: GpsRouteNode[], otherPoles: PoleRef[] = []): GpsRouteNode[] => {
  if (nodes.length < 3) return nodes
  const bends = nodes.filter((n) => !n.poleId)
  if (bends.length >= 2) {
    const reseated = followPoles(
      nodes.reduce((acc, n) => (n.poleId ? insertPoleNode(acc, n.poleId, n.coord) : acc), bends),
      otherPoles,
      ROUTE_CORRIDOR_M
    )
    if (!isTangledRoute(routeLine(reseated))) return reseated
  }
  return followPoles(rejoinRoute(nodes), otherPoles, REJOIN_TOLERANCE_M)
}

/** Chiều dài tuyến (mét), để báo cho Quản lý biết làm gọn rút ngắn bao nhiêu. */
export const routeLengthM = (nodes: GpsRouteNode[]): number => pathLength(routeLine(nodes))

/**
 * Kiểm tra trước khi lưu hình tuyến và nghiệm thu:
 * - GPS kỹ sư của cột báo cáo cách tuyến mới ≤ 25 m (verify đo đúng tọa độ này).
 * - `corridorPoles`: các cột khác của tuyến đang có vị trí trên bản đồ (kể cả vị trí cũ của cột báo cáo) cách tuyến mới ≤ 25 m
 *   (lưu hình tuyến bị từ chối nếu không).
 * - Cột báo cáo cách cột báo cáo khác và `clearancePoles` (cột cũ của tuyến và cột tuyến khác ở gần) ≥ 2 m;
 *   từ 2 m tới dưới 5 m thì cảnh báo (không chặn).
 * - Cảnh báo (không chặn) khi cột bị dời > 30 m so với GPS kỹ sư.
 */
export const checkGpsRoute = (params: {
  route: LngLat[]
  reported: ReportedPoleRef[]
  corridorPoles: PoleRef[]
  clearancePoles: PoleRef[]
}): GpsRouteIssue[] => {
  const { route, reported, corridorPoles, clearancePoles } = params
  const issues: GpsRouteIssue[] = []

  if (route.length >= 2) {
    reported.forEach((r) => {
      const distM = distanceToLineM(r.engineerCoord, route)
      if (distM > ROUTE_CORRIDOR_M) issues.push({ poleId: r.id, kind: 'engineer_off_route', distM })
    })
    corridorPoles.forEach((p) => {
      const distM = distanceToLineM(p.coord, route)
      if (distM > ROUTE_CORRIDOR_M) issues.push({ poleId: p.id, kind: 'pole_off_route', distM })
    })
  }

  const checkPair = (poleId: string, a: LngLat, otherId: string, b: LngLat) => {
    const distM = calculateDistanceMeters(a, b)
    if (distM < MIN_POLE_CLEARANCE_M) issues.push({ poleId, kind: 'too_close', distM, otherId })
    else if (distM < NEAR_POLE_WARNING_M) issues.push({ poleId, kind: 'near_pole', distM, otherId })
  }

  reported.forEach((r, i) => {
    for (let j = i + 1; j < reported.length; j++) {
      checkPair(r.id, r.coord, reported[j].id, reported[j].coord)
    }
    clearancePoles.forEach((p) => {
      if (p.id !== r.id) checkPair(r.id, r.coord, p.id, p.coord)
    })
    const movedM = calculateDistanceMeters(r.engineerCoord, r.coord)
    if (movedM > FAR_MOVE_WARNING_M) issues.push({ poleId: r.id, kind: 'far_moved', distM: movedM })
  })

  return issues
}

export const isBlockingIssue = (issue: GpsRouteIssue): boolean => issue.kind !== 'far_moved' && issue.kind !== 'near_pole'

const meters = (m: number) => `${m.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m`

export const gpsIssueMessage = (issue: GpsRouteIssue, label: (poleId: string) => string): string => {
  const pole = label(issue.poleId)
  switch (issue.kind) {
    case 'engineer_off_route':
      return `GPS kỹ sư gửi của cột ${pole} cách tuyến mới ${meters(issue.distM)}, vượt giới hạn ${ROUTE_CORRIDOR_M} m. Kéo cột hoặc điểm uốn để tuyến đi gần vị trí kỹ sư đo hơn`
    case 'pole_off_route':
      return `Cột ${pole} (vị trí đang lưu trên bản đồ) sẽ cách tuyến mới ${meters(issue.distM)}, vượt giới hạn ${ROUTE_CORRIDOR_M} m. Chỉnh điểm uốn để tuyến đi gần cột này hơn`
    case 'too_close':
      return `Cột ${pole} và cột ${label(issue.otherId ?? '')} quá sát nhau (${meters(issue.distM)} < ${MIN_POLE_CLEARANCE_M} m)`
    case 'near_pole':
      return `Cột ${pole} cách cột ${label(issue.otherId ?? '')} chỉ ${meters(issue.distM)} (dưới ${NEAR_POLE_WARNING_M} m), kiểm tra có phải cùng một cột không`
    case 'far_moved':
      return `Cột ${pole} bị dời ${meters(issue.distM)} so với GPS kỹ sư gửi, hãy kiểm tra lại`
  }
}
