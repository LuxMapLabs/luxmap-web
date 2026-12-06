import { describe, it, expect } from 'vitest'
import {
  buildInitialRoute,
  checkGpsRoute,
  insertPoleNode,
  isBlockingIssue,
  movePoleNode,
  routeLine,
  type GpsRouteNode,
  type LngLat,
} from '../../utils/work-schedule/gpsReportRoute'

// Mét → độ quanh (105.8, 21.0): đủ chính xác cho khoảng cách vài trăm mét
const LAT0 = 21.0
const LNG0 = 105.8
const M_PER_DEG = (6371000 * Math.PI) / 180
const at = (xM: number, yM: number): LngLat => [
  LNG0 + xM / (M_PER_DEG * Math.cos((LAT0 * Math.PI) / 180)),
  LAT0 + yM / M_PER_DEG,
]

const STRAIGHT: LngLat[] = [at(0, 0), at(400, 0)]

describe('insertPoleNode', () => {
  it('inserts a pole between the two nearest vertices', () => {
    const nodes = insertPoleNode(
      STRAIGHT.map((coord) => ({ coord })),
      'P1',
      at(150, 5)
    )
    expect(nodes.map((n) => n.poleId)).toEqual([undefined, 'P1', undefined])
    expect(nodes[1].coord).toEqual(at(150, 5))
  })

  it('extends the route when the pole lies beyond an end', () => {
    const before = insertPoleNode(STRAIGHT.map((coord) => ({ coord })), 'P0', at(-30, 2))
    expect(before[0].poleId).toBe('P0')
    const after = insertPoleNode(STRAIGHT.map((coord) => ({ coord })), 'P9', at(430, -2))
    expect(after[after.length - 1].poleId).toBe('P9')
  })

  it('replaces the vertex sitting at the pole old position', () => {
    const base: GpsRouteNode[] = [at(0, 0), at(200, 0), at(400, 0)].map((coord) => ({ coord }))
    const nodes = insertPoleNode(base, 'P1', at(210, 4), at(200, 1))
    expect(nodes).toHaveLength(3)
    expect(nodes[1]).toEqual({ poleId: 'P1', coord: at(210, 4) })
  })

  it('orders two poles on the same edge along the route', () => {
    let nodes: GpsRouteNode[] = STRAIGHT.map((coord) => ({ coord }))
    nodes = insertPoleNode(nodes, 'B', at(300, 3))
    nodes = insertPoleNode(nodes, 'A', at(100, -3))
    expect(nodes.map((n) => n.poleId)).toEqual([undefined, 'A', 'B', undefined])
  })
})

describe('buildInitialRoute', () => {
  it('chains segment poles when the segment has no geometry', () => {
    const nodes = buildInitialRoute(
      [],
      [
        { id: 'S1', coord: at(0, 0) },
        { id: 'S2', coord: at(200, 0) },
      ],
      [{ id: 'R1', coord: at(100, 3) }]
    )
    expect(nodes.map((n) => n.poleId)).toEqual([undefined, 'R1', undefined])
  })

  it('keeps the stored line and inserts each reported pole once', () => {
    const nodes = buildInitialRoute(STRAIGHT, [], [
      { id: 'R1', coord: at(160, 5) },
      { id: 'R2', coord: at(250, -4) },
    ])
    expect(routeLine(nodes)).toHaveLength(4)
    expect(nodes.filter((n) => n.poleId).map((n) => n.poleId)).toEqual(['R1', 'R2'])
  })
})

describe('movePoleNode', () => {
  it('moves only the node of that pole', () => {
    const nodes = buildInitialRoute(STRAIGHT, [], [{ id: 'R1', coord: at(160, 5) }])
    const moved = movePoleNode(nodes, 'R1', at(170, 0))
    expect(moved[1].coord).toEqual(at(170, 0))
    expect(moved[0]).toBe(nodes[0])
  })
})

describe('checkGpsRoute', () => {
  const reported = [{ id: 'R1', engineerCoord: at(160, 5), coord: at(160, 5) }]

  it('passes when everything is inside the corridor', () => {
    const route = routeLine(buildInitialRoute(STRAIGHT, [], [{ id: 'R1', coord: at(160, 5) }]))
    const issues = checkGpsRoute({
      route,
      reported,
      corridorPoles: [{ id: 'S1', coord: at(80, 2) }],
      clearancePoles: [{ id: 'S1', coord: at(80, 2) }],
    })
    expect(issues).toEqual([])
  })

  it('flags engineer GPS left more than 25 m from the new route', () => {
    const route = [at(0, 40), at(400, 40)]
    const issues = checkGpsRoute({ route, reported, corridorPoles: [], clearancePoles: [] })
    expect(issues.map((i) => i.kind)).toEqual(['engineer_off_route'])
    expect(isBlockingIssue(issues[0])).toBe(true)
  })

  it('flags another pole stranded by the new route', () => {
    const issues = checkGpsRoute({
      route: STRAIGHT,
      reported: [],
      corridorPoles: [{ id: 'S1', coord: at(80, 30) }],
      clearancePoles: [],
    })
    expect(issues).toMatchObject([{ poleId: 'S1', kind: 'pole_off_route' }])
  })

  it('flags poles closer than 2 m', () => {
    const issues = checkGpsRoute({
      route: STRAIGHT,
      reported: [
        { id: 'R1', engineerCoord: at(100, 0), coord: at(100, 0) },
        { id: 'R2', engineerCoord: at(101, 0), coord: at(101, 0) },
      ],
      corridorPoles: [],
      clearancePoles: [{ id: 'S1', coord: at(100.5, 0.5) }],
    })
    expect(issues.filter((i) => i.kind === 'too_close')).toHaveLength(3)
  })

  it('warns without blocking when a pole is moved far from the engineer GPS', () => {
    const issues = checkGpsRoute({
      route: STRAIGHT,
      reported: [{ id: 'R1', engineerCoord: at(100, 0), coord: at(200, 0) }],
      corridorPoles: [],
      clearancePoles: [],
    })
    expect(issues).toMatchObject([{ kind: 'far_moved' }])
    expect(isBlockingIssue(issues[0])).toBe(false)
  })
})
