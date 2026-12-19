import React from 'react'
import { AlertTriangle } from 'lucide-react'

interface UnlistedSelectionNoticeProps {
  text: string
  onClear: () => void
}

/** Báo phần đang chọn nhưng không hiện trong danh sách của tuyến, kèm nút bỏ chọn riêng phần đó */
export const UnlistedSelectionNotice: React.FC<UnlistedSelectionNoticeProps> = ({ text, onClear }) => (
  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
    <span className="flex items-center gap-1.5">
      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
      {text}
    </span>
    <button type="button" onClick={onClear} className="shrink-0 font-bold underline hover:no-underline cursor-pointer">
      Bỏ các mục này
    </button>
  </div>
)
