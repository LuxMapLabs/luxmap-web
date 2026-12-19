import React, { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useSearchParams } from 'react-router-dom'
import { Wrench } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { FaultItem } from '../../../types/faults/faults'
import type { IotInspectionReportItem } from '../../../types/iot/inspection-reports'
import { fetchFaultListRequest } from '../../../feature/faults/faultSlice'
import type { GetFaultsFilter } from '../../../feature/faults/faultAPI'
import {
  closeInspectionReport,
  fetchInspectionReportRequest,
  fetchInspectionReportsRequest,
} from '../../../feature/iot/inspectionReportSlice'
import { iotAnomalyLabel } from '../../../constants/iot'
import { NOTIFICATION_TARGET_PARAMS } from '../../../utils/notifications/notificationRoute'
import { inspectionDeviceText, isWaitingForAdminCheck } from '../../../utils/iot/inspectionReport'
import { formatDateTimeVN } from '../../../utils/citizen-report/citizenReviewFormat'
import { IotBridgeModal } from './IotBridgeModal'
import { InspectionReportModal } from './InspectionReportModal'
import { LoadError } from './LoadError'

const LIST_KEY = 'admin-iot-hardware-faults'
// node_offline: sự cố mất kết nối (telemetry_stale) đời cũ
const FILTER: GetFaultsFilter = { fault_type: 'iot_hardware_fault,node_offline', page_size: 100 }
const OPEN_STATUSES = ['detected', 'confirmed', 'in_progress']
const AUTO_REFRESH_MS = 45_000

// Admin chỉ thấy sự cố Quản lý đã báo (BE chỉ có admin_report cho lỗi phần cứng và telemetry_stale)
const isReported = (f: FaultItem): boolean =>
  f.admin_report?.status === 'reported' || f.admin_report?.status === 'completed'

/** Chờ Admin xử lý: đã báo, sự cố còn mở và thiết bị chưa tự phục hồi */
const isFaultWaiting = (f: FaultItem): boolean =>
  f.admin_report?.status === 'reported' && OPEN_STATUSES.includes(String(f.fault_status || '')) && !f.recovered_at

interface Row {
  key: string
  time: number
  waiting: boolean
  source: 'manager' | 'engineer'
  title: string
  status: { label: string; className: string }
  note?: string
  device: string
  meta: string
  workOrderId?: string | null
  open: () => void
}

