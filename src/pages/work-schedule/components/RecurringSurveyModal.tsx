import React, { useEffect, useMemo, useRef, useState } from 'react'
import { X, RotateCcw, Loader2, User, ChevronDown, Pause, Play, AlertCircle, CalendarClock, Trash2 } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import {
  fetchRecurringModalRequest,
  saveRecurringGridRequest,
} from '../../../feature/work-schedule/workScheduleSlice'
import type { SurveyRecurringItem } from '../../../types/survey-schedules/recurring'
import type { WorkOrderAssignee } from '../../../types/workorders/orders'
import {
  WEEK_DAYS,
  buildBaseline,
  cellKey,
  dayLabel,
  gridFromBaseline,
  planSave,
  recurringWeeks,
  rowDays,
  runPreview,
  toggleCell,
  updateCell,
  type Baseline,
  type GridCell,
  type GridState,
  type RunPreview,
  type ScheduleError,
} from '../../../utils/work-schedule/recurringGrid'

interface RecurringSurveyModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  communeId?: string
  assignees?: WorkOrderAssignee[]
}

interface GridRow {
  segmentId: string
  name: string
  poleCount: number | null
  segmentCommuneId: string | null
}

const formatDate = (iso: string | null | undefined) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return d && m && y ? `${d}/${m}/${y}` : iso
}

/** "09/12" — ngày tháng ngắn cho ô lưới */
const shortDate = (iso: string | null | undefined) => formatDate(iso).slice(0, 5)

const runText = (run: RunPreview): string => {
  if (run.kind === 'paused') return 'Tạm dừng từ kỳ kế hoạch đang mở'
  return `Ngày khảo sát trong kỳ áp dụng: ${formatDate(run.date)}`
}

