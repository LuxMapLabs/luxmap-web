/**
 * Lưới tuần cho lịch khảo sát định kỳ: mỗi tuyến bật được NHIỀU thứ, mỗi ô là một lịch riêng
 * (`/survey-schedules/recurring`, khóa tự nhiên tuyến + thứ). Module này giữ trạng thái lưới, tính các lệnh API
 * cần gửi khi lưu theo diff so với dữ liệu đã tải, và tính trước ngày lịch sẽ sinh phiếu.
 *
 * PATCH /survey-schedules/recurring/{id} chỉ nhận `is_active`, `assigned_to`, `note` (đổi `day_of_week`
 * → 400 SERVER_OWNED_FIELD), nên bỏ một thứ = DELETE, thêm một thứ = POST.
 */
import type {
  CreateSurveyRecurringRequest,
  PatchSurveyRecurringRequest,
  SurveyRecurringItem,
} from '../../types/survey-schedules/recurring'

export const WEEK_DAYS = [
  { value: 1, label: 'Thứ Hai', short: 'T2' },
  { value: 2, label: 'Thứ Ba', short: 'T3' },
  { value: 3, label: 'Thứ Tư', short: 'T4' },
  { value: 4, label: 'Thứ Năm', short: 'T5' },
  { value: 5, label: 'Thứ Sáu', short: 'T6' },
  { value: 6, label: 'Thứ Bảy', short: 'T7' },
  { value: 7, label: 'Chủ Nhật', short: 'CN' },
] as const

export const dayLabel = (day: number): string =>
  WEEK_DAYS.find((d) => d.value === day)?.label ?? `Thứ ${day}`

/** Một ô đang bật (một thứ của một tuyến). `assignedTo = null` → hệ thống tự chọn kỹ sư ít việc nhất. */
export interface GridCell {
  assignedTo: string | null
  note: string
  isActive: boolean
}

/** thứ (1 = Thứ Hai … 7 = Chủ Nhật) → ô đang bật */
export type RowCells = Record<number, GridCell>

/** segment_id → các ô đang bật của hàng */
export type GridState = Record<string, RowCells>

export interface RowBaseline {
  /** Lịch đã lưu theo thứ. */
  byDay: Record<number, SurveyRecurringItem>
  /** Lịch trùng tuyến + thứ (dữ liệu cũ) — bị xoá khi lưu. */
  duplicates: SurveyRecurringItem[]
}

export type Baseline = Record<string, RowBaseline>

/** Các thứ đang bật của một hàng, theo thứ tự trong tuần */
export const rowDays = (row: RowCells | undefined): number[] =>
  Object.keys(row ?? {})
    .map(Number)
    .sort((a, b) => a - b)

/** Gom lịch theo tuyến và thứ; trùng thứ thì giữ lịch đang bật (không có thì lịch đầu tiên), còn lại là lịch trùng. */
export function buildBaseline(items: SurveyRecurringItem[]): Baseline {
  const baseline: Baseline = {}
  for (const item of items) {
    if (!item.segment_id || !item.schedule_id) continue
    const row = (baseline[item.segment_id] ??= { byDay: {}, duplicates: [] })
    const day = item.day_of_week ?? 1
    const current = row.byDay[day]
    if (!current) row.byDay[day] = item
    else if (current.is_active === false && item.is_active !== false) {
      row.duplicates.push(current)
      row.byDay[day] = item
    } else row.duplicates.push(item)
  }
  return baseline
}

const cellFromItem = (item: SurveyRecurringItem): GridCell => ({
  assignedTo: item.assigned_to || null,
  note: item.note ?? '',
  isActive: item.is_active !== false,
})

export function gridFromBaseline(baseline: Baseline): GridState {
  const grid: GridState = {}
  for (const [segmentId, row] of Object.entries(baseline)) {
    const cells: RowCells = {}
    for (const [day, item] of Object.entries(row.byDay)) cells[Number(day)] = cellFromItem(item)
    grid[segmentId] = cells
  }
  return grid
}

/**
 * Bấm ô (segment, day): ô đang bật → tắt; ô trống → bật. Ô mới lấy kỹ sư và ghi chú của ô đầu tiên đang bật
 * cùng hàng (thường cùng một người khảo sát cả tuyến), luôn ở trạng thái chạy.
 */
