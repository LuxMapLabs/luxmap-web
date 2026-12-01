import { describe, it, expect } from 'vitest'
import {
  segmentLabelWithRefs,
  segmentLabelFromIds,
} from '../../utils/work-schedule/workScheduleUtils'
import workScheduleReducer, {
  fetchSegmentNamesSuccess,
  fetchSegmentRefsSuccess,
} from '../../feature/work-schedule/workScheduleSlice'

const names = { 'SEG-001': 'Phước Thiện 2', 'SEG-002': 'Đường B', 'SEG-003': 'TD-03' }
const refs = { 'SEG-001': 'TD-PT-02', 'SEG-002': 'TD-02', 'SEG-003': 'TD-03' }

describe('segmentLabelWithRefs — ô "Tuyến đường thực hiện"', () => {
  it('ghép tên và mã external_ref trong ngoặc', () => {
    expect(segmentLabelWithRefs(['SEG-001'], names, refs)).toBe('Phước Thiện 2 (TD-PT-02)')
  })

  it('phiếu nhiều tuyến: ghép từng tuyến, bỏ trùng', () => {
    expect(segmentLabelWithRefs(['SEG-001', 'SEG-002', 'SEG-001', null], names, refs)).toBe(
      'Phước Thiện 2 (TD-PT-02), Đường B (TD-02)'
    )
  })

  it('tuyến không có mã thì giữ nguyên tên, không có ngoặc rỗng', () => {
    expect(segmentLabelWithRefs(['SEG-001'], names, {})).toBe('Phước Thiện 2')
  })

  it('mã trùng với tên thì không lặp lại', () => {
    expect(segmentLabelWithRefs(['SEG-003'], names, refs)).toBe('TD-03')
  })

  it('không có tuyến nào thì trả null', () => {
    expect(segmentLabelWithRefs([null, undefined], names, refs)).toBeNull()
  })

  it('không đổi nhãn tên thuần mà các chỗ dò tuyến đang dùng', () => {
    expect(segmentLabelFromIds(['SEG-001'], names)).toBe('Phước Thiện 2')
  })
})

describe('Bảng mã tuyến trong store', () => {
  it('lưu riêng, không ghi đè bảng tên tuyến', () => {
    const state = workScheduleReducer(
      workScheduleReducer(undefined, fetchSegmentNamesSuccess(names)),
      fetchSegmentRefsSuccess(refs)
    )
    expect(state.segmentNames['SEG-001']).toBe('Phước Thiện 2')
    expect(state.segmentRefs['SEG-001']).toBe('TD-PT-02')
  })
})
