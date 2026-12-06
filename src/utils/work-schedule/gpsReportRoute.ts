/**
 * Hình tuyến khi Quản lý duyệt báo cáo GPS cột (phiếu `pole_gps_update`).
 *
 * Hình tuyến là chuỗi điểm; mỗi điểm hoặc gắn với một cột báo cáo (`poleId`), hoặc là điểm uốn.
 * Kéo cột thì điểm của cột di chuyển, tuyến đi theo. Khi Duyệt, hình tuyến được lưu TRƯỚC rồi mới nghiệm thu,
 * nên các quy tắc của backend được đo trên tuyến mới này.
 */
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

/** Cột báo cáo: GPS kỹ sư gửi và vị trí hiện tại (đã kéo hoặc chưa). */
export interface ReportedPoleRef {
  id: string
  engineerCoord: LngLat
  coord: LngLat
}

export interface GpsRouteIssue {
  poleId: string
  kind: 'engineer_off_route' | 'pole_off_route' | 'too_close' | 'far_moved'
  distM: number
  otherId?: string
}

export const MIN_POLE_CLEARANCE_M = 2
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

/**
 * Kiểm tra trước khi lưu hình tuyến và nghiệm thu:
 * - GPS kỹ sư của cột báo cáo cách tuyến mới ≤ 25 m (verify đo đúng tọa độ này).
 * - `corridorPoles`: các cột khác của tuyến đang có vị trí trên bản đồ (kể cả vị trí cũ của cột báo cáo) cách tuyến mới ≤ 25 m
 *   (lưu hình tuyến bị từ chối nếu không).
 * - Cột báo cáo cách cột báo cáo khác và `clearancePoles` ≥ 2 m.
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

  reported.forEach((r, i) => {
    for (let j = i + 1; j < reported.length; j++) {
      const distM = calculateDistanceMeters(r.coord, reported[j].coord)
      if (distM < MIN_POLE_CLEARANCE_M) {
        issues.push({ poleId: r.id, kind: 'too_close', distM, otherId: reported[j].id })
      }
    }
    clearancePoles.forEach((p) => {
      if (p.id === r.id) return
      const distM = calculateDistanceMeters(r.coord, p.coord)
      if (distM < MIN_POLE_CLEARANCE_M) issues.push({ poleId: r.id, kind: 'too_close', distM, otherId: p.id })
    })
    const movedM = calculateDistanceMeters(r.engineerCoord, r.coord)
    if (movedM > FAR_MOVE_WARNING_M) issues.push({ poleId: r.id, kind: 'far_moved', distM: movedM })
  })

  return issues
}

export const isBlockingIssue = (issue: GpsRouteIssue): boolean => issue.kind !== 'far_moved'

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
    case 'far_moved':
      return `Cột ${pole} bị dời ${meters(issue.distM)} so với GPS kỹ sư gửi, hãy kiểm tra lại`
  }
}
