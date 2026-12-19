import React, { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useSearchParams } from 'react-router-dom'
import { Gauge, Loader2 } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { IotInspectionReportItem } from '../../../types/iot/inspection-reports'
import {
  closeInspectionReport,
  completeInspectionReportRequest,
  fetchInspectionReportRequest,
  fetchInspectionReportsRequest,
} from '../../../feature/iot/inspectionReportSlice'
import { iotAnomalyLabel } from '../../../constants/iot'
import { NOTIFICATION_TARGET_PARAMS } from '../../../utils/notifications/notificationRoute'
import { inspectionDiagnosisLabel, isWaitingForAdminCheck } from '../../../utils/iot/inspectionReport'
import { formatDateTimeVN } from '../../../utils/citizen-report/citizenReviewFormat'
import { IotBridgeModal, fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from './IotBridgeModal'

/** Giới hạn ghi chú của backend */
const MAX_NOTE_LENGTH = 2000
const AUTO_REFRESH_MS = 45_000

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

const deviceText = (r: IotInspectionReportItem): string =>
  [
    r.node_id && `Node ${r.node_id}`,
    r.server_id && `Server ${r.server_id}`,
    r.feeder_id && `Mạch ${r.feeder_id}`,
    r.cabinet_id && `Tủ ${r.cabinet_id}`,
  ]
    .filter(Boolean)
    .join(' · ') || '-'

const LoadError: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-3"
  >
    <span>{message}</span>
    <button type="button" onClick={onRetry} className="font-bold underline cursor-pointer hover:text-rose-900">
      Thử lại
    </button>
  </div>
)

interface IotInspectionReportsProps {
  communeName: (communeId?: string | null) => string
}

/**
 * Nút "IoT đo sai" ở trang IoT của Admin: danh sách thiết bị kỹ sư kết luận là đo sai, mở ra để ghi kết quả xử lý.
 * Link email (?inspection_report=) mở thẳng báo cáo; thông báo (?inspection_work_order=) mở các báo cáo của phiếu đó.
 */
