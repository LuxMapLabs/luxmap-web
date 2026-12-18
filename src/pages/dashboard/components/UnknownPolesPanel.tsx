import React, { useState } from 'react'
import { AlertCircle, CalendarPlus, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { MAX_POLES_PER_GPS_ORDER, type UnknownPoleRow } from '../../../utils/dashboard/unknownPoles'

interface UnknownPolesPanelProps {
  rows: UnknownPoleRow[]
  /** Số cột chưa quét theo thống kê nhưng không có trong `rows` */
  hiddenCount: number
  /** Danh sách cột thiếu GPS của dashboard đã chạm giới hạn tải */
  capped: boolean
  loading: boolean
  error: boolean
  onRetry: () => void
  onCreateSchedule: (poleIds: string[]) => void
}

// Danh sách cột chưa quét của một tuyến, mở ngay dưới tuyến đó trong thẻ "Tình trạng chiếu sáng"
export const UnknownPolesPanel: React.FC<UnknownPolesPanelProps> = ({
  rows,
  hiddenCount,
  capped,
  loading,
  error,
  onRetry,
  onCreateSchedule,
}) => {
  const code = usePoleCode()
  const [pickedIds, setPickedIds] = useState<string[]>([])

  const selectable = rows.filter((r) => !r.busy).map((r) => r.poleId)
  // Số liệu tự làm mới: cột vừa vào phiếu khác thì không còn tính là đang chọn
  const selectedIds = selectable.filter((id) => pickedIds.includes(id))
  const isAllSelected = selectedIds.length === Math.min(selectable.length, MAX_POLES_PER_GPS_ORDER)

  const warnLimit = () => toast.warning(`Mỗi phiếu cập nhật chỉ chọn được tối đa ${MAX_POLES_PER_GPS_ORDER} cột.`)

  const handleToggle = (poleId: string) => {
    if (selectedIds.includes(poleId)) {
      setPickedIds(selectedIds.filter((id) => id !== poleId))
    } else if (selectedIds.length >= MAX_POLES_PER_GPS_ORDER) {
      warnLimit()
    } else {
      setPickedIds([...selectedIds, poleId])
    }
  }

  const handleToggleAll = () => {
    if (isAllSelected) {
      setPickedIds([])
      return
    }
    if (selectable.length > MAX_POLES_PER_GPS_ORDER) warnLimit()
    setPickedIds(selectable.slice(0, MAX_POLES_PER_GPS_ORDER))
  }

  if (loading) {
    return (
      <div className="mt-2.5 space-y-2 rounded-2xl bg-slate-50 p-3" aria-busy="true" aria-label="Đang tải cột chưa quét">
        <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
        <div className="h-8 animate-pulse rounded-lg bg-slate-200" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="mt-2.5 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600">
        <span className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          Không tải được danh sách cột chưa quét
        </span>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Tải lại danh sách
        </button>
      </div>
    )
  }

  return (
    <div className="mt-2.5 rounded-2xl bg-slate-50 p-3">
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500">Không có cột chưa quét nào để lập lịch trên tuyến này</p>
      ) : (
        <ul className="grid max-h-52 grid-cols-1 gap-2 overflow-y-auto p-0.5 pr-1.5 sm:grid-cols-2">
          {rows.map((row) => {
            const isSelected = selectedIds.includes(row.poleId)
            return (
              <li key={row.poleId}>
                <button
                  type="button"
                  disabled={row.busy}
                  aria-pressed={isSelected}
                  onClick={() => handleToggle(row.poleId)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-all duration-150 ${
                    row.busy
                      ? 'cursor-not-allowed border-transparent bg-white/60'
                      : isSelected
                        ? 'cursor-pointer border-teal-600 bg-teal-50 shadow-md ring-1 ring-teal-600'
                        : 'cursor-pointer border-transparent bg-white hover:border-slate-300'
                  }`}
                >
                  <span className={`truncate font-semibold ${row.busy ? 'text-slate-400' : 'text-slate-800'}`}>
                    {code(row.poleId)}
                  </span>
                  {row.busy ? (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                      Đang có phiếu
                    </span>
                  ) : row.missingGps ? (
                    <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                      Thiếu GPS
                    </span>
                  ) : (
                    <span className="shrink-0 text-[10px] font-medium text-slate-500">Có GPS, chưa có trạng thái</span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {hiddenCount > 0 && (
        <p className="mt-2 text-[11px] text-slate-500">
          {capped
            ? `Còn ${hiddenCount} cột chưa hiện: danh sách cột thiếu GPS quá dài nên chưa tải đủ.`
            : `Còn ${hiddenCount} cột chưa hiện, thường là cột thiếu GPS đã nằm trong phiếu cập nhật khác.`}
        </p>
      )}

      {selectable.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleToggleAll}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
          >
            {isAllSelected ? 'Bỏ chọn tất cả' : `Chọn tất cả (${selectable.length})`}
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => onCreateSchedule(selectedIds)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-teal-700 cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Tạo lịch cập nhật ({selectedIds.length} cột)
          </button>
        </div>
      )}
    </div>
  )
}
