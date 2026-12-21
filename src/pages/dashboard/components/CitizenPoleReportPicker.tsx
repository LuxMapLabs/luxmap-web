import React from 'react'
import { X } from 'lucide-react'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { REPORT_DECISION_LABELS_VN, formatNightOf } from '../../../utils/citizen-report/citizenReviewFormat'
import type { CitizenReportItem } from '../../../types/citizen-reports/citizen-reports'

/** Cột có nhiều báo cáo cùng nhóm: chọn một để mở popup duyệt. */
export const CitizenPoleReportPicker: React.FC<{
  reports: CitizenReportItem[]
  onPick: (reportId: string) => void
  onClose: () => void
}> = ({ reports, onPick, onClose }) => {
  const code = usePoleCode()
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
      <div role="dialog" aria-label="Chọn báo cáo" className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-extrabold text-sm text-slate-900">
            Cột {code(reports[0]?.pole_id)} có {reports.length} báo cáo
          </h4>
          <button type="button" aria-label="Đóng" onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <ul className="space-y-1.5 max-h-80 overflow-y-auto">
          {reports.map((r) => (
            <li key={r.report_id}>
              <button
                type="button"
                onClick={() => onPick(r.report_id!)}
                className="w-full text-left rounded-xl border border-slate-200 px-3 py-2 text-xs hover:bg-[#eef6fd]"
              >
                <span className="font-semibold text-slate-800">
                  Đêm {formatNightOf(r.night_of)} · {REPORT_DECISION_LABELS_VN[r.status]}
                </span>
                <span className="block text-[11px] text-slate-500">
                  {r.report_id} · {r.submission_count} lượt gửi · {r.photo_count} ảnh
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
