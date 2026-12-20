import { describe, it, expect } from 'vitest'
import { suggestCabinet } from '../../utils/suggestCabinet'
import type { CabinetListItem } from '../../types/assets/cabinets'
import type { FeederListItem } from '../../types/assets/feeders'
import type { PoleListItem } from '../../types/assets/poles'

const cabinet = (cabinet_id: string, segment_id?: string) => ({ cabinet_id, segment_id }) as CabinetListItem
const feeder = (feeder_id: string, cabinet_id: string) => ({ feeder_id, cabinet: { cabinet_id } }) as FeederListItem
const pole = (segment_id: string, feeder_id: string, cabinet_id?: string) =>
  ({ segment_id, feeder_id, cabinet_id }) as PoleListItem

const cabinets = [cabinet('CAB-001'), cabinet('CAB-002', 'SEG-001'), cabinet('CAB-003')]
const feeders = [feeder('F-1', 'CAB-001'), feeder('F-2', 'CAB-003'), feeder('F-3', 'CAB-003')]

describe('gợi ý tủ theo tuyến', () => {
  it('chọn tủ cấp nhiều cột nhất trên tuyến và mạch được dùng nhất, không lấy cột tuyến khác', () => {
    const poles = [
      pole('SEG-001', 'F-1'),
      pole('SEG-001', 'F-2', 'CAB-003'),
      pole('SEG-001', 'F-3', 'CAB-003'),
      pole('SEG-001', 'F-3', 'CAB-003'),
      pole('SEG-002', 'F-1'),
      pole('SEG-002', 'F-1'),
      pole('SEG-002', 'F-1'),
      pole('SEG-002', 'F-1'),
    ]

    const result = suggestCabinet('SEG-001', cabinets, poles, feeders)

    expect(result.cabinetId).toBe('CAB-003')
    expect(result.feederId).toBe('F-3')
    expect(result.poleCounts.get('CAB-003')).toBe(3)
    expect(result.sorted.map((c) => c.cabinet_id)).toEqual(['CAB-003', 'CAB-001', 'CAB-002'])
  })

  it('tuyến chưa có cột thì lấy tủ đặt trên tuyến', () => {
    const result = suggestCabinet('SEG-001', cabinets, [], feeders)

    expect(result.cabinetId).toBe('CAB-002')
    expect(result.feederId).toBe('')
    expect(result.sorted[0].cabinet_id).toBe('CAB-002')
  })

  it('không chọn sẵn khi tuyến có hai tủ đặt cạnh mà chưa có cột, hoặc chưa chọn tuyến', () => {
    const two = [cabinet('CAB-001', 'SEG-001'), cabinet('CAB-002', 'SEG-001')]

    expect(suggestCabinet('SEG-001', two, [], []).cabinetId).toBe('')
    expect(suggestCabinet('', cabinets, [pole('SEG-001', 'F-1')], feeders).cabinetId).toBe('')
  })
})
