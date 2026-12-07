import { describe, it, expect } from 'vitest'
import type { WorkOrderPoleLampReport, WorkOrderPoleLocation } from '../../types/workorders/orders'
import { summarizePoleReports } from '../../utils/work-schedule/poleReports'

const loc = (poleId: string, lamp?: 'on' | 'off'): WorkOrderPoleLocation => ({
  pole_id: poleId,
  lat: 10.96,
  lng: 106.49,
  captured_at: '2026-12-07T13:00:00Z',
  observed_lamp_state: lamp,
})

const lampOnly = (poleId: string, lamp: 'on' | 'off'): WorkOrderPoleLampReport => ({
  pole_id: poleId,
  captured_at: '2026-12-07T13:05:00Z',
  observed_lamp_state: lamp,
})

describe('summarizePoleReports (PG-24)', () => {
  const poleIds = ['POLE-0001', 'POLE-0002', 'POLE-0003', 'POLE-0004']

  it('đếm cột đã báo ở cả hai dạng, cột thiếu là cột không có ở dạng nào', () => {
    const s = summarizePoleReports(poleIds, [loc('POLE-0001')], [lampOnly('POLE-0002', 'on')])
    expect(s.reportedCount).toBe(2)
    expect(s.locationCount).toBe(1)
    expect(s.lampOnlyCount).toBe(1)
    expect(s.missingPoleIds).toEqual(['POLE-0003', 'POLE-0004'])
  })

  it('cột Tắt lấy từ cả báo cáo có tọa độ lẫn báo cáo chỉ trạng thái', () => {
    const s = summarizePoleReports(
      poleIds,
      [loc('POLE-0001', 'off'), loc('POLE-0003')],
      [lampOnly('POLE-0002', 'off'), lampOnly('POLE-0004', 'on')]
    )
    expect(s.lampOffPoleIds).toEqual(['POLE-0001', 'POLE-0002'])
    expect(s.missingPoleIds).toEqual([])
  })

  it('backend cũ chưa có pole_lamp_reports thì như trước', () => {
    const s = summarizePoleReports(poleIds, [loc('POLE-0001', 'off')], [])
    expect(s.reportedCount).toBe(1)
    expect(s.lampOffPoleIds).toEqual(['POLE-0001'])
    expect(s.missingPoleIds).toEqual(['POLE-0002', 'POLE-0003', 'POLE-0004'])
  })
})
