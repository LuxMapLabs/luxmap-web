import { describe, expect, it } from 'vitest'
import {
  DEFAULT_NEARBY_RADIUS_KM,
  MANUAL_ORDER_POLE_WARN,
  SOFT_MAX_POLES_PER_ORDER,
  formatDistanceKm,
  isInspectionCandidate,
  isRepairCandidate,
  rankNearbySegments,
  rankNearbySegmentsByPoles,
  segmentTitleList,
} from '../../utils/work-schedule/nearbySegments'
import type { FaultItem } from '../../types/faults/faults'

// 0,01 độ vĩ ≈ 1,11 km
const fault = (
  id: string,
  segment: string,
  lat?: number,
  over: Partial<FaultItem> = {}
): FaultItem =>
  ({
    fault_id: id,
    segment_id: segment,
    location: lat === undefined ? {} : { lat, lng: 106.5 },
    fault_status: 'confirmed',
    allowed_actions: [],
    ...over,
  }) as FaultItem

describe('rankNearbySegments', () => {
  const faults = [
    fault('F-1', 'SEG-001', 10.0),
    fault('F-2', 'SEG-002', 10.01), // ~1,1 km
    fault('F-3', 'SEG-003', 10.02), // ~2,2 km
    fault('F-4', 'SEG-003', 10.021),
    fault('F-5', 'SEG-004', 10.05), // ~5,6 km: ngoài bán kính
    fault('F-6', 'SEG-005'), // không có vị trí
  ]

  it('xếp tuyến gần nhất lên đầu, đếm số sự cố, bỏ tuyến ngoài bán kính và tuyến không có vị trí', () => {
    expect(rankNearbySegments(faults, ['SEG-001']).map((s) => [s.segmentId, s.faultCount])).toEqual(
      [
        ['SEG-002', 1],
        ['SEG-003', 2],
      ]
    )
  })

  it('đo từ mọi tuyến đã chọn, không gợi ý lại tuyến đã chọn', () => {
    const ranked = rankNearbySegments(faults, ['SEG-001', 'SEG-003'], 10)
    expect(ranked.map((s) => s.segmentId)).toEqual(['SEG-002', 'SEG-004'])
    // SEG-004 đo từ SEG-003 (~3,2 km) chứ không từ SEG-001 (~5,6 km)
    expect(ranked[1].distanceKm).toBeLessThan(3.5)
  })

  it('tuyến đã chọn chưa có vị trí hoặc chưa chọn tuyến thì không gợi ý', () => {
    expect(rankNearbySegments(faults, ['SEG-005'])).toEqual([])
    expect(rankNearbySegments(faults, [])).toEqual([])
  })

  it.each([
    [1, 0], [3, 1], [5, 2], [10, 3], [null, 4], [Infinity, 4],
  ])('bán kính %s km lọc đúng', (radius, count) => {
    const points = [0, 0.02, 0.04, 0.08, 0.2].map((lat, i) => fault(`F${i}`, `S${i}`, lat))
    expect(rankNearbySegments([...points, fault('missing', 'no-location')], ['S0'], radius)).toHaveLength(count)
  })

  it('mặc định 3 km và giữ riêng ngưỡng thủ công 100 với ngưỡng cũ 8', () => {
    expect(DEFAULT_NEARBY_RADIUS_KM).toBe(3)
    expect(rankNearbySegments(faults, ['SEG-001'])).toEqual(rankNearbySegments(faults, ['SEG-001'], 3))
    expect(MANUAL_ORDER_POLE_WARN).toBe(100)
    expect(SOFT_MAX_POLES_PER_ORDER).toBe(8)
  })

  it('vẫn gợi ý khi đã chọn nhiều hơn 3 tuyến', () => {
    expect(rankNearbySegments(faults, ['SEG-001', 'SEG-002', 'SEG-003', 'OTHER'], null).map((s) => s.segmentId)).toEqual(['SEG-004'])
  })

  it('gần nhất trước, cùng khoảng cách thì nhiều sự cố trước', () => {
    const points = [fault('a', 'A', 10), fault('b', 'B', 10.01), fault('c', 'C', 10.01), fault('c2', 'C', 10.01), fault('d', 'D', 10.005)]
    expect(rankNearbySegments(points, ['A']).map((s) => s.segmentId)).toEqual(['D', 'C', 'B'])
  })

})

