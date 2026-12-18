import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import {
  buildBaseline,
  executeSave,
  gridFromBaseline,
  planSave,
  rowDays,
  runPreview,
  recurringWeeks,
  toggleCell,
  updateCell,
  type SaveApi,
} from '../../utils/work-schedule/recurringGrid'
import { CalendarGrid } from '../../pages/work-schedule/components/CalendarGrid'
import type { SurveyRecurringItem } from '../../types/survey-schedules/recurring'

const item = (over: Partial<SurveyRecurringItem>): SurveyRecurringItem => ({
  schedule_id: 'SRS-001',
  commune_id: 'COM-001',
  segment_id: 'SEG-001',
  segment_name: 'Tuyến 1',
  day_of_week: 1,
  assigned_to: null,
  is_active: true,
  note: null,
  first_occurrence_date: '2026-12-07',
  ...over,
})

const communeOf = () => 'COM-001'

describe('recurring grid — many days per row', () => {
  it('turns a cell on in an empty row', () => {
    const grid = toggleCell({}, 'SEG-001', 3)
    expect(grid['SEG-001']).toEqual({ 3: { assignedTo: null, note: '', isActive: true } })
  })

  it('clicking another day adds a cell that copies the engineer and note of the row', () => {
    let grid = toggleCell({}, 'SEG-001', 2)
    grid = updateCell(grid, 'SEG-001', 2, { assignedTo: 'USR-7', note: 'mang đèn pin', isActive: false })
    grid = toggleCell(grid, 'SEG-001', 5)
    expect(rowDays(grid['SEG-001'])).toEqual([2, 5])
    expect(grid['SEG-001'][5]).toEqual({ assignedTo: 'USR-7', note: 'mang đèn pin', isActive: true })
    expect(grid['SEG-001'][2].isActive).toBe(false)
  })

  it('clicking a lit cell turns only that day off; other rows are untouched', () => {
    let grid = toggleCell({}, 'SEG-001', 2)
    grid = toggleCell(grid, 'SEG-001', 4)
    grid = toggleCell(grid, 'SEG-002', 4)
    grid = toggleCell(grid, 'SEG-001', 2)
    expect(rowDays(grid['SEG-001'])).toEqual([4])
    expect(rowDays(grid['SEG-002'])).toEqual([4])
  })

  it('loads every saved day; a second schedule on the same day is a duplicate', () => {
    const baseline = buildBaseline([
      item({ schedule_id: 'SRS-001', day_of_week: 2, is_active: false }),
      item({ schedule_id: 'SRS-002', day_of_week: 5 }),
      item({ schedule_id: 'SRS-003', day_of_week: 2 }),
    ])
    expect(baseline['SEG-001'].byDay[2].schedule_id).toBe('SRS-003')
    expect(baseline['SEG-001'].duplicates.map((e) => e.schedule_id)).toEqual(['SRS-001'])
    expect(rowDays(gridFromBaseline(baseline)['SEG-001'])).toEqual([2, 5])
  })
})

describe('recurring grid — save diff', () => {
  it('no edits → no requests', () => {
    const baseline = buildBaseline([item({}), item({ schedule_id: 'SRS-002', day_of_week: 4 })])
    expect(planSave(baseline, gridFromBaseline(baseline), communeOf)).toEqual([])
  })

  it('new cell → POST with commune, segment, day; empty engineer and note are omitted', () => {
    const grid = toggleCell({}, 'SEG-009', 7)
    expect(planSave({}, grid, communeOf)).toEqual([
      {
        kind: 'create',
        segmentId: 'SEG-009',
        day: 7,
        body: { commune_id: 'COM-001', segment_id: 'SEG-009', day_of_week: 7 },
        pauseAfterCreate: false,
      },
    ])
  })

  it('engineer / note / pause change → one PATCH with only the changed fields', () => {
    const baseline = buildBaseline([item({ assigned_to: 'USR-1', note: 'cũ' })])
    const grid = updateCell(gridFromBaseline(baseline), 'SEG-001', 1, { assignedTo: null, isActive: false })
    expect(planSave(baseline, grid, communeOf)).toEqual([
      {
        kind: 'patch',
        segmentId: 'SEG-001',
        day: 1,
        scheduleId: 'SRS-001',
        body: { is_active: false, assigned_to: null },
      },
    ])
  })

  it('whitespace-only note edit is not a change', () => {
    const baseline = buildBaseline([item({ note: null })])
    const grid = updateCell(gridFromBaseline(baseline), 'SEG-001', 1, { note: '   ' })
    expect(planSave(baseline, grid, communeOf)).toEqual([])
  })

  it('adding a second day keeps the first schedule and POSTs only the new day', () => {
    const baseline = buildBaseline([item({ assigned_to: 'USR-1', note: 'ghi chú' })])
    const grid = toggleCell(gridFromBaseline(baseline), 'SEG-001', 4)
    expect(planSave(baseline, grid, communeOf)).toEqual([
      {
        kind: 'create',
        segmentId: 'SEG-001',
        day: 4,
        body: { commune_id: 'COM-001', segment_id: 'SEG-001', day_of_week: 4, assigned_to: 'USR-1', note: 'ghi chú' },
        pauseAfterCreate: false,
      },
    ])
  })

  it('removed cell → DELETE', () => {
    const baseline = buildBaseline([item({ day_of_week: 3 })])
    const grid = toggleCell(gridFromBaseline(baseline), 'SEG-001', 3)
    expect(planSave(baseline, grid, communeOf)).toEqual([
      { kind: 'delete', segmentId: 'SEG-001', day: 3, scheduleId: 'SRS-001', reason: 'removed' },
    ])
  })

  it('duplicates of the same day are deleted on save', () => {
    const baseline = buildBaseline([
      item({ schedule_id: 'SRS-001', day_of_week: 3 }),
      item({ schedule_id: 'SRS-002', day_of_week: 3 }),
    ])
    expect(planSave(baseline, gridFromBaseline(baseline), communeOf)).toEqual([
      { kind: 'delete', segmentId: 'SEG-001', day: 3, scheduleId: 'SRS-002', reason: 'duplicate' },
    ])
  })
})