export function toggleCell(grid: GridState, segmentId: string, day: number): GridState {
  const row = { ...(grid[segmentId] ?? {}) }
  if (row[day]) {
    delete row[day]
  } else {
    const template = row[rowDays(row)[0]]
    row[day] = { assignedTo: template?.assignedTo ?? null, note: template?.note ?? '', isActive: true }
  }
  return { ...grid, [segmentId]: row }
}

export function updateCell(
  grid: GridState,
  segmentId: string,
  day: number,
  patch: Partial<GridCell>
): GridState {
  const current = grid[segmentId]?.[day]
  if (!current) return grid
  return { ...grid, [segmentId]: { ...grid[segmentId], [day]: { ...current, ...patch } } }
}

export type SaveOp =
  | {
      kind: 'create'
      segmentId: string
      day: number
      body: CreateSurveyRecurringRequest
      /** Sau khi tạo thì PATCH is_active=false (POST luôn tạo lịch đang bật). */
      pauseAfterCreate: boolean
    }
  | { kind: 'patch'; segmentId: string; day: number; scheduleId: string; body: PatchSurveyRecurringRequest }
  | { kind: 'delete'; segmentId: string; day: number; scheduleId: string; reason: 'removed' | 'duplicate' }

const normNote = (note: string | null | undefined): string | null => {
  const trimmed = (note ?? '').trim()
  return trimmed === '' ? null : trimmed
}

/**
 * Lệnh API cần gửi để server khớp với lưới. `communeOf` trả xã của tuyến (để gửi `commune_id` khi tạo).
 */
export function planSave(
  baseline: Baseline,
  grid: GridState,
  communeOf: (segmentId: string) => string | undefined
): SaveOp[] {
  const ops: SaveOp[] = []
  const segmentIds = new Set([...Object.keys(baseline), ...Object.keys(grid)])

  for (const segmentId of segmentIds) {
    const row = baseline[segmentId] ?? { byDay: {}, duplicates: [] }
    const cells = grid[segmentId] ?? {}
    const days = new Set([...rowDays(cells), ...Object.keys(row.byDay).map(Number)])

    for (const day of [...days].sort((a, b) => a - b)) {
      const cell = cells[day]
      const saved = row.byDay[day]
      if (cell && saved) {
        const body: PatchSurveyRecurringRequest = {}
        if (cell.isActive !== (saved.is_active !== false)) body.is_active = cell.isActive
        if ((cell.assignedTo || null) !== (saved.assigned_to || null)) body.assigned_to = cell.assignedTo || null
        if (normNote(cell.note) !== normNote(saved.note)) body.note = normNote(cell.note)
        if (Object.keys(body).length > 0) {
          ops.push({ kind: 'patch', segmentId, day, scheduleId: saved.schedule_id!, body })
        }
      } else if (cell) {
        ops.push({
          kind: 'create',
          segmentId,
          day,
          body: {
            commune_id: communeOf(segmentId),
            segment_id: segmentId,
            day_of_week: day,
            ...(cell.assignedTo ? { assigned_to: cell.assignedTo } : {}),
            ...(normNote(cell.note) ? { note: normNote(cell.note) } : {}),
          },
          pauseAfterCreate: !cell.isActive,
        })
      } else if (saved) {
        ops.push({ kind: 'delete', segmentId, day, scheduleId: saved.schedule_id!, reason: 'removed' })
      }
    }

    for (const dup of row.duplicates) {
      ops.push({
        kind: 'delete',
        segmentId,
        day: dup.day_of_week ?? 0,
        scheduleId: dup.schedule_id!,
        reason: 'duplicate',
      })
    }
  }
  return ops
}

// Giờ lịch khảo sát tại Việt Nam (UTC+07:00). Dùng bộ getter UTC sau khi dịch giờ để
// các phép tính ngày không lệ thuộc múi giờ hoặc giờ mùa hè trên máy quản lý.
const addDays = (d: Date, n: number): Date => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n))
const ymd = (d: Date): string => d.toISOString().slice(0, 10)