describe('lọc sự cố theo loại phiếu', () => {
  it('sửa chữa: đã xác nhận / đang sửa, chưa vào phiếu, không còn chờ kiểm tra', () => {
    expect(isRepairCandidate(fault('A', 'S', 1))).toBe(true)
    expect(isRepairCandidate(fault('A', 'S', 1, { fault_status: 'in_progress' }))).toBe(true)
    expect(isRepairCandidate(fault('A', 'S', 1, { fault_status: 'detected' }))).toBe(false)
    expect(isRepairCandidate(fault('A', 'S', 1, { work_order_id: 'WO-0001' }))).toBe(false)
    expect(isRepairCandidate(fault('A', 'S', 1, { needs_inspection: true }))).toBe(false)
  })

  it('kiểm tra: mới phát hiện, hoặc đã xác nhận nhưng còn chờ kiểm tra', () => {
    expect(isInspectionCandidate(fault('A', 'S', 1, { fault_status: 'detected' }))).toBe(true)
    expect(isInspectionCandidate(fault('A', 'S', 1, { needs_inspection: true }))).toBe(true)
    expect(isInspectionCandidate(fault('A', 'S', 1))).toBe(false)
  })
})

describe('định dạng', () => {
  it('khoảng cách', () => {
    expect(formatDistanceKm(0.33)).toBe('~350 m')
    expect(formatDistanceKm(0.01)).toBe('~50 m')
    expect(formatDistanceKm(1.24)).toBe('~1,2 km')
  })

  it('danh sách tuyến trong tiêu đề', () => {
    expect(segmentTitleList(['Tuyến A'])).toBe('Tuyến A')
    expect(segmentTitleList(['Tuyến A', 'Tuyến B'])).toBe('Tuyến A, Tuyến B')
    expect(segmentTitleList(['Tuyến A', 'Tuyến B', 'Tuyến C'])).toBe('Tuyến A, Tuyến B +1 tuyến')
  })
})


describe('rankNearbySegmentsByPoles', () => {
  const segment = (id: string, count = 1) => ({ segment_id: id, pole_count: count, length_m: null })
  const pole = (id: string, lat: number | null, lng: number | null = 106.5) => ({ segment_id: id, lat, lng })

  it.each([[1, 0], [3, 1], [5, 2], [10, 3], [null, 4], [Infinity, 4]])(
    'lọc theo bán kính %s', (radius, count) => {
      const poles = [0, 0.02, 0.04, 0.08, 0.2].map((lat, i) => pole(`S${i}`, lat))
      expect(rankNearbySegmentsByPoles(poles, poles.map((p) => segment(p.segment_id)), ['S0'], radius)).toHaveLength(count)
    }
  )

  it('đo cặp cột gần nhất từ mọi tuyến đã chọn, bỏ tuyến đã chọn và GPS không hợp lệ', () => {
    const poles = [pole('A', 10), pole('A', 10.02), pole('B', 10.021), pole('B', 10.1),
      pole('C', 10.2), pole('D', 10.201), pole('missing', null), pole('nan', NaN),
      pole('infinite', Infinity), pole('badLat', 91), pole('badLng', 10, 181), pole('noLng', 10, null)]
    const segments = [...new Set(poles.map((p) => p.segment_id))].map((id) => segment(id))
    const ranked = rankNearbySegmentsByPoles(poles, segments, ['A', 'C'])
    expect(ranked.map((s) => s.segmentId)).toEqual(['B', 'D'])
    expect(ranked[0].distanceKm).toBeCloseTo(0.111195, 5)
    expect(ranked[1].distanceKm).toBeCloseTo(0.111195, 5)
    expect(rankNearbySegmentsByPoles(poles, segments, [])).toEqual([])
    expect(rankNearbySegmentsByPoles(poles, segments, ['missing'])).toEqual([])
  })

  it('gần nhất → nhiều cột → ID độ dài rồi chuỗi; giữ metadata', () => {
    const ids = ['A', 'SEG-10000', 'SEG-9999', 'SEG-9998', 'popular', 'near']
    const poles = ids.map((id) => pole(id, id === 'A' ? 10 : id === 'near' ? 10.001 : 10.01))
    const segments = ids.map((id) => ({ ...segment(id, id === 'popular' ? 42 : 1), length_m: 1800 }))
    const ranked = rankNearbySegmentsByPoles(poles, segments, ['A'])
    expect(ranked.map((s) => s.segmentId)).toEqual(['near', 'popular', 'SEG-9998', 'SEG-9999', 'SEG-10000'])
    expect(ranked[1]).toMatchObject({ poleCount: 42, lengthM: 1800 })
  })
})