describe('recurring grid — run date preview (backend SurveyScheduleCalendar)', () => {
  const wedMorning = new Date('2026-12-02T10:00:00+07:00') // Thứ Tư 02/12/2026
  const thuEvening = new Date('2026-12-03T18:00:00+07:00') // Thứ Năm 03/12/2026, sau 17:00
  const active = { assignedTo: null, note: '', isActive: true }

  it('before Thursday 17:00 starts next Monday, after that the Monday after', () => {
    expect(recurringWeeks(wedMorning)).toMatchObject({ editableStart: '2026-12-07', lockedStart: '2026-11-30' })
    expect(recurringWeeks(new Date('2026-12-03T09:59:59Z')).editableStart).toBe('2026-12-07')
    expect(recurringWeeks(new Date('2026-12-03T10:00:00Z'))).toEqual({
      editableStart: '2026-12-14', editableEnd: '2026-12-20',
      lockedStart: '2026-12-07', lockedEnd: '2026-12-13', nextWeekIsLocked: true,
    })
    expect(recurringWeeks(thuEvening).editableStart).toBe('2026-12-14')
  })

  it('new cell → first run on its weekday of the starting week', () => {
    expect(runPreview(active, 3, undefined, wedMorning)).toEqual({ kind: 'scheduled', date: '2026-12-09' })
    expect(runPreview(active, 3, undefined, thuEvening)).toEqual({ kind: 'scheduled', date: '2026-12-16' })
  })

  it('saved schedule not started yet → its first_occurrence_date', () => {
    expect(runPreview(active, 1, item({ first_occurrence_date: '2026-12-07' }), wedMorning)).toEqual({
      kind: 'scheduled',
      date: '2026-12-07',
    })
  })

  it('saved schedule already running → the date in the editable week', () => {
    expect(
      runPreview(active, 5, item({ day_of_week: 5, first_occurrence_date: '2026-11-13' }), wedMorning)
    ).toEqual({ kind: 'scheduled', date: '2026-12-11' })
  })

  it('reactivating a paused schedule restarts like a new one; a paused cell has no date', () => {
    expect(runPreview(active, 2, item({ day_of_week: 2, is_active: false }), wedMorning)).toEqual({
      kind: 'scheduled',
      date: '2026-12-08',
    })
    expect(runPreview({ ...active, isActive: false }, 2, undefined, wedMorning)).toEqual({
      kind: 'paused',
      date: null,
    })
  })
})

it('moves the draft preview to the next editable week while the work calendar is open', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-17T09:59:58Z'))
  const refresh = vi.fn()
  try {
    const view = render(
      <CalendarGrid
        currentMonth={11}
        currentYear={2026}
        cases={[]}
        filterPhase="all"
        onSelectCase={() => {}}
        onAddOnDate={() => {}}
        recurringSchedules={[item({})]}
        onRefreshPublishedOrders={refresh}
      />
    )
    const day = (date: string) => within(screen.getByTitle(`Tạo lịch mới cho ngày ${date}`).parentElement!.parentElement!)
    expect(day('2026-12-21').getByText('SRS-001')).toBeInTheDocument()
    expect(day('2026-12-28').queryByText('SRS-001')).not.toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(15_000))
    expect(day('2026-12-21').queryByText('SRS-001')).not.toBeInTheDocument()
    expect(day('2026-12-28').getByText('SRS-001')).toBeInTheDocument()
    expect(refresh).toHaveBeenCalledTimes(1)

    // The first fetch can run before the job. Keep checking for the published orders.
    act(() => vi.advanceTimersByTime(60_000))
    expect(refresh).toHaveBeenCalledTimes(2)

    view.unmount()
  } finally {
    vi.useRealTimers()
  }
})

