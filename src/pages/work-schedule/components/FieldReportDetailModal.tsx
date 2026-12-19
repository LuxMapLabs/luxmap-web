import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  X,
  Camera,
  Wrench,
  Maximize2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Map as MapIcon,
  Cpu,
  RotateCcw,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import {
  saveEditedGpsLocations,
  clearEditedGpsLocations,
  fetchFieldReportDataRequest,
  fetchWorkOrderDetailRequest,
  decidePolePhotoRequest,
  markPoleVideoViewed,
  type ScheduleCase,
  type SchedulePhase,
} from '../../../feature/work-schedule/workScheduleSlice'
import {
  fetchAssetsRequest,
  fetchSegmentDetailRequest,
} from '../../../feature/assets/assetSlice'
import { workScheduleAPI } from '../../../feature/work-schedule/workScheduleAPI'
import { WorkOrderPoleLocation, WorkOrderPoleLampReport } from '../../../types/workorders/orders'
import { summarizePoleReports } from '../../../utils/work-schedule/poleReports'
import { formatSegmentDisplay } from '../../../utils/work-schedule/workScheduleUtils'
import { FAULT_TYPE_LABELS_VN } from '../../../utils/citizen-report/citizenReviewFormat'
import { iotAnomalyLabel } from '../../../constants/iot'
import { parseLineStringWkt } from '../../../utils/gis-map/routeUtils'
import { movePoleNode } from '../../../utils/work-schedule/gpsReportRoute'
import { pickCurrentPoleEvidence } from '../../../utils/work-schedule/currentRoundEvidence'
import { groupPhotosBy, groupPhotosByPole, splitPhotosByRound } from '../../../utils/work-schedule/photoGroups'
import { IotInspectionConclusion } from '../../../components/IotInspectionConclusion'
import { GisPreviewPopup } from './GisPreviewPopup'
import { EvidenceImage } from './EvidenceImage'
import { ReportNoteText } from './ReportNoteText'
import { PolePhotoImage } from './PolePhotoImage'
import { MaintenanceTargetList } from './MaintenanceTargetList'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'
import { StatusBadge } from '../../../components/StatusBadge'
import { SurveyReportView } from './SurveyReportView'
import { RejectPolePhotoModal } from './RejectPolePhotoModal'
import type { SurveyPoleConflict } from '../../../utils/work-schedule/surveyPreview'
import { FixtureChangesPanel } from './FixtureChangesPanel'

interface FieldReportDetailModalProps {
  isOpen: boolean
  caseItem: ScheduleCase | null
  phase: SchedulePhase | null
  onClose: () => void
  onPreviewGis?: (payload: {
    code: string
    segment: string
    poles: WorkOrderPoleLocation[]
  }) => void
  /** Cột khảo sát đang nằm trong phiếu khác, popup chi tiết lịch đã dò sẵn */
  surveyConflicts: SurveyPoleConflict[]
}

interface ZoomImageTarget {
  evidenceId?: string | null
  polePhotoId?: string | null
  workOrderId?: string | null
  src?: string
  title?: string
}

