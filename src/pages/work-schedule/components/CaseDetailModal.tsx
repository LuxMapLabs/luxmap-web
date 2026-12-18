import React, { useState, useEffect, useMemo } from 'react'
import {
  X,
  Check,
  AlertTriangle,
  FileCheck,
  Send,
  Calendar,
  User,
  MapPin,
  Clock,
  Wrench,
  Video,
  ExternalLink,
  Zap,
  RotateCcw,
  Edit3,
  Trash2,
  UserCheck,
  AlertCircle,
  Map as MapIcon,
  FileText,
  Download,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import {
  fetchWorkOrdersRequest,
  fetchWorkOrderDetailRequest,
  fetchCasePreviewRequest,
  clearCasePreview,
  rejectConflictPhotoRequest,
  cancelConflictWorkOrderRequest,
  setVerifyFixtureIssue,
  type ScheduleCase,
} from '../../../feature/work-schedule/workScheduleSlice'
import { WO_STATUS_LABELS_VN } from '../../../constants/enums'
import type { WorkOrderAssignee, WorkOrderPoleLampReport, WorkOrderPoleLocation } from '../../../types/workorders/orders'
import { summarizePoleReports } from '../../../utils/work-schedule/poleReports'
import { surveyFaultPoleIds, buildSurveyConflicts } from '../../../utils/work-schedule/surveyPreview'
import { pickCurrentPoleEvidence } from '../../../utils/work-schedule/currentRoundEvidence'
import { useWaitUntilIdle } from '../../../hooks/work-schedule/useWaitUntilIdle'
import { FAULT_TYPE_LABELS_VN } from '../../../utils/citizen-report/citizenReviewFormat'
import { iotAnomalyLabel } from '../../../constants/iot'
import { FieldReportDetailModal } from './FieldReportDetailModal'
import { EditScheduleModal } from './EditScheduleModal'
import { CancelScheduleModal } from './CancelScheduleModal'
import { ApproveCancellationModal } from './ApproveCancellationModal'
import { RejectCancellationModal } from './RejectCancellationModal'
import { SurveyConflictModal, type SurveyPoleConflict } from './SurveyConflictModal'
import {
  checkScheduleModificationAllowed,
  getLocalTodayYmd,
  getPhaseOverdueInfo,
} from '../../../utils/work-schedule/scheduleRules'
import { DatePicker } from '../../../components/DatePicker'
import { formatDate, parseDate } from '../../../utils/dateUtils'
import {
  formatSegmentDisplay,
  maintenanceTargetSummary,
  segmentLabelFromIds,
  segmentLabelWithRefs,
} from '../../../utils/work-schedule/workScheduleUtils'
import { workScheduleAPI } from '../../../feature/work-schedule/workScheduleAPI'
import { EvidenceImage } from './EvidenceImage'
import { ReportNoteText } from './ReportNoteText'
import LuxVerdictBadge from './LuxVerdictBadge'
import { RepairVerifyConfirmModal } from './RepairVerifyConfirmModal'
import { MaintenanceTargetList } from './MaintenanceTargetList'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'
import { evidenceCaption } from '../../../utils/work-schedule/evidenceLabel'
import { luxAwaitingVerdict, luxVerdict } from '../../../utils/work-schedule/luxVerdict'

interface CaseDetailModalProps {
  isOpen: boolean
  caseItem: ScheduleCase | null
  viewingPhaseIndex: number
  assignees?: WorkOrderAssignee[]
  onClose: () => void
  onSwitchViewingPhase: (index: number) => void
  onReturnCurrentPhase: (code: string, note: string, dueDate?: string) => void
  onEndNormally: (code: string, reason: string) => void
  onOpenCreateNextPhaseModal: (
    code: string,
    phaseType: 'inspection' | 'repair',
    workOrderId?: string,
    poleIds?: string[]
  ) => void
  onSubmitSuperior: (code: string) => void
  onEditSchedule?: (payload: {
    title: string
    scheduledDate: string
    dueDate: string
    newAssigneeId: string
    materialsNote?: string
  }) => Promise<void>
  onCancelSchedule?: (reason: string) => Promise<void>
  onApproveCancellationReassign?: (params: {
    newAssigneeId: string
    scheduledDate: string
    dueDate: string
    note?: string
  }) => Promise<void> | void
  onApproveCancellationCancel?: (reason: string) => Promise<void> | void
  onRejectCancellation?: (reason: string) => Promise<void> | void
  onApproveGpsUpdate?: (code: string) => void
  onPreviewGis?: (payload: {
    code: string
    segment: string
    poles: WorkOrderPoleLocation[]
  }) => void
}

/** Tên bước trên thanh vòng đời sự vụ; chỉ vẽ các bước đã có phiếu thật (khảo sát có thể đi thẳng sửa chữa, WSR-1) */
const STEPPER_PHASE_LABELS: Record<string, string> = {
  survey: 'Khảo sát',
  inspection: 'Kiểm tra',
  repair: 'Sửa chữa',
}

/** Màu vòng tròn theo trạng thái phiếu (wo_status) */
const STEPPER_STATUS_STYLES: Record<string, { circle: string; label: string }> = {
  open: { circle: 'bg-blue-600 text-white border-blue-600 ring-4 ring-blue-100', label: 'Chờ kỹ sư nhận việc' },
  assigned: { circle: 'bg-blue-600 text-white border-blue-600 ring-4 ring-blue-100', label: 'Chờ kỹ sư nhận việc' },
  in_progress: { circle: 'bg-orange-500 text-white border-orange-500 ring-4 ring-orange-100', label: 'Đang thực hiện' },
  done: { circle: 'bg-violet-600 text-white border-violet-600 ring-4 ring-violet-100', label: 'Chờ nghiệm thu' },
  verified: { circle: 'bg-emerald-600 text-white border-emerald-600', label: 'Đã nghiệm thu' },
  cancelled: { circle: 'bg-rose-500 text-white border-rose-500', label: 'Đã hủy' },
}

const STEPPER_LEGEND = [
  { dot: 'bg-blue-600', label: 'Chờ nhận việc' },
  { dot: 'bg-orange-500', label: 'Đang thực hiện' },
  { dot: 'bg-violet-600', label: 'Chờ nghiệm thu' },
  { dot: 'bg-emerald-600', label: 'Đã nghiệm thu' },
  { dot: 'bg-rose-500', label: 'Đã hủy' },
]

export const CaseDetailModal: React.FC<CaseDetailModalProps> = ({
  isOpen,
  caseItem,
  viewingPhaseIndex,
  assignees = [],
  onClose,
  onSwitchViewingPhase,
  onReturnCurrentPhase,
  onEndNormally,
  onOpenCreateNextPhaseModal,
  onSubmitSuperior,
  onEditSchedule,
  onCancelSchedule,
  onApproveCancellationReassign,
  onApproveCancellationCancel,
  onRejectCancellation,
  onApproveGpsUpdate,
  onPreviewGis,
}) => {
  const dispatch = useDispatch()
  const code = usePoleCode()
  // API phiếu/sự cố chỉ trả mã nội bộ của tủ, mạch: đổi sang mã external_ref để hiển thị
  const { cabinetCode, feederCode } = useAssetCodes()
  // Dữ liệu chi tiết lệnh công tác từ máy chủ
  const workOrderDetail = useSelector((state: RootState) => state.workSchedule.workOrderDetail)
  const remoteChange = useSelector((state: RootState) => state.workSchedule.remoteWorkOrderChange)
  const segmentNames = useSelector((state: RootState) => state.workSchedule.segmentNames)
  const segmentRefs = useSelector((state: RootState) => state.workSchedule.segmentRefs)
  const editedGpsByWorkOrder = useSelector((state: RootState) => state.workSchedule.editedGpsByWorkOrder)
  const editedRouteByWorkOrder = useSelector((state: RootState) => state.workSchedule.editedRouteByWorkOrder)

  // Trạng thái cục bộ khi duyệt kiểm tra
  const [isInspectionApprovedLocal, setIsInspectionApprovedLocal] = useState(false)

  // State mở modal Duyệt báo cáo khảo sát (POST /verify)
  const [isSurveyVerifyModalOpen, setIsSurveyVerifyModalOpen] = useState(false)
  const [surveyVerifyNote, setSurveyVerifyNote] = useState('Quản lý đã nghiệm thu đạt báo cáo khảo sát.')

  // Vật tư kỹ sư thực tế đã dùng ở bước sửa chữa / bảo dưỡng (chỉ hiển thị, không gửi khi duyệt)
  const [editedMaterialsNote, setEditedMaterialsNote] = useState('')

  // Popup xác nhận duyệt phiếu sửa chữa (tóm tắt bộ đèn sẽ thay, cột chưa sửa được, lỗi theo cột)
  const [isRepairVerifyOpen, setIsRepairVerifyOpen] = useState(false)
  const isSubmitting = useSelector((state: RootState) => state.workSchedule.isSubmitting)
  const verifyFixtureIssue = useSelector((state: RootState) => state.workSchedule.verifyFixtureIssue)
  useEffect(() => {
    if (!isOpen) setIsRepairVerifyOpen(false)
  }, [isOpen])

  // State mở modal báo cáo hiện trường chi tiết (kèm video & ảnh)
  const [isFieldReportModalOpen, setIsFieldReportModalOpen] = useState(false)

  // State mở modal Yêu cầu làm lại (POST /return)
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false)
  const [returnReason, setReturnReason] = useState('')
  // Hạn hoàn thành mới của chính phiếu này khi yêu cầu làm lại (YYYY-MM-DD)
  const [returnDueDate, setReturnDueDate] = useState('')

  // State mở modal Chỉnh sửa & Hủy lịch
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false)

  // State mở modal Duyệt / Từ chối yêu cầu xin hủy lịch của kỹ sư
  const [isApproveCancellationOpen, setIsApproveCancellationOpen] = useState(false)
  const [isRejectCancellationOpen, setIsRejectCancellationOpen] = useState(false)

  // Dữ liệu xem trước (cột, ảnh khảo sát, ảnh nghiệm thu, sự cố để dò trùng phiếu) lấy từ store, tải bằng saga
  const casePreview = useSelector((state: RootState) => state.workSchedule.casePreview)
  const previewWorkOrderId = caseItem?.phases[viewingPhaseIndex]?.workOrderId
  const isPreviewCurrent = Boolean(previewWorkOrderId) && casePreview.workOrderId === previewWorkOrderId
  const previewPoles = useMemo(
    () => (isPreviewCurrent ? casePreview.poles : []),
    [isPreviewCurrent, casePreview.poles]
  )
  const surveyPolePhotos = useMemo(
    () => (isPreviewCurrent ? casePreview.polePhotos : []),
    [isPreviewCurrent, casePreview.polePhotos]
  )
  const previewEvidence = useMemo(
    () => (isPreviewCurrent ? casePreview.evidence : []),
    [isPreviewCurrent, casePreview.evidence]
  )
  const isResolvingConflict = casePreview.isResolvingConflict
  const surveyPoles = useMemo(
    () => surveyFaultPoleIds(previewPoles, surveyPolePhotos),
    [previewPoles, surveyPolePhotos]
  )
  const surveyConflicts: SurveyPoleConflict[] = useMemo(
    () =>
      isPreviewCurrent && previewWorkOrderId && surveyPoles.length > 0
        ? buildSurveyConflicts({
            faults: casePreview.conflictFaults,
            targetPoleIds: surveyPoles,
            photos: surveyPolePhotos,
            currentWorkOrderId: previewWorkOrderId,
          })
        : [],
    [isPreviewCurrent, previewWorkOrderId, surveyPoles, surveyPolePhotos, casePreview.conflictFaults]
  )
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false)
  const [conflictToCancel, setConflictToCancel] = useState<{ workOrderId: string; poleId: string } | null>(null)
  // Hộp thoại hủy phiếu trùng giữ spinner cho đến khi saga xử lý xong
  const waitUntilConflictResolved = useWaitUntilIdle(isResolvingConflict)

  useEffect(() => {
    setIsInspectionApprovedLocal(false)
    if (caseItem) {
      const currentP = caseItem.phases[viewingPhaseIndex]
      const matNote =
        (workOrderDetail && workOrderDetail.work_order_id === currentP?.workOrderId && workOrderDetail.materials_used) ||
        currentP?.report?.usedMaterialsNote ||
        ''
      setEditedMaterialsNote(matNote)

      if (currentP?.workOrderId) {
        dispatch(
          fetchCasePreviewRequest({
            workOrderId: currentP.workOrderId,
            isSurvey: currentP.phaseType === 'survey',
            isMaintenance: currentP.phaseType === 'maintenance',
            extraSegmentIds: [
              workOrderDetail?.segment_id,
              ...(workOrderDetail?.segment_ids || []),
            ].filter(Boolean) as string[],
          })
        )
      } else {
        dispatch(clearCasePreview())
      }
    }
  }, [caseItem, viewingPhaseIndex, isOpen, workOrderDetail, isFieldReportModalOpen, dispatch])

  // Mở popup yêu cầu làm lại: gợi ý hạn hoàn thành. Hạn hiện tại còn hiệu lực thì giữ nguyên;
  // đã qua thì gợi ý hôm nay + 2 ngày để Kỹ sư không bị trễ hạn ngay khi nhận lại phiếu.
  useEffect(() => {
    if (!isReturnModalOpen) return
    const phase = caseItem?.phases[viewingPhaseIndex]
    const today = getLocalTodayYmd()
    const currentDue = phase?.dueDate || phase?.date || ''
    const now = new Date()
    setReturnDueDate(
      currentDue >= today ? currentDue : getLocalTodayYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2))
    )
    // chỉ đặt lại gợi ý mỗi lần mở popup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReturnModalOpen])

  if (!isOpen || !caseItem) return null

  const currentPhase = caseItem.phases[viewingPhaseIndex]
  // Yêu cầu làm lại giữ nguyên phiếu này (cùng mã, cùng kỹ sư); chỉ hạn hoàn thành được đổi nếu Quản lý chọn
  const returnTodayYmd = getLocalTodayYmd()
  const returnCurrentDueYmd = currentPhase?.dueDate || currentPhase?.date || ''
  const returnMinDueYmd =
    currentPhase?.date && currentPhase.date > returnTodayYmd ? currentPhase.date : returnTodayYmd
  const returnDueChanged = Boolean(returnDueDate) && returnDueDate !== returnCurrentDueYmd
  const ymdVn = (ymd?: string | null) => formatDate(parseDate(ymd || '')) || '-'
  const isActivePhase = viewingPhaseIndex === caseItem.currentPhaseIndex
  const isCurrentPhaseDetail = workOrderDetail?.work_order_id === currentPhase?.workOrderId
  // Phiếu đã nghiệm thu thì không còn gì để duyệt (chi tiết đã tải có thể còn ở trạng thái cũ)
  const isCurrentPhaseVerified = currentPhase?.status === 'ended' || currentPhase?.rawStatus === 'verified'
  const hasReport =
    currentPhase?.status === 'reported' ||
    currentPhase?.rawStatus === 'done' ||
    (isCurrentPhaseDetail && workOrderDetail?.wo_status === 'done')
  const hasPhaseReport = Boolean(
    currentPhase?.report ||
    hasReport ||
    currentPhase?.status === 'ended' ||
    currentPhase?.rawStatus === 'verified' ||
    (isCurrentPhaseDetail && (workOrderDetail?.report_note || workOrderDetail?.completed_at))
  )
  const effectiveReportNote =
    (isCurrentPhaseDetail && workOrderDetail?.report_note) ||
    currentPhase?.report?.summary ||
    '-'
  const effectiveSubmittedAt =
    (isCurrentPhaseDetail && workOrderDetail?.completed_at)
      ? new Date(workOrderDetail.completed_at).toLocaleString('vi-VN')
      : currentPhase?.report?.submittedAt
  const effectiveSuggestedMaterials =
    (isCurrentPhaseDetail && workOrderDetail?.materials_note) ||
    currentPhase?.report?.suggestedMaterialsNote

  const effectiveQrPdfFiles =
    isCurrentPhaseDetail && workOrderDetail?.attachments
      ? workOrderDetail.attachments
      : currentPhase?.qrPdfFiles || []

  const effectivePoleGpsLocations =
    isCurrentPhaseDetail && workOrderDetail?.pole_locations
      ? workOrderDetail.pole_locations
      : currentPhase?.report?.poleGpsLocations || []
  // Cột đã có GPS chỉ báo trạng thái đèn, giữ vị trí cũ (PG-24): không nằm trong pole_locations
  const effectivePoleLampReports: WorkOrderPoleLampReport[] =
    isCurrentPhaseDetail && workOrderDetail?.pole_lamp_reports
      ? workOrderDetail.pole_lamp_reports
      : currentPhase?.report?.poleLampReports || []
  const allPoleReports = [...effectivePoleGpsLocations, ...effectivePoleLampReports]
  // Phiếu GPS giữ ảnh của mọi lần nộp: chỉ xem trước ảnh đi kèm báo cáo hiện tại của từng cột
  const gpsPreviewEvidence =
    allPoleReports.length > 0
      ? Array.from(pickCurrentPoleEvidence(previewEvidence, allPoleReports).values())
      : previewEvidence

  const handleDownloadAttachment = async (attachmentId: string, fileName: string) => {
    const workOrderId = currentPhase?.workOrderId
    if (!workOrderId || !attachmentId) return
    try {
      const blobUrl = await workScheduleAPI.fetchAttachmentBlob(workOrderId, attachmentId)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = fileName || 'qr-labels.pdf'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    } catch {
      toast.error('Không thể tải xuống file PDF đính kèm.')
    }
  }

  // Kiểm tra quy chế: cho phép sửa/hủy khi chưa hoàn tất (đồng bộ với Backend C#)
  const modificationCheck = checkScheduleModificationAllowed(
    currentPhase?.date || currentPhase?.dueDate,
    currentPhase?.status,
    caseItem.isTerminated,
    currentPhase?.rawStatus
  )
  const canModify = modificationCheck.canModify

  // Trạng thái kỹ thuật thực tế đồng bộ 100% với Backend (wo_status)
  const effectiveRawStatus = String(
    (isCurrentPhaseDetail && workOrderDetail?.wo_status) ||
    currentPhase?.rawStatus ||
    ''
  ).toLowerCase()

  const effectiveReturnReason =
    (isCurrentPhaseDetail &&
      workOrderDetail?.review_note &&
      effectiveRawStatus !== 'done' &&
      effectiveRawStatus !== 'verified'
      ? workOrderDetail.review_note
      : undefined) || currentPhase?.returnReason

  // Kiểm tra bước hiện tại đã được duyệt hay chưa
  const isCurrentlyApproved = isInspectionApprovedLocal && currentPhase?.phaseType === 'inspection'

  // Kiểm tra cảnh báo quá hạn
  const overdueInfo = getPhaseOverdueInfo(
    currentPhase,
    caseItem.isTerminated,
    effectiveRawStatus
  )
  const isOverdue =
    overdueInfo.isOverdue &&
    currentPhase?.cancellationRequest?.status !== 'pending' &&
    !isCurrentlyApproved

  // Kiểm tra trạng thái đã nghiệm thu để hiển thị nút tạo bước tiếp theo
  const isSurveyEnded =
    currentPhase?.phaseType === 'survey' &&
    (currentPhase.status === 'ended' || currentPhase.rawStatus === 'verified')
  const hasInspectionPhase = caseItem.phases.some((p) => p.phaseType === 'inspection')
  const hasRepairPhase = caseItem.phases.some((p) => p.phaseType === 'repair')
  // Khảo sát đã nghiệm thu tạo tiếp được Kiểm tra hoặc Sửa chữa (WSR-1); đã tạo một trong hai thì ẩn nút
  const canSpawnInspectionFromSurvey =
    isSurveyEnded && !hasInspectionPhase && !hasRepairPhase && !caseItem.isTerminated

  const isInspectionEnded =
    currentPhase?.phaseType === 'inspection' &&
    (currentPhase.status === 'ended' || currentPhase.rawStatus === 'verified')
  const canSpawnRepairFromInspection = isInspectionEnded && !hasRepairPhase && !caseItem.isTerminated

  const conflictPoleSet = new Set(surveyConflicts.map((c) => c.poleId))
  const surveyPolesForNext =
    (currentPhase?.poleIds && currentPhase.poleIds.length > 0 && currentPhase.poleIds) ||
    (surveyPoles && surveyPoles.length > 0 && surveyPoles) ||
    []
  const freeSurveyPolesForNext = surveyPolesForNext.filter((pid) => !conflictPoleSet.has(pid))

  const handleRejectConflictPhoto = (conflict: SurveyPoleConflict) => {
    const workOrderId = currentPhase?.workOrderId
    if (!workOrderId || !conflict.photoId || isResolvingConflict) return
    dispatch(
      rejectConflictPhotoRequest({
        workOrderId,
        photoId: conflict.photoId,
        poleId: conflict.poleId,
        conflictWorkOrderId: conflict.workOrderId,
      })
    )
  }

  // CancelScheduleModal chờ Promise này rồi mới đóng: Promise xong khi saga hủy phiếu xong (thành công hay lỗi)
  const handleConfirmCancelConflictOrder = (reason: string): Promise<void> => {
    if (!conflictToCancel || isResolvingConflict) return Promise.resolve()
    dispatch(
      cancelConflictWorkOrderRequest({
        workOrderId: conflictToCancel.workOrderId,
        poleId: conflictToCancel.poleId,
        note: reason,
      })
    )
    return waitUntilConflictResolved()
  }

  // Đóng modal chi tiết sự vụ
  const handleCloseModal = () => {
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] md:max-h-[92vh] overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-blue-100 text-blue-700">
              <FileCheck className="w-5 h-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-black text-blue-600 text-sm">{caseItem.code}</span>
                <span className="text-slate-400">•</span>
                <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                  Hồ Sơ Tiến Trình Sự Vụ
                </h3>
                {/* Giai đoạn kiểm tra / sửa chữa là lệnh riêng, khác mã sự vụ (mã lệnh gốc của chuỗi) */}
                {currentPhase?.workOrderId && currentPhase.workOrderId !== caseItem.code && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 whitespace-nowrap">
                    Lệnh <span className="font-mono">{currentPhase.workOrderId}</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium line-clamp-1">{caseItem.title}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/80 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5 custom-scrollbar">
          {/* ======================================================== */}
          {/* THANH TIẾN TRÌNH STEPPER 4 BƯỚC (ẨN NẾU LÀ CẬP NHẬT VỊ TRÍ CỘT ĐỘC LẬP) */}
          {/* ======================================================== */}
          {currentPhase?.phaseType === 'pole_gps_update' ? (
            <div className="p-3.5 rounded-2xl bg-violet-50 border border-violet-200 flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-violet-950">
                  Giai đoạn độc lập: Cập nhật vị trí và trạng thái đèn
                </div>
                <div className="text-[11px] text-violet-700 mt-0.5">
                  Nhiệm vụ tách biệt hoàn toàn khỏi quy trình Khảo sát / Kiểm tra / Sửa chữa. Khi Quản lý duyệt, tọa độ GPS của các cột sẽ được import thẳng vào Bản đồ GIS.
                </div>
              </div>
            </div>
          ) : currentPhase?.phaseType === 'maintenance' ? (
            <div className="p-3.5 rounded-2xl bg-cyan-50 border border-cyan-200 flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-cyan-600 text-white flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-cyan-950">
                  Giai đoạn độc lập: Bảo dưỡng tủ điện &amp; IoT node
                </div>
                <div className="text-[11px] text-cyan-700 mt-0.5">
                  Không nối với Khảo sát / Kiểm tra / Sửa chữa và không tạo được phiếu tiếp theo. Kỹ sư hoàn thành lần đầu thì hệ thống ghi nhật ký bảo dưỡng cho từng tài sản.
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-3">
              Vòng đời sự vụ (Bấm để xem lại lịch sử các bước):
            </div>
            <div className="flex items-start justify-center relative select-none">
              {(() => {
                // Chỉ vẽ các bước đã có phiếu thật, theo thứ tự tạo; bước Cấp trên chỉ có khi sự vụ đã có phiếu sửa chữa
                const phaseSteps = caseItem.phases
                  .map((phase, phaseIndex) => ({ phase, phaseIndex }))
                  .filter(({ phase }) => Boolean(STEPPER_PHASE_LABELS[phase.phaseType]))
                const repairPhase = caseItem.phases.find(
                  (p) => p.phaseType === 'repair' && p.rawStatus !== 'cancelled'
                )
                const isRepairEnded = Boolean(repairPhase && repairPhase.status === 'ended')
                const hasSuperiorStep = caseItem.phases.some((p) => p.phaseType === 'repair')
                const totalSteps = phaseSteps.length + (hasSuperiorStep ? 1 : 0)

                const isPhaseFinished = (phase: (typeof caseItem.phases)[number]) =>
                  phase.rawStatus !== 'cancelled' &&
                  (phase.rawStatus === 'verified' || phase.status === 'ended')

                const connector = (key: string, filled: boolean) => (
                  <div
                    key={key}
                    className={`flex-1 max-w-48 h-0.5 mx-2 mt-4 rounded-full transition-colors ${
                      filled ? 'bg-emerald-500' : 'bg-slate-200'
                    }`}
                  />
                )

                const nodes: React.ReactNode[] = []
                phaseSteps.forEach(({ phase, phaseIndex }, stepIdx) => {
                  const isCancelled = phase.rawStatus === 'cancelled'
                  const isFinished = isPhaseFinished(phase)
                  const statusKey = isCancelled ? 'cancelled' : isFinished ? 'verified' : phase.rawStatus || 'open'
                  const statusStyle = STEPPER_STATUS_STYLES[statusKey] || STEPPER_STATUS_STYLES.open
                  const overdue =
                    !isCancelled && !isFinished ? getPhaseOverdueInfo(phase, caseItem.isTerminated) : null
                  const isOverdue = Boolean(overdue?.isOverdue)
                  const isViewing = phaseIndex === viewingPhaseIndex

                  nodes.push(
                    <div
                      key={`step-${phaseIndex}`}
                      onClick={() => onSwitchViewingPhase(phaseIndex)}
                      title={`${statusStyle.label}${isOverdue ? ' · Quá hạn' : ''}`}
                      className="shrink-0 min-w-16 flex flex-col items-center gap-1.5 z-10 transition-transform cursor-pointer hover:scale-105"
                    >
                      <div
                        className={`relative w-8 h-8 rounded-full flex items-center justify-center text-xs font-black border-2 shadow-xs transition-all ${statusStyle.circle} ${
                          isOverdue ? 'ring-red-300!' : ''
                        } ${isViewing ? 'scale-110 ring-offset-2 ring-offset-white shadow-md' : ''} ${
                          isViewing && (isFinished || isCancelled) ? 'ring-4 ring-blue-500/25' : ''
                        }`}
                      >
                        {isCancelled ? (
                          <X className="w-4 h-4 stroke-[3]" />
                        ) : isFinished ? (
                          <Check className="w-4 h-4 stroke-[3]" />
                        ) : (
                          stepIdx + 1
                        )}
                        {isOverdue && (
                          <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-600 border-2 border-white" />
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold ${
                          isViewing
                            ? 'text-blue-700 font-extrabold underline underline-offset-4 decoration-2 decoration-blue-600'
                            : 'text-slate-700'
                        }`}
                      >
                        {stepIdx + 1}. {STEPPER_PHASE_LABELS[phase.phaseType]}
                      </span>
                    </div>
                  )

                  // Nối sang bước sau; tô xanh khi bước này đã nghiệm thu
                  if (stepIdx < totalSteps - 1) {
                    nodes.push(connector(`line-${phaseIndex}`, isFinished))
                  }
                })

                // Bước Cấp trên: hoàn thành khi phiếu sửa chữa đã nghiệm thu và gửi báo cáo
                if (hasSuperiorStep) {
                  nodes.push(
                    <div
                      key="step-superior"
                      title={isRepairEnded ? 'Đã gửi báo cáo cấp trên' : 'Chờ phiếu sửa chữa được nghiệm thu'}
                      className="shrink-0 min-w-16 flex flex-col items-center gap-1.5 z-10"
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black border-2 transition-all ${
                          isRepairEnded
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-slate-200 text-slate-500 border-slate-300'
                        }`}
                      >
                        {isRepairEnded ? <Check className="w-4 h-4 stroke-[3]" /> : totalSteps}
                      </div>
                      <span className={`text-[11px] font-bold ${isRepairEnded ? 'text-slate-700' : 'text-slate-400 font-medium'}`}>
                        {totalSteps}. Cấp trên
                      </span>
                    </div>
                  )
                }

                return nodes
              })()}
            </div>
            {/* Chú thích màu trạng thái bước */}
            <div className="mt-3 pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[10px] font-semibold text-slate-500">
              {STEPPER_LEGEND.map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                  {item.label}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-600 ring-2 ring-red-200" />
                Quá hạn
              </span>
            </div>
          </div>
          )}

          {/* ======================================================== */}
          {/* BANNER CẢNH BÁO: KỸ SƯ YÊU CẦU XIN HỦY LỊCH */}
          {/* ======================================================== */}
          {currentPhase?.cancellationRequest?.status === 'pending' && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-50 via-amber-50 to-rose-50 border-2 border-rose-300 shadow-sm flex flex-col gap-3 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-xl bg-rose-600 text-white shadow-xs shrink-0 mt-0.5 animate-pulse">
                    <AlertTriangle className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-300">
                        Cảnh báo khẩn
                      </span>
                      <h4 className="font-extrabold text-sm text-rose-950">
                        Kỹ sư hiện trường yêu cầu xin hủy ca làm việc
                      </h4>
                    </div>
                    <p className="text-xs text-rose-800/90 mt-1 leading-relaxed">
                      Kỹ sư <strong className="text-rose-950">{currentPhase.assigneeName}</strong> đã gửi lý do xin từ chối / hủy lịch tác nghiệp
                      {currentPhase.cancellationRequest.requestedAt && (
                        <> lúc <strong>{new Date(currentPhase.cancellationRequest.requestedAt).toLocaleString('vi-VN')}</strong></>
                      )}:
                    </p>
                  </div>
                </div>
              </div>

              {/* Trích dẫn lý do của kỹ sư */}
              <div className="p-3 bg-white/90 rounded-xl border border-rose-200/80 text-xs text-slate-800 font-medium italic shadow-2xs">
                "{currentPhase.cancellationRequest.reason}"
              </div>

              {/* Nút hành động của Quản lý */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-rose-200/60">
                <button
                  type="button"
                  onClick={() => setIsRejectCancellationOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-rose-300 bg-white text-rose-700 hover:bg-rose-100/70 font-bold text-xs shadow-2xs transition active:scale-95 cursor-pointer"
                  title="Bác bỏ yêu cầu và gửi phản hồi yêu cầu kỹ sư tiếp tục thực hiện"
                >
                  <X className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Không duyệt (Từ chối)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsApproveCancellationOpen(true)}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer"
                  title="Duyệt yêu cầu: Chọn Kỹ sư thay thế hoặc Hủy lịch"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Duyệt yêu cầu...</span>
                </button>
              </div>
            </div>
          )}

          {/* Thông báo nếu yêu cầu xin hủy trước đó đã bị Quản lý từ chối */}
          {currentPhase?.cancellationRequest?.status === 'rejected' && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
              <span className="p-1 rounded-lg bg-slate-200 text-slate-700 shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </span>
              <div className="flex-1">
                <div className="font-bold text-slate-900 flex items-center gap-2">
                  <span>Yêu cầu xin hủy lịch đã bị Quản lý từ chối</span>
                  {currentPhase.cancellationRequest.rejectedAt && (
                    <span className="text-[10px] text-slate-500 font-normal">
                      ({new Date(currentPhase.cancellationRequest.rejectedAt).toLocaleString('vi-VN')})
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Lý do từ chối: <em className="text-slate-800 font-medium">"{currentPhase.cancellationRequest.rejectReason || 'Không chấp thuận yêu cầu xin hủy'}"</em>. Lịch công tác vẫn tiếp tục được thực hiện.
                </p>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* BANNER CẢNH BÁO QUÁ HẠN */}
          {/* ======================================================== */}
          {isOverdue && currentPhase && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-orange-50 via-amber-50/70 to-orange-50 border-2 border-orange-300 shadow-sm flex flex-col gap-3 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-start gap-2.5">
                <div className="p-2 rounded-xl bg-orange-600 text-white shadow-xs shrink-0 mt-0.5">
                  <AlertTriangle className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange-100 text-orange-800 border border-orange-300">
                      Quá hạn {overdueInfo.overdueDays} ngày
                    </span>
                    <h4 className="font-extrabold text-sm text-orange-950">
                      Phiếu công tác đã quá hạn hoàn thành
                    </h4>
                  </div>
                  <p className="text-xs text-orange-900/90 mt-1 leading-relaxed">
                    Phiếu công tác của kỹ sư <strong className="text-orange-950">{currentPhase.assigneeName}</strong> đã qua hạn hoàn thành (
                    <strong>{overdueInfo.deadlineFormatted}</strong>) mà <strong>chưa có báo cáo nghiệm thu</strong>. Quản lý có thể gia hạn hoàn thành, đổi kỹ sư thay thế hoặc hủy ca này.
                  </p>
                </div>
              </div>

              {canModify && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-orange-200/70">
                  <button
                    type="button"
                    onClick={() => setIsCancelModalOpen(true)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 font-bold text-xs shadow-2xs transition active:scale-95 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hủy lịch</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(true)}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Gia hạn / Đổi kỹ sư</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Thông báo sự vụ nếu đã kết thúc (Terminated / END / CANCELLED) */}
          {caseItem.isTerminated && (
            <div
              className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${caseItem.endReason?.toLowerCase().includes('hủy') ||
                  caseItem.phases.some((p) => p.rawStatus === 'cancelled')
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-slate-100 border-slate-300 text-slate-700'
                }`}
            >
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${caseItem.endReason?.toLowerCase().includes('hủy') ||
                    caseItem.phases.some((p) => p.rawStatus === 'cancelled')
                    ? 'text-rose-600'
                    : 'text-amber-600'
                  }`}
              />
              <div>
                <strong>
                  {caseItem.endReason?.toLowerCase().includes('hủy') ||
                    caseItem.phases.some((p) => p.rawStatus === 'cancelled')
                    ? 'Sự vụ / Lịch đã hủy:'
                    : 'Sự vụ đã đóng (END):'}
                </strong>{' '}
                {caseItem.endReason || '-'}
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* NỘI DUNG CHI TIẾT CỦA GIAI ĐOẠN ĐANG CHỌN */}
          {/* ======================================================== */}
          {currentPhase ? (
            <div className="flex flex-col gap-4">
              {/* Phiếu vừa bị đổi ở nơi khác (kỹ sư / phiên khác): báo và cho tải lại, không tự ghi đè */}
              {remoteChange && remoteChange.workOrderId === currentPhase.workOrderId && (
                <div
                  role="status"
                  className="p-3 bg-sky-50 border border-sky-200 rounded-2xl flex items-center justify-between gap-2 flex-wrap text-xs text-sky-950 shadow-2xs"
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <AlertCircle className="w-4 h-4 text-sky-600 shrink-0" />
                    <span>
                      Phiếu {remoteChange.workOrderId} vừa được cập nhật ở nơi khác
                      {remoteChange.woStatus
                        ? ` (trạng thái hiện tại: ${WO_STATUS_LABELS_VN[remoteChange.woStatus] || remoteChange.woStatus})`
                        : ''}
                      . Thông tin đang hiển thị có thể đã cũ.
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch(fetchWorkOrdersRequest(undefined))
                      dispatch(fetchWorkOrderDetailRequest(remoteChange.workOrderId))
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Tải lại
                  </button>
                </div>
              )}

              {/* Thông báo quy chế Chỉnh sửa & Hủy lịch */}
              {!caseItem.isTerminated && currentPhase.status !== 'ended' && (
                <>
                  {!canModify ? (
                    <div className="p-3 bg-amber-50/70 border border-amber-200/90 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900 leading-relaxed shadow-2xs">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-amber-950">Quy chế chỉnh sửa & hủy lịch:</strong>{' '}
                        {modificationCheck.reason}
                      </div>
                    </div>
                  ) : !overdueInfo.isOverdue ? (
                    overdueInfo.isExtended ? (
                      <div className="p-3 bg-indigo-50/70 border border-indigo-200/90 rounded-2xl flex items-center justify-between gap-2 flex-wrap text-xs text-indigo-950 shadow-2xs">
                        <span className="flex items-center gap-2 font-bold">
                          <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                          <span>
                            Đã gia hạn hoàn thành đến ngày{' '}
                            <strong className="text-indigo-800">{overdueInfo.deadlineFormatted}</strong>{' '}
                            (Ngày giao ban đầu: {modificationCheck.scheduledDateFormatted})
                          </span>
                        </span>
                        <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-100/80 px-2 py-0.5 rounded-full shrink-0">
                          Đang trong hạn gia hạn
                        </span>
                      </div>
                    ) : (
                      <div className="p-3 bg-emerald-50/70 border border-emerald-200/90 rounded-2xl flex items-center justify-between text-xs text-emerald-950 shadow-2xs">
                        <span className="flex items-center gap-2 font-bold">
                          <Check className="w-4 h-4 text-emerald-600 stroke-[3]" />
                          Đủ điều kiện chỉnh sửa / hủy lịch (Ngày thực hiện:{' '}
                          {modificationCheck.scheduledDateFormatted})
                        </span>
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                          {modificationCheck.isFutureDate ? 'Lịch sau ngày hôm nay' : 'Lịch trong ngày'}
                        </span>
                      </div>
                    )
                  ) : null}
                </>
              )}

              {/* Thẻ thông tin cơ bản của bước (Bố cục 2x2: Tuyến đường hoặc Tủ điện khi là phiếu IoT) */}
              <div className="grid grid-cols-2 gap-3">
                {(() => {
                  // Phiếu bảo dưỡng không có tuyến: ô này tóm tắt tủ / node, danh sách đầy đủ ở khối bên dưới
                  if (currentPhase.phaseType === 'maintenance') {
                    return (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                          <Zap className="w-3 h-3 text-cyan-600" />
                          Tài sản bảo dưỡng
                        </div>
                        <div className="text-xs font-bold text-slate-800 mt-1 font-mono">
                          {maintenanceTargetSummary(currentPhase.assetTargets)}
                        </div>
                      </div>
                    )
                  }
                  const detailForCurrentPhase =
                    workOrderDetail && workOrderDetail.work_order_id === currentPhase.workOrderId
                      ? workOrderDetail
                      : null
                  const detailSegmentLabel = detailForCurrentPhase
                    ? segmentLabelFromIds(
                        [
                          detailForCurrentPhase.segment_id,
                          ...(detailForCurrentPhase.segment_ids ?? []),
                          ...(detailForCurrentPhase.faults || []).map((f) => f.segment_id),
                        ],
                        segmentNames
                      )
                    : null
                  const phaseSegmentLabel = currentPhase.segmentId
                    ? segmentLabelFromIds([currentPhase.segmentId], segmentNames)
                    : null
                  const resolvedSegment = formatSegmentDisplay(
                    detailSegmentLabel ||
                      phaseSegmentLabel ||
                      (caseItem.segment && caseItem.segment !== '-' ? caseItem.segment : undefined),
                    detailForCurrentPhase?.title || caseItem.title,
                    segmentNames
                  )
                  const normalizedSeg = (resolvedSegment || '').trim()
                  const hasSegment = Boolean(
                    normalizedSeg && normalizedSeg !== '-' && normalizedSeg !== '—'
                  )
                  // Chỉ phần chữ hiển thị trong ô này thêm mã tuyến "Tên (mã)"; resolvedSegment giữ nguyên cho logic khác.
                  // Cùng thứ tự ưu tiên với resolvedSegment: tuyến của chi tiết phiếu, rồi tuyến của bước.
                  const segmentLabelWithRef =
                    (detailSegmentLabel &&
                      detailForCurrentPhase &&
                      segmentLabelWithRefs(
                        [
                          detailForCurrentPhase.segment_id,
                          ...(detailForCurrentPhase.segment_ids ?? []),
                          ...(detailForCurrentPhase.faults || []).map((f) => f.segment_id),
                        ],
                        segmentNames,
                        segmentRefs
                      )) ||
                    (phaseSegmentLabel &&
                      segmentLabelWithRefs([currentPhase.segmentId], segmentNames, segmentRefs)) ||
                    resolvedSegment
                  const detailFaults = detailForCurrentPhase?.faults || []
                  const iotCabinets = Array.from(
                    new Set(
                      detailFaults
                        .map((f) => f.cabinet_id)
                        .filter((v): v is string => Boolean(v))
                    )
                  )
                  const isSurveyOrPolePhase =
                    currentPhase.phaseType === 'survey' ||
                    currentPhase.phaseType === 'pole_gps_update'
                  return (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                        {hasSegment || isSurveyOrPolePhase || iotCabinets.length === 0 ? (
                          <>
                            <MapPin className="w-3 h-3 text-slate-400" />
                            Tuyến đường thực hiện
                          </>
                        ) : (
                          <>
                            <Zap className="w-3 h-3 text-indigo-500" />
                            Tủ điện thực hiện
                          </>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-800 mt-1 font-mono">
                        {hasSegment
                          ? segmentLabelWithRef
                          : iotCabinets.length > 0
                            ? iotCabinets.map(cabinetCode).join(', ')
                            : '-'}
                      </div>
                    </div>
                  )
                })()}

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-400" />
                    Ngày thực hiện
                  </div>
                  <div className="text-xs font-bold text-slate-800 mt-1 flex flex-wrap items-center gap-1.5">
                    <span>
                      {isCurrentPhaseDetail && !workOrderDetail?.scheduled_date ? 'Chưa xếp ngày' : currentPhase.date}
                    </span>
                    {currentPhase.dueDate && currentPhase.dueDate !== currentPhase.date && (
                      <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.2 rounded-md">
                        Hạn chót: {currentPhase.dueDate}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                    <User className="w-3 h-3 text-slate-400" />
                    Kỹ sư hiện trường
                  </div>
                  <div className="text-xs font-bold text-slate-800 mt-1">
                    {currentPhase.assigneeName} ({currentPhase.assigneeId})
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    Trạng thái bước này
                  </div>
                  <div className="text-xs font-bold mt-1">
                    {effectiveRawStatus === 'cancelled' ? (
                      <span className="text-rose-600 font-bold flex items-center gap-1">
                        <X className="w-3.5 h-3.5 stroke-[3] text-rose-600" />
                        Đã hủy
                      </span>
                    ) : effectiveRawStatus === 'verified' || currentPhase.status === 'ended' || isCurrentlyApproved ? (
                      <span className="text-emerald-600 font-extrabold flex items-center gap-1">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        Đã duyệt nghiệm thu
                      </span>
                    ) : effectiveRawStatus === 'done' || currentPhase.status === 'reported' ? (
                      <span className="text-blue-600 font-bold flex items-center gap-1">
                        <FileCheck className="w-3.5 h-3.5 text-blue-600" />
                        Đã có báo cáo (Chờ Quản lý duyệt)
                      </span>
                    ) : effectiveRawStatus === 'in_progress' ? (
                      overdueInfo.isOverdue ? (
                        <span className="text-orange-700 font-extrabold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                          <span>Đang thực hiện • Quá hạn {overdueInfo.overdueDays} ngày</span>
                        </span>
                      ) : (
                        <span className="text-amber-600 font-bold flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-amber-600" />
                          Đang thực hiện
                        </span>
                      )
                    ) : effectiveRawStatus === 'assigned' ||
                      (!effectiveRawStatus && Boolean(currentPhase.assigneeId)) ? (
                      overdueInfo.isOverdue ? (
                        <span className="text-orange-700 font-extrabold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                          <span>Đã giao việc • Quá hạn {overdueInfo.overdueDays} ngày</span>
                        </span>
                      ) : (
                        <span className="text-sky-600 font-bold flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                          Đã giao việc (Chờ tiếp nhận)
                        </span>
                      )
                    ) : (
                      <span className="text-slate-500 font-bold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
                        Chưa phân công
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Tủ điện / IoT node của phiếu bảo dưỡng, đúng thứ tự Quản lý chọn */}
              {currentPhase.phaseType === 'maintenance' && (
                <div className="p-3.5 bg-cyan-50/70 border border-cyan-200/90 rounded-2xl flex flex-col gap-2">
                  <span className="text-xs font-black text-cyan-950 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-cyan-600" />
                    Tài sản cần bảo dưỡng ({currentPhase.assetTargets?.length || 0}):
                  </span>
                  <div className="max-h-80 overflow-y-auto pr-1">
                    <MaintenanceTargetList
                      assets={isPreviewCurrent ? casePreview.assets : []}
                      targets={currentPhase.assetTargets}
                      isLoading={isPreviewCurrent ? casePreview.isLoading : Boolean(previewWorkOrderId)}
                      failed={isPreviewCurrent && (casePreview.assetsFailed || Boolean(casePreview.error))}
                    />
                  </div>
                </div>
              )}

              {/* Cột đèn tác nghiệp (dành riêng cho Kiểm tra hoặc Sửa chữa) */}
              {currentPhase.phaseType !== 'survey' && currentPhase.phaseType !== 'maintenance' && (() => {
                const detail = workOrderDetail
                const detailPoles =
                  detail && detail.work_order_id === currentPhase.workOrderId && detail.faults
                    ? Array.from(new Set(detail.faults.map((f) => f.pole_id).filter(Boolean) as string[]))
                    : []
                const effectivePoles = Array.from(
                  new Set([
                    ...(currentPhase.poleIds || []),
                    ...detailPoles,
                    ...(caseItem.poleIds || []),
                  ])
                )
                const displayPoles = effectivePoles
                const normalizedSeg = (caseItem.segment || '').trim()
                const hasSegment = Boolean(
                  normalizedSeg && normalizedSeg !== '-' && normalizedSeg !== '—'
                )
                const isIotCase = displayPoles.length === 0 && !hasSegment

                if (isIotCase) {
                  const detailFaults =
                    detail && detail.work_order_id === currentPhase.workOrderId
                      ? detail.faults || []
                      : []
                  const iotFeeders = Array.from(
                    new Set(
                      detailFaults
                        .map((f) => f.feeder_id)
                        .filter((v): v is string => Boolean(v))
                    )
                  )
                  const iotNodes = Array.from(
                    new Set(
                      detailFaults
                        .map((f) => f.origin_node_id)
                        .filter((v): v is string => Boolean(v))
                    )
                  )
                  const firstLoc = detailFaults[0]?.location
                  return (
                    <div className="p-3.5 bg-indigo-50/70 border border-indigo-200/90 rounded-2xl flex flex-col gap-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-indigo-950 flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5 text-indigo-600" />
                          Mạch &amp; Node IoT cần tác nghiệp
                        </span>
                        {firstLoc && firstLoc.lat != null && firstLoc.lng != null && (
                          <span className="font-mono text-[10.5px] font-semibold text-indigo-700 bg-white px-2 py-0.5 rounded-lg border border-indigo-200">
                            {firstLoc.lat.toFixed(5)}, {firstLoc.lng.toFixed(5)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="px-2.5 py-2 rounded-xl bg-white border border-indigo-100">
                          <span className="block text-[10px] font-semibold text-slate-400">
                            Mạch điện (Feeder)
                          </span>
                          <span className="font-mono font-bold text-indigo-950">
                            {iotFeeders.length > 0 ? iotFeeders.map(feederCode).join(', ') : '-'}
                          </span>
                        </div>
                        <div className="px-2.5 py-2 rounded-xl bg-white border border-indigo-100">
                          <span className="block text-[10px] font-semibold text-slate-400">
                            Thiết bị Node IoT
                          </span>
                          <span className="font-mono font-bold text-indigo-950">
                            {iotNodes.length > 0 ? iotNodes.join(', ') : '-'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                }

                return (
                  <div className="p-3.5 bg-amber-50/70 border border-amber-200/90 rounded-2xl flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-amber-600" />
                        Cột đèn cần tác nghiệp ({displayPoles.length} cột):
                      </span>
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-full font-mono">
                        Chỉ định cho Kỹ sư hiện trường
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto pr-1 mt-0.5">
                      {displayPoles.map((pId) => (
                        <span
                          key={pId}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 text-amber-950 font-mono text-xs font-black rounded-xl shadow-2xs"
                        >
                          <span className="w-2 h-2 rounded-full bg-amber-500" />
                          {code(pId)}
                        </span>
                      ))}
                      {displayPoles.length === 0 && (
                        <span className="text-xs text-amber-700 italic">
                          Chưa có thông tin cột cụ thể
                        </span>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* Ghi chú */}
              {/* Phiếu cũ nối nhiều sự cố bằng " | " và note IoT có "\n": tách từng dòng cho dễ đọc */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 whitespace-pre-line break-words">
                <strong>Ghi chú:</strong>{' '}
                {currentPhase.notes ? currentPhase.notes.split(' | ').join('\n') : '-'}
              </div>

              {/* File PDF chứa mã QR đã gửi cho kỹ sư (riêng cho Cập nhật vị trí cột) */}
              {currentPhase.phaseType === 'pole_gps_update' && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col gap-2">
                  <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-violet-600" />
                    <span>
                      File PDF mã QR đã gửi xuống cho kỹ sư ({effectiveQrPdfFiles.length} file):
                    </span>
                  </div>
                  {effectiveQrPdfFiles.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      {effectiveQrPdfFiles.map((file, idx) => (
                        <div
                          key={file.attachment_id || idx}
                          className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-mono text-[10px] font-black shrink-0">
                              PDF
                            </span>
                            <span className="font-bold text-slate-800 truncate">
                              {file.file_name || 'attachment.pdf'}
                            </span>
                          </div>
                          {currentPhase.workOrderId && file.attachment_id ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleDownloadAttachment(
                                  file.attachment_id!,
                                  file.file_name || 'qr-labels.pdf'
                                )
                              }
                              className="flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 shrink-0 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Tải về</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400 shrink-0">-</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500">-</div>
                  )}
                </div>
              )}

              {/* Thông báo nếu nhiệm vụ vừa bị yêu cầu làm lại (áp dụng cho cả 4 loại phiếu) */}
              {effectiveReturnReason && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Yêu cầu làm lại từ Quản lý:</strong> {effectiveReturnReason}
                  </div>
                </div>
              )}

              {/* Chi tiết nội dung báo cáo của Kỹ sư */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 gap-2 flex-wrap">
                  <span className="text-xs font-extrabold text-blue-700 flex items-center gap-1.5">
                    <FileCheck className="w-4 h-4" />
                    Báo cáo nghiệm thu: {currentPhase.name}
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {effectiveRawStatus === 'in_progress' && hasPhaseReport && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[10.5px] font-bold">
                        🔄 Đang chờ Kỹ sư làm lại (Dữ liệu lần nộp trước)
                      </span>
                    )}
                    {effectiveSubmittedAt && (
                      <span className="text-[11px] text-slate-500">
                        Nộp lúc: {effectiveSubmittedAt}
                      </span>
                    )}
                  </div>
                </div>

                {currentPhase.phaseType === 'pole_gps_update' ? (
                  hasPhaseReport ? (
                    <div className="flex flex-col gap-3">
                      <ReportNoteText note={effectiveReportNote} className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-line" />

                      {/* Nút mở báo cáo chi tiết tọa độ GPS & ảnh hiện trường */}
                      <button
                        type="button"
                        onClick={() => setIsFieldReportModalOpen(true)}
                        className="w-full py-2.5 px-3.5 rounded-xl bg-linear-to-r from-indigo-600 via-violet-600 to-indigo-700 hover:from-indigo-700 hover:to-violet-800 text-white font-extrabold text-xs shadow-md shadow-indigo-500/20 hover:shadow-lg transition-all flex items-center justify-between group cursor-pointer active:scale-[0.99]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="p-1 rounded-lg bg-white/20">
                            <MapIcon className="w-4 h-4 text-white" />
                          </span>
                          <span className="tracking-tight">
                            Xem Báo Cáo Tọa Độ GPS Chi Tiết ({allPoleReports.length} cột)
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-bold bg-white/20 px-2 py-0.5 rounded-full">
                          <span>Chi tiết &amp; Xem GIS</span>
                          <ExternalLink className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>

                      {/* Bản xem trước tóm tắt dữ liệu GPS */}
                      {(() => {
                        const assignedGpsPoles =
                          (isCurrentPhaseDetail && workOrderDetail?.pole_ids) ||
                          currentPhase.poleIds ||
                          caseItem.poleIds ||
                          []
                        const lampStatePoleIdSet = new Set(
                          (
                            (isCurrentPhaseDetail && workOrderDetail?.lamp_state_pole_ids) ||
                            currentPhase.lampStatePoleIds ||
                            []
                          ).filter((id): id is string => Boolean(id))
                        )
                        const {
                          reportedCount,
                          locationCount,
                          lampOnlyCount,
                          missingPoleIds: missingGpsPoles,
                          lampOffPoleIds,
                        } = summarizePoleReports(assignedGpsPoles, effectivePoleGpsLocations, effectivePoleLampReports)
                        const highAccuracyErrorPoles = effectivePoleGpsLocations.filter(
                          (g) => typeof g.accuracy_m === 'number' && g.accuracy_m > 10
                        )

                        return (
                          <div className="flex flex-col gap-2">
                            <div className="p-3 bg-violet-50/70 border border-violet-200 rounded-xl flex flex-col gap-2 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                  <span className="w-2.5 h-2.5 rounded-full bg-violet-600 animate-pulse shrink-0" />
                                  <span className="font-bold text-violet-950 shrink-0">
                                    Đã báo cáo:
                                  </span>
                                  <span className="font-extrabold text-violet-800 font-mono">
                                    {reportedCount > 0
                                      ? `${reportedCount}${
                                          assignedGpsPoles.length > 0
                                            ? `/${assignedGpsPoles.length}`
                                            : ''
                                        } cột`
                                      : 'Chưa có báo cáo chi tiết'}
                                  </span>
                                  {lampOnlyCount > 0 && (
                                    <span className="text-[11px] text-violet-700 font-semibold">
                                      ({locationCount} có tọa độ · {lampOnlyCount} chỉ trạng thái đèn)
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                                    currentPhase.status === 'ended'
                                      ? 'text-emerald-700 bg-emerald-100'
                                      : effectiveRawStatus === 'in_progress'
                                      ? 'text-amber-800 bg-amber-100'
                                      : 'text-violet-700 bg-violet-100'
                                  }`}
                                >
                                  {currentPhase.status === 'ended'
                                    ? 'Đã chốt'
                                    : effectiveRawStatus === 'in_progress'
                                    ? 'Đang làm lại'
                                    : 'Chờ duyệt'}
                                </span>
                              </div>

                              {allPoleReports.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-violet-200/70">
                                  {effectivePoleGpsLocations.map((g, idx) => {
                                    const poleId = code(g.pole_id)
                                    const accText =
                                      typeof g.accuracy_m === 'number'
                                        ? `±${g.accuracy_m.toFixed(1)}m`
                                        : 'Không rõ'
                                    const isLampEligible = Boolean(
                                      g.pole_id && lampStatePoleIdSet.has(g.pole_id)
                                    )
                                    return (
                                      <div
                                        key={g.pole_id || idx}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-violet-200/90 text-[11px] shadow-2xs"
                                      >
                                        <span className="font-mono font-extrabold text-slate-900">
                                          {poleId}
                                        </span>
                                        <span className="font-mono text-slate-500">({accText})</span>
                                        {g.observed_lamp_state === 'on' ? (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]">
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                            Đèn sáng
                                          </span>
                                        ) : g.observed_lamp_state === 'off' ? (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold text-[10px]">
                                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                            Đèn tắt
                                          </span>
                                        ) : isLampEligible ? (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[10px]">
                                            Không ghi nhận
                                          </span>
                                        ) : null}
                                      </div>
                                    )
                                  })}
                                  {/* PG-24: cột đã có GPS chỉ báo trạng thái đèn, giữ vị trí cũ */}
                                  {effectivePoleLampReports.map((r, idx) => (
                                    <div
                                      key={`lamp-${r.pole_id || idx}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-violet-200/90 text-[11px] shadow-2xs"
                                    >
                                      <span className="font-mono font-extrabold text-slate-900">{code(r.pole_id)}</span>
                                      <span className="text-slate-500">(giữ vị trí cũ)</span>
                                      {r.observed_lamp_state === 'off' ? (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold text-[10px]">
                                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                          Đèn tắt
                                        </span>
                                      ) : r.observed_lamp_state === 'on' ? (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]">
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                          Đèn sáng
                                        </span>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {lampOffPoleIds.length > 0 && (
                              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                <span>
                                  {currentPhase.status === 'ended' ? (
                                    <>
                                      <strong>Đã ghi nhận {lampOffPoleIds.length} cột Đèn tắt (</strong>
                                      <strong className="font-mono">
                                        {lampOffPoleIds.map((id) => code(id)).join(', ')}
                                      </strong>
                                      <strong>):</strong> Nhãn mới hơn quan sát đã có thì được áp lên Bản đồ GIS và tạo sự cố{' '}
                                      <strong>Mất sáng (Đã xác nhận)</strong>, trừ cột đã có sự cố Mất sáng đang mở.
                                    </>
                                  ) : (
                                    <>
                                      <strong>Phát hiện {lampOffPoleIds.length} cột Đèn tắt (</strong>
                                      <strong className="font-mono">
                                        {lampOffPoleIds.map((id) => code(id)).join(', ')}
                                      </strong>
                                      <strong>):</strong> Khi bấm <strong>Duyệt &amp; Import GIS</strong>, cột có thể chuyển sang đèn tắt trên Bản đồ GIS và sinh sự cố{' '}
                                      <strong>Mất sáng (Đã xác nhận)</strong> chờ phân lịch sửa chữa. Bỏ qua cột đã có quan sát mới hơn
                                      hoặc đã có sự cố Mất sáng đang mở.
                                    </>
                                  )}
                                </span>
                              </div>
                            )}

                            {missingGpsPoles.length > 0 && (
                              <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <span>
                                  <strong>Báo cáo thiếu {missingGpsPoles.length} cột được giao:</strong>{' '}
                                  Kỹ sư chưa báo cáo cột{' '}
                                  <strong className="font-mono">{missingGpsPoles.join(', ')}</strong>.
                                </span>
                              </div>
                            )}

                            {highAccuracyErrorPoles.length > 0 && (
                              <div className="p-2.5 bg-amber-50/80 border border-amber-200 rounded-xl text-[11px] text-amber-800">
                                📡 Có <strong>{highAccuracyErrorPoles.length} cột</strong> có sai số tín hiệu GPS hiện trường &gt; 10 m (
                                <strong className="font-mono">
                                  {highAccuracyErrorPoles
                                    .map((g) => `${code(g.pole_id)} (±${g.accuracy_m?.toFixed(1)}m)`)
                                    .join(', ')}
                                </strong>
                                ). Khuyến nghị mở <strong>Xem GIS</strong> để kiểm tra và kéo chỉnh vị trí nếu cần.
                              </div>
                            )}
                          </div>
                        )
                      })()}

                      {(() => {
                        const targetWoId = currentPhase.workOrderId || caseItem.code
                        const savedEdits = targetWoId ? editedGpsByWorkOrder?.[targetWoId] : undefined
                        const hasSavedRoute = Boolean(targetWoId && editedRouteByWorkOrder?.[targetWoId])
                        const editedCount = savedEdits ? Object.keys(savedEdits).length : 0
                        if (editedCount <= 0 && !hasSavedRoute) return null
                        return (
                          <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl flex flex-col gap-1 text-xs text-amber-900">
                            {editedCount > 0 && (
                              <span className="font-bold">
                                ✏️ Đã lưu tạm tọa độ tinh chỉnh của {editedCount} cột trong Xem GIS (sẽ cập nhật lên Bản đồ GIS thật khi bấm Duyệt &amp; Import GIS).
                              </span>
                            )}
                            {hasSavedRoute && (
                              <span className="font-bold text-indigo-900">
                                🛣️ Đã sửa tạm hình tuyến trong Xem GIS (hình tuyến được lưu trước, rồi mới nghiệm thu khi bấm Duyệt).
                              </span>
                            )}
                          </div>
                        )
                      })()}

                      {/* Bản xem trước ảnh hiện trường của báo cáo hiện tại (mỗi cột một ảnh) */}
                      {gpsPreviewEvidence.length > 0 && (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1 select-none">
                          {gpsPreviewEvidence.map((ev, idx) => (
                            <div
                              key={ev.evidence_id || idx}
                              onClick={() => setIsFieldReportModalOpen(true)}
                              className="relative rounded-xl overflow-hidden aspect-4/3 border border-slate-200 shadow-2xs bg-slate-950 cursor-pointer group"
                              title="Bấm để xem báo cáo chi tiết & phóng to ảnh"
                            >
                              <EvidenceImage
                                evidenceId={ev.evidence_id}
                                fallbackSrc={ev.thumbnail_url || ev.original_url || undefined}
                                alt={`Ảnh cột ${ev.pole_id ? code(ev.pole_id) : idx + 1}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute bottom-1 inset-x-1 text-center bg-slate-900/80 text-white text-[9px] font-mono font-bold rounded py-0.5 truncate px-1">
                                {ev.pole_id ? code(ev.pole_id) : `Ảnh #${idx + 1}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : overdueInfo.isOverdue ? (
                    <div className="p-4 rounded-xl bg-orange-50/90 border border-orange-200 text-center text-xs text-orange-800 font-semibold">
                      ⚠️ Đã quá hạn {overdueInfo.overdueDays} ngày (Hạn: {overdueInfo.deadlineFormatted}) nhưng Kỹ sư hiện trường vẫn chưa gửi báo cáo tọa độ GPS.
                    </div>
                  ) : (
                    <div className="py-6 text-center text-xs text-slate-500">
                      ⏳ Kỹ sư hiện trường đang thực hiện nhiệm vụ, chưa gửi báo cáo tọa độ GPS.
                    </div>
                  )
                ) : hasPhaseReport ? (
                  <div className="flex flex-col gap-3">
                    <ReportNoteText note={effectiveReportNote} className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-line" />

                    {/* NÚT BẤM DUY NHẤT: XEM BÁO CÁO HIỆN TRƯỜNG CHI TIẾT */}
                    <button
                      type="button"
                      onClick={() => setIsFieldReportModalOpen(true)}
                      className="w-full py-2.5 px-3.5 rounded-xl bg-linear-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white font-extrabold text-xs shadow-md shadow-blue-500/20 hover:shadow-lg transition-all flex items-center justify-between group cursor-pointer active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="p-1 rounded-lg bg-white/20">
                          <Video className="w-4 h-4 text-white" />
                        </span>
                        <span className="tracking-tight">Xem Báo Cáo Hiện Trường Thực Địa</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold bg-white/20 px-2 py-0.5 rounded-full">
                        <span>Chi tiết hiện trường</span>
                        <ExternalLink className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </button>

                    {/* Kết quả kiểm tra / xử lý từng sự cố từ Kỹ sư (cho cả sự cố Cột đèn lẫn Tủ/Node IoT) */}
                    {currentPhase.phaseType !== 'survey' &&
                      isCurrentPhaseDetail &&
                      workOrderDetail?.faults &&
                      workOrderDetail.faults.length > 0 && (
                        <div className="flex flex-col gap-2">
                          <span className="text-[11px] font-bold text-indigo-800">
                            {currentPhase.phaseType === 'inspection'
                              ? `Kết quả kiểm tra từng sự cố từ Kỹ sư (${workOrderDetail.faults.length}):`
                              : `Danh sách sự cố thực hiện sửa chữa (${workOrderDetail.faults.length}):`}
                          </span>
                          <div className="flex flex-col gap-1.5">
                            {workOrderDetail.faults.map((f) => {
                              const outcome = f.inspection_outcome
                              const outcomeBadge =
                                currentPhase.phaseType === 'repair'
                                  ? effectiveRawStatus === 'verified' ||
                                    f.fault_status === 'resolved' ||
                                    f.fault_status === 'verified'
                                    ? {
                                        label: '✓ Đã khắc phục',
                                        cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                                      }
                                    : {
                                        label: 'Đã sửa chữa (Chờ duyệt)',
                                        cls: 'bg-blue-100 text-blue-800 border-blue-200',
                                      }
                                  : outcome === 'fault_present'
                                  ? {
                                      label: 'Xác nhận có sự cố',
                                      cls: 'bg-rose-100 text-rose-800 border-rose-200',
                                    }
                                  : outcome === 'fault_absent'
                                  ? {
                                      label: 'Không có sự cố (Bình thường)',
                                      cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                                    }
                                  : outcome === 'inconclusive'
                                  ? {
                                      label: 'Chưa kết luận',
                                      cls: 'bg-amber-100 text-amber-800 border-amber-200',
                                    }
                                  : {
                                      label: 'Đã tiếp nhận / xử lý',
                                      cls: 'bg-slate-100 text-slate-700 border-slate-200',
                                    }

                              return (
                                <div
                                  key={f.fault_id}
                                  className="p-2.5 rounded-xl border border-indigo-200 bg-white text-xs flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono font-bold text-slate-900">
                                        {f.fault_id}
                                      </span>
                                      {f.pole_id && (
                                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-mono text-[10.5px] font-bold">
                                          Cột: {code(f.pole_id)}
                                        </span>
                                      )}
                                      <span className="text-[11px] font-semibold text-slate-600">
                                        {(f.fault_type && FAULT_TYPE_LABELS_VN[f.fault_type]) ||
                                          f.fault_type ||
                                          '-'}
                                      </span>
                                      {f.iot_anomaly_code && (
                                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-semibold">
                                          {iotAnomalyLabel(f.iot_anomaly_code)}
                                        </span>
                                      )}
                                      {f.recovered_at && (
                                        <span
                                          className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold"
                                          title={`Tự phục hồi lúc ${new Date(f.recovered_at).toLocaleString('vi-VN')}`}
                                        >
                                          Đã tự phục hồi
                                        </span>
                                      )}
                                    </div>
                                    {(f.cabinet_id || f.feeder_id || f.origin_node_id) && (
                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] font-mono text-indigo-700 mt-1">
                                        {f.cabinet_id && <span>Tủ: {cabinetCode(f.cabinet_id)}</span>}
                                        {f.feeder_id && <span>Mạch: {feederCode(f.feeder_id)}</span>}
                                        {f.origin_node_id && <span>Node: {f.origin_node_id}</span>}
                                      </div>
                                    )}
                                    {f.location?.lat != null && f.location?.lng != null && (
                                      <div className="text-[10.5px] font-mono text-slate-400 mt-0.5">
                                        GPS: {f.location.lat.toFixed(6)}, {f.location.lng.toFixed(6)}
                                      </div>
                                    )}
                                  </div>
                                  <span
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${outcomeBadge.cls}`}
                                  >
                                    {outcomeBadge.label}
                                  </span>
                                </div>
                              )
                            })}
                          </div>
                          {workOrderDetail.materials_used &&
                            currentPhase.phaseType !== 'repair' && (
                              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-900">
                                <strong>Vật tư kỹ sư đã sử dụng:</strong>{' '}
                                {workOrderDetail.materials_used}
                              </div>
                            )}
                        </div>
                      )}

                    {/* Bằng chứng / Thông tin hiện trường */}
                    {currentPhase.phaseType === 'survey' ? (
                      <div className="flex flex-col gap-2">
                        <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
                            <span className="font-bold text-blue-950">
                              Khảo sát thực địa trên tuyến:
                            </span>
                            <span className="font-extrabold text-blue-800 font-mono">
                              {surveyPolePhotos.length > 0
                                ? surveyPoles.length > 0
                                  ? `${surveyPoles.length} cột ghi nhận sự cố`
                                  : 'Không phát hiện cột mất sáng'
                                : surveyPoles.length > 0
                                ? `Kỹ sư chưa gửi kết quả khảo sát · ${surveyPoles.length} cột đang có sự cố trên tuyến (đề xuất)`
                                : 'Kỹ sư chưa gửi kết quả khảo sát'}
                              {(() => {
                                const dimCount = surveyPolePhotos.filter(
                                  (p) => p.decision === 'confirm' && luxVerdict(p)?.tone === 'dim'
                                ).length
                                return dimCount > 0 ? ` · ${dimCount} cột mờ` : null
                              })()}
                            </span>
                          </div>
                        </div>

                        {/* Danh sách cột đèn do Kỹ sư hiện trường gửi báo cáo */}
                        {surveyPolePhotos.length > 0 && (
                          <div className="flex flex-col gap-1.5 mt-0.5">
                            <span className="text-[11px] font-bold text-slate-600">
                              Cột đèn Kỹ sư hiện trường đã gửi báo cáo ({surveyPolePhotos.length}):
                            </span>
                            <div className="flex flex-col gap-1.5">
                              {surveyPolePhotos.map((photo, i) => {
                                const effectiveState = photo.final_cv_state || photo.cv_state
                                const isOut = effectiveState === 'off'
                                const isNormal = effectiveState === 'on'
                                const isRejected = photo.decision === 'reject'
                                const isConfirmed = photo.decision === 'confirm'
                                const isDim = !isRejected && luxVerdict(photo)?.tone === 'dim'
                                const isEngineerOverride = Boolean(
                                  photo.final_cv_state &&
                                    photo.cv_state &&
                                    photo.final_cv_state !== photo.cv_state
                                )
                                const needsVideoView = Boolean(
                                  photo.video && !photo.video.viewed_by && photo.decision !== 'confirm' && !isRejected
                                )
                                const aiStateLabel =
                                  photo.ai_status === 'unavailable'
                                    ? 'AI: Không khả dụng'
                                    : photo.cv_state === 'off'
                                    ? 'AI: Đèn tắt'
                                    : photo.cv_state === 'on'
                                    ? 'AI: Đèn sáng'
                                    : photo.cv_state === 'inconclusive'
                                    ? 'AI: Chưa rõ'
                                    : null
                                const aiConfText =
                                  typeof photo.confidence === 'number'
                                    ? ` (${Math.round(photo.confidence * 100)}%)`
                                    : ''

                                return (
                                  <div
                                    key={photo.photo_id || i}
                                    className={`p-2.5 rounded-xl border text-xs flex flex-col gap-1 ${
                                      isRejected
                                        ? 'bg-slate-100/80 border-slate-300 opacity-75'
                                        : isOut
                                        ? 'bg-rose-50/70 border-rose-200/90'
                                        : isDim
                                        ? 'bg-orange-50/80 border-orange-300/90'
                                        : isNormal
                                        ? 'bg-emerald-50/70 border-emerald-200/90'
                                        : 'bg-amber-50/70 border-amber-200/90'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`font-bold ${isRejected ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                                          Cột <strong className="font-mono text-blue-700">{code(photo.pole_id)}</strong>
                                        </span>
                                        {typeof photo.lux_value === 'number' && (
                                          <span
                                            className="px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 font-mono font-extrabold text-[10px] rounded-md"
                                            title={
                                              photo.lux_measured_at
                                                ? `Đo Lux lúc ${new Date(photo.lux_measured_at).toLocaleString('vi-VN')}`
                                                : 'Độ rọi đo từ cảm biến BLE hiện trường'
                                            }
                                          >
                                            ☀ {photo.lux_value.toFixed(1)} lux
                                          </span>
                                        )}
                                        {!isRejected && <LuxVerdictBadge photo={photo} />}
                                        {aiStateLabel && (
                                          <span className="px-1.5 py-0.5 bg-white/90 text-slate-600 border border-slate-200 font-semibold text-[10px] rounded-md">
                                            {aiStateLabel}
                                            {aiConfText}
                                          </span>
                                        )}
                                        {isEngineerOverride && (
                                          <span className="px-1.5 py-0.5 bg-violet-100 text-violet-800 border border-violet-300 font-bold text-[10px] rounded-md">
                                            ⚡ Kỹ sư ghi đè AI
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {!isRejected && photo.pole_id && conflictPoleSet.has(photo.pole_id) && (
                                          <span className="px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px] rounded-md">
                                            Đang ở phiếu{' '}
                                            {surveyConflicts.find((c) => c.poleId === photo.pole_id)?.workOrderId}
                                          </span>
                                        )}
                                        {needsVideoView && (
                                          <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 font-bold text-[10px] rounded-md">
                                            Cần mở xem video
                                          </span>
                                        )}
                                        {isConfirmed && (
                                          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[10px] rounded-md">
                                            ✓ Đã xác nhận
                                          </span>
                                        )}
                                        {isRejected && (
                                          <span className="px-2 py-0.5 bg-rose-100 text-rose-800 border border-rose-300 font-bold text-[10px] rounded-md">
                                            ✕ Đã từ chối
                                          </span>
                                        )}
                                        <span
                                          className={`px-2 py-0.5 font-extrabold text-[10px] rounded-md ${
                                            isRejected
                                              ? 'bg-slate-200 text-slate-600'
                                              : isOut
                                              ? 'bg-rose-200/80 text-rose-900'
                                              : isNormal
                                              ? 'bg-emerald-200/80 text-emerald-900'
                                              : 'bg-amber-200/80 text-amber-900'
                                          }`}
                                        >
                                          {isOut
                                            ? 'Kỹ sư: Mất sáng (Cần kiểm tra)'
                                            : isNormal
                                            ? 'Kỹ sư: Đèn bật'
                                            : 'Chưa chốt trạng thái (Cần yêu cầu làm lại)'}
                                        </span>
                                      </div>
                                    </div>
                                    {photo.review_note && (
                                      <p className="text-[11px] text-slate-700">
                                        <strong>Ghi chú kỹ sư:</strong> {photo.review_note}
                                      </p>
                                    )}
                                    {isRejected && photo.decision_note && (
                                      <p className="text-[11px] text-rose-700">
                                        <strong>Lý do từ chối:</strong> {photo.decision_note}
                                      </p>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                        {/* Cảnh báo xung đột khi có cột đang nằm trong phiếu công tác khác chưa đóng */}
                        {surveyConflicts.length > 0 && (
                          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-col gap-2 text-xs text-amber-950">
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <div>
                                <strong>Phát hiện {surveyConflicts.length} cột đang nằm trong phiếu khác chưa đóng:</strong>{' '}
                                Cần hủy phiếu đang giữ cột hoặc từ chối cột khỏi báo cáo khảo sát (nếu chưa duyệt) để đưa vào lịch kiểm tra mới.
                              </div>
                            </div>
                            <div className="flex flex-col gap-1.5">
                              {surveyConflicts.map((c) => (
                                <div
                                  key={`${c.poleId}-${c.workOrderId}`}
                                  className="px-2.5 py-2 rounded-lg bg-white border border-amber-200 flex items-center justify-between gap-2 flex-wrap"
                                >
                                  <span>
                                    Cột <strong className="font-mono text-slate-900">{code(c.poleId)}</strong> đang thuộc phiếu{' '}
                                    <strong className="font-mono text-rose-700">{c.workOrderId}</strong>
                                  </span>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {c.canRejectPhoto && (
                                      <button
                                        type="button"
                                        disabled={isResolvingConflict}
                                        onClick={() => handleRejectConflictPhoto(c)}
                                        className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-[10.5px] transition cursor-pointer disabled:opacity-50"
                                      >
                                        Từ chối cột này
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={isResolvingConflict}
                                      onClick={() =>
                                        setConflictToCancel({
                                          workOrderId: c.workOrderId,
                                          poleId: c.poleId,
                                        })
                                      }
                                      className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10.5px] transition cursor-pointer disabled:opacity-50"
                                    >
                                      Hủy phiếu {c.workOrderId}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : previewEvidence.length > 0 ? (
                      <div className="grid grid-cols-3 gap-2 select-none">
                        {/* Quá 3 ảnh: hiện 2 ảnh đầu và ô "+N ảnh" mở báo cáo hiện trường (xem đủ, gom theo cột) */}
                        {previewEvidence.slice(0, previewEvidence.length > 3 ? 2 : 3).map((ev, idx) => {
                          const caption = evidenceCaption(ev, code, cabinetCode)
                          return (
                            <div
                              key={ev.evidence_id || idx}
                              className="relative rounded-xl overflow-hidden aspect-4/3 border border-slate-200 shadow-2xs bg-slate-950"
                            >
                              <EvidenceImage
                                evidenceId={ev.evidence_id}
                                fallbackSrc={ev.thumbnail_url || ev.original_url || undefined}
                                alt={`Bằng chứng ${idx + 1}: ${caption}`}
                                className="w-full h-full object-cover"
                              />
                              <span
                                title={caption}
                                className="absolute bottom-1 inset-x-1 text-center bg-slate-900/80 text-white text-[9px] font-bold rounded py-0.5 px-1 truncate"
                              >
                                {caption}
                              </span>
                            </div>
                          )
                        })}
                        {previewEvidence.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setIsFieldReportModalOpen(true)}
                            title="Mở báo cáo hiện trường để xem đủ ảnh"
                            className="rounded-xl aspect-4/3 border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-sm flex flex-col items-center justify-center gap-0.5 transition cursor-pointer"
                          >
                            +{previewEvidence.length - 2} ảnh
                            <span className="text-[10px] font-semibold text-slate-500">Xem báo cáo</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 text-center">
                        Chưa có ảnh bằng chứng đính kèm — bấm nút trên để xem chi tiết báo cáo.
                      </div>
                    )}

                    {/* Đo độ rọi Luxmeter từ cảm biến BLE hiện trường (nếu có) */}
                    {(() => {
                      // Lux chỉ so từng cột với baseline của chính nó (D-R29): không gộp trung bình giữa các cột.
                      const reported = surveyPolePhotos.filter((p) => p.decision !== 'reject')
                      const measured = reported.filter((p) => typeof p.lux_value === 'number')
                      if (measured.length > 0) {
                        const awaiting = measured.filter(luxAwaitingVerdict).length
                        return (
                          <div className="p-2.5 bg-blue-50/60 border border-blue-200 rounded-xl text-xs flex items-center justify-between flex-wrap gap-2">
                            <span className="font-semibold text-slate-700">☀ Số đo lux thực địa:</span>
                            <span className="font-black text-blue-800 font-mono bg-blue-100 px-2.5 py-0.5 rounded-md">
                              {measured.length}/{reported.length} ảnh có số đo
                              {awaiting > 0 ? ` · ${awaiting} số đo chưa đánh giá được độ sáng` : ''}
                            </span>
                          </div>
                        )
                      }
                      if (currentPhase.report?.luxMeasured) {
                        return (
                          <div className="p-2.5 bg-blue-50/60 border border-blue-200 rounded-xl text-xs flex items-center justify-between">
                            <span className="font-semibold text-slate-700">Độ rọi mặt đường đo được:</span>
                            <span className="font-black text-blue-800 font-mono bg-blue-100 px-2 py-0.5 rounded-md">
                              {currentPhase.report.luxMeasured}
                            </span>
                          </div>
                        )
                      }
                      return null
                    })()}

                    {/* Vật tư / Thiết bị Quản lý chỉ định mang theo */}
                    {effectiveSuggestedMaterials && currentPhase.phaseType !== 'survey' && (
                      <div className="p-3 bg-amber-50/70 border border-amber-200/90 rounded-xl text-xs flex flex-col gap-1">
                        <span className="font-extrabold text-amber-900 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-amber-700" />
                          Vật tư / Thiết bị Quản lý chỉ định mang theo:
                        </span>
                        <p className="text-slate-800 font-medium">
                          {effectiveSuggestedMaterials}
                        </p>
                      </div>
                    )}

                    {/* Vật tư thực tế đã thay tại hiện trường (ở bước Sửa chữa: Báo cáo gốc từ Kỹ sư) */}
                    {(currentPhase.phaseType === 'repair' || currentPhase.phaseType === 'maintenance') && (
                      <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex flex-col gap-1 text-xs">
                        <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-emerald-700" />
                          {currentPhase.phaseType === 'maintenance'
                            ? 'Vật tư Kỹ sư đã sử dụng khi bảo dưỡng:'
                            : 'Vật tư Kỹ sư thực tế đã thay tại hiện trường:'}
                        </span>
                        <p className="text-slate-800 font-medium">
                          {editedMaterialsNote ||
                            (currentPhase.phaseType === 'maintenance'
                              ? 'Kỹ sư không ghi nhận vật tư sử dụng'
                              : 'Kỹ sư không ghi nhận vật tư thay thế')}
                        </p>
                      </div>
                    )}
                  </div>
                ) : overdueInfo.isOverdue ? (
                  <div className="p-4 rounded-xl bg-orange-50/90 border border-orange-200 text-center text-xs text-orange-800 font-semibold">
                    ⚠️ Đã quá hạn {overdueInfo.overdueDays} ngày (Hạn: {overdueInfo.deadlineFormatted}) nhưng Kỹ sư hiện trường vẫn chưa nộp báo cáo nghiệm thu.
                  </div>
                ) : (
                  <div className="py-6 text-center text-xs text-slate-500">
                    ⏳ Kỹ sư hiện trường đang xử lý nhiệm vụ, chưa nộp báo cáo.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-400">
              Giai đoạn này chưa được mở trong vòng đời sự vụ.
            </div>
          )}
        </div>

        {/* Modal Footer: Action Buttons - Luôn cố định ở đáy modal */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0 flex-wrap">
          {/* Nút Chỉnh sửa & Hủy lịch: ẩn khi không được phép (lý do có ở thông báo quy chế trong popup),
              và khi lịch đã quá hạn vì đã có nút xử lý trên Banner Cảnh Báo */}
          {canModify &&
            !caseItem.isTerminated &&
            !overdueInfo.isOverdue &&
            currentPhase &&
            currentPhase.status !== 'ended' &&
            currentPhase.rawStatus !== 'cancelled' &&
            currentPhase.rawStatus !== 'verified' && (
            <div className="mr-auto flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setIsEditModalOpen(true)}
                title="Chỉnh sửa ngày hẹn, hạn chót hoặc kỹ sư phụ trách"
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl transition text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer active:scale-95"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Chỉnh sửa lịch</span>
              </button>

              <button
                type="button"
                onClick={() => setIsCancelModalOpen(true)}
                title="Hủy lịch công tác này"
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl transition text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer active:scale-95"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hủy lịch</span>
              </button>
            </div>
          )}

          {/* Các nút hành động tác nghiệp Quản lý */}
          {!caseItem.isTerminated && (
            <div className="flex items-center gap-2 flex-wrap empty:hidden">
              {/* Giai đoạn 4 (Độc lập): Cập nhật vị trí cột (GPS) */}
              {currentPhase.phaseType === 'pole_gps_update' && (
                <>
                  {isActivePhase &&
                    hasReport &&
                    currentPhase.status !== 'ended' &&
                    effectiveRawStatus !== 'verified' &&
                    effectiveRawStatus !== 'cancelled' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReturnReason('')
                          setIsReturnModalOpen(true)
                        }}
                        className="flex items-center gap-1 px-3.5 py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition cursor-pointer active:scale-95"
                        title="Yêu cầu kỹ sư hiện trường đo lại tọa độ GPS"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Yêu cầu làm lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onApproveGpsUpdate?.(caseItem.code)}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
                        title="Duyệt báo cáo và import thẳng tọa độ GPS của các cột vào bản đồ GIS"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Duyệt &amp; Import GIS</span>
                      </button>
                    </>
                  )}

                  {currentPhase.status === 'ended' && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                      ✓ Đã duyệt &amp; Import GPS vào GIS
                    </span>
                  )}
                </>
              )}

              {/* Giai đoạn 1: Khảo sát */}
              {currentPhase.phaseType === 'survey' && (
                <>
                  {isActivePhase && hasReport && !isCurrentPhaseVerified && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReturnReason('')
                          setIsReturnModalOpen(true)
                        }}
                        className="flex items-center gap-1 px-3.5 py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition cursor-pointer active:scale-95"
                        title="Yêu cầu kỹ sư hiện trường bổ sung hoặc làm lại khảo sát"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Yêu cầu làm lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSurveyVerifyNote('Quản lý đã nghiệm thu đạt báo cáo khảo sát.')
                          setIsSurveyVerifyModalOpen(true)
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
                        title="Duyệt nghiệm thu báo cáo khảo sát và cập nhật lên hệ thống"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Duyệt báo cáo khảo sát</span>
                      </button>
                    </>
                  )}

                  {canSpawnInspectionFromSurvey && (() => {
                    const hasAnyFaultPoles = surveyPolesForNext.length > 0
                    const allFaultPolesBusy = hasAnyFaultPoles && freeSurveyPolesForNext.length === 0

                    return (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                          ✓ Đã nghiệm thu khảo sát
                        </span>
                        {/* Khảo sát thấy đèn tắt / mờ thì sửa luôn (WSR-1). Không chặn theo trùng phiếu:
                            server chỉ mang sang sự cố chưa nằm trong phiếu nào, không còn gì thì trả NOTHING_TO_FOLLOW_UP */}
                        <button
                          type="button"
                          disabled={!hasAnyFaultPoles}
                          onClick={() => {
                            if (!hasAnyFaultPoles) return
                            // Hiện đúng các cột khảo sát thấy tắt / mờ; chưa tải xong ảnh thì dùng danh sách cột của phiếu
                            onOpenCreateNextPhaseModal(
                              caseItem.code,
                              'repair',
                              currentPhase.workOrderId,
                              surveyPoles.length > 0 ? surveyPoles : surveyPolesForNext
                            )
                          }}
                          className={`flex items-center gap-1 px-4 py-2 text-xs font-bold rounded-xl shadow-xs transition ${
                            hasAnyFaultPoles
                              ? 'text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer active:scale-95'
                              : 'text-slate-400 bg-slate-100 border border-slate-200 cursor-not-allowed opacity-70'
                          }`}
                          title={
                            hasAnyFaultPoles
                              ? 'Tạo lịch sửa chữa ngay cho các cột khảo sát thấy tắt / mờ (kế thừa mã sự vụ)'
                              : 'Ca khảo sát này không ghi nhận cột đèn nào bị sự cố'
                          }
                        >
                          <span>➕ Tạo lịch sửa chữa</span>
                        </button>
                        {allFaultPolesBusy ? (
                          <button
                            type="button"
                            onClick={() => setIsConflictModalOpen(true)}
                            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
                            title="Các cột lỗi đều đang nằm trong phiếu công tác khác. Bấm để xem và xử lý."
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                            <span>Đang trùng phiếu ({surveyConflicts.length} cột)</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!hasAnyFaultPoles}
                            onClick={() => {
                              if (!hasAnyFaultPoles) return
                              if (surveyConflicts.length > 0) {
                                setIsConflictModalOpen(true)
                                return
                              }
                              onOpenCreateNextPhaseModal(
                                caseItem.code,
                                'inspection',
                                currentPhase.workOrderId,
                                freeSurveyPolesForNext
                              )
                            }}
                            className={`flex items-center gap-1 px-4 py-2 text-xs font-bold rounded-xl transition ${
                              hasAnyFaultPoles
                                ? 'text-blue-700 bg-white border border-blue-300 hover:bg-blue-50 cursor-pointer active:scale-95'
                                : 'text-slate-400 bg-slate-100 border border-slate-200 cursor-not-allowed opacity-70'
                            }`}
                            title={
                              hasAnyFaultPoles
                                ? 'Cần kiểm tra lại trước khi sửa: tạo lịch kiểm tra tiếp nối (kế thừa mã sự vụ)'
                                : 'Ca khảo sát này không ghi nhận cột đèn nào bị sự cố cần kiểm tra'
                            }
                          >
                            <span>➕ Tạo lịch kiểm tra</span>
                          </button>
                        )}
                      </div>
                    )
                  })()}
                </>
              )}

              {/* Giai đoạn 2: Kiểm tra */}
              {currentPhase.phaseType === 'inspection' && (
                <>
                  {isActivePhase && hasReport && !isCurrentPhaseVerified && !isInspectionApprovedLocal && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReturnReason('')
                          setIsReturnModalOpen(true)
                        }}
                        className="flex items-center gap-1 px-3.5 py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition cursor-pointer active:scale-95"
                        title="Yêu cầu kỹ sư hiện trường đo lại hoặc bổ sung báo cáo kiểm tra"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Yêu cầu làm lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onEndNormally(caseItem.code, 'Quản lý đã nghiệm thu đạt báo cáo kiểm tra.')
                          setIsInspectionApprovedLocal(true)
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
                        title="Duyệt báo cáo kiểm tra và xác nhận sự cố"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Duyệt báo cáo kiểm tra</span>
                      </button>
                    </>
                  )}

                  {(isInspectionApprovedLocal || canSpawnRepairFromInspection) &&
                    (() => {
                      const detailFaults =
                        isCurrentPhaseDetail && workOrderDetail?.faults
                          ? workOrderDetail.faults
                          : []
                      const hasOutcomesRecorded = detailFaults.some((f) =>
                        Boolean(f.inspection_outcome)
                      )
                      const confirmedFaults = hasOutcomesRecorded
                        ? detailFaults.filter((f) => f.inspection_outcome === 'fault_present')
                        : detailFaults
                      const confirmedPoles = Array.from(
                        new Set(
                          confirmedFaults
                            .map((f) => f.pole_id)
                            .filter((id): id is string => Boolean(id))
                        )
                      )
                      const canSpawnRepair = hasOutcomesRecorded
                        ? confirmedFaults.length > 0
                        : confirmedFaults.length > 0 ||
                          (currentPhase.poleIds && currentPhase.poleIds.length > 0) ||
                          (caseItem.poleIds && caseItem.poleIds.length > 0)

                      return (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                            ✓ Đã nghiệm thu kiểm tra
                          </span>
                          <button
                            type="button"
                            disabled={!canSpawnRepair}
                            onClick={() => {
                              if (!canSpawnRepair) return
                              const inspectionPoles =
                                confirmedPoles.length > 0
                                  ? confirmedPoles
                                  : currentPhase.poleIds || caseItem.poleIds || []
                              onOpenCreateNextPhaseModal(
                                caseItem.code,
                                'repair',
                                currentPhase.workOrderId,
                                inspectionPoles
                              )
                            }}
                            className={`flex items-center gap-1 px-4 py-2 text-xs font-bold rounded-xl shadow-xs transition ${
                              canSpawnRepair
                                ? 'text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer active:scale-95'
                                : 'text-slate-400 bg-slate-100 border border-slate-200 cursor-not-allowed opacity-70'
                            }`}
                            title={
                              canSpawnRepair
                                ? 'Tạo lịch sửa chữa tiếp nối cho các sự cố đã xác nhận'
                                : 'Kỹ sư hiện trường xác nhận không có sự cố (hoặc chưa kết luận) nên không cần tạo lịch sửa chữa'
                            }
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>
                              {canSpawnRepair
                                ? 'Tạo lịch sửa chữa'
                                : 'Không có sự cố cần sửa chữa'}
                            </span>
                          </button>
                        </div>
                      )
                    })()}
                </>
              )}

              {/* Giai đoạn độc lập: Bảo dưỡng tủ điện & IoT node (không có phiếu tiếp theo) */}
              {currentPhase.phaseType === 'maintenance' && (
                <>
                  {isActivePhase && hasReport && !isCurrentPhaseVerified && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReturnReason('')
                          setIsReturnModalOpen(true)
                        }}
                        className="flex items-center gap-1 px-3.5 py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition cursor-pointer active:scale-95"
                        title="Yêu cầu kỹ sư hiện trường bổ sung báo cáo bảo dưỡng"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Yêu cầu làm lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEndNormally(caseItem.code, 'Quản lý đã nghiệm thu đạt báo cáo bảo dưỡng.')}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-cyan-600 hover:bg-cyan-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
                        title="Duyệt báo cáo bảo dưỡng và đóng phiếu"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Duyệt báo cáo bảo dưỡng</span>
                      </button>
                    </>
                  )}

                  {isCurrentPhaseVerified && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                      ✓ Đã nghiệm thu bảo dưỡng
                    </span>
                  )}
                </>
              )}

              {/* Giai đoạn 3: Sửa chữa */}
              {currentPhase.phaseType === 'repair' && (
                <>
                  {isActivePhase && hasReport && !isCurrentPhaseVerified && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReturnReason('')
                          setIsReturnModalOpen(true)
                        }}
                        className="flex items-center gap-1 px-3.5 py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition cursor-pointer active:scale-95"
                        title="Yêu cầu kỹ sư hiện trường sửa lại hoặc bổ sung ảnh sau sửa chữa"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Yêu cầu làm lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          // Lỗi theo cột của lần duyệt trước có thể đã cũ (kỹ sư vừa nộp lại): bỏ trước khi mở
                          dispatch(setVerifyFixtureIssue(null))
                          setIsRepairVerifyOpen(true)
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Duyệt &amp; Gửi lên cấp trên</span>
                      </button>
                    </>
                  )}

                  {isCurrentPhaseVerified && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                      ✓ Đã nghiệm thu &amp; gửi cấp trên
                    </span>
                  )}
                </>
              )}
            </div>
          )}

          {/* Luôn ở góc dưới bên phải với mọi loại phiếu */}
          <button
            type="button"
            onClick={handleCloseModal}
            className="px-4 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>

      {/* Popup Nhập Lý Do Yêu Cầu Làm Lại (POST /work-orders/{id}/return) */}
      <RepairVerifyConfirmModal
        isOpen={isRepairVerifyOpen}
        items={isCurrentPhaseDetail ? workOrderDetail?.fixture_changes ?? [] : null}
        isSubmitting={isSubmitting}
        issue={
          verifyFixtureIssue && verifyFixtureIssue.workOrderId === currentPhase?.workOrderId ? verifyFixtureIssue : null
        }
        poleCode={code}
        onConfirm={() => onSubmitSuperior(caseItem.code)}
        onReturn={(note) => {
          setIsRepairVerifyOpen(false)
          setReturnReason(note)
          setIsReturnModalOpen(true)
        }}
        onClose={() => setIsRepairVerifyOpen(false)}
      />

      {isReturnModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          {/* Màn hình thấp thì cuộn trong popup; lịch chọn ngày nằm trong portal nên không bị cắt */}
          <div className="bg-white w-full max-w-md max-h-[calc(100dvh-2rem)] md:max-h-[calc(100vh-2rem)] overflow-y-auto custom-scrollbar rounded-2xl shadow-2xl border border-slate-200 p-5 flex flex-col gap-3.5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <span className="p-1 rounded-lg bg-amber-100 text-amber-700">
                  <RotateCcw className="w-4 h-4" />
                </span>
                Yêu cầu làm lại báo cáo
              </h4>
              <button
                type="button"
                onClick={() => setIsReturnModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Lệnh công tác sẽ được chuyển về trạng thái <strong>Đang thực hiện</strong> để Kỹ sư hiện trường bổ sung hồ sơ nghiệm thu hoặc làm lại theo yêu cầu.
            </p>

            {/* Lịch làm lại: giữ nguyên phiếu, không tạo phiếu mới */}
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-slate-700 flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5 font-bold text-amber-900">
                <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                Giữ nguyên phiếu{' '}
                <span className="font-mono">{currentPhase?.workOrderId || caseItem.code}</span>
                <span className="font-semibold text-amber-800">· không tạo phiếu mới</span>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                <dt className="text-slate-500">Kỹ sư làm lại:</dt>
                <dd className="font-semibold text-slate-800">{currentPhase?.assigneeName || '-'}</dd>
                <dt className="text-slate-500">Ngày thực hiện:</dt>
                <dd className="font-semibold text-slate-800">{ymdVn(currentPhase?.date)}</dd>
                <dt className="text-slate-500">Hạn hoàn thành:</dt>
                <dd className="font-semibold text-slate-800">
                  {ymdVn(returnCurrentDueYmd)}
                  {returnCurrentDueYmd && returnCurrentDueYmd < returnTodayYmd && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[10.5px] font-bold">
                      Đã quá hạn
                    </span>
                  )}
                </dd>
              </dl>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                Hạn hoàn thành mới
                <span className="font-medium text-slate-400">(Kỹ sư làm lại trước ngày này)</span>
              </span>
              <DatePicker
                value={parseDate(returnDueDate)}
                onChange={(date) => date && setReturnDueDate(getLocalTodayYmd(date))}
                minDate={parseDate(returnMinDueYmd)}
                clearable={false}
                fullWidth
                placeholder="Chọn hạn hoàn thành"
              />
              <p className="text-[11px] text-slate-500">
                {returnDueChanged
                  ? `Hạn hoàn thành sẽ đổi sang ${ymdVn(returnDueDate)}; Kỹ sư nhận thông báo đổi lịch.`
                  : 'Giữ nguyên hạn hoàn thành hiện tại.'}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700">
                Lý do / Chỉ đạo yêu cầu làm lại (*):
              </label>
              <textarea
                rows={3}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Ví dụ: Ảnh sau sửa chữa bị mờ, đề nghị chụp lại góc cận cảnh và đo lại độ rọi tại mặt đường..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                autoFocus
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsReturnModalOpen(false)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!returnReason.trim()) {
                    toast.warning('Vui lòng nhập lý do yêu cầu làm lại!')
                    return
                  }
                  onReturnCurrentPhase(
                    caseItem.code,
                    returnReason.trim(),
                    returnDueChanged ? returnDueDate : undefined
                  )
                  setIsReturnModalOpen(false)
                }}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Gửi yêu cầu làm lại</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup Duyệt Nghiệm Thu Báo Cáo Khảo Sát (POST /work-orders/{id}/verify) */}
      {isSurveyVerifyModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-5 flex flex-col gap-3.5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <span className="p-1 rounded-lg bg-emerald-100 text-emerald-700">
                  <Check className="w-4 h-4" />
                </span>
                Duyệt Báo Cáo Khảo Sát
              </h4>
              <button
                type="button"
                onClick={() => setIsSurveyVerifyModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Xác nhận duyệt nghiệm thu báo cáo khảo sát và cập nhật trạng thái <strong className="text-emerald-700">Đã nghiệm thu</strong>.
            </p>

            {/* Duyệt sẽ xác nhận hàng loạt mọi ảnh/video chưa quyết (confirmAllPendingPolePhotos) */}
            {(() => {
              const pendingPhotoCount = surveyPolePhotos.filter((p) => p.photo_id && !p.decision).length
              if (pendingPhotoCount === 0) return null
              return (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    Còn <strong>{pendingPhotoCount} ảnh/video</strong> chưa quyết. Duyệt sẽ xác nhận tất cả và tạo sự cố{' '}
                    <strong>Đã xác nhận</strong> cho các cột tắt/mờ. Cột nhận sai phải <strong>Từ chối</strong> trước khi duyệt.
                  </span>
                </div>
              )
            })()}

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700">
                Ghi chú nghiệm thu (tùy chọn):
              </label>
              <textarea
                rows={3}
                value={surveyVerifyNote}
                onChange={(e) => setSurveyVerifyNote(e.target.value)}
                placeholder="Nhập ý kiến đánh giá hoặc ghi chú nghiệm thu..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                autoFocus
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsSurveyVerifyModalOpen(false)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  onEndNormally(
                    caseItem.code,
                    surveyVerifyNote.trim()
                  )
                  setIsSurveyVerifyModalOpen(false)
                }}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
                title="Duyệt nghiệm thu báo cáo khảo sát và cập nhật lên hệ thống"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Xác nhận duyệt nghiệm thu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xem Báo Cáo Hiện Trường (ảnh bằng chứng và kết quả AI) */}
      <FieldReportDetailModal
        isOpen={isFieldReportModalOpen}
        caseItem={caseItem}
        phase={currentPhase || null}
        onClose={() => setIsFieldReportModalOpen(false)}
        onPreviewGis={onPreviewGis}
      />

      {/* Modal Chỉnh Sửa Lịch Công Tác */}
      {onEditSchedule && (
        <EditScheduleModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          caseItem={caseItem}
          currentPhase={currentPhase || null}
          assignees={assignees}
          onSubmit={onEditSchedule}
        />
      )}

      {/* Modal Hủy Lịch Công Tác */}
      {onCancelSchedule && (
        <CancelScheduleModal
          isOpen={isCancelModalOpen}
          onClose={() => setIsCancelModalOpen(false)}
          caseCode={caseItem.code}
          workOrderId={currentPhase?.workOrderId || caseItem.code}
          onSubmit={onCancelSchedule}
        />
      )}

      {/* Modal Duyệt Yêu Cầu Xin Hủy Lịch Của Kỹ Sư (Đổi kỹ sư, Dời ngày hoặc Hủy lịch) */}
      {onApproveCancellationReassign && onApproveCancellationCancel && (
        <ApproveCancellationModal
          isOpen={isApproveCancellationOpen}
          onClose={() => setIsApproveCancellationOpen(false)}
          caseCode={caseItem.code}
          workOrderId={currentPhase?.workOrderId || caseItem.code}
          currentAssigneeName={currentPhase?.assigneeName || ''}
          currentAssigneeId={currentPhase?.assigneeId || ''}
          currentScheduledDate={currentPhase?.date || currentPhase?.dueDate}
          currentDueDate={currentPhase?.dueDate || currentPhase?.date}
          cancellationReason={currentPhase?.cancellationRequest?.reason || ''}
          assignees={assignees}
          onApproveReassign={async (params) => {
            await onApproveCancellationReassign(params)
            setIsApproveCancellationOpen(false)
          }}
          onApproveCancel={async (reason) => {
            await onApproveCancellationCancel(reason)
            setIsApproveCancellationOpen(false)
          }}
        />
      )}

      {/* Modal Từ Chối Yêu Cầu Xin Hủy Lịch (Nhập lý do gửi lại kỹ sư) */}
      {onRejectCancellation && (
        <RejectCancellationModal
          isOpen={isRejectCancellationOpen}
          onClose={() => setIsRejectCancellationOpen(false)}
          caseCode={caseItem.code}
          workOrderId={currentPhase?.workOrderId || caseItem.code}
          currentAssigneeName={currentPhase?.assigneeName || ''}
          cancellationReason={currentPhase?.cancellationRequest?.reason || ''}
          onReject={async (reason) => {
            await onRejectCancellation(reason)
            setIsRejectCancellationOpen(false)
          }}
        />
      )}
      {/* Popup Cảnh Báo & Xử Lý Cột Trùng Phiếu Khác Khi Tạo Lịch Kiểm Tra */}
      <SurveyConflictModal
        isOpen={isConflictModalOpen}
        conflicts={surveyConflicts}
        freePoleIds={freeSurveyPolesForNext}
        isProcessing={isResolvingConflict}
        onClose={() => setIsConflictModalOpen(false)}
        onRequestCancelOtherOrder={(workOrderId, poleId) =>
          setConflictToCancel({ workOrderId, poleId })
        }
        onRejectPolePhoto={handleRejectConflictPhoto}
        onProceedWithFreePoles={() => {
          setIsConflictModalOpen(false)
          if (freeSurveyPolesForNext.length > 0) {
            onOpenCreateNextPhaseModal(
              caseItem.code,
              'inspection',
              currentPhase?.workOrderId,
              freeSurveyPolesForNext
            )
          }
        }}
      />

      {/* Modal Hủy Phiếu Công Tác Khác Đang Giữ Cột */}
      <CancelScheduleModal
        isOpen={Boolean(conflictToCancel)}
        onClose={() => setConflictToCancel(null)}
        caseCode={conflictToCancel ? code(conflictToCancel.poleId) : ''}
        workOrderId={conflictToCancel?.workOrderId || ''}
        onSubmit={handleConfirmCancelConflictOrder}
      />
    </div>
  )
}
