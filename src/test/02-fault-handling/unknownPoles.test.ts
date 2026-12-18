import { describe, expect, it } from 'vitest'
import reducer, {
  fetchUnknownPolesFailure,
  fetchUnknownPolesRequest,
  fetchUnknownPolesSuccess,
} from '../../feature/dashboard/dashboardSlice'
import type { PoleListItem } from '../../types/assets/poles'
import { buildUnknownPoleRows } from '../../utils/dashboard/unknownPoles'

const unlocated = (pole_id: string, segment_id: string | null) =>
  ({ pole_id, segment_id, location: null }) as unknown as PoleListItem

describe('buildUnknownPoleRows', () => {
  it('ghép cột thiếu GPS của đúng tuyến với cột có GPS, cột đang có phiếu xuống cuối', () => {
    const rows = buildUnknownPoleRows(
      'SEG-001',
      [unlocated('POLE-1', 'SEG-001'), unlocated('POLE-2', 'SEG-002'), unlocated('POLE-3', null)],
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
    state = reducer(state, fetchUnknownPolesSuccess({ locatedPoleIds: ['POLE-1'], busyPoleIds: [] }))
    expect(state.unknownPoles).toMatchObject({ segmentId: 'SEG-001', locatedPoleIds: ['POLE-1'], isLoading: false })

    state = reducer(state, fetchUnknownPolesRequest('SEG-002'))
    expect(state.unknownPoles).toMatchObject({ segmentId: 'SEG-002', locatedPoleIds: [], isLoading: true })
    state = reducer(state, fetchUnknownPolesFailure())
    expect(state.unknownPoles).toMatchObject({ isLoading: false, error: true })
    state = reducer(state, fetchUnknownPolesRequest('SEG-002'))
    expect(state.unknownPoles.error).toBe(false)
  })
})
