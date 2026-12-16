import React from 'react'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import type { PageSlice } from '../../../utils/dashboard/warrantyList'

interface TableSearchBoxProps {
  value: string
  placeholder: string
  ariaLabel: string
  onChange: (value: string) => void
}

/** Ô tìm kiếm của các bảng trong thẻ "Bảo hành và bảo dưỡng" */
export const TableSearchBox: React.FC<TableSearchBoxProps> = ({ value, placeholder, ariaLabel, onChange }) => (
  <div className="relative w-full sm:w-72">
    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none transition focus:border-teal-500 focus:bg-white [&::-webkit-search-cancel-button]:hidden"
    />
    {value.trim() !== '' && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Xóa tìm kiếm"
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
      >
        <X className="h-3 w-3" />
      </button>
    )}
  </div>
)

interface TablePagerProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  /** Đang tải trang mới: khoá cả hai nút */
  disabled?: boolean
}

const PAGER_BUTTON =
  'flex h-7 w-7 max-md:h-11 max-md:w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 cursor-pointer disabled:cursor-default disabled:opacity-40'

/** Nút chuyển trang của các bảng trong thẻ "Bảo hành và bảo dưỡng" */
export const TablePager: React.FC<TablePagerProps> = ({ page, totalPages, onPageChange, disabled = false }) => (
  <div className="flex items-center gap-2">
    <button
      type="button"
      onClick={() => onPageChange(page - 1)}
      disabled={disabled || page <= 1}
      aria-label="Trang trước"
      className={PAGER_BUTTON}
    >
      <ChevronLeft className="h-4 w-4" />
    </button>
    <span className="min-w-20 text-center font-semibold text-slate-700 tabular-nums">
      Trang {page}/{totalPages}
    </span>
    <button
      type="button"
      onClick={() => onPageChange(page + 1)}
      disabled={disabled || page >= totalPages}
      aria-label="Trang sau"
      className={PAGER_BUTTON}
    >
      <ChevronRight className="h-4 w-4" />
    </button>
  </div>
)

interface TableResultsFooterProps {
  view: PageSlice<unknown>
  total: number
  itemLabel: string
  onPageChange: (page: number) => void
}

export function TableResultsFooter({ view, total, itemLabel, onPageChange }: TableResultsFooterProps) {
  if (total === 0) return null

  const hasMultiplePages = view.totalPages > 1
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500">
      <span className="tabular-nums">
        {hasMultiplePages ? `${view.from}–${view.to} trong tổng số ${total} ${itemLabel}` : `${total} ${itemLabel}`}
      </span>
      {hasMultiplePages && <TablePager page={view.page} totalPages={view.totalPages} onPageChange={onPageChange} />}
    </div>
  )
}
