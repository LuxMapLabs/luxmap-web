import React, { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Loader2 } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { IotInspectionReportItem } from '../../../types/iot/inspection-reports'
import {
  closeInspectionReport,
  completeInspectionReportRequest,
  fetchInspectionReportRequest,
} from '../../../feature/iot/inspectionReportSlice'
import { iotAnomalyLabel } from '../../../constants/iot'
import { inspectionDeviceText, inspectionDiagnosisLabel, isWaitingForAdminCheck } from '../../../utils/iot/inspectionReport'
import { formatDateTimeVN } from '../../../utils/citizen-report/citizenReviewFormat'
import { IotBridgeModal, fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from './IotBridgeModal'
import { LoadError } from './LoadError'

/** Giới hạn ghi chú của backend */
const MAX_NOTE_LENGTH = 2000

const STATUS: Record<string, { label: string; className: string }> = {
  reported: { label: 'Chờ xử lý', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  completed: { label: 'Đã xử lý', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  superseded: { label: 'Phiếu đã trả lại / hủy', className: 'bg-slate-100 text-slate-600 border-slate-200' },
}

const ReportStatus: React.FC<{ report: IotInspectionReportItem }> = ({ report }) => {
  // Lỗi mạch thật không chờ Admin: Quản lý xử lý bằng phiếu sửa chữa
  if (report.diagnosis === 'circuit_fault' && report.status === 'reported') return null
  const badge = STATUS[report.status ?? ''] ?? { label: report.status || '-', className: STATUS.superseded.className }
  return (
    <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badge.className}`}>
      {badge.label}
    </span>
  )
}

/** Chi tiết một báo cáo kỹ sư kết luận "IoT đo sai", Admin ghi kết quả xử lý tại đây. Không mở báo cáo nào thì không vẽ gì. */
export const InspectionReportModal: React.FC<{
  communeName: (communeId?: string | null) => string
  /** Mở đè lên danh sách: dùng nền của danh sách */
  stacked?: boolean
}> = ({ communeName, stacked = false }) => {
  const dispatch = useDispatch()
  const { detail, complete } = useSelector((state: RootState) => state.inspectionReports)
  const [note, setNote] = useState('')
  const closeReport = () => dispatch(closeInspectionReport())

  // Mở báo cáo khác thì bỏ ghi chú đang soạn dở của báo cáo trước
  useEffect(() => {
    setNote('')
  }, [detail.reportId])

  const { report } = detail
  const canComplete = Boolean(report && isWaitingForAdminCheck(report))
  const isSubmitting = complete.isSubmitting && complete.reportId === detail.reportId
  const submit = () => {
    if (!note.trim() || isSubmitting) return
    dispatch(completeInspectionReportRequest({ reportId: detail.reportId, note: note.trim() }))
  }

  if (!detail.reportId) return null

  return (
    <IotBridgeModal
      title="Báo cáo kiểm tra thiết bị IoT"
      subtitle={[report?.work_order_id, report?.fault_id].filter(Boolean).join(' · ')}
      widthClass="max-w-lg"
      stacked={stacked}
      onClose={closeReport}
      footer={
        <>
          <button type="button" onClick={closeReport} className={secondaryButtonClass}>
            Đóng
          </button>
          {canComplete && (
            <button
              type="button"
              onClick={submit}
              disabled={!note.trim() || isSubmitting}
              className={`${primaryButtonClass} inline-flex items-center gap-1.5 disabled:cursor-not-allowed`}
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Hoàn thành
            </button>
          )}
        </>
      }
    >
      {detail.error && (
        <LoadError message={detail.error} onRetry={() => dispatch(fetchInspectionReportRequest(detail.reportId))} />
      )}
      {!report && !detail.error && (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500" role="status">
          <Loader2 className="w-4 h-4 animate-spin" /> Đang tải báo cáo...
        </div>
      )}
      {report && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900">{inspectionDiagnosisLabel(report.diagnosis)}</span>
            <ReportStatus report={report} />
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
            <dt className="text-slate-500">Cảnh báo ban đầu</dt>
            <dd className="font-semibold text-slate-800">{iotAnomalyLabel(report.anomaly_code)}</dd>
            <dt className="text-slate-500">Thiết bị</dt>
            <dd className="font-mono text-slate-800 break-words">{inspectionDeviceText(report)}</dd>
            <dt className="text-slate-500">Xã</dt>
            <dd className="text-slate-800">{communeName(report.commune_id)}</dd>
            <dt className="text-slate-500">Kỹ sư báo lúc</dt>
            <dd className="text-slate-800">{formatDateTimeVN(report.reported_at)}</dd>
          </dl>
          <div>
            <span className={labelClass}>Ghi chú của kỹ sư</span>
            <p className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 whitespace-pre-line break-words">
              {report.diagnosis_note || '-'}
            </p>
          </div>
          {report.status === 'completed' && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <div className="font-bold">Admin đã xử lý lúc {formatDateTimeVN(report.completed_at)}</div>
              <p className="mt-0.5 whitespace-pre-line break-words">{report.completion_note || '-'}</p>
            </div>
          )}
          {report.status === 'superseded' && (
            <p className="p-3 rounded-xl bg-slate-100 text-xs text-slate-600">
              Phiếu kiểm tra đã bị trả lại hoặc hủy, kết luận trên không còn hiệu lực.
            </p>
          )}
          {canComplete && (
            <label className="block">
              <span className={labelClass}>Kết quả xử lý (*)</span>
              <textarea
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Đã thay cảm biến INA226 và đo đối chiếu lại"
                className={fieldClass}
              />
            </label>
          )}
          {canComplete && complete.error && complete.reportId === detail.reportId && (
            <p role="alert" className="text-xs text-rose-600">
              {complete.error}
            </p>
          )}
        </>
      )}
    </IotBridgeModal>
  )
}