export const FieldReportDetailModal: React.FC<FieldReportDetailModalProps> = ({
  isOpen,
  caseItem,
  phase,
  onClose,
  onPreviewGis,
  surveyConflicts,
}) => {
  const dispatch = useDispatch()
  const code = usePoleCode()
  // API phiếu/sự cố chỉ trả mã nội bộ của tủ, mạch: đổi sang mã external_ref để hiển thị
  const { cabinetCode, feederCode } = useAssetCodes()
  const [activeTab, setActiveTab] = useState<'photos' | 'ai' | 'gps'>('photos')
  const [zoomImage, setZoomImage] = useState<ZoomImageTarget | null>(null)
  const fieldReport = useSelector((state: RootState) => state.workSchedule.fieldReport)
  const backendEvidence = fieldReport.evidence
  const poles = fieldReport.poles
  const polePhotos = fieldReport.polePhotos
  const decidingPhotoId = fieldReport.decidingPhotoId
  const isLoadingFieldReport = fieldReport.isLoading
  const fieldReportError = fieldReport.error

  // Popup Xem GIS (chỉnh tạm tuyến và tọa độ cột trước khi Duyệt báo cáo)
  const [isGisPreviewOpen, setIsGisPreviewOpen] = useState(false)

  const managerId = useSelector((state: RootState) => state.auth?.user?.user_id)
  const [rejectingPhotoId, setRejectingPhotoId] = useState<string | null>(null)
  // Từ chối xong (ảnh đã có quyết định) thì hộp lý do tự đóng; lỗi thì còn mở để không mất nội dung đã nhập
  const rejectingPhoto = polePhotos.find((p) => p.photo_id === rejectingPhotoId && !p.decision)

  const decidePolePhoto = (photoId: string, decision: 'confirm' | 'reject', note: string) => {
    if (!targetWorkOrderId || decidingPhotoId) return
    dispatch(decidePolePhotoRequest({ workOrderId: targetWorkOrderId, photoId, payload: { decision, note } }))
  }

  const handleDecidePolePhoto = (photoId: string | null | undefined, decision: 'confirm' | 'reject') => {
    if (!photoId) return
    if (decision === 'reject') setRejectingPhotoId(photoId)
    else decidePolePhoto(photoId, 'confirm', 'Quản lý xác nhận báo cáo khảo sát cột đèn.')
  }

  // Chi tiết lệnh công tác từ Redux store
  const workOrderDetail = useSelector((state: RootState) => state.workSchedule.workOrderDetail)
  const allSegments = useSelector((state: RootState) => state.assets.segments)
  const allAssetPoles = useSelector((state: RootState) => state.assets.poles)
  const segmentDetail = useSelector((state: RootState) => state.assets.segmentDetail)
  const editedGpsByWorkOrder = useSelector((state: RootState) => state.workSchedule.editedGpsByWorkOrder)
  const editedRouteByWorkOrder = useSelector((state: RootState) => state.workSchedule.editedRouteByWorkOrder)
  const isLoadingAssets = useSelector((state: RootState) => state.assets.isLoadingAssets)

  // Xác định mã lệnh công tác (hỗ trợ fallback caseItem.code nếu phase.workOrderId trống)
  const targetWorkOrderId = phase?.workOrderId || caseItem?.code
  const isTargetDetail = Boolean(targetWorkOrderId && workOrderDetail?.work_order_id === targetWorkOrderId)
  const savedEditedGps = useMemo(
    () => (targetWorkOrderId ? editedGpsByWorkOrder?.[targetWorkOrderId] || {} : {}),
    [editedGpsByWorkOrder, targetWorkOrderId]
  )
  const savedRoute = targetWorkOrderId ? editedRouteByWorkOrder?.[targetWorkOrderId] : undefined
  const hasGpsDraft = Object.keys(savedEditedGps).length > 0 || Boolean(savedRoute)

  const effectivePoleGpsLocations: WorkOrderPoleLocation[] = useMemo(() => {
    if (isTargetDetail && workOrderDetail?.pole_locations) {
      return workOrderDetail.pole_locations
    }
    return phase?.report?.poleGpsLocations || []
  }, [isTargetDetail, workOrderDetail?.pole_locations, phase?.report?.poleGpsLocations])

  // Cột đã có GPS chỉ báo trạng thái đèn, giữ vị trí cũ (PG-24): không nằm trong pole_locations
  const effectivePoleLampReports: WorkOrderPoleLampReport[] = useMemo(() => {
    if (isTargetDetail && workOrderDetail?.pole_lamp_reports) {
      return workOrderDetail.pole_lamp_reports
    }
    return phase?.report?.poleLampReports || []
  }, [isTargetDetail, workOrderDetail?.pole_lamp_reports, phase?.report?.poleLampReports])

  // Phiếu GPS giữ ảnh của mọi lần nộp: mỗi cột lấy đúng ảnh đi kèm báo cáo hiện tại
  const currentPoleEvidence = useMemo(
    () => pickCurrentPoleEvidence(backendEvidence, [...effectivePoleGpsLocations, ...effectivePoleLampReports]),
    [backendEvidence, effectivePoleGpsLocations, effectivePoleLampReports]
  )

  // Xác định mã tuyến đường của phiếu cập nhật GPS
  const targetSegmentId = useMemo(() => {
    if (isTargetDetail && workOrderDetail?.segment_id) return workOrderDetail.segment_id
    if (phase?.segmentId) return phase.segmentId
    const rawSeg = (caseItem?.segment || '').trim()
    if (rawSeg && rawSeg !== '-' && rawSeg !== '—') {
      const matchedByCodeOrName = allSegments.find(
        (s) =>
          s.segment_id === rawSeg ||
          s.external_ref === rawSeg ||
          s.segment_name === rawSeg
      )
      if (matchedByCodeOrName?.segment_id) return matchedByCodeOrName.segment_id
      const matchCode = rawSeg.match(/SEG-[A-Za-z0-9_-]+/i)
      if (matchCode) return matchCode[0].toUpperCase()
    }
    const firstReportedPoleId = effectivePoleGpsLocations[0]?.pole_id
    if (firstReportedPoleId) {
      const foundPole =
        poles.find((p) => p.pole_id === firstReportedPoleId) ||
        allAssetPoles.find((p) => p.pole_id === firstReportedPoleId)
      if (foundPole?.segment_id) return foundPole.segment_id
    }
    return ''
  }, [
    isTargetDetail,
    workOrderDetail?.segment_id,
    phase?.segmentId,
    caseItem?.segment,
    allSegments,
    effectivePoleGpsLocations,
    poles,
    allAssetPoles,
  ])

  const matchedSegment = useMemo(
    () => (targetSegmentId ? allSegments.find((s) => s.segment_id === targetSegmentId) || null : null),
    [allSegments, targetSegmentId]
  )

  // Cho phép Quản lý kéo thả tinh chỉnh tọa độ khi phiếu chưa đóng / chưa duyệt
  const canEditGps = Boolean(
    phase &&
      phase.status !== 'ended' &&
      phase.rawStatus !== 'verified' &&
      phase.rawStatus !== 'cancelled' &&
      (!isTargetDetail ||
        (workOrderDetail?.wo_status !== 'verified' && workOrderDetail?.wo_status !== 'cancelled'))
  )

  // Vị trí đang lưu trên bản đồ của một cột (danh sách cột của phiếu, rồi danh mục tài sản)
  const storedLocationOf = useCallback(
    (poleId: string): [number, number] | undefined => {
      const loc =
        poles.find((p) => p.pole_id === poleId)?.location ||
        allAssetPoles.find((p) => p.pole_id === poleId)?.location
      return typeof loc?.lat === 'number' &&
        typeof loc?.lng === 'number' &&
        Number.isFinite(loc.lat) &&
        Number.isFinite(loc.lng)
        ? [loc.lng, loc.lat]
        : undefined
    },
    [poles, allAssetPoles]
  )

  // Hình tuyến đang lưu trên hệ thống (rỗng nếu tuyến chưa có hình)
  const storedLine = useMemo<[number, number][]>(() => {
    if (
      targetSegmentId &&
      segmentDetail?.segmentId === targetSegmentId &&
      typeof segmentDetail.geomWkt === 'string' &&
      segmentDetail.geomWkt.trim().length > 0
    ) {
      return parseLineStringWkt(segmentDetail.geomWkt)
    }
    return []
  }, [targetSegmentId, segmentDetail])

  const isGisDataLoading =
    Boolean(targetSegmentId && !(segmentDetail?.segmentId === targetSegmentId && segmentDetail.isSettled)) ||
    (isLoadingAssets && allAssetPoles.length === 0)

  const handleOpenGisPreview = useCallback(() => {
    if (allSegments.length === 0 || allAssetPoles.length === 0) {
      dispatch(fetchAssetsRequest())
    }
    // Luôn tải lại hình tuyến: tuyến có thể vừa đổi khi duyệt phiếu khác
    if (targetSegmentId) {
      dispatch(fetchSegmentDetailRequest(targetSegmentId))
    }
    setIsGisPreviewOpen(true)
    if (onPreviewGis && caseItem) {
      onPreviewGis({
        code: caseItem.code,
        segment: caseItem.segment,
        poles: effectivePoleGpsLocations,
      })
    }
  }, [
    allSegments.length,
    allAssetPoles.length,
    dispatch,
    targetSegmentId,
    onPreviewGis,
    caseItem,
    effectivePoleGpsLocations,
  ])

  // Tải ảnh bằng chứng nghiệm thu và danh sách cột từ Backend nếu có mã lệnh công tác.
  // Tải lại cả chi tiết phiếu: kỹ sư có thể vừa nộp lại báo cáo (sau yêu cầu làm lại) trong lúc sự vụ đang mở,
  // nếu không tọa độ / ghi chú / giờ nộp vẫn là của lần trước trong khi ảnh đã là ảnh mới.
  useEffect(() => {
    if (isOpen && targetWorkOrderId) {
      dispatch(fetchWorkOrderDetailRequest(targetWorkOrderId))
      dispatch(
        fetchFieldReportDataRequest({
          workOrderId: targetWorkOrderId,
          isSurvey: phase?.phaseType === 'survey',
          isMaintenance: phase?.phaseType === 'maintenance',
        })
      )
    }
  }, [isOpen, targetWorkOrderId, phase?.phaseType, dispatch])

  // Mỗi lần mở một giai đoạn mới thì quay về tab ảnh bằng chứng
  useEffect(() => {
    if (isOpen && phase) {
      if (phase.phaseType === 'pole_gps_update') {
        setActiveTab('gps')
      } else {
        setActiveTab('photos')
      }
    }
  }, [isOpen, phase?.phaseType])

  if (!isOpen || !caseItem || !phase) return null

  const report = phase.report

  // Trích xuất dữ liệu báo cáo thực tế từ workOrderDetail nếu khớp lệnh
  const effectiveReportNote =
    (isTargetDetail && workOrderDetail?.report_note) ||
    report?.summary ||
    '-'
  const effectiveSubmittedAt =
    (isTargetDetail && workOrderDetail?.completed_at)
      ? new Date(workOrderDetail.completed_at).toLocaleString('vi-VN')
      : report?.submittedAt
  const effectiveSuggestedMaterials =
    (isTargetDetail && workOrderDetail?.materials_note) ||
    report?.suggestedMaterialsNote
  const effectiveUsedMaterials =
    (isTargetDetail && workOrderDetail?.materials_used) ||
    report?.usedMaterialsNote

  // Phân loại báo cáo IoT (không tuyến, không cột) để hiển thị đúng Mạch & Node thay vì Cột đèn
  const normalizedSeg = (caseItem.segment || '').trim()
  const hasSegment = Boolean(
    normalizedSeg && normalizedSeg !== '-' && normalizedSeg !== '—'
  )
  const detailFaults = isTargetDetail && workOrderDetail?.faults ? workOrderDetail.faults : []
  const iotFaults = detailFaults.filter((f) => !f.pole_id && !f.segment_id)
  const iotCabinets = Array.from(
    new Set(
      iotFaults
        .map((f) => f.cabinet_id)
        .filter((v): v is string => Boolean(v))
    )
  )
  const isIotReport =
    phase.phaseType !== 'survey' &&
    phase.phaseType !== 'pole_gps_update' &&
    !hasSegment &&
    poles.length === 0 &&
    polePhotos.length === 0

  // Lọc các cột đèn có cảnh báo / bất thường
  const abnormalPoles = poles.filter(
    (p) =>
      (p.fixture_status && p.fixture_status !== 'normal' && p.fixture_status !== 'unknown') ||
      (p.open_fault_count && p.open_fault_count > 0)
  )

  // Danh sách hình ảnh bằng chứng thực địa từ Backend
  const displayPhotos = backendEvidence.map((ev, idx) => ({
    evidenceId: ev.evidence_id,
    poleId: ev.pole_id || undefined,
    assetKind: ev.asset_kind,
    assetId: ev.asset_id,
    uploadedAt: ev.uploaded_at,
    src:
      ev.original_url ||
      ev.thumbnail_url ||
      workScheduleAPI.getEvidenceImageUrl(ev.evidence_id || '', 'original'),
    title: `Ảnh ${idx + 1}${ev.pole_id ? ` (${code(ev.pole_id)})` : ''}: ${
      ev.kind === 'before'
        ? 'Trước sửa chữa'
        : ev.kind === 'after'
        ? 'Sau sửa chữa'
        : ev.kind === 'fixture_label'
        ? 'Tem nhãn bộ đèn mới'
        : 'Hiện trường'
    }`,
    desc: `Thời điểm ghi nhận: ${ev.captured_at ? new Date(ev.captured_at).toLocaleString('vi-VN') : ev.uploaded_at || 'Đã ghi nhận'}`,
    tag:
      ev.kind === 'before'
        ? 'Trước sửa'
        : ev.kind === 'after'
        ? 'Sau sửa'
        : ev.kind === 'fixture_label'
        ? 'Tem nhãn'
        : 'Hiện trường',
  }))

  // Phiếu sửa chữa / kiểm tra: nhóm ảnh theo cột (thứ tự khai báo bộ đèn, sự cố, rồi cột của phiếu),
  // ảnh không gắn cột (ảnh cũ, ảnh chụp chung cho cả phiếu) để nhóm "Chưa gắn cột" cuối cùng
  // Ảnh tải lên trước lần trả phiếu gần nhất (RFW-3) gom riêng vào nhóm "Lần nộp trước" ở cuối
  const fixtureChanges = (isTargetDetail && workOrderDetail?.fixture_changes) || []
  const photoRounds = splitPhotosByRound(displayPhotos, isTargetDetail ? workOrderDetail?.last_returned_at : null)
  const polePhotoGroups =
    phase.phaseType === 'repair' || phase.phaseType === 'inspection'
      ? [
          ...groupPhotosByPole(photoRounds.current, [
            ...fixtureChanges.map((c) => c.pole_id),
            ...detailFaults.map((f) => f.pole_id),
            ...poles.map((p) => p.pole_id),
          ]).map((g) => ({ ...g, label: g.poleId ? `Cột ${code(g.poleId)}` : 'Chưa gắn cột' })),
          ...(photoRounds.previous.length > 0
            ? [{ key: 'previous-round', poleId: null, photos: photoRounds.previous, label: 'Lần nộp trước (đã trả lại)' }]
            : []),
        ]
      : phase.phaseType === 'maintenance'
      ? // Phiếu bảo dưỡng: ảnh gắn tủ điện / IoT node (AM-B6b), theo thứ tự asset_targets; ảnh cũ không gắn tài sản để cuối
        groupPhotosBy(
          displayPhotos,
          (p) => p.assetId,
          (phase.assetTargets || []).map((t) => t.asset_id)
        ).map((g) => {
          const kind = g.photos[0]?.assetKind
          return {
            key: g.key,
            photos: g.photos,
            label: !g.id
              ? 'Chưa gắn tài sản'
              : kind === 'iot_node'
              ? `IoT node ${g.id}`
              : `Tủ điện ${cabinetCode(g.id) || g.id}`,
          }
        })
      : []

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
      <div
        className={`bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[94dvh] md:max-h-[94vh] overflow-hidden ${isGisPreviewOpen ? 'invisible' : ''}`}
      >
        {/* Header Modal */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="p-2.5 rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-500/20">
              <Camera className="w-5 h-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded-md text-xs font-mono font-black bg-blue-100 text-blue-800"
                  title={
                    targetWorkOrderId && targetWorkOrderId !== caseItem.code
                      ? `Sự vụ ${caseItem.code}`
                      : undefined
                  }
                >
                  {targetWorkOrderId || caseItem.code}
                </span>
                <span className="text-slate-300">•</span>
                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  Báo Cáo Hiện Trường Thực Địa: {phase.name}
                </h2>
              </div>
              <p className="text-xs text-slate-500 font-medium line-clamp-1 mt-0.5">
                {hasSegment
                  ? formatSegmentDisplay(caseItem.segment)
                  : iotCabinets.length > 0
                    ? `Tủ ${iotCabinets.map(cabinetCode).join(', ')}`
                    : caseItem.title || '-'}{' '}
                — Nộp bởi: <strong>{phase.assigneeName}</strong> lúc {effectiveSubmittedAt || '-'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/80 transition cursor-pointer"
            title="Đóng cửa sổ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs (báo cáo khảo sát và bảo dưỡng chỉ có một trang nên không có tab) */}
        {phase.phaseType !== 'survey' && phase.phaseType !== 'maintenance' && (
        <div className="px-6 border-b border-slate-200 bg-white flex items-center gap-2 shrink-0">
          {phase.phaseType === 'pole_gps_update' ? (
            <button
              type="button"
              onClick={() => setActiveTab('gps')}
              className={`py-3 px-4 text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
                activeTab === 'gps'
                  ? 'border-violet-600 text-violet-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <MapIcon className="w-4 h-4" />
              <span>
                Tọa Độ GPS &amp; Ảnh Từng Cột ({effectivePoleGpsLocations.length + effectivePoleLampReports.length})
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('photos')}
                className={`py-3 px-4 text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
                  activeTab === 'photos'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>
                  {phase.phaseType === 'repair'
                    ? `Ảnh Trước & Sau Sửa Chữa (${displayPhotos.length})`
                    : phase.phaseType === 'inspection'
                    ? `Ảnh Hiện Trường & Đo Đạc (${displayPhotos.length})`
                    : `Ảnh Chụp Bằng Chứng (${displayPhotos.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('ai')}
                className={`py-3 px-4 text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
                  activeTab === 'ai'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>
                  {phase.phaseType === 'inspection'
                    ? 'Chẩn Đoán Lỗi & Đề Xuất Vật Tư'
                    : 'Nghiệm Thu Kỹ Thuật & Vật Tư'}
                </span>
              </button>
            </>
          )}
        </div>
        )}

        {/* Modal Content Body */}
        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-6 custom-scrollbar bg-slate-50/50">
          {isLoadingFieldReport && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 font-semibold">
              Đang tải dữ liệu báo cáo hiện trường...
            </div>
          )}
          {!isLoadingFieldReport && fieldReportError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
              <span>{fieldReportError}</span>
              {targetWorkOrderId && (
                <button
                  type="button"
                  className="px-3 py-1 rounded-lg bg-white border border-rose-300 font-bold hover:bg-rose-100 shrink-0"
                  onClick={() =>
                    dispatch(
                      fetchFieldReportDataRequest({
                        workOrderId: targetWorkOrderId,
                        isSurvey: phase.phaseType === 'survey',
                        isMaintenance: phase.phaseType === 'maintenance',
                      })
                    )
                  }
                >
                  Tải lại
                </button>
              )}
            </div>
          )}
          {/* TAB GPS (DÀNH RIÊNG CHO CẬP NHẬT VỊ TRÍ CỘT) */}
          {activeTab === 'gps' && (
            <div className="flex flex-col gap-4 animate-in fade-in duration-150">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-violet-50/70 border border-violet-200">
                <div className="flex-1 min-w-[220px]">
                  <div className="text-xs font-extrabold text-violet-950 mb-1">
                    Ghi chú báo cáo từ kỹ sư:
                  </div>
                  <ReportNoteText note={effectiveReportNote} className="text-xs text-slate-700 font-medium leading-relaxed whitespace-pre-line" />
                  {hasGpsDraft && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100/90 border border-amber-300 text-[11px] font-bold text-amber-900">
                        <span>
                          ✏️ Bản tạm:{' '}
                          {[
                            savedRoute ? 'đã sửa hình tuyến' : '',
                            Object.keys(savedEditedGps).length > 0
                              ? `đã kéo chỉnh ${Object.keys(savedEditedGps).length} cột`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                        {canEditGps && targetWorkOrderId && (
                          <button
                            type="button"
                            onClick={() => {
                              dispatch(clearEditedGpsLocations(targetWorkOrderId))
                              toast.info('Đã bỏ bản tạm; khi Duyệt, các cột được nối vào tuyến theo GPS kỹ sư gửi.')
                            }}
                            className="ml-1 px-1.5 rounded bg-white/80 hover:bg-white text-amber-800 border border-amber-300 text-[10px] font-bold cursor-pointer"
                            title="Bỏ hình tuyến và tọa độ đã chỉnh tạm"
                          >
                            Bỏ bản tạm
                          </button>
                        )}
                      </span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleOpenGisPreview}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs transition cursor-pointer active:scale-95 shrink-0"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>Xem GIS</span>
                  {hasGpsDraft && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                      tạm
                    </span>
                  )}
                </button>
              </div>

              {(() => {
                const assignedGpsPoles =
                  (isTargetDetail && workOrderDetail?.pole_ids) ||
                  phase.poleIds ||
                  caseItem.poleIds ||
                  []
                const { reportedCount, missingPoleIds: missingGpsPoles, lampOffPoleIds } = summarizePoleReports(
                  assignedGpsPoles,
                  effectivePoleGpsLocations,
                  effectivePoleLampReports
                )
                if (missingGpsPoles.length === 0 && lampOffPoleIds.length === 0) return null
                return (
                  <div className="flex flex-col gap-2">
                    {lampOffPoleIds.length > 0 && (
                      <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                          {phase.status === 'ended' ? (
                            <>
                              <strong>
                                Đã ghi nhận {lampOffPoleIds.length} cột có sự cố (
                                <span className="font-mono">
                                  {lampOffPoleIds.map((id) => code(id)).join(', ')}
                                </span>
                                ):
                              </strong>{' '}
                              Nhãn mới hơn quan sát đã có thì được áp lên Bản đồ GIS và tạo sự cố{' '}
                              <strong>Mất sáng (Đã xác nhận)</strong>, trừ cột đã có sự cố Mất sáng đang mở.
                            </>
                          ) : (
                            <>
                              <strong>
                                Phát hiện {lampOffPoleIds.length} cột có sự cố (
                                <span className="font-mono">
                                  {lampOffPoleIds.map((id) => code(id)).join(', ')}
                                </span>
                                ):
                              </strong>{' '}
                              Khi Quản lý bấm <strong>Duyệt &amp; Import GIS</strong>, cột có thể chuyển sang trạng thái có sự cố trên Bản đồ GIS và sinh sự cố{' '}
                              <strong>Mất sáng (Đã xác nhận)</strong> chờ phân lịch sửa chữa. Bỏ qua cột đã có quan sát mới hơn
                              hoặc đã có sự cố Mất sáng đang mở.
                            </>
                          )}
                        </div>
                      </div>
                    )}
                    {missingGpsPoles.length > 0 && (
                      <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <strong>
                            Đã báo cáo {reportedCount}/{assignedGpsPoles.length} cột được giao:
                          </strong>{' '}
                          Còn <strong>{missingGpsPoles.length} cột</strong> chưa được kỹ sư báo cáo (
                          <strong className="font-mono">{missingGpsPoles.join(', ')}</strong>).
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()}

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 text-slate-600 border-b border-slate-200 text-[11px] uppercase">
                      <th className="py-2.5 px-3 font-extrabold">Mã cột</th>
                      <th className="py-2.5 px-3 font-extrabold">Ảnh chụp</th>
                      <th className="py-2.5 px-3 font-extrabold">Vĩ độ (Lat)</th>
                      <th className="py-2.5 px-3 font-extrabold">Kinh độ (Lng)</th>
                      <th className="py-2.5 px-3 font-extrabold">Sai số GPS</th>
                      <th className="py-2.5 px-3 font-extrabold">Trạng thái đèn</th>
                      <th className="py-2.5 px-3 font-extrabold">Thời gian ghi nhận</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {effectivePoleGpsLocations.length > 0 || effectivePoleLampReports.length > 0 ? (
                      <>
                      {effectivePoleGpsLocations.map((g, idx) => {
                        const lampStatePoleIds =
                          (isTargetDetail && workOrderDetail?.lamp_state_pole_ids) ||
                          phase.lampStatePoleIds ||
                          []
                        const isLampEligible = Boolean(
                          g.pole_id && lampStatePoleIds.includes(g.pole_id)
                        )
                        const matchedEvidence = g.pole_id
                          ? currentPoleEvidence.get(g.pole_id)
                          : undefined
                        const savedEdit = g.pole_id ? savedEditedGps[g.pole_id] : undefined
                        const isSavedModified = Boolean(
                          savedEdit &&
                            typeof savedEdit.lat === 'number' &&
                            typeof savedEdit.lng === 'number'
                        )
                        const verifiedAssetLoc =
                          !canEditGps && g.pole_id
                            ? poles.find((p) => p.pole_id === g.pole_id)?.location ||
                              allAssetPoles.find((p) => p.pole_id === g.pole_id)?.location
                            : undefined
                        const isVerifiedModified = Boolean(
                          !isSavedModified &&
                            verifiedAssetLoc &&
                            typeof verifiedAssetLoc.lat === 'number' &&
                            typeof verifiedAssetLoc.lng === 'number' &&
                            g.lat != null &&
                            g.lng != null &&
                            (Math.abs(verifiedAssetLoc.lat - g.lat) > 0.000001 ||
                              Math.abs(verifiedAssetLoc.lng - g.lng) > 0.000001)
                        )
                        const subLat = isSavedModified
                          ? savedEdit?.lat
                          : isVerifiedModified
                          ? verifiedAssetLoc?.lat
                          : undefined
                        const subLng = isSavedModified
                          ? savedEdit?.lng
                          : isVerifiedModified
                          ? verifiedAssetLoc?.lng
                          : undefined

                        return (
                          <tr
                            key={g.pole_id || idx}
                            className={
                              isSavedModified
                                ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                : 'hover:bg-violet-50/40'
                            }
                          >
                            <td className="py-2.5 px-3 font-mono font-black text-slate-900">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {effectivePoleGpsLocations.length >= 2 && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono text-[10px] font-extrabold">
                                    #{idx + 1}
                                  </span>
                                )}
                                <span>{code(g.pole_id)}</span>
                                {isSavedModified && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-sans text-[10px] font-bold">
                                    Đã chỉnh tạm
                                  </span>
                                )}
                                {isVerifiedModified && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 font-sans text-[10px] font-bold">
                                    Đã chỉnh trên GIS
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3">
                              {matchedEvidence?.evidence_id ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomImage({
                                      evidenceId: matchedEvidence.evidence_id,
                                      src:
                                        matchedEvidence.original_url ||
                                        matchedEvidence.thumbnail_url ||
                                        workScheduleAPI.getEvidenceImageUrl(
                                          matchedEvidence.evidence_id || '',
                                          'original'
                                        ),
                                      title: `Cột ${g.pole_id ? code(g.pole_id) : ''}`,
                                    })
                                  }
                                  title="Bấm để phóng to ảnh"
                                  className="relative w-14 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-950 group cursor-pointer block shadow-2xs"
                                >
                                  <EvidenceImage
                                    evidenceId={matchedEvidence.evidence_id}
                                    fallbackSrc={
                                      matchedEvidence.thumbnail_url ||
                                      matchedEvidence.original_url ||
                                      workScheduleAPI.getEvidenceImageUrl(
                                        matchedEvidence.evidence_id,
                                        'thumbnail'
                                      )
                                    }
                                    alt={`Ảnh cột ${g.pole_id ? code(g.pole_id) : ''}`}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                                    <Maximize2 className="w-3.5 h-3.5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                  </span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">
                                  Chưa có ảnh
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">
                              <div>{g.lat != null ? g.lat.toFixed(6) : '-'}</div>
                              {subLat != null && (
                                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10.5px] font-extrabold text-indigo-700">
                                  <span>
                                    {isSavedModified ? 'Đã chỉnh:' : 'GIS:'} {subLat.toFixed(6)}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">
                              <div>{g.lng != null ? g.lng.toFixed(6) : '-'}</div>
                              {subLng != null && (
                                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10.5px] font-extrabold text-indigo-700">
                                  <span>
                                    {isSavedModified ? 'Đã chỉnh:' : 'GIS:'} {subLng.toFixed(6)}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              {typeof g.accuracy_m === 'number' ? (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] font-bold border ${
                                    g.accuracy_m > 10
                                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  }`}
                                  title={
                                    g.accuracy_m > 10
                                      ? 'Sai số GPS hiện trường cao (> 10m), nên kiểm tra lại trong Xem GIS'
                                      : 'Độ chính xác GPS tốt (≤ 10m)'
                                  }
                                >
                                  ±{g.accuracy_m.toFixed(1)} m
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400 font-medium">Không rõ</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              {g.observed_lamp_state === 'on' ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Bình thường
                                </span>
                              ) : g.observed_lamp_state === 'off' ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                  Có sự cố
                                </span>
                              ) : isLampEligible ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold">
                                  Không ghi nhận
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[11px] text-slate-500">
                              <div className="flex items-center justify-between gap-2">
                                <span>
                                  {g.captured_at
                                    ? new Date(g.captured_at).toLocaleString('vi-VN')
                                    : '-'}
                                </span>
                                {isSavedModified && g.pole_id && canEditGps && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!targetWorkOrderId || !g.pole_id) return
                                      const next = { ...savedEditedGps }
                                      delete next[g.pole_id]
                                      dispatch(
                                        saveEditedGpsLocations({
                                          workOrderId: targetWorkOrderId,
                                          locations: next,
                                          // Tuyến tạm đi qua cột nên đưa điểm của cột về GPS kỹ sư gửi
                                          route:
                                            savedRoute && typeof g.lat === 'number' && typeof g.lng === 'number'
                                              ? movePoleNode(savedRoute, g.pole_id, [g.lng, g.lat])
                                              : undefined,
                                        })
                                      )
                                      toast.info(`Đã khôi phục tọa độ gốc của kỹ sư cho cột ${code(g.pole_id)}.`)
                                    }}
                                    className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                                    title="Khôi phục về tọa độ gốc của kỹ sư"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Gốc</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                      {/* PG-24: cột đã có GPS chỉ báo trạng thái đèn; khi duyệt không bị dời */}
                      {effectivePoleLampReports.map((r, idx) => {
                        const evidence = r.pole_id ? currentPoleEvidence.get(r.pole_id) : undefined
                        const stored = r.pole_id ? storedLocationOf(r.pole_id) : undefined
                        return (
                          <tr key={`lamp-${r.pole_id || idx}`} className="hover:bg-violet-50/40">
                            <td className="py-2.5 px-3 font-mono font-black text-slate-900">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{code(r.pole_id)}</span>
                                <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-sans text-[10px] font-bold">
                                  Chỉ trạng thái đèn
                                </span>
                              </div>
                            </td>
                            <td className="py-2 px-3">
                              {evidence?.evidence_id ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomImage({
                                      evidenceId: evidence.evidence_id,
                                      src:
                                        evidence.original_url ||
                                        evidence.thumbnail_url ||
                                        workScheduleAPI.getEvidenceImageUrl(evidence.evidence_id || '', 'original'),
                                      title: `Cột ${r.pole_id ? code(r.pole_id) : ''}`,
                                    })
                                  }
                                  title="Bấm để phóng to ảnh"
                                  className="relative w-14 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-950 cursor-pointer block shadow-2xs"
                                >
                                  <EvidenceImage
                                    evidenceId={evidence.evidence_id}
                                    fallbackSrc={
                                      evidence.thumbnail_url ||
                                      evidence.original_url ||
                                      workScheduleAPI.getEvidenceImageUrl(evidence.evidence_id, 'thumbnail')
                                    }
                                    alt={`Ảnh cột ${r.pole_id ? code(r.pole_id) : ''}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">Chưa có ảnh</span>
                              )}
                            </td>
                            <td colSpan={2} className="py-2.5 px-3">
                              <span
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold"
                                title="Kỹ sư không đo lại tọa độ; khi duyệt cột giữ nguyên vị trí trên Bản đồ GIS"
                              >
                                Giữ vị trí cũ
                              </span>
                              {stored && (
                                <div className="mt-1 font-mono text-[11px] text-slate-500">
                                  {`${stored[1].toFixed(6)}, ${stored[0].toFixed(6)}`}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[11px] text-slate-400">-</td>
                            <td className="py-2.5 px-3">
                              {r.observed_lamp_state === 'off' ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                  Có sự cố
                                </span>
                              ) : r.observed_lamp_state === 'on' ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Bình thường
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[11px] text-slate-500">
                              {r.captured_at ? new Date(r.captured_at).toLocaleString('vi-VN') : '-'}
                            </td>
                          </tr>
                        )
                      })}
                      </>
                    ) : (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          Chưa có dữ liệu tọa độ GPS chi tiết cho từng cột.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BÁO CÁO KHẢO SÁT: một trang, mỗi cột một thẻ ảnh hoặc video */}
          {phase.phaseType === 'survey' && targetWorkOrderId && fieldReport.workOrderId === targetWorkOrderId && (
            <SurveyReportView
              key={targetWorkOrderId}
              workOrderId={targetWorkOrderId}
              photos={polePhotos}
              poles={poles}
              reportNote={effectiveReportNote}
              conflicts={surveyConflicts}
              isUnavailable={isLoadingFieldReport || Boolean(fieldReportError)}
              decidingPhotoId={decidingPhotoId}
              managerId={managerId}
              onDecide={handleDecidePolePhoto}
              onVideoLoaded={(photoId) => dispatch(markPoleVideoViewed({ photoId, managerId }))}
              onZoom={(photo) =>
                setZoomImage({
                  polePhotoId: photo.photo_id,
                  workOrderId: targetWorkOrderId,
                  src: photo.original_url || photo.thumbnail_url || undefined,
                  title: `Cột ${code(photo.pole_id)}`,
                })
              }
            />
          )}

          {/* TAB 1: ẢNH CHỤP BẰNG CHỨNG HIỆN TRƯỜNG */}
          {phase.phaseType !== 'survey' && activeTab === 'photos' && (
            <div className="flex flex-col gap-4 animate-in fade-in duration-150">
              {/* Ảnh Before/After/Observation của phiếu Kiểm tra / Sửa chữa / Bảo dưỡng */}
              {displayPhotos.length > 0 ? (
                <div className="flex flex-col gap-5">
                {(polePhotoGroups.length > 0
                  ? polePhotoGroups
                  : [{ key: 'all', label: '', photos: displayPhotos }]
                ).map((group) => (
                <div key={group.key} className="flex flex-col gap-2">
                  {group.label && (
                    <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      {group.label}
                      <span className="text-[11px] font-semibold text-slate-500">({group.photos.length} ảnh)</span>
                    </h4>
                  )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {group.photos.map((photo, idx) => (
                    <div
                      key={idx}
                      onClick={() => setZoomImage({ evidenceId: photo.evidenceId, src: photo.src })}
                      className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs hover:shadow-lg transition-all duration-200 hover:-translate-y-1 cursor-pointer group flex flex-col"
                    >
                      <div className="relative aspect-4/3 overflow-hidden bg-slate-950">
                        <EvidenceImage
                          evidenceId={photo.evidenceId}
                          fallbackSrc={photo.src}
                          alt={photo.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900/80 backdrop-blur-md text-white border border-white/20">
                          {photo.tag}
                        </span>
                        <div className="absolute inset-0 bg-blue-600/0 group-hover:bg-blue-600/20 transition-colors flex items-center justify-center">
                          <span className="opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 text-slate-900 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 shadow-lg">
                            <Maximize2 className="w-3.5 h-3.5" /> Phóng to
                          </span>
                        </div>
                      </div>
                      <div className="p-3.5 flex flex-col gap-1 flex-1 justify-between">
                        <h4 className="text-xs font-extrabold text-slate-900 line-clamp-1">
                          {photo.title}
                        </h4>
                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                          {photo.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                </div>
                ))}
                </div>
              ) : (
                <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center flex flex-col items-center justify-center gap-2">
                  <Camera className="w-8 h-8 text-slate-400" />
                  <span className="text-xs font-bold text-slate-700">Chưa có ảnh bằng chứng được tải lên</span>
                  <span className="text-[11px] text-slate-500">
                    Kỹ sư hiện trường chưa đính kèm ảnh trước / sau tác nghiệp cho lệnh này.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: KẾT QUẢ & ĐÁNH GIÁ KỸ THUẬT */}
          {phase.phaseType !== 'survey' && activeTab === 'ai' && (
            <div className="flex flex-col gap-4 animate-in fade-in duration-150">
              {phase.phaseType === 'repair' && isTargetDetail && (
                <FixtureChangesPanel
                  items={fixtureChanges}
                  status={workOrderDetail?.wo_status}
                  poleCode={code}
                />
              )}
              {/* Thẻ danh sách cột đèn, sự cố hoặc Mạch & Node IoT kỹ sư hiện trường ghi nhận */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    {phase.phaseType === 'maintenance' ? (
                      <>
                        <Cpu className="w-4 h-4 text-cyan-600" />
                        Tủ Điện &amp; IoT Node Của Phiếu Bảo Dưỡng ({phase.assetTargets?.length || 0})
                      </>
                    ) : isIotReport ? (
                      <>
                        <Cpu className="w-4 h-4 text-indigo-600" />
                        Danh Sách Mạch (Feeder) &amp; Node IoT Ghi Nhận Từ Kỹ Sư Hiện Trường
                      </>
                    ) : phase.phaseType === 'inspection' ? (
                      <>
                        <FileText className="w-4 h-4 text-blue-600" />
                        Kết Quả Kiểm Tra Từng Sự Cố Từ Kỹ Sư Hiện Trường ({detailFaults.length || abnormalPoles.length})
                      </>
                    ) : (
                      <>
                        <Wrench className="w-4 h-4 text-emerald-600" />
                        Danh Sách Sự Cố &amp; Cột Đèn Thực Hiện Sửa Chữa ({detailFaults.length || abnormalPoles.length})
                      </>
                    )}
                  </h4>
                </div>

                {/* Phiếu bảo dưỡng: chỉ có danh sách tủ / node, không có cột đèn hay sự cố */}
                {phase.phaseType === 'maintenance' ? (
                  <MaintenanceTargetList
                    assets={fieldReport.workOrderId === targetWorkOrderId ? fieldReport.assets : []}
                    targets={phase.assetTargets}
                    isLoading={fieldReport.workOrderId !== targetWorkOrderId || isLoadingFieldReport}
                    failed={
                      fieldReport.workOrderId === targetWorkOrderId &&
                      (fieldReport.assetsFailed || Boolean(fieldReportError))
                    }
                  />
                ) : detailFaults.length > 0 ? (
                  /* Phiếu Kiểm tra / Sửa chữa có danh sách sự cố từ Backend (cả cột đèn lẫn Tủ/Node IoT) */
                  <div className="flex flex-col gap-2">
                    {detailFaults.map((f, idx) => {
                      const outcome = f.inspection_outcome
                      const isVerifiedPhase =
                        phase.status === 'ended' ||
                        phase.rawStatus === 'verified' ||
                        f.fault_status === 'resolved' ||
                        f.fault_status === 'verified'
                      const outcomeBadge =
                        phase.phaseType === 'repair'
                          ? fixtureChanges.some((c) => c.pole_id === f.pole_id && c.action === 'not_fixed')
                            ? {
                                label: 'Chưa sửa được (sự cố vẫn mở)',
                                cls: 'bg-rose-100 text-rose-800 border-rose-200',
                              }
                            : isVerifiedPhase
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
                      const typeLabel =
                        (f.fault_type && FAULT_TYPE_LABELS_VN[f.fault_type]) || f.fault_type || '-'

                      return (
                        <div
                          key={f.fault_id || idx}
                          className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200 flex flex-wrap items-start justify-between gap-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-slate-900">
                                {f.fault_id || '-'}
                              </span>
                              {f.pole_id && (
                                <span className="px-2 py-0.5 rounded-md text-[10.5px] font-mono font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                  Cột: {code(f.pole_id)}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-purple-50 text-purple-700 border border-purple-200/70">
                                {typeLabel}
                              </span>
                              {f.iot_anomaly_code && (
                                <span className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                  {iotAnomalyLabel(f.iot_anomaly_code)}
                                </span>
                              )}
                              {f.recovered_at && (
                                <span
                                  className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  title={`Tự phục hồi lúc ${new Date(f.recovered_at).toLocaleString('vi-VN')}`}
                                >
                                  Đã tự phục hồi
                                </span>
                              )}
                            </div>
                            {(f.cabinet_id || f.feeder_id || f.origin_node_id || f.segment_id) && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-indigo-800">
                                {f.segment_id && (
                                  <span>Tuyến: {formatSegmentDisplay(f.segment_id)}</span>
                                )}
                                {f.cabinet_id && <span>Tủ: {cabinetCode(f.cabinet_id)}</span>}
                                {f.feeder_id && <span>Mạch: {feederCode(f.feeder_id)}</span>}
                                {f.origin_node_id && <span>Node: {f.origin_node_id}</span>}
                              </div>
                            )}
                            {f.location?.lat != null && f.location?.lng != null && (
                              <div className="text-[10.5px] font-mono text-slate-500">
                                GPS: {f.location.lat.toFixed(6)}, {f.location.lng.toFixed(6)}
                              </div>
                            )}
                            <IotInspectionConclusion reports={workOrderDetail?.inspection_reports} faultId={f.fault_id} />
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${outcomeBadge.cls}`}
                          >
                            {outcomeBadge.label}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                ) : isIotReport ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    Chưa có dữ liệu thiết bị IoT (Mạch / Node) gắn với lệnh công tác này.
                  </div>
                ) : abnormalPoles.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {abnormalPoles.map((p, idx) => (
                      <div
                        key={p.pole_id || idx}
                        className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-3"
                      >
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="flex flex-col gap-1 text-xs text-amber-950 flex-1">
                          <div className="font-extrabold text-sm flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-blue-700 font-bold">{code(p.pole_id)}</span>
                            <StatusBadge type="fixture" status={p.fixture_status} size="sm" />
                            {p.open_fault_count && p.open_fault_count > 0 ? (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                {p.open_fault_count} sự cố mở
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-amber-800 leading-relaxed">
                            {p.note || 'Chưa có ghi chú cho cột này.'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : poles.length > 0 ? (
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Tuyến <strong>{formatSegmentDisplay(caseItem.segment)}</strong> ({poles.length} cột): Không có cột đèn nào bị đánh dấu bất thường hoặc đang có sự cố mở.
                    </span>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    Tuyến: <strong>{formatSegmentDisplay(caseItem.segment)}</strong>. Chưa có dữ liệu cột đèn cho lệnh này.
                  </div>
                )}
              </div>

              {/* Báo cáo kỹ thuật thực tế của Kỹ sư */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-2">
                <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  Nội dung báo cáo hiện trường từ Kỹ sư ({phase.assigneeName})
                </span>
                <ReportNoteText note={effectiveReportNote} className="text-xs text-slate-800 leading-relaxed font-medium bg-slate-50 p-3 rounded-xl border border-slate-200 whitespace-pre-line" />
              </div>

              {/* Thẻ tổng hợp theo đúng nghiệp vụ từng giai đoạn (Kiểm tra vs Sửa chữa) */}
              {phase.phaseType === 'inspection' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Thẻ 1: Tổng hợp Kết quả Kiểm tra Sự cố */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                      Tổng hợp Kết luận Kiểm tra từ Kỹ sư
                    </span>
                    {(() => {
                      const presentCount = detailFaults.filter(
                        (f) => f.inspection_outcome === 'fault_present'
                      ).length
                      const absentCount = detailFaults.filter(
                        (f) => f.inspection_outcome === 'fault_absent'
                      ).length
                      const incCount = detailFaults.filter(
                        (f) => f.inspection_outcome === 'inconclusive'
                      ).length
                      return (
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-col">
                            <span className="text-[10.5px] text-rose-700 font-semibold">Có sự cố</span>
                            <span className="text-base font-mono font-black text-rose-900">{presentCount}</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col">
                            <span className="text-[10.5px] text-emerald-700 font-semibold">Bình thường</span>
                            <span className="text-base font-mono font-black text-emerald-900">{absentCount}</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col">
                            <span className="text-[10.5px] text-amber-700 font-semibold">Chưa rõ</span>
                            <span className="text-base font-mono font-black text-amber-900">{incCount}</span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>

                  {/* Thẻ 2: Vật tư / Thiết bị Quản lý chỉ định mang theo */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5 text-amber-600" />
                      Vật tư / Thiết bị Quản lý chỉ định mang theo
                    </span>
                    <div className="text-xs font-bold text-slate-800 leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      {effectiveSuggestedMaterials || 'Quản lý không ghi chú vật tư chỉ định'}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Thẻ 1: Vật tư / Thiết bị Quản lý chỉ định mang theo (materials_note) */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5 text-amber-600" />
                      Vật tư / Thiết bị Quản lý chỉ định mang theo
                    </span>
                    <div className="text-xs font-bold text-slate-800 leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      {effectiveSuggestedMaterials || 'Quản lý không ghi chú vật tư chỉ định'}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Danh mục vật tư được Quản lý ghi chú khi phân công phiếu sửa chữa.
                    </p>
                  </div>

                  {/* Thẻ 2: Vật tư Kỹ sư thực tế đã thay tại hiện trường (materials_used) */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5 text-emerald-600" />
                      {phase.phaseType === 'maintenance'
                        ? 'Vật tư Kỹ sư đã sử dụng khi bảo dưỡng'
                        : 'Vật tư phụ đã thay (ngoài bộ đèn)'}
                    </span>
                    <div className="text-xs font-bold text-emerald-950 leading-relaxed bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200">
                      {effectiveUsedMaterials ||
                        (phase.phaseType === 'maintenance'
                          ? 'Kỹ sư không ghi nhận vật tư sử dụng'
                          : 'Kỹ sư không ghi nhận vật tư thay thế')}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Báo cáo vật tư thực tế do Kỹ sư hiện trường nhập khi hoàn tất{' '}
                      {phase.phaseType === 'maintenance' ? 'bảo dưỡng' : 'sửa chữa'}.
                      {phase.phaseType === 'repair' && isTargetDetail && ' Bộ đèn thay mới xem ở mục "Khai báo bộ đèn theo cột" phía trên.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Bằng chứng gốc:</strong> Được tải lên trực tiếp từ thiết bị của Kỹ sư hiện trường (
              <strong>{phase.assigneeName}</strong>). Quản lý chỉ có quyền xem &amp; thẩm định, không được phép chỉnh sửa bằng chứng gốc.
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition cursor-pointer shadow-2xs"
          >
            Đóng Báo Cáo
          </button>
        </div>
      </div>

      {/* Popup Xem GIS: kéo cột / điểm uốn để chỉnh tạm tuyến trước khi Duyệt */}
      {isGisPreviewOpen && targetWorkOrderId && (
        <GisPreviewPopup
          workOrderId={targetWorkOrderId}
          title={matchedSegment?.segment_name || formatSegmentDisplay(caseItem.segment)}
          segmentLabel={matchedSegment?.external_ref || targetSegmentId || formatSegmentDisplay(caseItem.segment)}
          segmentId={targetSegmentId}
          communeId={matchedSegment?.commune_id || workOrderDetail?.commune_id}
          canEdit={canEditGps}
          isLoading={isGisDataLoading}
          reportedLocations={effectivePoleGpsLocations}
          assetPoles={allAssetPoles}
          storedLine={storedLine}
          storedLocationOf={storedLocationOf}
          savedEdits={savedEditedGps}
          savedRoute={savedRoute}
          onClose={() => setIsGisPreviewOpen(false)}
        />
      )}

      {rejectingPhoto?.photo_id && (
        <RejectPolePhotoModal
          key={rejectingPhoto.photo_id}
          poleCode={code(rejectingPhoto.pole_id)}
          isSubmitting={decidingPhotoId !== null}
          onClose={() => setRejectingPhotoId(null)}
          onReject={(reason) => decidePolePhoto(rejectingPhoto.photo_id!, 'reject', reason)}
        />
      )}

      {/* Modal Xem Phóng To Hình Ảnh (Lightbox Preview) */}
      {zoomImage && (
        <div
          onClick={() => setZoomImage(null)}
          className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md cursor-zoom-out animate-in fade-in duration-150"
        >
          <div className="relative max-w-5xl max-h-[90dvh] md:max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            {zoomImage.polePhotoId && zoomImage.workOrderId ? (
              <PolePhotoImage
                workOrderId={zoomImage.workOrderId}
                photoId={zoomImage.polePhotoId}
                fallbackSrc={zoomImage.src}
                preferOriginal={true}
                alt={zoomImage.title || 'Zoomed Pole'}
                className="max-w-full max-h-[85dvh] md:max-h-[85vh] rounded-2xl shadow-2xl object-contain border border-white/20"
              />
            ) : (
              <EvidenceImage
                evidenceId={zoomImage.evidenceId}
                fallbackSrc={zoomImage.src}
                preferOriginal={true}
                alt={zoomImage.title || 'Zoomed Evidence'}
                className="max-w-full max-h-[85dvh] md:max-h-[85vh] rounded-2xl shadow-2xl object-contain border border-white/20"
              />
            )}
            <button
              type="button"
              onClick={() => setZoomImage(null)}
              className="absolute -top-4 -right-4 w-10 h-10 rounded-full bg-white text-slate-900 flex items-center justify-center shadow-2xl hover:bg-slate-200 transition cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
