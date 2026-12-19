import { describe, expect, it } from 'vitest'
import reducer, { fetchRepairSlaRequest, fetchRepairSlaSuccess } from '../../feature/dashboard/dashboardSlice'
import type { RepairTimelinessRow, RepairTimelinessStatistics } from '../../types/statistics/repair-timeliness'
import type { WorkOrderItem } from '../../types/workorders/orders'
import { summarizeRepairSla } from '../../utils/dashboard/repairSla'
import { listOverdueOrders } from '../../utils/dashboard/overdueOrders'

const row = (over: Partial<RepairTimelinessRow> = {}): RepairTimelinessRow => ({
  commune_id: null,
  completed: 0,
  on_time: 0,
  late: 0,
  no_due_date: 0,
  on_time_rate: null,
  open_overdue: 0,
  ...over,
})

const stats = (asOf: string, rows: RepairTimelinessRow[] = []): RepairTimelinessStatistics => ({
  from: '2026-11-19',
  to: '2026-12-18',
  as_of: asOf,
  group_by: [],
  rows,
})

const start = () => reducer(undefined, { type: '@@init' })

describe('dashboardSlice · phiếu sửa chữa đúng hạn', () => {
  it('tải lỗi lần đầu để số liệu rỗng, bật cờ lỗi; đổi phạm vi thì xoá cờ lỗi', () => {
    let state = reducer(start(), fetchRepairSlaRequest(null))
    state = reducer(state, fetchRepairSlaSuccess(null))
    expect(state.repairSla).toBeNull()
    expect(state.repairSlaError).toBe(true)
    state = reducer(state, fetchRepairSlaRequest('seg-1'))
    expect(state.repairSlaError).toBe(false)
  })

  it('tải lại lỗi cùng phạm vi giữ số liệu cũ; tải được thì xoá cờ lỗi', () => {
    let state = reducer(start(), fetchRepairSlaRequest('seg-1'))
    state = reducer(state, fetchRepairSlaSuccess(stats('A')))
    state = reducer(state, fetchRepairSlaRequest('seg-1'))
    expect(state.repairSla?.as_of).toBe('A')
    state = reducer(state, fetchRepairSlaSuccess(null))
    expect(state.repairSla?.as_of).toBe('A')
    expect(state.repairSlaError).toBe(true)
    state = reducer(state, fetchRepairSlaSuccess(stats('B')))
    expect(state.repairSla?.as_of).toBe('B')
    expect(state.repairSlaError).toBe(false)
  })

  it('đổi phạm vi xoá số liệu cũ ngay lúc yêu cầu; toàn địa bàn là phạm vi all', () => {
    let state = reducer(start(), fetchRepairSlaRequest('seg-1'))
    state = reducer(state, fetchRepairSlaSuccess(stats('A')))
    state = reducer(state, fetchRepairSlaRequest('seg-2'))
    expect(state.repairSla).toBeNull()
    expect(state.repairSlaScope).toBe('seg-2')
    state = reducer(state, fetchRepairSlaRequest(null))
    expect(state.repairSlaScope).toBe('all')
  })
})

describe('summarizeRepairSla', () => {
  it('cộng mọi dòng và tính lại tỷ lệ, bỏ phiếu không gắn hạn khỏi tỷ lệ', () => {
    const sla = summarizeRepairSla(
      stats('A', [
        row({ completed: 5, on_time: 4, late: 0, no_due_date: 1, open_overdue: 1 }),
        row({ completed: 3, on_time: 2, late: 1, open_overdue: 0 }),
      ])
    )
    expect(sla).toEqual({ completed: 8, onTime: 6, late: 1, noDueDate: 1, onTimeRate: 6 / 7 })
  })

  it('chưa có phiếu gắn hạn nào hoàn thành thì tỷ lệ là null', () => {
    expect(summarizeRepairSla(stats('A')).onTimeRate).toBeNull()
    expect(summarizeRepairSla(stats('A', [row({ completed: 2, no_due_date: 2 })])).onTimeRate).toBeNull()
  })
})

describe('listOverdueOrders', () => {
  const order = (work_order_id: string, due_date: string | null, rest: Partial<WorkOrderItem> = {}) =>
    ({ work_order_id, due_date, segment_id: 'seg-1', wo_status: 'assigned', ...rest }) as WorkOrderItem
  const orders = [
    order('WO-1', '2026-12-17'),
    order('WO-2', '2026-12-18'),
    order('WO-3', null, { task_kind: 'repair', scheduled_date: '2026-12-16' }),
    order('WO-4', '2026-12-01', { task_kind: 'survey', segment_id: 'seg-2' }),
    order('WO-5', '2026-12-01', { cancellation_request_status: 'pending' }),
  ]
  const ids = (segmentId: string | null) =>
    listOverdueOrders(orders, segmentId, '2026-12-18').map((r) => [r.order.work_order_id, r.lateDays])

  it('mọi loại phiếu, trống hạn thì lấy ngày trên lịch, bỏ phiếu chờ duyệt hủy, trễ lâu nhất trước', () => {
    expect(ids(null)).toEqual([['WO-4', 17], ['WO-3', 2], ['WO-1', 1]])
  })

  it('đang lọc tuyến thì chỉ lấy phiếu của tuyến đó', () => {
    expect(ids('seg-1')).toEqual([['WO-3', 2], ['WO-1', 1]])
  })
})