export function recurringWeeks(now: Date) {
  const local = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  const monday = addDays(local, -((local.getUTCDay() + 6) % 7))
  const cutoff = addDays(monday, 3)
  cutoff.setUTCHours(17)
  const closed = local >= cutoff
  const editable = addDays(monday, closed ? 14 : 7)
  const locked = addDays(monday, closed ? 7 : 0)
  return {
    editableStart: ymd(editable),
    editableEnd: ymd(addDays(editable, 6)),
    lockedStart: ymd(locked),
    lockedEnd: ymd(addDays(locked, 6)),
    nextWeekIsLocked: closed,
  }
}

export interface RunPreview {
  kind: 'scheduled' | 'paused'
  date: string | null
}

export function runPreview(
  cell: GridCell,
  day: number,
  saved: SurveyRecurringItem | undefined,
  now: Date = new Date()
): RunPreview {
  if (!cell.isActive) return { kind: 'paused', date: null }
  const { editableStart } = recurringWeeks(now)
  const editableDate = ymd(addDays(new Date(editableStart), day - 1))
  const savedDate = saved?.is_active !== false ? saved?.first_occurrence_date : null
  return { kind: 'scheduled', date: savedDate && savedDate > editableDate ? savedDate : editableDate }
}

// --- Lưu ------------------------------------------------------------------------------------

export interface ScheduleError {
  code: string
  message: string
}

const ERROR_MESSAGES: Record<string, string> = {
  // Sau mỗi lần lưu lưới đã tải lại từ máy chủ, nên không bảo người dùng "tải lại".
  SURVEY_SCHEDULE_EXISTS: 'Tuyến đã có lịch vào thứ này (có thể vừa được người khác tạo); lưới đã cập nhật theo máy chủ.',
  CROSS_COMMUNE_REFERENCE: 'Tuyến không thuộc địa bàn xã của lịch.',
  ASSIGNEE_NOT_ELIGIBLE: 'Kỹ sư được chọn không phụ trách xã / tuyến này.',
  SURVEY_SCHEDULE_NOT_FOUND: 'Lịch không còn trên hệ thống; lưới đã cập nhật theo máy chủ.',
  ASSET_NOT_FOUND: 'Không tìm thấy tuyến đường trên hệ thống.',
  ROLE_FORBIDDEN: 'Chỉ Quản lý được sửa lịch khảo sát định kỳ.',
  COMMUNE_FORBIDDEN: 'Địa bàn xã nằm ngoài phạm vi tài khoản.',
}

/** Đọc lỗi `{ error: { code, message } }` của API thành thông điệp tiếng Việt. */
export function describeScheduleError(err: unknown): ScheduleError {
  const response = (err as { response?: { status?: number; data?: any } })?.response
  const code: string = response?.data?.error?.code ?? (response?.status ? `HTTP_${response.status}` : 'NETWORK')
  const message =
    ERROR_MESSAGES[code] ??
    response?.data?.error?.message ??
    (err as { message?: string })?.message ??
    'Không thể lưu lịch.'
  return { code, message }
}

export const cellKey = (segmentId: string, day: number) => `${segmentId}:${day}`

export interface SaveApi {
  create(body: CreateSurveyRecurringRequest): Promise<SurveyRecurringItem>
  patch(id: string, body: PatchSurveyRecurringRequest): Promise<SurveyRecurringItem>
  remove(id: string): Promise<void>
}

export interface SaveResult {
  succeeded: number
  /** cellKey → lỗi, để hiện đúng ô. */
  errors: Record<string, ScheduleError>
  /** Tuyến có ít nhất một lệnh lỗi: giữ lựa chọn của người dùng ở các hàng này sau khi tải lại. */
  failedSegments: Set<string>
}

/** Gửi lần lượt từng lệnh; lỗi của một ô không chặn các ô khác. */
export async function executeSave(ops: SaveOp[], api: SaveApi): Promise<SaveResult> {
  const result: SaveResult = { succeeded: 0, errors: {}, failedSegments: new Set() }
  for (const op of ops) {
    try {
      if (op.kind === 'create') {
        const created = await api.create(op.body)
        if (op.pauseAfterCreate && created.schedule_id) {
          await api.patch(created.schedule_id, { is_active: false })
        }
      } else if (op.kind === 'patch') {
        await api.patch(op.scheduleId, op.body)
      } else {
        await api.remove(op.scheduleId)
      }
      result.succeeded++
    } catch (err) {
      result.errors[cellKey(op.segmentId, op.day)] = describeScheduleError(err)
      result.failedSegments.add(op.segmentId)
    }
  }
  return result
}
