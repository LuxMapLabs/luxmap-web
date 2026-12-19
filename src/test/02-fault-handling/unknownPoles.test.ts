import { describe, expect, it } from 'vitest'
import reducer, {
  fetchUnknownPolesFailure,
  fetchUnknownPolesRequest,
  fetchUnknownPolesSuccess,
} from '../../feature/dashboard/dashboardSlice'
import { buildUnknownPoleRows } from '../../utils/dashboard/unknownPoles'

describe('buildUnknownPoleRows', () => {
  it('ghép cột thiếu GPS với cột có GPS, không lặp cột, cột đang có phiếu xuống cuối', () => {
    const rows = buildUnknownPoleRows(
      ['POLE-1'],
      ['POLE-4', 'POLE-5', 'POLE-1'],
      ['POLE-4', 'POLE-9']
    )
    expect(rows).toEqual([
      { poleId: 'POLE-1', missingGps: true, busy: false },
      { poleId: 'POLE-5', missingGps: false, busy: false },
      { poleId: 'POLE-4', missingGps: false, busy: true },
    ])
  })
})

describe('dashboardSlice · cột chưa quét', () => {
  it('mở tuyến khác xoá danh sách cũ; tải lỗi bật cờ lỗi, tải lại thì xoá cờ', () => {
    let state = reducer(undefined, fetchUnknownPolesRequest('SEG-001'))
    state = reducer(state, fetchUnknownPolesSuccess({ locatedPoleIds: ['POLE-1'], unlocatedPoleIds: ['POLE-2'], busyPoleIds: [] }))
    expect(state.unknownPoles).toMatchObject({ segmentId: 'SEG-001', locatedPoleIds: ['POLE-1'], isLoading: false })

    state = reducer(state, fetchUnknownPolesRequest('SEG-002'))
    expect(state.unknownPoles).toMatchObject({ segmentId: 'SEG-002', locatedPoleIds: [], unlocatedPoleIds: [], isLoading: true })
    state = reducer(state, fetchUnknownPolesFailure())
    expect(state.unknownPoles).toMatchObject({ isLoading: false, error: true })
    state = reducer(state, fetchUnknownPolesRequest('SEG-002'))
    expect(state.unknownPoles.error).toBe(false)
  })
})
