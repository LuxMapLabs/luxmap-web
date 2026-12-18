import React from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

interface DataIssueBannerProps {
  /** Phần số liệu chưa từng tải được */
  missing: string[]
  /** Phần số liệu đang hiện số cũ */
  stale: string[]
  loading: boolean
  onRetry: () => void
}

// Báo phần số liệu không tải được, để số trống hoặc số cũ trên dashboard không bị hiểu nhầm là số thật
export const DataIssueBanner: React.FC<DataIssueBannerProps> = ({ missing, stale, loading, onRetry }) => {
  if (missing.length === 0 && stale.length === 0) return null
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
    >
      <div className="flex min-w-0 items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div className="space-y-0.5">
          {missing.length > 0 && (
            <p>
              <strong>Chưa tải được:</strong> {missing.join(', ')}. Các ô liên quan đang trống, không phải bằng 0.
            </p>
          )}
          {stale.length > 0 && (
            <p>
              <strong>Đang hiện số cũ:</strong> {stale.join(', ')}. Các lượt làm mới gần đây bị lỗi.
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={loading}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 transition-colors hover:bg-amber-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        Tải lại số liệu
      </button>
    </div>
  )
}
