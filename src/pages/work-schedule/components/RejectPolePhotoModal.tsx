import React, { useState } from 'react'
import { X, XCircle } from 'lucide-react'

interface RejectPolePhotoModalProps {
  poleCode: string
  isSubmitting: boolean
  onClose: () => void
  onReject: (reason: string) => void
}

/** Hỏi lại và lấy lý do trước khi từ chối ảnh/video khảo sát của một cột (quyết định không hoàn tác được). */
export const RejectPolePhotoModal: React.FC<RejectPolePhotoModalProps> = ({
  poleCode,
  isSubmitting,
  onClose,
  onReject,
}) => {
  const [reason, setReason] = useState('')

  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <form
        role="dialog"
        aria-label={`Từ chối cột ${poleCode}`}
        onSubmit={(e) => {
          e.preventDefault()
          if (reason.trim()) onReject(reason.trim())
        }}
        className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-5 flex flex-col gap-3.5"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <XCircle className="w-5 h-5 text-rose-600" />
            Từ chối cột {poleCode}
          </h4>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng"
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Kết quả của cột này sẽ không được ghi nhận. <strong>Không hoàn tác được.</strong>
        </p>

        <label className="flex flex-col gap-1.5 text-xs font-bold text-slate-700">
          Lý do từ chối (*):
          <textarea
            rows={3}
            required
            maxLength={500}
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ví dụ: ảnh chụp nhầm cột, ảnh quá mờ..."
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-rose-500 resize-none"
          />
        </label>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3.5 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer"
          >
            Quay lại
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !reason.trim()}
            className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? 'Đang gửi...' : 'Từ chối cột này'}
          </button>
        </div>
      </form>
    </div>
  )
}
