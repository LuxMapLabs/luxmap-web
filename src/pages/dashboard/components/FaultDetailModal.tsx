import React, { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'
import { X, Calendar, MapPin, AlertCircle, CheckCircle2, CalendarPlus, XCircle, Loader2, Send, Zap } from 'lucide-react'
import type { FaultItem } from '../../../types/faults/faults'
import type { AppDispatch, RootState } from '../../../redux/store'
import {
  rejectFaultRequest,
  resetRejectFault,
  reportFaultToAdminRequest,
  resetReportFaultToAdmin,
  completeAdminReportRequest,
  resetCompleteAdminReport,
} from '../../../feature/faults/faultSlice'
import { getFaultProgressInfo } from './FaultsTableCard'
import { iotAnomalyLabel } from '../../../constants/iot'
import { currentInspectionReport, inspectionDiagnosisLabel, isWaitingForAdminCheck } from '../../../utils/iot/inspectionReport'
import { formatDateTimeVN } from '../../../utils/citizen-report/citizenReviewFormat'
import { formatFaultNoteLines } from '../../../utils/faults/faultNote'
import { adminReportLabel, canCompleteAdminReport, canReportFaultToAdmin, isAdminHandledFault } from '../../../utils/faults/adminReport'
import { FaultCitizenPhotos } from './FaultCitizenPhotos'

/** Nhãn trạng thái email trong phản hồi báo Admin */
const ADMIN_EMAIL_STATUS_LABELS: Record<string, string> = {
  queued: 'Email đang chờ gửi hoặc chờ thử lại',
  sent: 'Email đã gửi tới Admin',
  partial_failed: 'Một số email không gửi được',
  failed: 'Email không gửi được',
}

const formatTime = (value?: string | null): string =>
  value ? ` lúc ${new Date(value).toLocaleString('vi-VN')}` : ''

interface FaultDetailModalProps {
  fault: FaultItem | null
  onClose: () => void
  segmentNameMap: Record<string, string>
  onNavigateToCreateSchedule?: (fault: FaultItem) => void
  /** Chỉ xem (Admin): ẩn mọi nút thao tác */
  readOnly?: boolean
  /** Admin: cho hoàn thành sự cố đã được Quản lý báo */
  canCompleteReport?: boolean
  /** Mở đè lên một hộp khác: không thêm nền, dùng nền của hộp dưới */
  stacked?: boolean
}

export const FaultDetailModal: React.FC<FaultDetailModalProps> = ({
  fault: sourceFault,
  onClose,
  segmentNameMap,
  onNavigateToCreateSchedule,
  readOnly = false,
  canCompleteReport = false,
  stacked = false,
}) => {
  const code = usePoleCode()
  const { cabinetCode, feederCode } = useAssetCodes()
  const cabinet = useSelector((state: RootState) =>
    sourceFault?.cabinet_id ? state.assets?.cabinets?.find((c) => c.cabinet_id === sourceFault.cabinet_id) : undefined
  )
  const dispatch = useDispatch<AppDispatch>()
  const rejectState = useSelector((state: RootState) => state.faults.reject)
  const [isRejectOpen, setIsRejectOpen] = useState(false)
  const [rejectNote, setRejectNote] = useState('')
  const adminReportState = useSelector((state: RootState) => state.faults.adminReport)
  const [isAdminReportOpen, setIsAdminReportOpen] = useState(false)
  const [adminNote, setAdminNote] = useState('')
  const completeState = useSelector((state: RootState) => state.faults.adminComplete)
  const [isCompleteOpen, setIsCompleteOpen] = useState(false)
  const [completeNote, setCompleteNote] = useState('')

  const faultId = sourceFault?.fault_id || ''
  const isCompletingThis = completeState.isSubmitting && completeState.faultId === faultId
  const isRejectingThis = rejectState.isSubmitting && rejectState.faultId === faultId
  const isReportingThis = adminReportState.isSubmitting && adminReportState.faultId === faultId
  const adminReportResult =
    adminReportState.faultId === faultId && adminReportState.result ? adminReportState.result : null
  // Sự cố truyền vào có thể là bản chụp trước lúc báo: ghép kết quả vừa báo để nhãn và nút đổi ngay
  const fault: FaultItem | null =
    sourceFault && adminReportResult && sourceFault.admin_report?.status !== 'completed'
      ? {
          ...sourceFault,
          admin_report: { status: 'reported', reported_at: adminReportResult.reported_to_admin_at },
        }
      : sourceFault
  const adminReport = fault?.admin_report

  // Đổi sự cố khác hoặc đóng modal: xóa hộp thoại từ chối và kết quả cũ
  useEffect(() => {
    setIsRejectOpen(false)
    setRejectNote('')
    dispatch(resetRejectFault())
    setIsAdminReportOpen(false)
    setAdminNote('')
    dispatch(resetReportFaultToAdmin())
    setIsCompleteOpen(false)
    setCompleteNote('')
    dispatch(resetCompleteAdminReport())
  }, [faultId, dispatch])

  // Báo Admin thành công: đóng hộp xác nhận, modal chi tiết hiện "Đã báo Admin"
  useEffect(() => {
    if (adminReportResult) setIsAdminReportOpen(false)
  }, [adminReportResult])

  // Admin hoàn thành xong: đóng hộp xác nhận
  useEffect(() => {
    if (adminReport?.status === 'completed') setIsCompleteOpen(false)
  }, [adminReport?.status])

  // Từ chối thành công: đóng cả modal chi tiết (sự cố không còn mở)
  useEffect(() => {
    if (faultId && rejectState.doneFaultId === faultId) {
      setIsRejectOpen(false)
      dispatch(resetRejectFault())
      onClose()
    }
  }, [rejectState.doneFaultId, faultId, dispatch, onClose])

  if (!fault) return null

  const canReject =
    !readOnly && Array.isArray(fault.allowed_actions) && fault.allowed_actions.includes('reject')
  // Cùng luật với ManagerDashboardPage: QR chưa kiểm tra (needs_inspection) thì tạo lịch kiểm tra
  // Sự cố "Đang xử lý" không còn phiếu nào giữ: cột kỹ sư khai "Chưa sửa được", giao tiếp phiếu sửa chữa (RFC-2)
  const isLeftOverRepair = fault.fault_status === 'in_progress' && !fault.work_order_id
  const isRepairNext = (fault.fault_status === 'confirmed' && !fault.needs_inspection) || isLeftOverRepair
  const trimmedRejectNote = rejectNote.trim()
  const submitReject = () => {
    if (!faultId || !trimmedRejectNote || isRejectingThis) return
    dispatch(rejectFaultRequest({ faultId, note: trimmedRejectNote }))
  }

  const faultTypeStr = String(fault.fault_type || '').toLowerCase()
  const isOffline = faultTypeStr.includes('offline') || faultTypeStr.includes('node')
  const isVoltageAnomaly = faultTypeStr === 'voltage_anomaly'
  const isCurrentAnomaly = faultTypeStr === 'current_anomaly'
  const isIotHardware = faultTypeStr === 'iot_hardware_fault'
  // Lỗi phần cứng / mất kết nối IoT: Quản lý báo Admin thay vì tạo lịch kiểm tra / sửa chữa
  const inspection = currentInspectionReport(fault.inspection_reports)
  const canReportToAdmin = !readOnly && canReportFaultToAdmin(fault)
  const canComplete = canCompleteReport && canCompleteAdminReport(fault)
  const submitComplete = () => {
    if (!faultId || isCompletingThis) return
    dispatch(completeAdminReportRequest({ faultId, note: completeNote.trim() }))
  }
  const trimmedAdminNote = adminNote.trim()
  const submitAdminReport = () => {
    if (!faultId || isReportingThis) return
    dispatch(reportFaultToAdminRequest({ faultId, note: trimmedAdminNote }))
  }
  const isBlackout =
    !isOffline &&
    !isVoltageAnomaly &&
    !isCurrentAnomaly &&
    !isIotHardware &&
    (faultTypeStr.includes('out') ||
      faultTypeStr.includes('blackout') ||
      faultTypeStr.includes('segment_outage'))

  // Nhận diện nguồn phát hiện chuẩn xác từ Backend
  const sourceChannel = String(fault.source_channel || '').toLowerCase()
  const noteStr = `${fault.note || ''} ${fault.review_note || ''}`.toLowerCase()
  const isCitizen =
    sourceChannel.includes('citizen') ||
    sourceChannel.includes('qr') ||
    noteStr.includes('citizen_report') ||
    noteStr.includes('crp-') ||
    noteStr.includes('dân')

  const sourceBadge = isCitizen ? (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
      📱 Dân quét QR
    </span>
  ) : sourceChannel.includes('iot') ? (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
      ⚡ Cảm biến IoT
    </span>
  ) : sourceChannel.includes('field') ? (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
      📋 Khảo sát hiện trường
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
      🤖 Xe quét AI
    </span>
  )

  const faultTypeBadge = isOffline ? (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-purple-200">
      Mất kết nối IoT
    </span>
  ) : isVoltageAnomaly ? (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-orange-100 text-orange-800 border border-orange-200">
      Bất thường điện áp
    </span>
  ) : isCurrentAnomaly ? (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-orange-100 text-orange-800 border border-orange-200">
      Bất thường dòng điện
    </span>
  ) : isIotHardware ? (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200">
      Lỗi phần cứng IoT
    </span>
  ) : isBlackout ? (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">
      Mất sáng hoàn toàn
    </span>
  ) : (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
      Sáng yếu / Suy giảm
    </span>
  )

  const rawNote = (fault.note || fault.review_note || '').trim()
  const iotMatch = rawNote.match(/Thiết bị\s+(NODE-[\w-]+)\s+ở tủ\s+(CAB-[\w-]+)/i)

  const targetLabel =
    (fault.pole_id ? code(fault.pole_id) : null) || fault.origin_node_id || (iotMatch ? iotMatch[1] : fault.fault_id || '-')

  const segmentName =
    segmentNameMap[fault.segment_id || ''] ||
    fault.segment_id ||
    (fault.feeder_id || fault.cabinet_id
      ? [fault.feeder_id && feederCode(fault.feeder_id), fault.cabinet_id && cabinetCode(fault.cabinet_id)]
          .filter(Boolean)
          .join(' · ')
      : iotMatch
      ? iotMatch[2]
      : '-')

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center p-4 ${
        stacked ? 'z-[1001]' : 'z-50 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150'
      }`}
    >
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <h3 className="font-bold text-slate-900 text-base">Chi Tiết Sự Cố Chiếu Sáng</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              <strong className="text-slate-800">{targetLabel}</strong> • {segmentName}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          {/* Hàng 1: Hiện trạng & Nguồn phát hiện */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
              <span className="text-slate-400 font-medium block mb-1">Hiện trạng sự cố:</span>
              <div>{faultTypeBadge}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
              <span className="text-slate-400 font-medium block mb-1">Nguồn phát hiện:</span>
              <div>{sourceBadge}</div>
            </div>
          </div>

          {/* Hàng 2: Mã sự cố & Mức độ ưu tiên */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
              <span className="text-slate-400 font-medium">Mã sự cố:</span>
              <div className="font-mono font-bold text-slate-800 text-sm mt-0.5">{fault.fault_id}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
              <span className="text-slate-400 font-medium">Tiến độ xử lý:</span>
              <div className="mt-1">
                {(() => {
                  const progress = getFaultProgressInfo(fault)
                  return (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold ${progress.bgClass} ${progress.textClass} border ${progress.borderClass}`}
                    >
                      <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${progress.dotClass}`} />
                      {progress.label}
                    </span>
                  )
                })()}
              </div>
            </div>
          </div>

          {/* Thông tin IoT & Phục hồi (nếu có) */}
          {(fault.iot_anomaly_code || fault.origin_node_id || fault.feeder_id || fault.recovered_at) && (
            <div className="bg-indigo-50/60 p-3 rounded-xl border border-indigo-100 space-y-1">
              <div className="font-bold text-indigo-900">Chi tiết chẩn đoán IoT</div>
              {fault.iot_anomaly_code && (
                <div className="text-indigo-800">
                  Mã lỗi: <strong>{iotAnomalyLabel(fault.iot_anomaly_code)}</strong>{' '}
                  <span className="font-mono text-[10px] text-indigo-500">({fault.iot_anomaly_code})</span>
                </div>
              )}
              {(fault.origin_node_id || fault.feeder_id || fault.cabinet_id) && (
                <div className="font-mono text-[11px] text-slate-600">
                  {[
                    fault.origin_node_id && `Node: ${fault.origin_node_id}`,
                    fault.feeder_id && `Mạch: ${feederCode(fault.feeder_id)}`,
                    fault.cabinet_id && `Tủ: ${cabinetCode(fault.cabinet_id)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
              {fault.recovered_at && (
                <div className="text-emerald-700 font-semibold">
                  Thiết bị đã tự phục hồi lúc {new Date(fault.recovered_at).toLocaleString('vi-VN')}
                </div>
              )}
            </div>
          )}

          {/* Tủ điện gắn thiết bị: tên tủ dùng làm ghi chú vị trí */}
          {fault.cabinet_id && (
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                Gắn tại tủ điện
              </div>
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <span className="text-slate-400">Mã tủ</span>
                <span className="font-mono font-semibold text-slate-800">{cabinetCode(fault.cabinet_id)}</span>
                <span className="text-slate-400">Vị trí</span>
                <span className="text-slate-800">{cabinet?.cabinet_name || '-'}</span>
                <span className="text-slate-400">Xã</span>
                <span className="text-slate-800">{cabinet?.commune_name || '-'}</span>
                {cabinet?.managing_unit && (
                  <>
                    <span className="text-slate-400">Đơn vị quản lý</span>
                    <span className="text-slate-800">{cabinet.managing_unit}</span>
                  </>
                )}
              </div>
            </div>
          )}

          {(adminReport?.status === 'reported' || adminReport?.status === 'completed') && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold">
                  {adminReport.status === 'completed' ? 'Admin đã hoàn thành' : 'Đã báo Admin'}
                  {formatTime(
                    adminReport.status === 'completed' ? adminReport.completed_at : adminReport.reported_at
                  )}
                </div>
                {adminReport.status === 'completed' && adminReport.reported_at && (
                  <div className="text-[11px] text-emerald-700">Báo{formatTime(adminReport.reported_at)}</div>
                )}
                {adminReport.completion_note && (
                  <div className="text-[11px] text-emerald-700">Ghi chú: {adminReport.completion_note}</div>
                )}
                {adminReport.status === 'reported' && adminReportResult?.email_status && (
                  <div className="text-[11px] text-emerald-700">
                    {ADMIN_EMAIL_STATUS_LABELS[adminReportResult.email_status] || adminReportResult.email_status}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Kết luận kiểm tra lỗi điện IoT gần nhất còn hiệu lực */}
          {inspection && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 space-y-0.5">
              <div>
                Kỹ sư kết luận:{' '}
                <strong className="text-slate-900">{inspectionDiagnosisLabel(inspection.diagnosis)}</strong>
              </div>
              <div className="text-[11px] text-slate-500">
                Phiếu <span className="font-mono">{inspection.work_order_id || '-'}</span> ·{' '}
                {formatDateTimeVN(inspection.reported_at)}
              </div>
              {isWaitingForAdminCheck(inspection) && (
                <div className="text-[11px] font-semibold text-amber-800">Đã báo Admin, đang chờ kiểm tra thiết bị.</div>
              )}
              {inspection.status === 'completed' && (
                <div className="text-[11px] font-semibold text-emerald-700">Admin đã xử lý thiết bị.</div>
              )}
            </div>
          )}

          {/* Ghi chú sự cố */}
          <div className="space-y-1.5">
            <span className="text-slate-400 font-medium flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
              Mô tả chi tiết:
            </span>
            {/* Ghi chú backend: mỗi sự kiện (phục hồi / tái phát) một dòng */}
            <p className="text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100 leading-relaxed font-sans whitespace-pre-line">
              {fault.note
                ? formatFaultNoteLines(fault.note, feederCode).join('\n')
                : fault.iot_anomaly_code
                ? `Cảnh báo thiết bị IoT: ${iotAnomalyLabel(fault.iot_anomaly_code)} (${fault.iot_anomaly_code}).`
                : isOffline
                ? 'Bộ điều khiển IoT ngắt kết nối tín hiệu với máy chủ trung tâm.'
                : isCitizen
                ? 'Sự cố được người dân phản ánh qua mã QR tại hiện trường.'
                : sourceChannel.includes('field')
                ? fault.fault_status === 'confirmed'
                  ? 'Sự cố được kỹ sư hiện trường ghi nhận và quản lý đã duyệt xác nhận, đang chờ bố trí lịch sửa chữa.'
                  : 'Sự cố được ghi nhận từ báo cáo hiện trường, đang chờ kiểm tra xác minh.'
                : sourceChannel.includes('iot')
                ? 'Thiết bị IoT phát hiện thông số vận hành bất thường gửi về máy chủ trung tâm.'
                : 'Sự cố được phát hiện tự động qua phiên khảo sát hình ảnh/AI. Cần kiểm tra thực địa điện áp và bóng đèn.'}
            </p>
          </div>

          {/* Ảnh người dân gửi: chỉ tài khoản duyệt phản ánh (Quản lý) mới được BE cho xem ảnh */}
          {!readOnly && fault.pole_id && (
            <FaultCitizenPhotos faultId={faultId} poleId={fault.pole_id} isCitizen={isCitizen} />
          )}

          {/* Ghi chú duyệt từ dân (nếu có) */}
          {fault.review_note && (
            <div className="space-y-1.5">
              <span className="text-emerald-600 font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Thông tin phê duyệt / đối soát:
              </span>
              <p className="text-emerald-800 bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200 font-mono text-[11px]">
                {fault.review_note}
              </p>
            </div>
          )}

          {/* Thời điểm & Tọa độ */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <span className="text-slate-400 font-medium flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Thời điểm phát hiện:
              </span>
              <div className="font-medium text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100">
                {fault.detected_at
                  ? new Date(fault.detected_at).toLocaleString('vi-VN')
                  : 'Chưa xác định'}
              </div>
            </div>

            {fault.location && fault.location.lat != null && fault.location.lng != null ? (
              <div className="space-y-1">
                <span className="text-slate-400 font-medium flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  Tọa độ GPS:
                </span>
                <div className="font-mono text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100 truncate">
                  {fault.location.lat.toFixed(6)}, {fault.location.lng.toFixed(6)}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          {canReject && (
            <button
              type="button"
              onClick={() => {
                setRejectNote('')
                setIsRejectOpen(true)
              }}
              className="mr-auto inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-rose-300 text-rose-700 font-bold rounded-xl text-xs hover:bg-rose-50 transition cursor-pointer"
              title="Gỡ sự cố nhận sai (AI hoặc ảnh khảo sát xác nhận nhầm)"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Từ chối sự cố</span>
            </button>
          )}
          {canComplete && (
            <button
              type="button"
              onClick={() => {
                setCompleteNote('')
                setIsCompleteOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Hoàn thành xử lý</span>
            </button>
          )}
          {!canComplete && (adminReport?.status === 'reported' || adminReport?.status === 'completed') && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {adminReportLabel(fault)}
            </span>
          )}
          {canReportToAdmin && (
            <button
              type="button"
              onClick={() => {
                setAdminNote('')
                setIsAdminReportOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-xs"
              title="Sự cố IoT do Admin sửa: gửi thông báo và email cho Admin"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Liên hệ Admin</span>
            </button>
          )}
          {!isAdminHandledFault(fault) &&
            !fault.work_order_id &&
            (fault.fault_status === 'detected' || fault.fault_status === 'confirmed' || isLeftOverRepair) &&
            Boolean(
              fault.pole_id ||
                fault.segment_id ||
                fault.origin_node_id ||
                fault.feeder_id ||
                fault.cabinet_id
            ) &&
            onNavigateToCreateSchedule && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onNavigateToCreateSchedule(fault)
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-xs ${
                  isRepairNext
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>
                  {isRepairNext
                    ? 'Tạo lịch sửa chữa ngay'
                    : 'Tạo lịch kiểm tra ngay'}
                </span>
              </button>
            )}
          <button
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-semibold rounded-xl text-xs hover:bg-blue-50 transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>

      {/* Dữ liệu tải lại không còn cho từ chối (vd. đã chuyển Admin) thì đóng luôn hộp này */}
      {isRejectOpen && canReject && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-5 flex flex-col gap-3.5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <span className="p-1 rounded-lg bg-rose-100 text-rose-700">
                  <XCircle className="w-4 h-4" />
                </span>
                Từ chối sự cố {targetLabel}
              </h4>
              <button
                type="button"
                disabled={isRejectingThis}
                onClick={() => setIsRejectOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Sự cố sẽ chuyển sang <strong className="text-rose-700">Đã từ chối</strong> và không được phân lịch nữa.
              Sự cố khác trên cùng cột không bị ảnh hưởng.
            </p>
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                Cột vẫn hiển thị tắt / mờ trên bản đồ cho tới lần quan sát (khảo sát) tiếp theo được duyệt.
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700">
                Lý do từ chối <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="VD: AI nhận nhầm, đèn vẫn sáng bình thường..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                autoFocus
              />
              {rejectState.error && rejectState.faultId === faultId && !isRejectingThis && (
                <span className="text-xs font-semibold text-rose-600">{rejectState.error}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isRejectingThis}
                onClick={() => setIsRejectOpen(false)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!trimmedRejectNote || isRejectingThis}
                onClick={submitReject}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isRejectingThis ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                <span>Xác nhận từ chối</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isCompleteOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="complete-report-title"
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-5 flex flex-col gap-3.5 animate-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 id="complete-report-title" className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <span className="p-1 rounded-lg bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                Hoàn thành sự cố {fault.fault_id || '-'}
              </h4>
              <button
                type="button"
                aria-label="Đóng hộp hoàn thành"
                disabled={isCompletingThis}
                onClick={() => setIsCompleteOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Sự cố sẽ chuyển sang đã xử lý và Quản lý được thông báo.
            </p>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="complete-report-note" className="text-xs font-bold text-slate-700">
                Ghi chú (không bắt buộc)
              </label>
              <textarea
                id="complete-report-note"
                rows={3}
                maxLength={500}
                value={completeNote}
                onChange={(e) => setCompleteNote(e.target.value)}
                placeholder="VD: Đã thay cảm biến và kiểm tra lại dữ liệu..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                autoFocus
              />
              {completeState.error && completeState.faultId === faultId && !isCompletingThis && (
                <span className="text-xs font-semibold text-rose-600">{completeState.error}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isCompletingThis}
                onClick={() => setIsCompleteOpen(false)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isCompletingThis}
                onClick={submitComplete}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isCompletingThis ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Xác nhận hoàn thành</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isAdminReportOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-5 flex flex-col gap-3.5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <span className="p-1 rounded-lg bg-sky-100 text-sky-700">
                  <Send className="w-4 h-4" />
                </span>
                Liên hệ Admin sửa sự cố IoT
              </h4>
              <button
                type="button"
                disabled={isReportingThis}
                onClick={() => setIsAdminReportOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Hệ thống sẽ gửi thông báo và email cho Admin. Trạng thái sự cố giữ nguyên.
            </p>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 space-y-1">
              <div>
                Mã sự cố: <strong className="font-mono">{fault.fault_id || '-'}</strong>
              </div>
              <div>
                Mã lỗi:{' '}
                <strong>{fault.iot_anomaly_code ? iotAnomalyLabel(fault.iot_anomaly_code) : '-'}</strong>
              </div>
              <div className="font-mono text-[11px] text-slate-600">
                Node: {fault.origin_node_id || '-'} · Mạch: {fault.feeder_id || '-'}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700">Ghi chú (không bắt buộc)</label>
              <textarea
                rows={3}
                maxLength={500}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="VD: Node vẫn online nhưng không đọc được cảm biến..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-sky-500 resize-none"
                autoFocus
              />
              {adminReportState.error && adminReportState.faultId === faultId && !isReportingThis && (
                <span className="text-xs font-semibold text-rose-600">{adminReportState.error}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isReportingThis}
                onClick={() => setIsAdminReportOpen(false)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isReportingThis}
                onClick={submitAdminReport}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isReportingThis ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Gửi cho Admin</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
