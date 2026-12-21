import { describe, it, expect } from 'vitest'
import {
  buildInitialRoute,
  distanceToLineM,
  checkGpsRoute,
  insertPoleNode,
  isBlockingIssue,
  isTangledRoute,
  movePoleNode,
  nearbyOtherSegmentPoles,
  routeLine,
  tidyRoute,
  withSegmentLabel,
  type GpsRouteNode,
  type LngLat,
} from '../../utils/work-schedule/gpsReportRoute'
import type { PoleListItem } from '../../types/assets/poles'
import type { SegmentListItem } from '../../types/assets/segments'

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

  it('warns without blocking when a pole sits 2–5 m from another pole', () => {
    const issues = checkGpsRoute({
      route: STRAIGHT,
      reported: [{ id: 'R1', engineerCoord: at(100, 0), coord: at(100, 0) }],
      corridorPoles: [],
      clearancePoles: [
        { id: 'S1', coord: at(104, 0) },
        { id: 'N1', coord: at(100, 1.5) },
        { id: 'S2', coord: at(105, 0) },
      ],
    })
    expect(issues).toMatchObject([
      { kind: 'near_pole', otherId: 'S1' },
      { kind: 'too_close', otherId: 'N1' },
    ])
    expect(isBlockingIssue(issues[0])).toBe(false)
    expect(isBlockingIssue(issues[1])).toBe(true)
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

describe('isTangledRoute', () => {
  it('accepts a straight or gently bending route', () => {
    expect(isTangledRoute(STRAIGHT)).toBe(false)
    expect(isTangledRoute([at(0, 0), at(100, 10), at(200, 40), at(300, 30)])).toBe(false)
  })

  it('accepts a sharp but legal corner', () => {
    expect(isTangledRoute([at(0, 0), at(100, 0), at(100, 100)])).toBe(false)
  })

  it('flags a route that turns back on itself', () => {
    expect(isTangledRoute([at(0, 0), at(300, 0), at(100, 0), at(250, 0)])).toBe(true)
  })

  it('flags a route that crosses itself', () => {
    expect(isTangledRoute([at(0, 0), at(200, 0), at(200, 50), at(100, 50), at(100, -50)])).toBe(true)
  })

  it('ignores duplicate vertices', () => {
    expect(isTangledRoute([at(0, 0), at(100, 0), at(100, 0), at(200, 0)])).toBe(false)
  })
})

describe('tidyRoute', () => {
  const tangled: GpsRouteNode[] = [
    { coord: at(0, 0) },
    { coord: at(300, 0) },
    { poleId: 'C', coord: at(250, 3) },
    { coord: at(50, 0) },
    { poleId: 'A', coord: at(60, -3) },
    { coord: at(200, 0) },
    { poleId: 'B', coord: at(150, 2) },
    { coord: at(400, 0) },
  ]

  it('keeps both ends, drops bends and orders poles along the road', () => {
    const tidy = tidyRoute(tangled)
    expect(tidy[0]).toBe(tangled[0])
    expect(tidy[tidy.length - 1]).toBe(tangled[tangled.length - 1])
    expect(tidy.map((n) => n.poleId)).toEqual([undefined, 'A', 'B', 'C', undefined])
    expect(isTangledRoute(routeLine(tidy))).toBe(false)
  })

  it('untangles a greedy order with 2-opt', () => {
    const nodes: GpsRouteNode[] = [
      { coord: at(0, 0) },
      { poleId: 'P2', coord: at(200, 40) },
      { poleId: 'P1', coord: at(100, 0) },
      { poleId: 'P3', coord: at(300, 0) },
      { coord: at(400, 40) },
    ]
    expect(isTangledRoute(routeLine(tidyRoute(nodes)))).toBe(false)
  })

  it('leaves a route of two nodes alone', () => {
    const nodes: GpsRouteNode[] = STRAIGHT.map((coord) => ({ coord }))
    expect(tidyRoute(nodes)).toBe(nodes)
  })
})

describe('tidyRoute with a stored end in the middle of the road', () => {
  it('uses the two farthest vertices as ends so the tidy route never turns back', () => {
    // Vẽ đi lùi: tuyến tới đầu mút phía đông (400 m) rồi quay về, đỉnh cuối đang lưu nằm ở 200 m
    const nodes: GpsRouteNode[] = [
      { coord: at(0, 0) },
      { poleId: 'A', coord: at(100, 2) },
      { coord: at(400, 0) },
      { poleId: 'B', coord: at(320, -2) },
      { coord: at(200, 0) },
    ]
    const tidy = tidyRoute(nodes)
    expect(tidy.map((n) => n.poleId)).toEqual([undefined, 'A', 'B', undefined])
    expect(tidy[0].coord).toEqual(at(0, 0))
    expect(tidy[tidy.length - 1].coord).toEqual(at(400, 0))
    expect(isTangledRoute(routeLine(tidy))).toBe(false)
  })

  it('keeps the old head side first and can end on a pole', () => {
    const nodes: GpsRouteNode[] = [
      { coord: at(50, 0) },
      { poleId: 'Z', coord: at(-20, 1) },
      { poleId: 'Y', coord: at(300, 1) },
      { coord: at(150, 0) },
    ]
    const tidy = tidyRoute(nodes)
    // Hai cột là hai đầu mút xa nhất; điểm uốn ở giữa bị bỏ
    expect(tidy.map((n) => n.poleId)).toEqual(['Z', undefined, undefined, 'Y'])
  })
})

describe('tidyRoute theo các cột có sẵn', () => {
  // Đường cong: giữa tuyến phình ra 120 m so với đường nối thẳng hai đầu
  const CURVE = [at(0, 0), at(100, 70), at(200, 120), at(300, 70), at(400, 0)]
  const others = CURVE.map((coord, i) => ({ id: `S${i}`, coord }))

  it('cột bị kéo vượt qua điểm bên cạnh thì đặt lại đúng chỗ, giữ mọi điểm uốn', () => {
    const nodes = movePoleNode(buildInitialRoute(CURVE, [], [{ id: 'P', coord: at(50, 35) }]), 'P', at(350, 35))
    expect(isTangledRoute(routeLine(nodes))).toBe(true)
    const tidy = tidyRoute(nodes, others)
    expect(isTangledRoute(routeLine(tidy))).toBe(false)
    expect(tidy.map((n) => n.poleId)).toEqual([undefined, undefined, undefined, undefined, 'P', undefined])
  })

  it('hình tuyến vẽ đi lùi: nối lại và bám theo cột có sẵn, không nối tắt đường cong', () => {
    const nodes = [CURVE[0], CURVE[3], CURVE[1], CURVE[2], CURVE[4]].map((coord) => ({ coord }))
    const tidy = tidyRoute(insertPoleNode(nodes, 'P', at(50, 35)), others)
    const line = routeLine(tidy)
    expect(isTangledRoute(line)).toBe(false)
    others.forEach((p) => expect(distanceToLineM(p.coord, line)).toBeLessThanOrEqual(10))
    // Cột có sẵn chỉ là điểm uốn, không thành cột báo cáo
    expect(tidy.flatMap((n) => n.poleId ?? [])).toEqual(['P'])
  })

  it('cột báo cáo kéo tuyến rời xa cột có sẵn: làm gọn đưa tuyến về lại cột đó', () => {
    const stranded = { id: 'S', coord: at(200, 0) }
    const nodes = insertPoleNode(STRAIGHT.map((coord) => ({ coord })), 'P', at(210, 45))
    expect(distanceToLineM(stranded.coord, routeLine(nodes))).toBeGreaterThan(25)
    expect(distanceToLineM(stranded.coord, routeLine(tidyRoute(nodes, [stranded])))).toBeLessThan(1)
  })
})

describe('nearbyOtherSegmentPoles', () => {
  const pole = (id: string, seg: string | null, c: LngLat | null) =>
    ({ pole_id: id, segment_id: seg, location: c ? { lng: c[0], lat: c[1] } : null }) as unknown as PoleListItem

  it('keeps only located poles of other segments near the route or the engineer GPS', () => {
    const near = nearbyOtherSegmentPoles({
      assetPoles: [
        pole('SAME', 'SEG-1', at(100, 1)),
        pole('REPORTED', 'SEG-2', at(100, 1)),
        pole('NEAR_LINE', 'SEG-2', at(300, 40)),
        pole('NEAR_GPS', null, at(500, 30)),
        pole('FAR', 'SEG-2', at(300, 80)),
        pole('NO_GPS', 'SEG-2', null),
      ],
      segmentId: 'SEG-1',
      excludeIds: new Set(['REPORTED']),
      anchors: [at(500, 0)],
      line: STRAIGHT,
    })
    expect(near.map((p) => p.id)).toEqual(['NEAR_LINE', 'NEAR_GPS'])
    expect(near[1].segmentId).toBeNull()
  })

  it('labels a pole with its segment code', () => {
    const segments = [{ segment_id: 'SEG-2', external_ref: 'HEM-TEST', segment_name: 'Hẻm' }] as unknown as SegmentListItem[]
    expect(withSegmentLabel('H01', 'SEG-2', segments)).toBe('H01 (tuyến HEM-TEST)')
    expect(withSegmentLabel('H02', 'SEG-9', segments)).toBe('H02 (tuyến SEG-9)')
    expect(withSegmentLabel('H03', null, segments)).toBe('H03 (chưa phân tuyến)')
  })
})
