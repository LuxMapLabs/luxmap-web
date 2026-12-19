import React, { useMemo } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { PolePhotoItem, WorkOrderPole } from '../../../types/workorders/orders'
import type { SurveyPoleConflict } from '../../../utils/work-schedule/surveyPreview'
import { buildSurveyReport } from '../../../utils/work-schedule/surveyReport'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'

interface SurveyReportSummaryProps {
  photos: PolePhotoItem[]
  poles: WorkOrderPole[]
  reportNote: string | null | undefined
  /** Cột đang có sự cố trên tuyến, chỉ dùng khi kỹ sư chưa gửi kết quả nào */
  suggestedPoleIds: string[]
  conflicts: SurveyPoleConflict[]
  isLoading: boolean
  error: string | null
  onRetry: () => void
}

/** Tóm tắt kết quả khảo sát trong popup chi tiết lịch. Chi tiết từng cột xem ở Báo Cáo Hiện Trường. */
export const SurveyReportSummary: React.FC<SurveyReportSummaryProps> = ({
  photos,
  poles,
  reportNote,
  suggestedPoleIds,
  conflicts,
  isLoading,
  error,
  onRetry,
}) => {
  const code = usePoleCode()
  const report = useMemo(() => buildSurveyReport(photos, poles, reportNote), [photos, poles, reportNote])
  const { off, dim, unclear, on, rejected } = report.polesByGroup
  const codes = (ids: string[]) => ids.map((id) => code(id)).join(', ')

  if (photos.length === 0 && error && !isLoading) {
    return (
      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
        <span>Chưa tải được kết quả khảo sát. {error}</span>
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1 rounded-lg bg-white border border-rose-300 font-bold hover:bg-rose-100 shrink-0 cursor-pointer"
        >
          Tải lại
        </button>
      </div>
    )
  }

  if (photos.length === 0) {
    const suggestion =
      suggestedPoleIds.length > 0 ? ` · ${suggestedPoleIds.length} cột đang có sự cố trên tuyến (đề xuất)` : ''
    return (
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
        {isLoading ? 'Đang tải kết quả khảo sát...' : `Kỹ sư chưa gửi kết quả khảo sát${suggestion}`}
      </div>
    )
  }

  const counts = [
    `${off.length} có sự cố`,
    dim.length > 0 && `${dim.length} sự cố đèn mờ`,
    `${on.length} bình thường`,
    unclear.length > 0 && `${unclear.length} chưa rõ`,
    rejected.length > 0 && `${rejected.length} bị từ chối`,
    report.skipped.length > 0 && `${report.skipped.length} bỏ qua`,
    report.pendingPhotos > 0 && `${report.pendingPhotos} ảnh/video chưa duyệt`,
  ].filter(Boolean)

  return (
    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1.5 text-xs text-slate-700">
      <strong className="text-sm text-slate-900">
        Đã khảo sát {report.surveyedPoles}/{report.totalPoles} cột
      </strong>
      <span>{counts.join(' · ')}</span>
      {off.length > 0 && (
        <span>
          Có sự cố: <strong className="text-rose-700">{codes(off)}</strong>
        </span>
      )}
      {dim.length > 0 && (
        <span>
          Sự cố đèn mờ: <strong className="text-orange-800">{codes(dim)}</strong>
        </span>
      )}
      {conflicts.length > 0 && (
        <div className="flex items-start gap-1.5 text-amber-900">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-px" />
          <span>
            {conflicts.length} cột đang ở phiếu khác ({codes(conflicts.map((c) => c.poleId))}). Vẫn duyệt báo cáo được.
          </span>
        </div>
      )}
    </div>
  )
}