export const IotInspectionReports: React.FC<IotInspectionReportsProps> = ({ communeName }) => {
  const dispatch = useDispatch()
  const { list, detail, complete } = useSelector((state: RootState) => state.inspectionReports)
  const [isListOpen, setIsListOpen] = useState(false)
  const [tab, setTab] = useState<'waiting' | 'handled'>('waiting')
  const [workOrderId, setWorkOrderId] = useState('')
  const [note, setNote] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()

  const loadList = () => dispatch(fetchInspectionReportsRequest())
  const closeReport = () => dispatch(closeInspectionReport())

  useEffect(() => {
    dispatch(fetchInspectionReportsRequest())
    return () => {
      dispatch(closeInspectionReport())
    }
  }, [dispatch])

  // Số đang chờ tự cập nhật khi có báo cáo mới; đang mở danh sách thì thôi để không nháy danh sách đang xem
  useEffect(() => {
    if (isListOpen) return
    const refresh = () => {
      if (document.visibilityState === 'visible') dispatch(fetchInspectionReportsRequest())
    }
    const timer = window.setInterval(refresh, AUTO_REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [isListOpen, dispatch])

  // Mở báo cáo khác thì bỏ ghi chú đang soạn dở của báo cáo trước
  useEffect(() => {
    setNote('')
  }, [detail.reportId])

  const reportParam = searchParams.get(NOTIFICATION_TARGET_PARAMS.inspectionReport)
  const workOrderParam = searchParams.get(NOTIFICATION_TARGET_PARAMS.inspectionWorkOrder)
  useEffect(() => {
    if (reportParam) {
      dispatch(fetchInspectionReportRequest(reportParam))
    } else if (workOrderParam) {
      dispatch(closeInspectionReport())
      setWorkOrderId(workOrderParam)
      setIsListOpen(true)
      // Đang ở sẵn trang này khi thông báo tới: danh sách đã tải chưa có báo cáo mới
      dispatch(fetchInspectionReportsRequest())
    } else {
      return
    }
    // Bỏ tham số để tải lại trang không mở lại
    const next = new URLSearchParams(searchParams)
    next.delete(NOTIFICATION_TARGET_PARAMS.inspectionReport)
    next.delete(NOTIFICATION_TARGET_PARAMS.inspectionWorkOrder)
    setSearchParams(next, { replace: true })
  }, [reportParam, workOrderParam, searchParams, setSearchParams, dispatch])

  const waiting = list.items.filter(isWaitingForAdminCheck)
  const handled = list.items.filter((r) => !isWaitingForAdminCheck(r))
  const shown = workOrderId
    ? list.items.filter((r) => r.work_order_id === workOrderId)
    : tab === 'waiting'
    ? waiting
    : handled

  const openList = () => {
    setWorkOrderId('')
    setIsListOpen(true)
    loadList()
  }

  const { report } = detail
  const canComplete = Boolean(report && isWaitingForAdminCheck(report))
  const isSubmitting = complete.isSubmitting && complete.reportId === detail.reportId
  const submit = () => {
    if (!note.trim() || isSubmitting) return
    dispatch(completeInspectionReportRequest({ reportId: detail.reportId, note: note.trim() }))
  }

  return (
    <>
      <button
        type="button"
        onClick={openList}
        aria-haspopup="dialog"
        aria-label={waiting.length > 0 ? `IoT đo sai, ${waiting.length} đang chờ xử lý` : 'IoT đo sai'}
        className="min-h-10 px-4 py-2 rounded-2xl bg-white border border-slate-200 text-slate-800 font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-xs hover:bg-slate-50 transition focus-visible:ring-2 ring-primary/40 focus:outline-none"
      >
        <Gauge className="w-4 h-4 text-sky-600" /> IoT đo sai
        {waiting.length > 0 && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] inline-flex items-center justify-center">
            {waiting.length}
          </span>
        )}
      </button>

      {/* Đang mở một báo cáo thì ẩn danh sách để không chồng hai hộp; đóng báo cáo thì hiện lại */}
      {isListOpen && !detail.reportId && (
        <IotBridgeModal title="IoT đo sai" widthClass="max-w-3xl" onClose={() => setIsListOpen(false)}>
          <p className="text-xs text-slate-500">
            Kỹ sư đã kiểm tra tại chỗ và kết luận mạch điện bình thường, thiết bị IoT đo sai. Kiểm tra hoặc hiệu chuẩn
            thiết bị rồi ghi kết quả để báo lại Quản lý.
          </p>

          {workOrderId ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">
                Báo cáo của phiếu <span className="font-mono">{workOrderId}</span>
              </span>
              <button
                type="button"
                onClick={() => setWorkOrderId('')}
                className="font-bold text-primary hover:underline cursor-pointer"
              >
                Xem tất cả
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5" role="tablist">
              {([
                ['waiting', 'Chờ xử lý', waiting.length],
                ['handled', 'Đã xử lý', handled.length],
              ] as const).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold transition cursor-pointer focus-visible:ring-2 ring-primary/40 focus:outline-none ${
                    tab === key ? 'bg-primary text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {label} ({count})
                </button>
              ))}
            </div>
          )}

          {list.error ? (
            <LoadError message={list.error} onRetry={loadList} />
          ) : list.isLoading && shown.length === 0 ? (
            <div className="space-y-2" role="status" aria-label="Đang tải báo cáo">
              <div className="h-14 bg-slate-100 rounded-xl animate-pulse" />
              <div className="h-14 bg-slate-100 rounded-xl animate-pulse" />
            </div>
          ) : shown.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              {workOrderId
                ? 'Phiếu này không có báo cáo IoT đo sai.'
                : tab === 'waiting'
                ? 'Không có báo cáo nào đang chờ xử lý.'
                : 'Chưa có báo cáo nào đã xử lý.'}
            </p>
          ) : (
            <ul className="space-y-2">
              {shown.map((r) => (
                <li key={r.report_id}>
                  <button
                    type="button"
                    onClick={() => r.report_id && dispatch(fetchInspectionReportRequest(r.report_id))}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition cursor-pointer space-y-1 text-xs focus-visible:ring-2 ring-primary/40 focus:outline-none"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{iotAnomalyLabel(r.anomaly_code)}</span>
                      <ReportStatus report={r} />
                    </span>
                    <span className="text-slate-700 line-clamp-2">{r.diagnosis_note || '-'}</span>
                    <span className="block font-mono text-[11px] text-slate-500 break-words">{deviceText(r)}</span>
                    <span className="block text-[11px] text-slate-500">
                      {communeName(r.commune_id)} · {formatDateTimeVN(r.reported_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </IotBridgeModal>
      )}

      {detail.reportId && (
        <IotBridgeModal
          title="Báo cáo kiểm tra thiết bị IoT"
          subtitle={[report?.work_order_id, report?.fault_id].filter(Boolean).join(' · ')}
          widthClass="max-w-lg"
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
            <LoadError
              message={detail.error}
              onRetry={() => dispatch(fetchInspectionReportRequest(detail.reportId))}
            />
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
                <dd className="font-mono text-slate-800 break-words">{deviceText(report)}</dd>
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
      )}
    </>
  )
}

export default IotInspectionReports