const apiError = (status: number, code: string) =>
  Object.assign(new Error(code), { response: { status, data: { error: { code, message: code } } } })

describe('recurring grid — executeSave', () => {
  it('maps each error to its own cell and keeps going for other cells', async () => {
    const api: SaveApi = {
      create: vi
        .fn()
        .mockRejectedValueOnce(apiError(409, 'CROSS_COMMUNE_REFERENCE'))
        .mockResolvedValueOnce(item({ schedule_id: 'SRS-010', segment_id: 'SEG-003' })),
      patch: vi.fn().mockResolvedValue(item({})),
      remove: vi.fn().mockResolvedValue(undefined),
    }
    const result = await executeSave(
      [
        { kind: 'create', segmentId: 'SEG-002', day: 2, body: {}, pauseAfterCreate: false },
        { kind: 'create', segmentId: 'SEG-003', day: 6, body: {}, pauseAfterCreate: true },
      ],
      api
    )
    expect(Object.keys(result.errors)).toEqual(['SEG-002:2'])
    expect(result.errors['SEG-002:2'].message).toMatch(/không thuộc địa bàn xã/)
    expect([...result.failedSegments]).toEqual(['SEG-002'])
    expect(api.patch).toHaveBeenCalledWith('SRS-010', { is_active: false })
    expect(result.succeeded).toBe(1)
  })
})

// --- Component: clicking cells in the modal ---------------------------------------------------

