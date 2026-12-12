import React from 'react'
import { AlertTriangle, Check, RotateCcw, Send, X } from 'lucide-react'
import type { WorkOrderFixtureChangeItem } from '../../../types/workorders/orders'
import { summarizeFixtureChanges } from '../../../utils/work-schedule/fixtureChanges'

interface RepairVerifyConfirmModalProps {
  isOpen: boolean
  /** Khai báo bộ đèn của phiếu; null khi chưa tải được chi tiết phiếu. */
  items: WorkOrderFixtureChangeItem[] | null
  isSubmitting: boolean
  /** Lỗi duyệt theo cột vừa nhận từ máy chủ (nếu có). */
  issue: { message: string; returnNote: string } | null
  poleCode: (poleId?: string | null) => string
  onConfirm: () => void
  onReturn: (note: string) => void
  onClose: () => void
}

/** Xác nhận duyệt phiếu sửa chữa: nói trước những gì sẽ đổi trong tài sản và cột nào vẫn còn sự cố. */
export const RepairVerifyConfirmModal: React.FC<RepairVerifyConfirmModalProps> = ({
  isOpen,
  items,
  isSubmitting,
  issue,
  poleCode,
  onConfirm,
  onReturn,
  onClose,
}) => {
  if (!isOpen) return null
  const summary = summarizeFixtureChanges(items)
  const newFittings = summary.replaced + summary.installedNew

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-5 flex flex-col gap-3.5 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <span className="p-1 rounded-lg bg-emerald-100 text-emerald-700">
              <Check className="w-4 h-4" />
            </span>
            Duyệt Báo Cáo Sửa Chữa
          </h4>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {items === null ? (
          <p className="text-xs text-slate-600">
            Chưa tải được khai báo bộ đèn của phiếu. Mở "Xem Báo Cáo Hiện Trường Thực Địa" để kiểm tra trước khi duyệt.
          </p>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-600">
            Kỹ sư chưa khai báo bộ đèn cho báo cáo này. Duyệt sẽ đóng các sự cố nhưng không thay đổi bộ đèn trong tài sản.
          </p>
        ) : (
          <ul className="text-xs text-slate-700 flex flex-col gap-1 list-disc pl-4">
            {newFittings > 0 && (
              <li>
                Duyệt sẽ cập nhật <strong>{newFittings} bộ đèn</strong> vào tài sản
                {summary.installedNew > 0 && ` (${summary.replaced} thay, ${summary.installedNew} lắp mới)`}.
              </li>
            )}
            {summary.repairedInPlace > 0 && (
              <li>
                <strong>{summary.repairedInPlace} cột</strong> sửa tại chỗ, giữ nguyên bộ đèn.
              </li>
            )}
            {newFittings === 0 && summary.repairedInPlace === 0 && <li>Không có cột nào được thay hoặc sửa.</li>}
          </ul>
        )}

        {summary.notFixed.length > 0 && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex flex-col gap-1">
            <span className="font-extrabold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Còn {summary.notFixed.length} cột chưa sửa được
            </span>
            <ul className="list-disc pl-4">
              {summary.notFixed.map((c, idx) => (
                <li key={`${c.pole_id}-${idx}`}>
                  {poleCode(c.pole_id)}
                  {c.note ? `: ${c.note}` : ''}
                </li>
              ))}
            </ul>
            <span>Sự cố của các cột này vẫn mở sau khi duyệt, cần tạo phiếu sửa chữa mới.</span>
          </div>
        )}

        {issue && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex flex-col gap-2">
            <span className="font-semibold">{issue.message}</span>
            <button
              type="button"
              onClick={() => onReturn(issue.returnNote)}
              className="self-start flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Trả lại cho kỹ sư</span>
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isSubmitting ? 'Đang duyệt...' : 'Duyệt & Gửi lên cấp trên'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
