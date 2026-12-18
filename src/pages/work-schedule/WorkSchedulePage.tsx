import React, { useCallback, useState, useEffect, useRef } from 'react'
import { shallowEqual, useDispatch, useSelector } from 'react-redux'
import { useLocation, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { RootState } from '../../redux/rootReducer'
import { useWaitUntilIdle } from '../../hooks/work-schedule/useWaitUntilIdle'
import type { TaskKind } from '../../types/common/enums'
import type { FaultItem } from '../../types/faults/faults'
import type { CreateWorkOrderRequest, MaintenanceTarget } from '../../types/workorders/orders'
import {
  setCurrentMonth,
  setFilterPhase,
  openCaseDetail,
  showUnscheduledWorkOrder,
  closeCaseDetail,
  setViewingPhaseIndex,
  fetchWorkOrdersRequest,
  fetchAssigneesRequest,
  createWorkOrderRequest,
  patchWorkOrderRequest,
  followUpWorkOrderRequest,
  verifyWorkOrderRequest,
  cancelWorkOrderRequest,
  returnWorkOrderRequest,
  fetchWorkOrderDetailRequest,
  clearWorkOrderDetail,
  rejectCancellationRequest,
  checkWorkOrderFreshnessRequest,
  fetchRecurringSchedulesRequest,
  fetchUnassignedFaultsCountRequest,
  approveCancellationReassignRequest,
  setInspectionRequiredFaultIds,
} from '../../feature/work-schedule/workScheduleSlice'
import { Modal } from '../../components/Modal'

/** Chu kỳ tự làm mới trang Lịch làm việc khi tab đang mở */
const WORK_SCHEDULE_AUTO_REFRESH_MS = 30_000
import { ScheduleFilterBar } from './components/ScheduleFilterBar'
import { CalendarGrid } from './components/CalendarGrid'
import { CaseDetailModal } from './components/CaseDetailModal'
import { CreateNextPhaseModal } from './components/CreateNextPhaseModal'
import { CreateManualModal } from './components/CreateManualModal'
import { AutoDispatchModal } from './components/AutoDispatchModal'
import { RecurringSurveyModal } from './components/RecurringSurveyModal'
import { NOTIFICATION_TARGET_PARAMS } from '../../utils/notifications/notificationRoute'
import { extractSegmentId } from '../../utils/work-schedule/poleUtils'
import { summarizeLabels } from '../../utils/work-schedule/dispatchNote'
import { usePoleCode } from '../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../hooks/assets/useAssetCodes'
import {
  formatSegmentDisplay,
  segmentLabelFromIds,
} from '../../utils/work-schedule/workScheduleUtils'

export const WorkSchedulePage: React.FC = () => {
  const dispatch = useDispatch()
  // Hiệu ứng mở popup từ trang khác chạy một lần: dùng bản mới nhất của hàm đổi mã cột, không đưa vào dependency
  const poleCode = usePoleCode()
  const poleCodeRef = useRef(poleCode)
  poleCodeRef.current = poleCode
  const assetCodes = useAssetCodes()
  const assetCodesRef = useRef(assetCodes)
  assetCodesRef.current = assetCodes
  const {
    cases,
    currentMonth,
    currentYear,
    filterPhase,
    assignees,
    selectedCaseCode,
    viewingPhaseIndex,
    workOrderDetail,
    detailError,
    segmentNames,
    isLoadingWorkOrders,
    isSubmitting,
    actionError,
  } = useSelector(
    // Chỉ lấy đúng các trường trang dùng: dữ liệu riêng của các popup (báo cáo, xem trước, phân lịch...)
    // cũng nằm trong slice này, lấy cả slice thì mỗi lần popup tải dữ liệu cả trang Lịch sẽ render lại.
    (state: RootState) => ({
      cases: state.workSchedule.cases,
      currentMonth: state.workSchedule.currentMonth,
      currentYear: state.workSchedule.currentYear,
      filterPhase: state.workSchedule.filterPhase,
      assignees: state.workSchedule.assignees,
      selectedCaseCode: state.workSchedule.selectedCaseCode,
      viewingPhaseIndex: state.workSchedule.viewingPhaseIndex,
      workOrderDetail: state.workSchedule.workOrderDetail,
      detailError: state.workSchedule.detailError,
      segmentNames: state.workSchedule.segmentNames,
      isLoadingWorkOrders: state.workSchedule.isLoadingWorkOrders,
      isSubmitting: state.workSchedule.isSubmitting,
      actionError: state.workSchedule.actionError,
    }),
    shallowEqual
  )
  const storePoles = useSelector((state: RootState) => state.assets.poles)
  const currentUser = useSelector((state: RootState) => state.auth.user)
  const activeCommuneId =
    currentUser?.communes?.[0]?.commune_id ||
    (currentUser?.commune_ids?.[0] !== '*' ? currentUser?.commune_ids?.[0] : '') ||
    ''

  const loadMonthOrders = useCallback(() => {
    const startOfMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`
    const lastDay = new Date(currentYear, currentMonth + 1, 0).getDate()
    const endOfMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(
      lastDay
    ).padStart(2, '0')}`

    dispatch(
      fetchWorkOrdersRequest({
        scheduled_from: startOfMonth,
        scheduled_to: endOfMonth,
      })
    )
  }, [dispatch, currentMonth, currentYear])

  useEffect(() => {
    loadMonthOrders()
    if (activeCommuneId) dispatch(fetchAssigneesRequest(activeCommuneId))
  }, [dispatch, loadMonthOrders, activeCommuneId])

  const location = useLocation()

  const getTodayStr = () => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  // Modals state
  const [isCreateManualOpen, setIsCreateManualOpen] = useState(false)
  const pendingCreateCloseRef = useRef(false)

  useEffect(() => {
    if (pendingCreateCloseRef.current && !isSubmitting) {
      pendingCreateCloseRef.current = false
      // Lỗi thì giữ form cùng dữ liệu điền sẵn; xoá prefill lúc form còn mở sẽ đưa form về mặc định
      if (!actionError) {
        setIsCreateManualOpen(false)
        setPrefillContext(null)
      }
    }
  }, [isSubmitting, actionError])
  const [isAutoDispatchOpen, setIsAutoDispatchOpen] = useState(false)
  const [isRecurringSurveyOpen, setIsRecurringSurveyOpen] = useState(false)
  const unassignedFaultsCount = useSelector((state: RootState) => state.workSchedule.unassignedFaultsCount)
  const [manualDefaultDate, setManualDefaultDate] = useState(getTodayStr)
  const [isDateLockedFromCell, setIsDateLockedFromCell] = useState(false)
  const recurringSchedules = useSelector((state: RootState) => state.workSchedule.recurringSchedules)
  // WSR-2: tạo phiếu sửa bị 409 INSPECTION_REQUIRED → gợi ý tạo phiếu kiểm tra cho đúng các sự cố đó
  const inspectionRequiredFaultIds = useSelector(
    (state: RootState) => state.workSchedule.inspectionRequiredFaultIds
  )
  const dashboardFaults = useSelector((state: RootState) => state.dashboard.faultsList)
  const lastCreateSegmentIdRef = useRef<string | undefined>(undefined)
  const isReassigning = useSelector((state: RootState) => state.workSchedule.isReassigning)
  const waitUntilReassigned = useWaitUntilIdle(isReassigning)

  // Tải danh sách cấu hình lịch khảo sát định kỳ tuần (saga)
  const loadRecurringSchedules = () => {
    dispatch(fetchRecurringSchedulesRequest(activeCommuneId || undefined))
  }

  useEffect(() => {
    loadRecurringSchedules()
  }, [activeCommuneId])

  // Tải số lượng sự cố chưa phân lịch để hiển thị huy hiệu trên nút Phân lịch tự động (saga)
  const loadUnassignedFaults = () => {
    dispatch(fetchUnassignedFaultsCountRequest(activeCommuneId || undefined))
  }

  useEffect(() => {
    loadUnassignedFaults()
  }, [activeCommuneId])

  const refreshScheduleData = () => {
    const startOfMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`
    const lastDay = new Date(currentYear, currentMonth + 1, 0).getDate()
    const endOfMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(
      lastDay
    ).padStart(2, '0')}`

    dispatch(
      fetchWorkOrdersRequest({
        scheduled_from: startOfMonth,
        scheduled_to: endOfMonth,
        commune_id: activeCommuneId ? [activeCommuneId] : undefined,
      })
    )
    loadUnassignedFaults()
    loadRecurringSchedules()
  }

  // Context điền sẵn dữ liệu khi chuyển từ Dashboard sang tạo lịch
  const [prefillContext, setPrefillContext] = useState<{
    initialPhase?: TaskKind
    initialSegmentId?: string
    initialPoleIds?: string[]
    initialFaultIds?: string[]
    initialTitle?: string
    initialNotes?: string
    initialIotTarget?: {
      cabinetId?: string | null
      nodeId?: string | null
      feederId?: string | null
      faultId?: string | null
      anomalyCode?: string | null
    }
    initialMaintenanceTargets?: MaintenanceTarget[]
  } | null>(null)

  // Nhận diện điều hướng từ Bảng Giám Sát Sự Cố Dashboard (Hàng Chưa Phân Lịch hoặc Cột Chưa Có GPS)
  useEffect(() => {
    const rawState = location.state as
      | {
          openCreateModal?: boolean
          initialTaskKind?: TaskKind
          prefillTitle?: string
          prefillMaintenanceTargets?: MaintenanceTarget[]
          prefillFault?: FaultItem
          prefillSegmentId?: string
          prefillPoleId?: string
          prefillPoleIds?: string[]
          prefillFaultId?: string
          prefillFaultIds?: string[]
          prefillNote?: string
        }
      | null
      | undefined

    if (rawState?.openCreateModal) {
      if (rawState.initialTaskKind === 'maintenance') {
        setPrefillContext({
          initialPhase: 'maintenance',
          initialTitle: rawState.prefillTitle,
          initialMaintenanceTargets: rawState.prefillMaintenanceTargets,
        })
      } else if (rawState.initialTaskKind === 'pole_gps_update') {
        const segmentId = rawState.prefillSegmentId
        const poleIds =
          Array.isArray(rawState.prefillPoleIds) && rawState.prefillPoleIds.length > 0
            ? rawState.prefillPoleIds
            : rawState.prefillPoleId
            ? [rawState.prefillPoleId]
            : []

        setPrefillContext({
          initialPhase: 'pole_gps_update',
          initialSegmentId: segmentId,
          initialPoleIds: poleIds,
          initialFaultIds: [],
        })
      } else {
        const fault = rawState.prefillFault
        const poleId = rawState.prefillPoleId || fault?.pole_id
        const faultId = rawState.prefillFaultId || fault?.fault_id
        const faultIds: string[] =
          Array.isArray(rawState.prefillFaultIds) && rawState.prefillFaultIds.length > 0
            ? rawState.prefillFaultIds
            : faultId
            ? [faultId]
            : []
        const segmentId = rawState.prefillSegmentId || fault?.segment_id || undefined
        const note = rawState.prefillNote || fault?.note || fault?.review_note || ''
        const isIotFault =
          !poleId && !segmentId && Boolean(fault?.origin_node_id || fault?.cabinet_id || fault?.feeder_id)

        const iotParts = [
          fault?.cabinet_id && `Tủ ${assetCodesRef.current.cabinetCode(fault.cabinet_id)}`,
          fault?.origin_node_id && `Node ${fault.origin_node_id}`,
          fault?.feeder_id && `Mạch ${assetCodesRef.current.feederCode(fault.feeder_id)}`,
        ]
          .filter(Boolean)
          .join(' · ')

        // Ưu tiên loại phiếu nơi gọi đã chọn; không có thì suy từ sự cố (QR chưa kiểm tra thì kiểm tra trước).
        // Sự cố "Đang xử lý" không còn phiếu nào giữ là cột kỹ sư khai "Chưa sửa được" ở phiếu sửa chữa trước (RFC-2)
        const leftOverRepair = fault?.fault_status === 'in_progress' && !fault.work_order_id
        const targetPhase: TaskKind =
          rawState.initialTaskKind === 'repair' || rawState.initialTaskKind === 'inspection'
            ? rawState.initialTaskKind
            : (fault?.fault_status === 'confirmed' && !fault.needs_inspection) || leftOverRepair
            ? 'repair'
            : 'inspection'
        const actionLabel = targetPhase === 'repair' ? 'Sửa chữa' : 'Kiểm tra'

        const suggestedTitle = poleId
          ? `${actionLabel} sự cố mất sáng - Cột ${poleCodeRef.current(poleId)}`
          : isIotFault
          ? `${actionLabel} sự cố IoT - ${iotParts || fault?.origin_node_id}`
          : `${actionLabel} sự cố hiện trường ${segmentId ? `(${segmentId})` : ''}`

        // Sự cố IoT: tên lỗi tóm tắt thay cho fault.note (nhật ký phục hồi / tái phát của backend)
        const iotNote = rawState.prefillNote || (fault ? summarizeLabels([fault]) : '')
        const prefillNotes = isIotFault
          ? `[Sự cố IoT${iotParts ? ` - ${iotParts}` : ''}]: ${iotNote || `${actionLabel} thiết bị và tủ điện theo tọa độ GPS đính kèm.`}`
          : note
          ? `[Khảo sát hiện trường ghi nhận]: ${note}`
          : undefined

        setPrefillContext({
          initialPhase: targetPhase,
          initialSegmentId: segmentId,
          initialPoleIds: poleId ? [poleId] : [],
          initialFaultIds: faultIds,
          initialTitle: suggestedTitle,
          initialNotes: prefillNotes,
          initialIotTarget: isIotFault
            ? {
                cabinetId: fault?.cabinet_id,
                nodeId: fault?.origin_node_id,
                feederId: fault?.feeder_id,
                faultId,
                anomalyCode: fault?.iot_anomaly_code,
              }
            : undefined,
        })
      }

      setManualDefaultDate(getTodayStr())
      setIsDateLockedFromCell(false)
      setIsCreateManualOpen(true)

      // Dọn sạch state để tránh việc người dùng F5 lại tự động mở lại modal
      window.history.replaceState({}, document.title)
    }
  }, [location.state])

  const [isNextPhaseModalOpen, setIsNextPhaseModalOpen] = useState(false)
  const [targetNextPhaseType, setTargetNextPhaseType] = useState<'inspection' | 'repair'>('inspection')
  const [nextPhaseContext, setNextPhaseContext] = useState<{
    caseCode: string
    parentWorkOrderId: string
    segment?: string
    targetNextPhaseType: 'inspection' | 'repair'
    poleIds: string[]
  } | null>(null)

  const selectedCase = (cases || []).find((c) => c?.code === selectedCaseCode) || null

  // Tự làm mới khi phiếu bị đổi ở nơi khác (kỹ sư trên mobile, phiên Quản lý khác) — backend không có kênh realtime.
  // - Không mở sự vụ: tải lại lịch của tháng đang xem.
  // - Đang mở sự vụ: chỉ hỏi phiếu có đổi không; popup hiện nút "Tải lại" thay vì tự ghi đè (form sửa lịch sẽ bị đặt lại).
  // - Tạm dừng khi tab ẩn, đang gửi thao tác, hoặc đang mở form tạo / phân lịch.
  const autoRefreshRef = useRef<() => void>(() => {})
  autoRefreshRef.current = () => {
    if (document.visibilityState !== 'visible' || isSubmitting) return
    if (isCreateManualOpen || isAutoDispatchOpen || isRecurringSurveyOpen || isNextPhaseModalOpen) return
    if (selectedCase) {
      const phase =
        selectedCase.phases[viewingPhaseIndex] ||
        selectedCase.phases[selectedCase.currentPhaseIndex]
      if (phase?.workOrderId) dispatch(checkWorkOrderFreshnessRequest(phase.workOrderId))
      return
    }
    const lastDay = new Date(currentYear, currentMonth + 1, 0).getDate()
    const month = String(currentMonth + 1).padStart(2, '0')
    dispatch(
      fetchWorkOrdersRequest({
        scheduled_from: `${currentYear}-${month}-01`,
        scheduled_to: `${currentYear}-${month}-${String(lastDay).padStart(2, '0')}`,
        commune_id: activeCommuneId ? [activeCommuneId] : undefined,
      })
    )
  }

  useEffect(() => {
    const tick = () => autoRefreshRef.current()
    const timer = window.setInterval(tick, WORK_SCHEDULE_AUTO_REFRESH_MS)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  // Tự động tải chi tiết lệnh công tác (bao gồm danh sách cột và sự cố) khi mở chi tiết sự vụ
  useEffect(() => {
    if (selectedCase) {
      const currentPhase =
        selectedCase.phases[viewingPhaseIndex] ||
        selectedCase.phases[selectedCase.currentPhaseIndex]
      if (currentPhase?.workOrderId) {
        dispatch(fetchWorkOrderDetailRequest(currentPhase.workOrderId))
      }
    } else {
      dispatch(clearWorkOrderDetail())
    }
  }, [selectedCaseCode, viewingPhaseIndex, selectedCase?.phases?.length, dispatch])

  // Đến từ thông báo (?work_order=<id>): nhảy tới đúng tháng, mở đúng sự vụ và làm nổi bật thẻ trên lịch
  const [searchParams, setSearchParams] = useSearchParams()
  const targetWoId = searchParams.get(NOTIFICATION_TARGET_PARAMS.workOrder)
  const [highlightedWoId, setHighlightedWoId] = useState<string | null>(null)
  const sawLoadingRef = useRef(false)

  const clearTargetParam = () => {
    const next = new URLSearchParams(searchParams)
    next.delete(NOTIFICATION_TARGET_PARAMS.workOrder)
    setSearchParams(next, { replace: true })
  }

  // Không lấy được chi tiết thì báo lỗi rồi bỏ tham số, không để trang đứng im. Đặt trước B1: lượt đầu còn lỗi cũ
  // của lần mở trước trong store, ref chưa có mã nên không báo nhầm
  const requestedWoIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!targetWoId || !detailError || requestedWoIdRef.current !== targetWoId) return
    toast.error(`Không mở được phiếu: ${detailError}`)
    clearTargetParam()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetWoId, detailError])

  // B1: lấy chi tiết để biết lịch của lệnh nằm ở tháng nào
  useEffect(() => {
    requestedWoIdRef.current = targetWoId
    if (!targetWoId) return
    sawLoadingRef.current = false
    dispatch(setFilterPhase('all'))
    dispatch(fetchWorkOrderDetailRequest(targetWoId))
  }, [targetWoId, dispatch])

  useEffect(() => {
    if (isLoadingWorkOrders) sawLoadingRef.current = true
  }, [isLoadingWorkOrders])

  // B2: chuyển sang tháng của lệnh (nếu đang ở tháng khác)
  useEffect(() => {
    if (!targetWoId || workOrderDetail?.work_order_id !== targetWoId) return
    const m = /^(\d{4})-(\d{2})/.exec(workOrderDetail.scheduled_date || '')
    if (!m) return
    const year = Number(m[1])
    const month = Number(m[2]) - 1
    if (year !== currentYear || month !== currentMonth) {
      dispatch(setCurrentMonth({ month, year }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetWoId, workOrderDetail?.work_order_id])

  // B3: khi danh sách của tháng đã có, mở đúng sự vụ + giai đoạn và làm nổi bật
  useEffect(() => {
    if (!targetWoId || workOrderDetail?.work_order_id !== targetWoId) return
    for (const c of cases || []) {
      const phaseIndex = (c.phases || []).findIndex((p) => p.workOrderId === targetWoId)
      if (phaseIndex >= 0) {
        dispatch(openCaseDetail({ code: c.code, phaseIndex }))
        setHighlightedWoId(targetWoId)
        window.setTimeout(() => setHighlightedWoId(null), 6000)
        clearTargetParam()
        return
      }
    }
    // Phiếu ở tháng khác: B2 vừa chuyển tháng, chờ danh sách của tháng đó chứ chưa kết luận "không tìm thấy"
    const shownMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`
    if (workOrderDetail.scheduled_date && !workOrderDetail.scheduled_date.startsWith(shownMonth)) return
    if (!isLoadingWorkOrders && sawLoadingRef.current) {
      // Phiếu chưa xếp ngày không thuộc tháng nào: đưa vào lịch, lượt chạy kế tiếp của effect sẽ mở nó.
      // Phiếu đã huỷ thì lịch luôn lọc bỏ, thêm vào cũng không mở được
      if (!workOrderDetail.scheduled_date && workOrderDetail.wo_status !== 'cancelled') {
        dispatch(showUnscheduledWorkOrder(workOrderDetail))
        return
      }
      toast.info('Không tìm thấy lệnh công tác này trên lịch.')
      clearTargetParam()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetWoId, workOrderDetail?.work_order_id, cases, isLoadingWorkOrders])

  // Xử lý tạo mới sự vụ: từ ô lịch (lấy ngày của ô đó) hoặc từ nút Header (tự chọn ngày)
  const handleOpenCreateManual = (dateStr?: string) => {
    if (dateStr) {
      setManualDefaultDate(dateStr)
      setIsDateLockedFromCell(true) // Khóa và lấy đúng ngày của ô vừa bấm
    } else {
      setManualDefaultDate(getTodayStr())
      setIsDateLockedFromCell(false) // Tự do chọn ngày bất kỳ
    }
    setIsCreateManualOpen(true)
  }

  const handleCreateNewCaseSubmit = (payload: {
    title: string
    segment: string
    segmentIds?: string[]
    initPhase: TaskKind
    assigneeId: string
    assigneeName: string
    date: string
    notes?: string
    materialsNote?: string
    poleIds?: string[]
    faultIds?: string[]
    qrPdfRawFiles?: File[]
    maintenanceTargets?: MaintenanceTarget[]
  }) => {
    // 1. Trích xuất mã tuyến đường từ chuỗi segment
    const segmentId = extractSegmentId(payload.segment)
    lastCreateSegmentIdRef.current = segmentId || undefined

    if (
      (payload.initPhase === 'pole_gps_update' || payload.initPhase === 'survey') &&
      !segmentId
    ) {
      toast.error('Không xác định được mã tuyến đường hợp lệ.')
      return
    }

    const backendPayload: CreateWorkOrderRequest = {
      task_kind: payload.initPhase,
      title: payload.title?.trim() || 'Lệnh công tác mới',
      scheduled_date: payload.date,
      due_date: payload.date,
      assigned_to: payload.assigneeId || undefined,
      note: payload.notes?.trim() || undefined,
      materials_note: payload.materialsNote?.trim() || undefined,
    }

    if (payload.initPhase === 'pole_gps_update') {
      backendPayload.segment_id = segmentId
      backendPayload.pole_ids = payload.poleIds || []
    } else if (payload.initPhase === 'survey') {
      // Backend Survey: Yêu cầu commune_id và segment_ids[]
      backendPayload.commune_id = activeCommuneId
      backendPayload.segment_ids = [...new Set([segmentId, ...(payload.segmentIds || [])])]
    } else if (payload.initPhase === 'inspection') {
      // Backend Inspection: Nếu có fault_ids từ các cột đã chọn thì gửi fault_ids, nếu không có thì gửi segment_id
      if (payload.faultIds && payload.faultIds.length > 0) {
        backendPayload.fault_ids = payload.faultIds
      } else if (segmentId) {
        backendPayload.segment_id = segmentId
      } else {
        toast.error('Vui lòng chọn tuyến đường hoặc sự cố cần kiểm tra.')
        return
      }
    } else if (payload.initPhase === 'repair') {
      // Backend Repair: Yêu cầu fault_ids[] của các sự cố đã xác nhận
      backendPayload.fault_ids = payload.faultIds || []
    } else if (payload.initPhase === 'maintenance') {
      // Backend tự suy xã từ tài sản; gửi kèm tuyến, cột, sự cố hay commune_id sẽ bị từ chối
      backendPayload.asset_targets = payload.maintenanceTargets || []
    }

    pendingCreateCloseRef.current = true
    dispatch(
      createWorkOrderRequest({
        request: backendPayload,
        attachmentFiles: payload.initPhase === 'pole_gps_update' ? payload.qrPdfRawFiles : undefined,
      })
    )
  }

  // Phân giải tên tuyến đường đầy đủ cho sự vụ (kể cả khi bước 1 là Khảo sát lưu ở segment_ids[])
  const resolveCaseSegmentDisplay = (
    targetCase: typeof selectedCase,
    targetPhase?: NonNullable<typeof selectedCase>['phases'][number],
    candidatePoleIds: string[] = []
  ): string => {
    const existingSeg = (targetCase?.segment || '').trim()
    if (existingSeg && existingSeg !== '-' && existingSeg !== '—') {
      return formatSegmentDisplay(existingSeg, targetCase?.title, segmentNames)
    }

    const poleSegIds = candidatePoleIds
      .map((pid) => storePoles.find((p) => p.pole_id === pid)?.segment_id)
      .filter((id): id is string => Boolean(id))

    const phaseSegIds = (targetCase?.phases || [])
      .map((p) => p.segmentId)
      .filter((id): id is string => Boolean(id))

    const detailSegLabel = segmentLabelFromIds(
      [
        workOrderDetail?.segment_id,
        ...(workOrderDetail?.segment_ids ?? []),
        ...(workOrderDetail?.faults || []).map((f) => f.segment_id),
        targetPhase?.segmentId,
        ...phaseSegIds,
        ...poleSegIds,
      ],
      segmentNames
    )

    return formatSegmentDisplay(
      detailSegLabel,
      workOrderDetail?.title || targetCase?.title,
      segmentNames
    )
  }

  // Xử lý mở giai đoạn tiếp theo (gọi API /follow-up trên máy chủ)
  const handleOpenCreateNextPhase = (
    code: string,
    phaseType: 'inspection' | 'repair',
    workOrderId?: string,
    poleIds?: string[]
  ) => {
    setTargetNextPhaseType(phaseType)
    const effectiveCaseCode = code || selectedCaseCode || ''
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const effectiveParentWorkOrderId = workOrderId || currentPhase?.workOrderId || effectiveCaseCode
    const effectivePoleIds =
      poleIds !== undefined
        ? poleIds
        : selectedCase?.poleIds ||
          currentPhase?.poleIds ||
          []
    const resolvedSegment = resolveCaseSegmentDisplay(
      selectedCase,
      currentPhase,
      effectivePoleIds
    )

    setNextPhaseContext({
      caseCode: effectiveCaseCode,
      parentWorkOrderId: effectiveParentWorkOrderId,
      segment: resolvedSegment,
      targetNextPhaseType: phaseType,
      poleIds: effectivePoleIds,
    })
    setIsNextPhaseModalOpen(true)
  }

  // Mở form tạo phiếu kiểm tra, điền sẵn đúng các sự cố server báo cần kiểm tra (409 INSPECTION_REQUIRED)
  const handleCreateInspectionForRequired = () => {
    const faultIds = inspectionRequiredFaultIds
    const requiredFaults = dashboardFaults.filter((f) => f.fault_id && faultIds.includes(f.fault_id))
    const poleIds = Array.from(
      new Set(requiredFaults.map((f) => f.pole_id).filter((id): id is string => Boolean(id)))
    )
    const segmentId =
      lastCreateSegmentIdRef.current ||
      requiredFaults.find((f) => f.segment_id)?.segment_id ||
      undefined

    setPrefillContext({
      initialPhase: 'inspection',
      initialSegmentId: segmentId,
      initialPoleIds: poleIds,
      initialFaultIds: faultIds,
      initialTitle: 'Kiểm tra sự cố từ báo cáo người dân',
    })
    dispatch(setInspectionRequiredFaultIds([]))
    setIsCreateManualOpen(true)
  }

  const handleNextPhaseSubmit = (payload: any) => {
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const parentWorkOrderId = nextPhaseContext?.parentWorkOrderId || currentPhase?.workOrderId

    if (!parentWorkOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để chuyển tiếp trên máy chủ.')
      return
    }

    const followUpPayload: any = {
      task_kind: payload.nextPhaseType,
      scheduled_date: payload.date,
      assigned_to: payload.assigneeId,
      note: payload.notes,
      materials_note: payload.materialsNote,
    }

    if (payload.faultIds && payload.faultIds.length > 0) {
      followUpPayload.fault_ids = payload.faultIds
    }

    dispatch(
      followUpWorkOrderRequest({
        parentWorkOrderId,
        payload: followUpPayload,
        nextPhaseLabel: payload.nextPhaseType === 'repair' ? 'Sửa chữa' : 'Kiểm tra',
      })
    )
    setIsNextPhaseModalOpen(false)
    setNextPhaseContext(null)
  }

  // Xử lý Quản lý Yêu cầu làm lại (POST /api/v1/work-orders/{id}/return)
  const handleReturnPhase = (_code: string, note: string, dueDate?: string) => {
    const currentPhase = selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để yêu cầu làm lại.')
      return
    }

    dispatch(
      returnWorkOrderRequest({
        workOrderId,
        note,
        dueDate,
      })
    )
  }

  // Xử lý Quản lý duyệt & Import GIS cho báo cáo GPS (POST /api/v1/work-orders/{id}/verify)
  const handleApproveGpsUpdate = (_code: string) => {
    const currentPhase = selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để duyệt & import GIS.')
      return
    }

    dispatch(
      verifyWorkOrderRequest({
        workOrderId,
        note: 'Quản lý đã duyệt báo cáo GPS và import tọa độ cột vào bản đồ GIS.',
      })
    )
  }

  // Xử lý hoàn tất / đóng sự vụ thông thường (Dùng verify nếu kỹ sư đã nộp báo cáo done, cancel nếu lệnh chưa chạy)
  const handleEndNormally = (_code: string, reason: string) => {
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để hoàn tất.')
      return
    }

    // Nếu lệnh đang ở trạng thái 'done' (kỹ sư đã nộp báo cáo), duyệt nghiệm thu bằng verify
    if (currentPhase?.rawStatus === 'done' || currentPhase?.status === 'reported') {
      dispatch(
        verifyWorkOrderRequest({
          workOrderId,
          note: reason || undefined,
        })
      )
    } else {
      // Nếu lệnh chưa thực hiện (open, assigned, in_progress), hủy bằng cancel
      dispatch(
        cancelWorkOrderRequest({
          workOrderId,
          note: reason,
          successMessage: 'Đã đóng sự vụ thành công trên máy chủ.',
        })
      )
    }
  }

  // Xử lý Quản lý duyệt sửa chữa & gửi Superior (POST /api/v1/work-orders/{id}/verify)
  const handleSubmitSuperior = () => {
    const currentPhase = selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để nghiệm thu.')
      return
    }

    dispatch(
      verifyWorkOrderRequest({
        workOrderId,
        note: 'Quản lý đã nghiệm thu đạt tiêu chuẩn và chuyển hồ sơ lên Superior.',
      })
    )
  }

  // Xử lý Quản lý chỉnh sửa lịch (PATCH /api/v1/work-orders/{id} và PUT /assignee nếu đổi kỹ sư)
  const handleEditSchedule = (payload: {
    title: string
    scheduledDate: string
    dueDate: string
    newAssigneeId: string
    materialsNote?: string
  }): Promise<void> => {
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để cập nhật trên máy chủ.')
      return Promise.resolve()
    }

    dispatch(
      patchWorkOrderRequest({
        workOrderId,
        payload: {
          title: payload.title,
          scheduled_date: payload.scheduledDate,
          due_date: payload.dueDate,
          materials_note: payload.materialsNote,
        },
        newAssigneeId: payload.newAssigneeId,
      })
    )
    return Promise.resolve()
  }

  // Xử lý Quản lý hủy lịch (POST /api/v1/work-orders/{id}/cancel)
  const handleCancelSchedule = (reason: string): Promise<void> => {
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để hủy.')
      return Promise.resolve()
    }

    dispatch(
      cancelWorkOrderRequest({
        workOrderId,
        note: reason,
      })
    )
    return Promise.resolve()
  }

  // Xử lý Quản lý duyệt xin hủy -> Phân công Kỹ sư mới & Dời ngày làm việc (nếu có)
  const handleApproveCancellationReassign = (params: {
    newAssigneeId: string
    scheduledDate: string
    dueDate: string
    note?: string
  }): Promise<void> => {
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để điều phối lại.')
      return Promise.resolve()
    }
    if (isReassigning) return Promise.resolve()

    // Saga gọi API, báo kết quả và tải lại danh sách lịch + chi tiết lệnh;
    // popup giữ spinner đến khi saga xong để Quản lý không bấm duyệt lần nữa
    dispatch(
      approveCancellationReassignRequest({
        workOrderId,
        newAssigneeId: params.newAssigneeId || undefined,
        scheduledDate: params.scheduledDate,
        dueDate: params.dueDate,
        note: params.note,
      })
    )
    return waitUntilReassigned()
  }

  // Xử lý Quản lý duyệt xin hủy -> Hủy bỏ hẳn lịch
  const handleApproveCancellationCancel = (reason: string): Promise<void> => {
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để hủy.')
      return Promise.resolve()
    }

    dispatch(
      cancelWorkOrderRequest({
        workOrderId,
        note: reason,
        successMessage: 'Đã duyệt yêu cầu xin hủy và đóng ca làm việc thành công.',
      })
    )
    return Promise.resolve()
  }

  // Xử lý Quản lý không duyệt (Bác bỏ) -> Bắt buộc kỹ sư tiếp tục thực hiện & phản hồi lý do
  const handleRejectCancellation = (rejectReason: string): Promise<void> => {
    const currentPhase =
      selectedCase?.phases[viewingPhaseIndex] ||
      selectedCase?.phases[selectedCase.currentPhaseIndex]
    const workOrderId = currentPhase?.workOrderId

    if (!workOrderId) {
      toast.error('Không tìm thấy mã lệnh công tác để phản hồi.')
      return Promise.resolve()
    }

    dispatch(
      rejectCancellationRequest({
        workOrderId,
        rejectReason,
      })
    )
    return Promise.resolve()
  }

  return (
    <div className="h-full w-full overflow-y-auto custom-scrollbar bg-transparent select-none">
      {/* Vùng nội dung toàn trang: Tự do giãn nở và cuộn mượt mà */}
      <div className="px-1 pb-4 flex flex-col gap-4">
        {/* Filter Bar */}
        <div className="shrink-0">
          <ScheduleFilterBar
            currentMonth={currentMonth}
            currentYear={currentYear}
            filterPhase={filterPhase}
            cases={cases}
            onSelectMonthYear={(m, y) => dispatch(setCurrentMonth({ month: m, year: y }))}
            onResetToday={() => {
              const d = new Date()
              dispatch(setCurrentMonth({ month: d.getMonth(), year: d.getFullYear() }))
            }}
            onFilterChange={(phase) => dispatch(setFilterPhase(phase))}
            onOpenCreateModal={() => handleOpenCreateManual()}
            onOpenAutoDispatchModal={() => setIsAutoDispatchOpen(true)}
            onOpenRecurringSurveyModal={() => setIsRecurringSurveyOpen(true)}
            unassignedFaultsCount={unassignedFaultsCount}
          />
        </div>

        {/* Calendar Grid: Tự do giãn nở chiều cao theo số lượng thẻ, không bị che khuất */}
        <CalendarGrid
          currentMonth={currentMonth}
          currentYear={currentYear}
          cases={cases}
          filterPhase={filterPhase}
          onSelectCase={(code, phaseIndex) => dispatch(openCaseDetail({ code, phaseIndex }))}
          onAddOnDate={(dateStr) => handleOpenCreateManual(dateStr)}
          highlightedWorkOrderId={highlightedWoId}
          recurringSchedules={recurringSchedules}
          onRefreshPublishedOrders={loadMonthOrders}
          onOpenRecurringSurveyModal={() => setIsRecurringSurveyOpen(true)}
        />
      </div>

      {/* ============================================================== */}
      {/* CÁC MODAL NGHIỆP VỤ CỦA QUẢN LÝ */}
      {/* ============================================================== */}

      {/* Modal 1: Chi tiết sự vụ & Stepper 4 bước */}
      <CaseDetailModal
        isOpen={Boolean(selectedCaseCode)}
        caseItem={selectedCase}
        viewingPhaseIndex={viewingPhaseIndex}
        assignees={assignees}
        onClose={() => dispatch(closeCaseDetail())}
        onSwitchViewingPhase={(idx) => dispatch(setViewingPhaseIndex(idx))}
        onReturnCurrentPhase={handleReturnPhase}
        onEndNormally={handleEndNormally}
        onOpenCreateNextPhaseModal={handleOpenCreateNextPhase}
        onSubmitSuperior={handleSubmitSuperior}
        onEditSchedule={handleEditSchedule}
        onCancelSchedule={handleCancelSchedule}
        onApproveCancellationReassign={handleApproveCancellationReassign}
        onApproveCancellationCancel={handleApproveCancellationCancel}
        onRejectCancellation={handleRejectCancellation}
        onApproveGpsUpdate={handleApproveGpsUpdate}
      />

      {/* Modal 2: Tạo giai đoạn tiếp theo (giữ nguyên mã sự vụ) */}
      <CreateNextPhaseModal
        isOpen={isNextPhaseModalOpen}
        caseCode={nextPhaseContext?.caseCode || selectedCaseCode || ''}
        caseTitle={selectedCase?.title || ''}
        segment={
          (nextPhaseContext?.segment && nextPhaseContext.segment !== '-'
            ? nextPhaseContext.segment
            : resolveCaseSegmentDisplay(
                selectedCase,
                selectedCase?.phases[viewingPhaseIndex] ||
                  selectedCase?.phases[selectedCase.currentPhaseIndex],
                nextPhaseContext?.poleIds
              )) || ''
        }
        faults={
          (nextPhaseContext?.targetNextPhaseType || targetNextPhaseType) === 'repair' &&
          (workOrderDetail?.faults || []).some((f) => Boolean(f.inspection_outcome))
            ? (workOrderDetail?.faults || []).filter(
                (f) => f.inspection_outcome === 'fault_present'
              )
            : workOrderDetail?.faults || []
        }
        defaultPoleIds={
          nextPhaseContext?.poleIds && nextPhaseContext.poleIds.length > 0
            ? nextPhaseContext.poleIds
            : selectedCase?.poleIds ||
              selectedCase?.phases[selectedCase.currentPhaseIndex]?.poleIds ||
              selectedCase?.phases[viewingPhaseIndex]?.poleIds ||
              []
        }
        targetNextPhaseType={nextPhaseContext?.targetNextPhaseType || targetNextPhaseType}
        assignees={assignees}
        onClose={() => {
          setIsNextPhaseModalOpen(false)
          setNextPhaseContext(null)
        }}
        onSubmit={handleNextPhaseSubmit}
      />

      {/* Modal 3: Tạo sự vụ mới từ đầu (hỗ trợ tự động điền thông tin từ Dashboard) */}
      <CreateManualModal
        isOpen={isCreateManualOpen}
        defaultDate={manualDefaultDate}
        isDateLocked={isDateLockedFromCell}
        assignees={assignees}
        initialPhase={prefillContext?.initialPhase}
        initialSegmentId={prefillContext?.initialSegmentId}
        initialPoleIds={prefillContext?.initialPoleIds}
        initialFaultIds={prefillContext?.initialFaultIds}
        initialTitle={prefillContext?.initialTitle}
        initialNotes={prefillContext?.initialNotes}
        initialIotTarget={prefillContext?.initialIotTarget}
        initialMaintenanceTargets={prefillContext?.initialMaintenanceTargets}
        onClose={() => {
          setIsCreateManualOpen(false)
          setPrefillContext(null)
        }}
        onSubmit={(payload) => {
          handleCreateNewCaseSubmit(payload)
        }}
      />

      {/* WSR-2: phiếu sửa bị chặn vì sự cố QR chưa kiểm tra → gợi ý tạo phiếu kiểm tra cho đúng các sự cố đó */}
      <Modal
        isOpen={inspectionRequiredFaultIds.length > 0}
        onClose={() => dispatch(setInspectionRequiredFaultIds([]))}
        title="Sự cố cần kiểm tra trước"
        maxWidth="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => dispatch(setInspectionRequiredFaultIds([]))}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer"
            >
              Để sau
            </button>
            <button
              type="button"
              onClick={handleCreateInspectionForRequired}
              className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
            >
              Tạo phiếu kiểm tra
            </button>
          </div>
        }
      >
        <p className="text-xs text-slate-700 leading-relaxed">
          Sự cố từ báo cáo người dân cần kiểm tra trước khi sửa chữa. Tạo phiếu kiểm tra cho{' '}
          <strong>{inspectionRequiredFaultIds.length} sự cố</strong> này; khi kỹ sư xác nhận có lỗi và phiếu được nghiệm
          thu thì mới tạo được phiếu sửa chữa.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {inspectionRequiredFaultIds.map((faultId) => {
            const poleId = dashboardFaults.find((f) => f.fault_id === faultId)?.pole_id
            return (
              <span
                key={faultId}
                className="px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-mono font-bold text-blue-800"
              >
                {poleId ? poleCode(poleId) : faultId}
              </span>
            )
          })}
        </div>
      </Modal>

      {/* Modal 4: Phân lịch kiểm tra tự động thông minh (Clustering, <= 8 cột, cân bằng ca) */}
      <AutoDispatchModal
        isOpen={isAutoDispatchOpen}
        onClose={() => setIsAutoDispatchOpen(false)}
        onSuccess={refreshScheduleData}
        communeId={activeCommuneId}
        assignees={assignees}
      />

      {/* Modal 5: Quản lý & Tạo lịch khảo sát định kỳ tuần (Mốc 17:00 Thứ Năm) */}
      <RecurringSurveyModal
        isOpen={isRecurringSurveyOpen}
        onClose={() => setIsRecurringSurveyOpen(false)}
        onSuccess={refreshScheduleData}
        communeId={activeCommuneId}
        assignees={assignees}
      />
    </div>
  )
}