const api = vi.hoisted(() => ({
  getRecurringSurveySchedules: vi.fn(),
  getAssignees: vi.fn(),
  createRecurringSurveySchedule: vi.fn(),
  patchRecurringSurveySchedule: vi.fn(),
  deleteRecurringSurveySchedule: vi.fn(),
}))
vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({ workScheduleAPI: api }))
vi.mock('../../feature/dashboard/dashboardAPI', () => ({
  fetchSegmentsList: vi.fn().mockResolvedValue([
    { segment_id: 'SEG-001', segment_name: 'Tuyến 1', commune_id: 'COM-001', pole_count: 12 },
    { segment_id: 'SEG-002', segment_name: 'Tuyến 2', commune_id: 'COM-001', pole_count: 8 },
  ]),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import workScheduleReducer from '../../feature/work-schedule/workScheduleSlice'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { RecurringSurveyModal } from '../../pages/work-schedule/components/RecurringSurveyModal'

// Popup đọc dữ liệu từ store và tải/lưu bằng saga nên test chạy với store + saga thật (API vẫn giả lập)
const renderModal = () => {
  const sagaMiddleware = createSagaMiddleware()
  const store = configureStore({
    reducer: { workSchedule: workScheduleReducer },
    middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sagaMiddleware),
  })
  sagaMiddleware.run(workScheduleSaga)
  render(
    <Provider store={store}>
      <RecurringSurveyModal isOpen onClose={() => {}} onSuccess={() => {}} communeId="COM-001" />
    </Provider>
  )
}

describe('RecurringSurveyModal', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.getRecurringSurveySchedules.mockResolvedValue({ items: [item({ day_of_week: 1 })] })
    api.getAssignees.mockResolvedValue({ items: [] })
  })

  const pressed = (rowId: string) =>
    within(screen.getByTestId(`row-${rowId}`))
      .getAllByRole('button', { pressed: true })
      .map((b) => b.getAttribute('aria-label'))

  it('lets a row light several days, shows the run date, and saves adds / removals', async () => {
    api.createRecurringSurveySchedule.mockResolvedValue(item({ schedule_id: 'SRS-002', day_of_week: 3 }))
    api.deleteRecurringSurveySchedule.mockResolvedValue(undefined)
    renderModal()

    await screen.findByRole('button', { name: 'Tuyến 1 – Thứ Hai', pressed: true })

    // Bấm ô đã chọn: giữ nguyên ô và mở phần cài đặt để sửa kỹ sư / ghi chú
    expect(screen.queryByLabelText(/Kỹ sư phụ trách/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tuyến 1 – Thứ Hai' }))
    expect(pressed('SEG-001')).toEqual(['Tuyến 1 – Thứ Hai'])
    expect(screen.getByLabelText(/Kỹ sư phụ trách/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tuyến 1 – Thứ Tư' }))
    expect(pressed('SEG-001')).toEqual(['Tuyến 1 – Thứ Hai', 'Tuyến 1 – Thứ Tư'])
    // Ô mới hiện ngay ngày phiếu đầu tiên, không cần lưu
    expect(
      within(screen.getByRole('button', { name: 'Tuyến 1 – Thứ Tư' })).getByText(/^từ \d{2}\/\d{2}$/)
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ Thứ Hai – Tuyến 1' }))
    expect(pressed('SEG-001')).toEqual(['Tuyến 1 – Thứ Tư'])

    fireEvent.click(screen.getByRole('button', { name: 'Tuyến 2 – Thứ Sáu' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tuyến 2 – Chủ Nhật' }))
    expect(pressed('SEG-002')).toEqual(['Tuyến 2 – Thứ Sáu', 'Tuyến 2 – Chủ Nhật'])

    api.getRecurringSurveySchedules.mockResolvedValue({ items: [] })
    fireEvent.click(screen.getByRole('button', { name: /Lưu 4 thay đổi/ }))

    await waitFor(() => expect(api.deleteRecurringSurveySchedule).toHaveBeenCalledWith('SRS-001'))
    for (const [segment_id, day_of_week] of [
      ['SEG-001', 3],
      ['SEG-002', 5],
      ['SEG-002', 7],
    ] as const) {
      expect(api.createRecurringSurveySchedule).toHaveBeenCalledWith({
        commune_id: 'COM-001',
        segment_id,
        day_of_week,
      })
    }
    expect(api.patchRecurringSurveySchedule).not.toHaveBeenCalled()
  })

  it('shows the effective week and generation date after Thursday 17:00', async () => {
    vi.setSystemTime(new Date('2026-12-17T10:05:00Z'))
    try {
      renderModal()
      await screen.findByRole('button', { name: 'Tuyến 1 – Thứ Hai', pressed: true })
      expect(screen.getByText(/hiệu lực từ thứ Hai 28\/12\/2026\. Phiếu tuần đó được tạo lúc 17:00 thứ Năm 24\/12\/2026\./))
        .toBeInTheDocument()
      expect(screen.getByText('Phiếu đã tạo không đổi theo lịch. Muốn đổi người, mở chi tiết phiếu.')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the effective week and the plain engineer wording before Thursday 17:00', async () => {
    vi.setSystemTime(new Date('2026-12-17T09:55:00Z'))
    try {
      renderModal()
      const cell = await screen.findByRole('button', { name: 'Tuyến 1 – Thứ Hai', pressed: true })
      expect(screen.getByText(/thứ Hai 21\/12\/2026\. Phiếu tuần đó được tạo lúc 17:00 thứ Năm 17\/12\/2026/))
        .toBeInTheDocument()
      expect(within(cell).getByText('Tự động')).toBeInTheDocument()
      fireEvent.click(cell)
      expect(
        screen.getByRole('option', { name: 'Phân công tự động' })
      ).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('locks the grid and settings while saving so edits are not overwritten', async () => {
    let finishCreate: (value: unknown) => void = () => {}
    api.createRecurringSurveySchedule.mockReturnValue(new Promise((resolve) => (finishCreate = resolve)))
    renderModal()
    await screen.findByRole('button', { name: 'Tuyến 1 – Thứ Hai', pressed: true })

    fireEvent.click(screen.getByRole('button', { name: 'Tuyến 2 – Thứ Năm' }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu 1 thay đổi/ }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Tuyến 1 – Thứ Ba' })).toBeDisabled())
    expect(screen.getByLabelText(/Kỹ sư phụ trách/)).toBeDisabled()
    expect(screen.getByLabelText('Ghi chú')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Bỏ Thứ Năm – Tuyến 2' })).toBeDisabled()

    finishCreate(item({ schedule_id: 'SRS-002', segment_id: 'SEG-002', day_of_week: 4 }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tuyến 1 – Thứ Ba' })).toBeEnabled())
  })

  it('shows a 409 on the exact cell and keeps the user choice for that row', async () => {
    api.createRecurringSurveySchedule.mockRejectedValue(apiError(409, 'SURVEY_SCHEDULE_EXISTS'))
    renderModal()
    await screen.findByRole('button', { name: 'Tuyến 1 – Thứ Hai', pressed: true })

    fireEvent.click(screen.getByRole('button', { name: 'Tuyến 2 – Thứ Năm' }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu 1 thay đổi/ }))

    const cell = await screen.findByRole('button', { name: 'Tuyến 2 – Thứ Năm', pressed: true })
    await waitFor(() => expect(cell.className).toContain('ring-rose-500'))
    expect(within(screen.getByTestId('row-SEG-002')).getByText(/Thứ Năm: Tuyến đã có lịch/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tuyến 1 – Thứ Hai' }).className).not.toContain('ring-rose-500')
  })
})
