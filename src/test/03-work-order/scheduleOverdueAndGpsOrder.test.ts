import { describe, it, expect } from 'vitest'
import { getPhaseOverdueInfo } from '../../utils/work-schedule/scheduleRules'
import reducer, {
  saveEditedGpsLocations,
  clearEditedGpsLocations,
  setFilterPhase,
} from '../../feature/work-schedule/workScheduleSlice'

describe('getPhaseOverdueInfo (unified overdue state)', () => {
  it('returns single kind="overdue" for both not-started (assigned) and in_progress past deadline', () => {
    const today = '2026-11-25'
    const notStarted = getPhaseOverdueInfo(
      {
        date: '2026-11-20',
        dueDate: '2026-11-22',
        status: 'pending',
        rawStatus: 'assigned',
      },
      false,
      undefined,
      today
    )
    const inProgress = getPhaseOverdueInfo(
      {
        date: '2026-11-20',
        dueDate: '2026-11-22',
        status: 'pending',
        rawStatus: 'in_progress',
      },
      false,
      undefined,
      today
    )

    expect(notStarted.isOverdue).toBe(true)
    expect(notStarted.kind).toBe('overdue')
    expect(notStarted.overdueDays).toBe(3)

    expect(inProgress.isOverdue).toBe(true)
    expect(inProgress.kind).toBe('overdue')
    expect(inProgress.overdueDays).toBe(3)
  })

  it('returns kind="none" when phase is reported, ended, or not past deadline', () => {
    const today = '2026-11-25'
    const reported = getPhaseOverdueInfo(
      {
        date: '2026-11-20',
        status: 'reported',
        rawStatus: 'done',
      },
      false,
      undefined,
      today
    )
    const future = getPhaseOverdueInfo(
      {
        date: '2026-11-25',
        dueDate: '2026-11-26',
        status: 'pending',
        rawStatus: 'assigned',
      },
      false,
      undefined,
      today
    )

    expect(reported.isOverdue).toBe(false)
    expect(reported.kind).toBe('none')
    expect(future.isOverdue).toBe(false)
    expect(future.kind).toBe('none')
    expect(future.isExtended).toBe(true)
  })
})

describe('workScheduleSlice overdue filter & GPS draft route', () => {
  it('accepts unified "overdue" filterPhase', () => {
    const state = reducer(undefined, setFilterPhase('overdue'))
    expect(state.filterPhase).toBe('overdue')
  })

  it('stores and clears the edited route alongside edited GPS locations', () => {
    let state = reducer(
      undefined,
      saveEditedGpsLocations({
        workOrderId: 'WO-100',
        locations: {
          'POLE-2': { lat: 21.0285, lng: 105.8542 },
        },
        route: [
          { coord: [105.8530, 21.0280] },
          { poleId: 'POLE-2', coord: [105.8542, 21.0285] },
          { coord: [105.8560, 21.0290] },
        ],
      })
    )

    expect(state.editedGpsByWorkOrder['WO-100']).toEqual({
      'POLE-2': { lat: 21.0285, lng: 105.8542 },
    })
    expect(state.editedRouteByWorkOrder['WO-100']).toHaveLength(3)

    // Không truyền route thì giữ hình tuyến tạm đang có
    state = reducer(state, saveEditedGpsLocations({ workOrderId: 'WO-100', locations: {} }))
    expect(state.editedGpsByWorkOrder['WO-100']).toBeUndefined()
    expect(state.editedRouteByWorkOrder['WO-100']).toHaveLength(3)

    state = reducer(state, clearEditedGpsLocations('WO-100'))
    expect(state.editedGpsByWorkOrder['WO-100']).toBeUndefined()
    expect(state.editedRouteByWorkOrder['WO-100']).toBeUndefined()
  })
})
