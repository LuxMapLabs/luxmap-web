import { describe, it, expect, vi } from 'vitest'
import {
  toBatchItem,
  chunk,
  createInBatches,
  dispatchSkipReasonLabel,
  skippedTargetId,
} from '../../utils/work-schedule/autoDispatch'
import type { CreateWorkOrderRequest, DispatchProposal } from '../../types/workorders/orders'

const base: DispatchProposal = {
  title: 'Ca 1',
  scheduled_date: '2099-01-10',
  due_date: '2099-01-10',
  assigned_to: 'USR-004',
  note: 'ghi chú',
  commune_id: 'COM-001',
  segment_id: 'SEG-001',
  segment_name: 'Tuyến A',
  pole_ids: ['POLE-0001'],
  fault_ids: ['FAULT-0001'],
  cabinet_id: null,
}

describe('toBatchItem — chọn trường theo loại (WO-AUTODISPATCH-3)', () => {
  it('kiểm tra: chỉ fault_ids, không pole_ids / segment_id / commune_id', () => {
    const item = toBatchItem({ ...base, task_kind: 'inspection' })
    expect(item).toEqual({
      task_kind: 'inspection',
      title: 'Ca 1',
      scheduled_date: '2099-01-10',
      due_date: '2099-01-10',
      assigned_to: 'USR-004',
      note: 'ghi chú',
      fault_ids: ['FAULT-0001'],
    })
  })

  it('sửa chữa: giống kiểm tra', () => {
    const item = toBatchItem({ ...base, task_kind: 'repair' })
    expect(item.fault_ids).toEqual(['FAULT-0001'])
    expect(item).not.toHaveProperty('pole_ids')
    expect(item).not.toHaveProperty('segment_id')
    expect(item).not.toHaveProperty('commune_id')
  })

  it('cập nhật vị trí: segment_id + pole_ids, không fault_ids', () => {
    const item = toBatchItem({ ...base, task_kind: 'pole_gps_update', fault_ids: [], pole_ids: ['P1', 'P2'] })
    expect(item.segment_id).toBe('SEG-001')
    expect(item.pole_ids).toEqual(['P1', 'P2'])
    expect(item).not.toHaveProperty('fault_ids')
    expect(item).not.toHaveProperty('commune_id')
  })

  it('chưa gán kỹ sư thì assigned_to = null, thiếu hạn thì lấy ngày thực hiện', () => {
    const item = toBatchItem({ ...base, task_kind: 'inspection', assigned_to: null, due_date: null })
    expect(item.assigned_to).toBeNull()
    expect(item.due_date).toBe('2099-01-10')
  })
})

describe('chia lô và tạo lần lượt', () => {
  const items = Array.from({ length: 120 }, (_, i) => ({ task_kind: 'inspection', title: `C${i}` }) as CreateWorkOrderRequest)

  it('chia 120 phiếu thành lô 50 / 50 / 20', () => {
    expect(chunk(items).map((b) => b.length)).toEqual([50, 50, 20])
  })

  it('tạo hết thì trả tổng số đã tạo', async () => {
    const send = vi.fn(async (b: CreateWorkOrderRequest[]) => ({ count: b.length }))
    expect(await createInBatches(items, send)).toEqual({ created: 120 })
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('lô 2 lỗi: dừng, không gửi lô 3, trả số đã tạo ở lô 1', async () => {
    const boom = new Error('409')
    const send = vi
      .fn()
      .mockResolvedValueOnce({ count: 50 })
      .mockRejectedValueOnce(boom)
    const res = await createInBatches(items, send)
    expect(res.created).toBe(50)
    expect(res.error).toBe(boom)
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('mục không phân được', () => {
  it('nhãn tiếng Việt cho lý do, kể cả POLE_SEGMENT_REQUIRED', () => {
    expect(dispatchSkipReasonLabel('POLE_SEGMENT_REQUIRED')).toBe('Cột chưa gắn tuyến đường')
    expect(dispatchSkipReasonLabel('UNKNOWN_CODE')).toBe('UNKNOWN_CODE')
  })

  it('mã hiển thị là cột với mục GPS, sự cố với mục khác', () => {
    expect(skippedTargetId({ task_kind: 'pole_gps_update', pole_id: 'POLE-0009', fault_id: null })).toBe('POLE-0009')
    expect(skippedTargetId({ task_kind: 'inspection', fault_id: 'FAULT-0002', pole_id: null })).toBe('FAULT-0002')
  })
})
