import React from 'react'
import type { IotInspectionReportItem } from '../types/iot/inspection-reports'
import { currentInspectionReport, inspectionDiagnosisLabel, isWaitingForAdminCheck } from '../utils/iot/inspectionReport'
import { formatDateTimeVN } from '../utils/citizen-report/citizenReviewFormat'

interface IotInspectionConclusionProps {
  reports?: IotInspectionReportItem[]
  faultId?: string | null
}

/** Kết luận của kỹ sư cho một sự cố điện IoT trong phiếu kiểm tra; không có kết luận thì không hiện gì */
export const IotInspectionConclusion: React.FC<IotInspectionConclusionProps> = ({ reports, faultId }) => {
  const report = currentInspectionReport((reports ?? []).filter((r) => r.fault_id === faultId))
  if (!report) return null

  return (
    <div className="mt-1.5 p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-0.5">
      <div>
        Kết luận của kỹ sư: <strong className="text-slate-900">{inspectionDiagnosisLabel(report.diagnosis)}</strong>
      </div>
      {report.diagnosis_note && <div className="whitespace-pre-line break-words">{report.diagnosis_note}</div>}
      {isWaitingForAdminCheck(report) && (
        <div className="font-semibold text-amber-800">Đã báo Admin, đang chờ kiểm tra thiết bị.</div>
      )}
      {report.status === 'completed' && (
        <div className="text-emerald-800 whitespace-pre-line break-words">
          <strong>Admin đã xử lý</strong> lúc {formatDateTimeVN(report.completed_at)}
          {report.completion_note ? `: ${report.completion_note}` : ''}
        </div>
      )}
    </div>
  )
}

export default IotInspectionConclusion
