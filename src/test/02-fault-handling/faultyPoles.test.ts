import { describe, expect, it } from 'vitest'
import { planSegmentFaults, type FaultyPole } from '../../utils/faults/faultyPoles'
import type { FaultItem } from '../../types/faults/faults'

const pole = (poleId: string): FaultyPole => ({ poleId, segmentId: 'SEG-1', status: 'out' })
const fault = (poleId: string, over: Partial<FaultItem> = {}): FaultItem => ({
  fault_id: `F-${poleId}`,
  pole_id: poleId,
  segment_id: 'SEG-1',
  location: { lat: 10, lng: 106 },
  fault_type: 'lamp_out',
  fault_status: 'detected',
  allowed_actions: [],
  needs_inspection: false,
  ...over,
})
const plan = (faults: FaultItem[], poles: FaultyPole[] | null) => planSegmentFaults('SEG-1', 'lamp_out', faults, poles)

describe('planSegmentFaults', () => {
  it('một cột đã có phiếu: chỉ lập lịch cho cột còn lại', () => {
    expect(plan([fault('A'), fault('B', { work_order_id: 'WO-1' })], [pole('A'), pole('B')])).toEqual({
      details: ['1 đã có phiếu'],
      scheduledOrderIds: ['WO-1'],
      action: { kind: 'schedule', poleCount: 1, isRepair: false },
    })
  })

  it('cột dân báo chưa nằm trong số cột mất sáng được ghi riêng; cột chưa có GPS thì không kết luận', () => {
    expect(plan([fault('QR')], [pole('A')]).details).toEqual(['1 chưa có sự cố', 'thêm 1 cột mới báo'])
    expect(plan([fault('QR', { location: {} })], [pole('A')]).details).toEqual(['1 chưa có sự cố'])
  })

  it('mọi cột đều có phiếu thì xem phiếu; còn cột chưa có sự cố thì khảo sát', () => {
    const taken = [fault('A', { work_order_id: 'WO-1' }), fault('B', { work_order_id: 'WO-2' })]
    expect(plan(taken, [pole('A'), pole('B')]).action).toEqual({ kind: 'view', workOrderIds: ['WO-1', 'WO-2'] })
    expect(plan(taken, [pole('A'), pole('B'), pole('C')]).action).toEqual({ kind: 'survey' })
  })

  it('chưa tải được danh sách cột: vẫn biết việc cần làm, không giải thích số chênh', () => {
    expect(plan([fault('A')], null)).toEqual({ details: [], scheduledOrderIds: [], action: { kind: 'schedule', poleCount: 1, isRepair: false } })
  })

  it('sự cố đã đóng không tính là có phiếu', () => {
    expect(plan([fault('A', { fault_status: 'verified', work_order_id: 'WO-1' })], [pole('A')])).toEqual({
      details: ['1 chưa có sự cố'],
      scheduledOrderIds: [],
      action: { kind: 'survey' },
    })
  })
})
