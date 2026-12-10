import { describe, it, expect } from 'vitest'
import {
  mapWorkOrdersToScheduleCases,
  maintenanceTargetSummary,
} from '../../utils/work-schedule/workScheduleUtils'
import type { WorkOrderItem } from '../../types/workorders/orders'

const order = (extra: Partial<WorkOrderItem>) =>
  ({
    work_order_id: 'WO-9',
    case_id: 'WO-9',
    title: 'Bảo dưỡng tủ CAB-001',
    task_kind: 'maintenance',
    wo_status: 'assigned',
    scheduled_date: '2026-12-15',
    created_at: '2026-12-10T00:00:00Z',
    asset_targets: [
      { asset_kind: 'cabinet', asset_id: 'CAB-001' },
      { asset_kind: 'iot_node', asset_id: 'NODE-001' },
      { asset_kind: 'iot_node', asset_id: 'NODE-002' },
    ],
    ...extra,
  }) as WorkOrderItem

describe('mapWorkOrdersToScheduleCases - phiếu bảo dưỡng', () => {
  it('không bị coi là phiếu kiểm tra', () => {
    const [c] = mapWorkOrdersToScheduleCases([order({})])
    expect(c.phases[0].phaseType).toBe('maintenance')
    expect(c.phases[0].name).toBe('Bảo dưỡng')
  })

  it('giữ danh sách tủ / node theo đúng thứ tự backend trả', () => {
    const [c] = mapWorkOrdersToScheduleCases([order({})])
    expect(c.phases[0].assetTargets?.map((t) => t.asset_id)).toEqual(['CAB-001', 'NODE-001', 'NODE-002'])
  })

  it('ô tuyến hiện tóm tắt tài sản, không dò tên tuyến từ tiêu đề', () => {
    const [c] = mapWorkOrdersToScheduleCases([order({})], [], { 'SEG-001': 'Tủ CAB-001' })
    expect(c.segment).toBe('Tủ CAB-001 · 2 node')
  })

  it('phiếu loại khác không có assetTargets', () => {
    const [c] = mapWorkOrdersToScheduleCases([order({ task_kind: 'repair', asset_targets: [] })])
    expect(c.phases[0].phaseType).toBe('repair')
    expect(c.phases[0].assetTargets).toBeUndefined()
  })
})

describe('maintenanceTargetSummary', () => {
  it('một tủ và một node thì ghi rõ mã', () => {
    expect(
      maintenanceTargetSummary([
        { asset_kind: 'cabinet', asset_id: 'CAB-001' },
        { asset_kind: 'iot_node', asset_id: 'NODE-007' },
      ])
    ).toBe('Tủ CAB-001 · Node NODE-007')
  })

  it('nhiều tủ thì đếm số lượng', () => {
    expect(
      maintenanceTargetSummary([
        { asset_kind: 'cabinet', asset_id: 'CAB-001' },
        { asset_kind: 'cabinet', asset_id: 'CAB-002' },
      ])
    ).toBe('2 tủ')
  })

  it('không có tài sản thì hiện dấu gạch', () => {
    expect(maintenanceTargetSummary([])).toBe('-')
    expect(maintenanceTargetSummary(undefined)).toBe('-')
  })
})
