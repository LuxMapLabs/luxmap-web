import { describe, expect, it } from 'vitest'
import {
  formatDistanceKm,
  isInspectionCandidate,
  isRepairCandidate,
  rankNearbySegments,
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

  it('đã đủ 3 tuyến, hoặc tuyến đã chọn chưa có sự cố có vị trí, thì không gợi ý', () => {
    expect(rankNearbySegments(faults, ['SEG-001', 'SEG-002', 'SEG-003'])).toEqual([])
    expect(rankNearbySegments(faults, ['SEG-005'])).toEqual([])
    expect(rankNearbySegments(faults, [])).toEqual([])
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