const SOURCE = {
  manager: { label: 'Quản lý báo', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  engineer: { label: 'Kỹ sư kết luận đo sai', className: 'bg-violet-50 text-violet-700 border-violet-200' },
}

const WAITING = { label: 'Chờ xử lý', className: 'bg-amber-50 text-amber-800 border-amber-200' }
const DONE = { label: 'Đã xử lý', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
const CLOSED = 'bg-slate-100 text-slate-600 border-slate-200'

const faultStatus = (f: FaultItem): Row['status'] => {
  if (f.admin_report?.status === 'completed') return DONE
  if (isFaultWaiting(f)) return WAITING
  if (f.recovered_at) return { label: `Đã phục hồi lúc ${formatDateTimeVN(f.recovered_at)}`, className: DONE.className }
  return { label: 'Đã đóng', className: CLOSED }
}

const reportStatus = (r: IotInspectionReportItem): Row['status'] => {
  if (r.status === 'reported') return WAITING
  if (r.status === 'completed') return DONE
  return { label: r.status === 'superseded' ? 'Phiếu đã trả lại / hủy' : r.status || '-', className: CLOSED }
}

const Badge: React.FC<{ label: string; className: string }> = ({ label, className }) => (
  <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${className}`}>{label}</span>
)

interface IotDeviceFaultsProps {
  communeName: (communeId?: string | null) => string
  onSelectFault: (faultId: string) => void
  /** Đang mở chi tiết sự cố: tạm ẩn hộp danh sách để không che, đóng chi tiết thì hiện lại */
  detailOpen?: boolean
}

/**
 * Nút "Lỗi thiết bị IoT" ở trang IoT của Admin, gộp mọi thiết bị cần Admin xem: lỗi Quản lý đã báo và
 * báo cáo kỹ sư kết luận "IoT đo sai".
 * Link email (?inspection_report=) mở thẳng báo cáo; thông báo (?inspection_work_order=) mở các báo cáo của phiếu đó.
 */
export const IotDeviceFaults: React.FC<IotDeviceFaultsProps> = ({ communeName, onSelectFault, detailOpen = false }) => {
  const dispatch = useDispatch()
  const faultEntry = useSelector((state: RootState) => state.faults.lists[LIST_KEY])
  const { list: reports, detail } = useSelector((state: RootState) => state.inspectionReports)
  const [isListOpen, setIsListOpen] = useState(false)
  const [tab, setTab] = useState<'waiting' | 'handled'>('waiting')
  const [workOrderId, setWorkOrderId] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()

  const loadFaults = () => dispatch(fetchFaultListRequest({ key: LIST_KEY, filter: FILTER }))
  const loadReports = () => dispatch(fetchInspectionReportsRequest())

  useEffect(() => {
    dispatch(fetchFaultListRequest({ key: LIST_KEY, filter: FILTER }))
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

  const faultRows: Row[] = (faultEntry?.faults || []).filter(isReported).map((f) => ({
    key: `fault-${f.fault_id}`,
    time: new Date(f.detected_at || 0).getTime(),
    waiting: isFaultWaiting(f),
    source: 'manager',
    title: f.iot_anomaly_code ? iotAnomalyLabel(f.iot_anomaly_code) : '-',
    status: faultStatus(f),
    device:
      [
        f.origin_node_id && `Node ${f.origin_node_id}`,
        f.feeder_id && `Mạch ${f.feeder_id}`,
        f.cabinet_id && `Tủ ${f.cabinet_id}`,
      ]
        .filter(Boolean)
        .join(' · ') || '-',
    meta: `${f.fault_id || '-'} · Phát hiện ${formatDateTimeVN(f.detected_at)}`,
    open: () => f.fault_id && onSelectFault(f.fault_id),
  }))
  const reportRows: Row[] = reports.items.map((r) => ({
    key: `report-${r.report_id}`,
    time: new Date(r.reported_at || 0).getTime(),
    waiting: isWaitingForAdminCheck(r),
    source: 'engineer',
    title: iotAnomalyLabel(r.anomaly_code),
    status: reportStatus(r),
    note: r.diagnosis_note || '-',
    device: inspectionDeviceText(r),
    meta: `${communeName(r.commune_id)} · Báo lúc ${formatDateTimeVN(r.reported_at)}`,
    workOrderId: r.work_order_id,
    open: () => r.report_id && dispatch(fetchInspectionReportRequest(r.report_id)),
  }))
  const rows = [...faultRows, ...reportRows].sort((a, b) => b.time - a.time)

  const waiting = rows.filter((r) => r.waiting)
  const handled = rows.filter((r) => !r.waiting)
  const shown = workOrderId ? rows.filter((r) => r.workOrderId === workOrderId) : tab === 'waiting' ? waiting : handled

  const isLoading = !faultEntry || faultEntry.isLoading || reports.isLoading
  // Một nguồn lỗi thì chưa biết có hết việc hay không, đừng nói là trống
  const hasError = Boolean(faultEntry?.error || reports.error)

  const openList = () => {
    setWorkOrderId('')
    setIsListOpen(true)
    loadFaults()
    loadReports()
  }

  return (
    <>
      <button
        type="button"
        onClick={openList}
        aria-haspopup="dialog"
        aria-label={waiting.length > 0 ? `Lỗi thiết bị IoT, ${waiting.length} đang chờ xử lý` : 'Lỗi thiết bị IoT'}
        className="min-h-10 px-4 py-2 rounded-2xl bg-white border border-slate-200 text-slate-800 font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-xs hover:bg-slate-50 transition focus-visible:ring-2 ring-primary/40 focus:outline-none"
      >
        <Wrench className="w-4 h-4 text-sky-600" /> Lỗi thiết bị IoT
        {waiting.length > 0 && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] inline-flex items-center justify-center">
            {waiting.length}
          </span>
        )}
      </button>

      {/* Đang mở một chi tiết thì ẩn danh sách để không chồng hai hộp; đóng chi tiết thì hiện lại */}
      {isListOpen && !detail.reportId && !detailOpen && (
        <IotBridgeModal title="Lỗi thiết bị IoT" widthClass="max-w-3xl" onClose={() => setIsListOpen(false)}>
          <p className="text-xs text-slate-500">
            Thiết bị Quản lý báo lỗi, hoặc kỹ sư kiểm tra tại chỗ thấy mạch điện bình thường và kết luận IoT đo sai.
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

          {faultEntry?.error && <LoadError message={faultEntry.error} onRetry={loadFaults} />}
          {reports.error && <LoadError message={reports.error} onRetry={loadReports} />}

          {shown.length > 0 ? (
            <ul className="space-y-2">
              {shown.map((row) => (
                <li key={row.key}>
                  <button
                    type="button"
                    onClick={row.open}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition cursor-pointer space-y-1.5 text-xs focus-visible:ring-2 ring-primary/40 focus:outline-none"
                  >
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900">{row.title}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Badge {...SOURCE[row.source]} />
                        <Badge {...row.status} />
                      </span>
                    </span>
                    {row.note && <span className="text-slate-700 line-clamp-2">{row.note}</span>}
                    <span className="block font-mono text-[11px] text-slate-500 break-words">{row.device}</span>
                    <span className="block text-[11px] text-slate-500">{row.meta}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : isLoading ? (
            <div className="space-y-2" role="status" aria-label="Đang tải lỗi thiết bị">
              <div className="h-14 bg-slate-100 rounded-xl animate-pulse" />
              <div className="h-14 bg-slate-100 rounded-xl animate-pulse" />
            </div>
          ) : (
            !hasError && (
              <p className="py-4 text-center text-xs text-slate-500">
                {workOrderId
                  ? 'Phiếu này không có báo cáo IoT đo sai.'
                  : tab === 'waiting'
                  ? 'Không có lỗi thiết bị nào đang chờ xử lý.'
                  : 'Chưa có lỗi thiết bị nào đã xử lý.'}
              </p>
            )
          )}
        </IotBridgeModal>
      )}

      <InspectionReportModal communeName={communeName} />
    </>
  )
}