export const RecurringSurveyModal: React.FC<RecurringSurveyModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  communeId,
  assignees = [],
}) => {
  const scopedCommune = communeId && communeId !== '*' ? communeId : undefined

  const dispatch = useDispatch()
  const {
    schedules,
    segments,
    engineersByCommune,
    isLoading: loading,
    isSaving: saving,
    loadId,
    saveResult,
  } = useSelector((state: RootState) => state.workSchedule.recurringModal)
  const [baseline, setBaseline] = useState<Baseline>({})
  const [grid, setGrid] = useState<GridState>({})
  const [errors, setErrors] = useState<Record<string, ScheduleError>>({})
  // Các tuyến đang mở bảng chi tiết; mở nhiều tuyến cùng lúc để bấm ô tuyến khác không giấu bảng đang sửa
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const setRowExpanded = (segmentId: string, open: boolean) =>
    setExpanded((prev) => {
      if (prev.has(segmentId) === open) return prev
      const next = new Set(prev)
      if (open) next.add(segmentId)
      else next.delete(segmentId)
      return next
    })
  // Mốc giờ để tính ngày sinh phiếu (lưu trước / sau 17:00 thứ Năm); lấy lại mỗi lần mở popup
  const [now, setNow] = useState(() => new Date())

  // Mở popup / đổi xã: saga tải lịch, tuyến và kỹ sư; xong thì dựng lại lưới từ dữ liệu máy chủ
  useEffect(() => {
    if (!isOpen) return
    setErrors({})
    setExpanded(new Set())
    setNow(new Date())
    dispatch(fetchRecurringModalRequest(scopedCommune))
    const timer = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, communeId, dispatch])

  useEffect(() => {
    if (loadId === 0) return
    const nextBaseline = buildBaseline(schedules)
    setBaseline(nextBaseline)
    setGrid(gridFromBaseline(nextBaseline))
    // schedules luôn được cập nhật cùng loadId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadId])

  // Hàng = tuyến của xã; thêm tuyến chỉ có trong lịch (vd. tuyến liên xã) để không bị ẩn.
  const rows = useMemo<GridRow[]>(() => {
    const list: GridRow[] = segments
      .filter((s) => s.segment_id)
      .map((s) => ({
        segmentId: s.segment_id!,
        name: s.segment_name || s.segment_id!,
        poleCount: s.pole_count ?? null,
        segmentCommuneId: s.commune_id,
      }))
    const known = new Set(list.map((r) => r.segmentId))
    for (const [segmentId, row] of Object.entries(baseline)) {
      if (known.has(segmentId)) continue
      const item = Object.values(row.byDay)[0] ?? row.duplicates[0]
      list.push({
        segmentId,
        name: item?.segment_name || segmentId,
        poleCount: null,
        segmentCommuneId: item?.commune_id ?? null,
      })
    }
    return list
  }, [segments, baseline])

  const savedItems = (segmentId: string): SurveyRecurringItem[] => {
    const row = baseline[segmentId]
    if (!row) return []
    return [...Object.values(row.byDay), ...row.duplicates]
  }

  const communeOf = (segmentId: string): string | undefined =>
    savedItems(segmentId)[0]?.commune_id ||
    scopedCommune ||
    rows.find((r) => r.segmentId === segmentId)?.segmentCommuneId ||
    undefined

  const ops = useMemo(
    () => planSave(baseline, grid, communeOf),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseline, grid, rows, scopedCommune]
  )
  const dirtySegments = useMemo(() => new Set(ops.map((o) => o.segmentId)), [ops])
  const summaryText = useMemo(() => {
    const count = { added: 0, changed: 0, removed: 0 }
    for (const op of ops) {
      if (op.kind === 'create') count.added++
      else if (op.kind === 'patch') count.changed++
      else count.removed++
    }
    const parts = [
      count.added && `${count.added} thêm`,
      count.changed && `${count.changed} sửa`,
      count.removed && `${count.removed} bỏ`,
    ].filter(Boolean)
    return parts.length > 0 ? `Chưa lưu: ${parts.join(' · ')}` : 'Không có thay đổi.'
  }, [ops])

  const clearCellError = (segmentId: string, day: number) =>
    setErrors((prev) => {
      const key = cellKey(segmentId, day)
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })

  // Ô trống → thêm ngày; ô đã chọn → mở phần cài đặt của tuyến để sửa kỹ sư / ghi chú (bỏ ngày bằng nút "Bỏ")
  const handleCellClick = (segmentId: string, day: number) => {
    if (!grid[segmentId]?.[day]) {
      setGrid((prev) => toggleCell(prev, segmentId, day))
      clearCellError(segmentId, day)
    }
    setRowExpanded(segmentId, true)
  }

  const handleCellRemove = (segmentId: string, day: number) => {
    const row = grid[segmentId] ?? {}
    setGrid((prev) => toggleCell(prev, segmentId, day))
    clearCellError(segmentId, day)
    if (rowDays(row).length === 1) setRowExpanded(segmentId, false)
  }

  const handleCellEdit = (segmentId: string, day: number, patch: Partial<GridCell>) => {
    setGrid((prev) => updateCell(prev, segmentId, day, patch))
    clearCellError(segmentId, day)
  }

  // Lưu lưới: saga gửi lần lượt từng lệnh rồi tải lại lịch; kết quả áp lại vào lưới ở effect bên dưới
  const handleSave = () => {
    if (ops.length === 0) return
    dispatch(saveRecurringGridRequest({ ops, communeId: scopedCommune }))
  }

  // Áp kết quả lưu từ saga (chỉ phản ứng với kết quả mới, không phản ứng lại kết quả của lần mở trước)
  const handledSaveIdRef = useRef(saveResult?.id ?? 0)
  useEffect(() => {
    if (!saveResult || saveResult.id === handledSaveIdRef.current) return
    handledSaveIdRef.current = saveResult.id
    const nextBaseline = buildBaseline(saveResult.schedules)
    const nextGrid = gridFromBaseline(nextBaseline)
    // Hàng lỗi giữ lựa chọn của người dùng để sửa rồi lưu lại.
    saveResult.failedSegments.forEach((seg) => {
      nextGrid[seg] = grid[seg] ?? {}
    })
    setBaseline(nextBaseline)
    setGrid(nextGrid)
    setErrors(saveResult.errors)
    setNow(new Date())
    if (saveResult.succeeded > 0) onSuccess()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveResult])

  const handleReset = () => {
    setGrid(gridFromBaseline(baseline))
    setErrors({})
  }

  if (!isOpen) return null

  const weeks = recurringWeeks(now)
  const savedFor = (segmentId: string, day: number) => baseline[segmentId]?.byDay[day]

  const engineersFor = (segmentId: string) => engineersByCommune[communeOf(segmentId) ?? ''] ?? assignees

  const engineerName = (segmentId: string, userId: string | null) => {
    if (!userId) return 'Tự động'
    return (
      engineersFor(segmentId).find((e) => e.user_id === userId)?.full_name ||
      savedItems(segmentId).find((s) => s.assigned_to === userId)?.assigned_to_name ||
      userId
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/40 backdrop-blur-sm animate-in fade-in">
      <div
        role="dialog"
        aria-label="Lịch khảo sát định kỳ tuần"
        className="w-full max-w-5xl max-h-[90dvh] md:max-h-[90vh] flex flex-col overflow-hidden rounded-3xl border border-white/70 bg-white/85 backdrop-blur-xl shadow-[0_24px_64px_-16px_rgba(11,114,217,0.35)] animate-in zoom-in-95"
      >
        {/* HEADER */}
        <div className="px-4 py-4 sm:px-6 border-b border-sky-100/80 flex items-start justify-between gap-3 bg-linear-to-r from-sky-50/80 to-white/40 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#0B72D9]/10 text-[#0B72D9] flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Lịch Khảo Sát Định Kỳ Tuần</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Bấm ô trống để thêm ngày khảo sát, bấm ô đã chọn để sửa kỹ sư, ghi chú hoặc bỏ ngày; mỗi tuyến chọn
                được nhiều ngày trong tuần.
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
                <span>Đã chốt {formatDate(weeks.lockedStart)} – {formatDate(weeks.lockedEnd)}</span>
                <span>Áp dụng từ tuần {formatDate(weeks.editableStart)} – {formatDate(weeks.editableEnd)}</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                Chốt lịch lúc 17:00 thứ Năm (giờ Việt Nam). Đổi người cho ca đã chốt tại chi tiết phiếu.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-5 rounded bg-[#0B72D9]" aria-hidden />
                  Đang chạy: tên kỹ sư và ngày khảo sát trong kỳ áp dụng
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-5 rounded border border-dashed border-[#0B72D9]/60 bg-sky-50" aria-hidden />
                  Tạm dừng
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-xl hover:bg-slate-200/60 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-auto custom-scrollbar">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-[#0B72D9]" />
              <span className="text-xs font-semibold">Đang tải lịch khảo sát định kỳ...</span>
            </div>
          ) : rows.length === 0 ? (
            <div className="py-16 px-6 text-center text-sm text-slate-500">
              Xã chưa có tuyến đường nào để lập lịch khảo sát.
            </div>
          ) : (
            // Khoá cả lưới khi đang lưu: lưu xong lưới được thay bằng dữ liệu máy chủ, sửa lúc này sẽ bị mất
            <fieldset
              disabled={saving}
              aria-busy={saving}
              className="min-w-0 transition-opacity disabled:opacity-60 disabled:[&_*]:cursor-wait"
            >
              <table className="w-full min-w-[720px] table-fixed border-separate border-spacing-0 text-xs">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th className="sticky left-0 z-20 bg-white/95 backdrop-blur px-4 py-2.5 text-left font-bold text-slate-600 border-b border-slate-200/70 w-[220px]">
                      Tuyến đường
                    </th>
                    {WEEK_DAYS.map((d) => (
                      <th
                        key={d.value}
                        className="bg-white/95 backdrop-blur px-1 py-2.5 text-center font-bold text-slate-600 border-b border-slate-200/70"
                      >
                        {d.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const cells = grid[row.segmentId] ?? {}
                    const days = rowDays(cells)
                    const rowErrors = Object.entries(errors).filter(([k]) => k.startsWith(`${row.segmentId}:`))
                    const duplicates = baseline[row.segmentId]?.duplicates ?? []
                    const isExpanded = expanded.has(row.segmentId) && days.length > 0
                    const engineers = engineersFor(row.segmentId)
                    return (
                      <React.Fragment key={row.segmentId}>
                        <tr data-testid={`row-${row.segmentId}`}>
                          <td className="sticky left-0 z-[5] bg-white/95 backdrop-blur px-4 py-2 border-b border-slate-100 align-middle">
                            <button
                              type="button"
                              disabled={days.length === 0}
                              onClick={() => setRowExpanded(row.segmentId, !isExpanded)}
                              className="w-full flex items-center gap-1.5 text-left disabled:cursor-default cursor-pointer"
                              aria-expanded={isExpanded}
                            >
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span className="font-bold text-slate-800 truncate">{row.name}</span>
                                  {dirtySegments.has(row.segmentId) && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Chưa lưu" />
                                  )}
                                </span>
                                <span className="block text-[10.5px] text-slate-400 font-mono">
                                  {row.segmentId}
                                  {row.poleCount !== null ? ` · ${row.poleCount} cột` : ''}
                                  {days.length > 1 ? ` · ${days.length} ngày/tuần` : ''}
                                </span>
                              </span>
                              {days.length > 0 && (
                                <ChevronDown
                                  className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition ${isExpanded ? 'rotate-180' : ''}`}
                                />
                              )}
                            </button>
                            {duplicates.length > 0 && (
                              <p className="mt-1 text-[10.5px] text-amber-700">
                                Lịch trùng {duplicates.map((e) => dayLabel(e.day_of_week ?? 0)).join(', ')} — sẽ xoá khi
                                lưu
                              </p>
                            )}
                            {rowErrors.map(([k, e]) => (
                              <p key={k} className="mt-1 text-[10.5px] text-rose-600 flex items-start gap-1">
                                <AlertCircle className="w-3 h-3 mt-px shrink-0" />
                                <span>
                                  {dayLabel(Number(k.split(':').pop()))}: {e.message}
                                </span>
                              </p>
                            ))}
                          </td>
                          {WEEK_DAYS.map((d) => {
                            const cell = cells[d.value]
                            const error = errors[cellKey(row.segmentId, d.value)]
                            const run = cell ? runPreview(cell, d.value, savedFor(row.segmentId, d.value), now) : null
                            return (
                              <td key={d.value} className="px-1 py-1.5 border-b border-slate-100 align-middle">
                                <button
                                  type="button"
                                  aria-pressed={Boolean(cell)}
                                  aria-label={`${row.name} – ${d.label}`}
                                  title={error ? error.message : run ? `${runText(run)} — bấm để sửa` : undefined}
                                  onClick={() => handleCellClick(row.segmentId, d.value)}
                                  className={`w-full h-12 rounded-xl px-1 flex flex-col items-center justify-center gap-0.5 transition cursor-pointer border ${
                                    cell
                                      ? cell.isActive
                                        ? 'bg-[#0B72D9] border-[#0B72D9] text-white shadow-[0_6px_16px_-6px_rgba(11,114,217,0.7)]'
                                        : 'bg-sky-50/80 border-dashed border-[#0B72D9]/50 text-[#0B72D9]'
                                      : 'bg-white/50 border-slate-200/70 hover:bg-sky-50 hover:border-sky-200'
                                  } ${error ? 'ring-2 ring-rose-500 ring-offset-1' : ''}`}
                                >
                                  {cell ? (
                                    <>
                                      <span className="text-[11px] font-bold truncate max-w-full flex items-center gap-1">
                                        {!cell.isActive && <Pause className="w-3 h-3" />}
                                        {cell.isActive ? engineerName(row.segmentId, cell.assignedTo) : 'Tạm dừng'}
                                      </span>
                                      {run?.date && (
                                        <span className="text-[10px] opacity-85 tabular-nums">từ {shortDate(run.date)}</span>
                                      )}
                                    </>
                                  ) : error ? (
                                    <AlertCircle className="w-4 h-4 text-rose-500" />
                                  ) : null}
                                </button>
                              </td>
                            )
                          })}
                        </tr>
                        {isExpanded && (
                          <tr>
                            <td colSpan={8} className="px-4 py-3 border-b border-slate-100 bg-sky-50/50">
                              <div className="flex flex-col gap-3">
                                {days.map((day) => {
                                  const cell = cells[day]
                                  const run = runPreview(cell, day, savedFor(row.segmentId, day), now)
                                  const idSuffix = `${row.segmentId}-${day}`
                                  return (
                                    <div
                                      key={day}
                                      className="grid gap-3 items-end sm:grid-cols-[88px_minmax(0,1fr)_minmax(0,1.3fr)_auto_auto]"
                                    >
                                      <div className="flex flex-col gap-1 self-center">
                                        <span className="inline-flex w-fit items-center px-2.5 py-1 rounded-lg bg-[#0B72D9]/10 text-[#0B72D9] text-[11px] font-bold">
                                          {dayLabel(day)}
                                        </span>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        <label
                                          htmlFor={`engineer-${idSuffix}`}
                                          className="text-[11px] font-bold text-slate-600 flex items-center gap-1"
                                        >
                                          <User className="w-3.5 h-3.5" /> Kỹ sư phụ trách
                                        </label>
                                        {/* select gốc: popover của OpsSelect bị khung cuộn của lưới cắt mất */}
                                        <select
                                          id={`engineer-${idSuffix}`}
                                          value={cell.assignedTo ?? ''}
                                          onChange={(e) =>
                                            handleCellEdit(row.segmentId, day, { assignedTo: e.target.value || null })
                                          }
                                          className="w-full min-h-[38px] text-xs font-semibold text-slate-800 bg-white/80 border border-slate-200 rounded-xl px-3 outline-none focus:border-[#0B72D9] cursor-pointer"
                                        >
                                          <option value="">Để trống — tự chọn kỹ sư ít việc nhất</option>
                                          {cell.assignedTo && !engineers.some((e) => e.user_id === cell.assignedTo) && (
                                            <option value={cell.assignedTo}>
                                              {engineerName(row.segmentId, cell.assignedTo)}
                                            </option>
                                          )}
                                          {engineers.map((eng) => (
                                            <option key={eng.user_id} value={eng.user_id || ''}>
                                              {eng.full_name || eng.user_id}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        <label
                                          htmlFor={`note-${idSuffix}`}
                                          className="text-[11px] font-bold text-slate-600"
                                        >
                                          Ghi chú
                                        </label>
                                        <input
                                          id={`note-${idSuffix}`}
                                          value={cell.note}
                                          maxLength={1000}
                                          onChange={(e) => handleCellEdit(row.segmentId, day, { note: e.target.value })}
                                          placeholder="Ghi chú cho phiếu khảo sát..."
                                          className="w-full min-h-[38px] text-xs text-slate-800 bg-white/80 border border-slate-200 rounded-xl px-3 outline-none focus:border-[#0B72D9]"
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleCellEdit(row.segmentId, day, { isActive: !cell.isActive })}
                                        className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition ${
                                          cell.isActive
                                            ? 'bg-white/80 border-slate-200 text-slate-700 hover:bg-white'
                                            : 'bg-[#0B72D9] border-[#0B72D9] text-white'
                                        }`}
                                      >
                                        {cell.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                        {cell.isActive ? 'Tạm dừng' : 'Chạy lại'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleCellRemove(row.segmentId, day)}
                                        aria-label={`Bỏ ${dayLabel(day)} – ${row.name}`}
                                        className="min-h-[38px] px-3 rounded-xl text-xs font-bold border border-rose-200 bg-white/80 text-rose-600 hover:bg-rose-50 flex items-center gap-1.5 cursor-pointer transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        Bỏ ngày
                                      </button>
                                      <p
                                        className={`sm:col-span-5 -mt-1.5 text-[11px] flex items-center gap-1 ${
                                          run.kind === 'paused' ? 'text-slate-400' : 'text-slate-600'
                                        }`}
                                      >
                                        <CalendarClock className="w-3 h-3 shrink-0" />
                                        {runText(run)}
                                      </p>
                                    </div>
                                  )
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </fieldset>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-4 py-3 sm:px-6 border-t border-slate-200/70 bg-white/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500">{summaryText}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              disabled={ops.length === 0 || saving}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer disabled:opacity-40 disabled:cursor-default"
            >
              Hoàn tác
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={ops.length === 0 || saving || loading}
              className="flex items-center gap-2 px-5 py-2 bg-[#0B72D9] hover:bg-[#0961b8] text-white text-xs font-bold rounded-xl shadow-sm transition cursor-pointer disabled:opacity-40 disabled:cursor-default"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {saving ? 'Đang lưu...' : `Lưu ${ops.length > 0 ? `${ops.length} ` : ''}thay đổi`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
