import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { NOTIFICATION_TARGET_PARAMS } from '../../utils/notifications/notificationRoute'
import type { RootState, AppDispatch } from '../../redux/store'
import {
  fetchDashboardDataRequest,
  fetchDashboardIotRequest,
  fetchCitizenScreeningRequest,
  fetchRepairSlaRequest,
  fetchReportPeriodRequest,
  fetchOpenRepairsRequest,
  fetchUnknownPolesRequest,
  fetchDashboardMaintenanceRequest,
} from '../../feature/dashboard/dashboardSlice'
import type { FaultItem } from '../../types/faults/faults'
import { summarizeLabels } from '../../utils/work-schedule/dispatchNote'

import { DashboardToolbar } from './components/DashboardToolbar'
import { DashboardKpiCards } from './components/DashboardKpiCards'
import { LightingStatusCard } from './components/DashboardCharts'
import { WarrantyTableCard, type WarrantyFilter } from './components/WarrantyTableCard'
import { MaintenanceTableCard, type MaintenancePrefill } from './components/MaintenanceTableCard'
import { MaintenanceCreateDialog } from './components/MaintenanceCreateDialog'
import { OpsCard } from '../../components/ops/OpsCard'
import { OpsTabs } from '../../components/ops/OpsTabs'
import { FaultsTableCard, getFaultProgressInfo } from './components/FaultsTableCard'
import { UrgentFaultsCard } from './components/UrgentFaultsCard'
import { OverdueRepairsModal } from './components/OverdueRepairsModal'
import { UnknownPolesPanel } from './components/UnknownPolesPanel'
import { DataIssueBanner } from './components/DataIssueBanner'
import { FaultDetailModal } from './components/FaultDetailModal'
import { IotDiagnosticsCard } from './components/IotDiagnosticsCard'
import { classifyNodeGroup, countFaultTypes, faultTypeGroup } from '../../utils/dashboard/dashboardDisplay'
import { CitizenScreeningCard } from './components/CitizenScreeningCard'
import { DashboardReportModal } from './components/report/DashboardReportModal'
import {
  OVERDUE_REPAIRS_IN_REPORT,
  URGENT_FAULTS_IN_REPORT,
  type DashboardReportData,
} from './components/report/DashboardReportTemplate'
import {
  DEFAULT_PERIOD_CHOICE,
  resolveReportPeriod,
  summarizePeriodFaults,
  type ReportPeriodChoice,
} from '../../utils/dashboard/reportPeriod'
import { defaultSourceOf, sourceOf } from '../../utils/dashboard/citizenScreening'
import { buildUnknownPoleRows } from '../../utils/dashboard/unknownPoles'
import { longStalePartLabels, missingPartLabels, stalePartLabels } from '../../utils/dashboard/dashboardParts'
import { listOverdueRepairs, summarizeRepairSla } from '../../utils/dashboard/repairSla'
import { workOrderPath } from '../../utils/assets/maintenanceWorkOrder'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'
import { MAINTENANCE_SOON_DAYS, countMaintenanceDue } from '../../utils/dashboard/maintenanceList'
import { isAdminHandledFault, isOpenFault } from '../../utils/faults/adminReport'
import { getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'

export const CITIZEN_SCREENING_REFRESH_MS = 60_000
/**
 * Backend không đẩy tin: kỹ sư báo hoàn thành trên điện thoại thì Dashboard thấy sau tối đa từng này.
 * Thao tác trên web đã làm mới bảng ngay, nên nhịp này chỉ để bắt thay đổi từ mobile; mỗi lượt đọc toàn bộ danh sách
 */
export const MAINTENANCE_REFRESH_MS = 60_000

export const ManagerDashboardPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>()
  const navigate = useNavigate()

  // Refs cuộn mượt đến các bảng/biểu đồ tương ứng khi click thẻ KPI
  const faultsTableRef = useRef<HTMLDivElement>(null)
  const warrantyTableRef = useRef<HTMLDivElement>(null)

  // Redux Global State (được quản lý và nạp bởi Redux-Saga)
  const {
    segmentsList,
    warrantyList,
    faultsList,
    fixtureStatusRows,
    iotSummary,
    iotServers,
    segmentFeederMap,
    unlocatedPoles,
    unlocatedPoleSegments,
    polesCapped,
    iotLastUpdated,
    citizenScreening,
    citizenScreeningScope,
    citizenScreeningLoading,
    repairSla,
    repairSlaScope,
    repairSlaError,
    openRepairs,
    reportPeriod,
    unknownPoles,
    maintenance,
    parts,
    loading,
  } = useSelector((state: RootState) => state.dashboard)

  // State Filters
  const [selectedSegment, setSelectedSegment] = useState<string>('all')
  const [faultTab, setFaultTab] = useState<'all' | 'blackout' | 'dim' | 'offline'>('all')
  const [warrantyTab, setWarrantyTab] = useState<WarrantyFilter>('all')

  const [careTab, setCareTab] = useState<'maintenance' | 'warranty'>('maintenance')

  // Modal State
  const [maintenancePrefill, setMaintenancePrefill] = useState<MaintenancePrefill | null>(null)
  const closeMaintenanceForm = useCallback(() => setMaintenancePrefill(null), [])
  const [selectedFault, setSelectedFault] = useState<FaultItem | null>(null)
  // Thời điểm mở hộp thoại xuất báo cáo; null = đang đóng
  const [reportOpenedAt, setReportOpenedAt] = useState<Date | null>(null)
  const currentUser = useSelector((state: RootState) => state.auth.user)

  // Handlers cuộn mượt khi click các thẻ KPI
  const handleScrollToFaults = (tab?: 'all' | 'blackout') => {
    if (tab) setFaultTab(tab)
    faultsTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleScrollToWarranty = () => {
    setCareTab('warranty')
    warrantyTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleScrollToMaintenance = () => {
    setCareTab('maintenance')
    warrantyTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Điều hướng sang trang tạo WorkOrder (hỗ trợ cả sự cố cột/tuyến lẫn tự động gom các sự cố IoT chưa phân lịch của cùng Node)
  const handleNavigateToCreateSchedule = (fault: FaultItem) => {
    // Lỗi phần cứng / mất kết nối IoT do Admin sửa: mở chi tiết để Quản lý bấm "Liên hệ Admin", không tạo lịch
    if (
      isAdminHandledFault(fault) ||
      (!fault.pole_id && !fault.segment_id && !fault.origin_node_id && !fault.feeder_id)
    ) {
      setSelectedFault(fault)
      return
    }

    // Sự cố QR chưa qua kiểm tra (needs_inspection) phải kiểm tra trước, kể cả khi đang confirmed (WSR-2, WSR-7).
    // Sự cố "Đang xử lý" không còn phiếu nào giữ là cột "Chưa sửa được" của phiếu sửa chữa trước: giao sửa tiếp (RFC-2)
    const isLeftOverRepair = fault.fault_status === 'in_progress' && !fault.work_order_id
    const targetTaskKind =
      (fault.fault_status === 'confirmed' && !fault.needs_inspection) || isLeftOverRepair ? 'repair' : 'inspection'
    const targetFaultStatus = isLeftOverRepair
      ? 'in_progress'
      : fault.fault_status === 'confirmed'
      ? 'confirmed'
      : 'detected'
    const isIotNodeFault = !fault.pole_id && !fault.segment_id && Boolean(fault.origin_node_id)
    const groupedIotFaults = isIotNodeFault
      ? faultsList.filter(
          (f) =>
            !f.pole_id &&
            !f.segment_id &&
            f.origin_node_id === fault.origin_node_id &&
            !isAdminHandledFault(f) &&
            (!fault.feeder_id || f.feeder_id === fault.feeder_id) &&
            f.fault_status === targetFaultStatus &&
            !f.work_order_id &&
            Boolean(f.fault_id)
        )
      : []

    const groupedFaultIds =
      groupedIotFaults.length > 0
        ? Array.from(
            new Set(
              [
                ...(fault.fault_status === targetFaultStatus && !fault.work_order_id && fault.fault_id
                  ? [fault.fault_id]
                  : []),
                ...groupedIotFaults.map((f) => f.fault_id).filter((id): id is string => Boolean(id)),
              ]
            )
          )
        : fault.fault_id
        ? [fault.fault_id]
        : []

    // Sự cố IoT: tóm tắt tên lỗi, không chép note (nhật ký phục hồi / tái phát của backend)
    const combinedNote = isIotNodeFault
      ? summarizeLabels(groupedIotFaults.length > 0 ? groupedIotFaults : [fault])
      : fault.note || fault.review_note || ''

    navigate('/work-schedule', {
      state: {
        openCreateModal: true,
        initialTaskKind: targetTaskKind,
        prefillFault: fault,
        prefillSegmentId: fault.segment_id,
        prefillPoleId: fault.pole_id,
        prefillFaultId: groupedFaultIds[0] || fault.fault_id,
        prefillFaultIds: groupedFaultIds,
        prefillNote: combinedNote,
      },
    })
  }

  // Tải dữ liệu toàn diện qua Redux-Saga khi vào trang Dashboard
  useEffect(() => {
    dispatch(fetchDashboardDataRequest())
  }, [dispatch])

  // Đến từ thông báo sự cố (?fault=<id>): tải lại, bỏ bộ lọc, rồi bảng "Tổng hợp sự cố vận hành" cuộn tới và làm nổi bật dòng đó
  const [searchParams, setSearchParams] = useSearchParams()
  const targetFaultId = searchParams.get(NOTIFICATION_TARGET_PARAMS.fault)
  const [highlightedFaultId, setHighlightedFaultId] = useState<string | null>(null)
  const sawLoadingRef = useRef(false)

  // Tải lại để chắc chắn có sự cố vừa được thông báo
  useEffect(() => {
    if (!targetFaultId) return
    sawLoadingRef.current = false
    dispatch(fetchDashboardDataRequest())
  }, [targetFaultId, dispatch])

  useEffect(() => {
    if (loading) sawLoadingRef.current = true
  }, [loading])

  useEffect(() => {
    if (!targetFaultId || loading || !sawLoadingRef.current) return
    const next = new URLSearchParams(searchParams)
    next.delete(NOTIFICATION_TARGET_PARAMS.fault)
    setSearchParams(next, { replace: true })

    setSelectedSegment('all')
    setFaultTab('all')
    if (!faultsList.some((f) => f.fault_id === targetFaultId)) {
      toast.info('Sự cố này không còn trong danh sách.')
      faultsTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    setHighlightedFaultId(targetFaultId)
  }, [targetFaultId, loading, faultsList, searchParams, setSearchParams])

  useEffect(() => {
    if (!highlightedFaultId) return
    const timer = window.setTimeout(() => setHighlightedFaultId(null), 6000)
    return () => window.clearTimeout(timer)
  }, [highlightedFaultId])

  // Khối báo cáo QR tải riêng, làm mới mỗi 60 giây khi tab hiện, theo tuyến đang lọc
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        dispatch(fetchCitizenScreeningRequest(selectedSegment === 'all' ? null : selectedSegment))
      }
    }
    refresh()
    const timer = window.setInterval(refresh, CITIZEN_SCREENING_REFRESH_MS)
    // Quay lại tab thì tải ngay, không chờ tới nhịp 60 giây kế tiếp
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [dispatch, selectedSegment])

  // Phiếu sửa chữa đúng hạn: tải theo tuyến đang lọc và khi quay lại tab (số liệu 30 đêm đổi chậm, không làm mới theo nhịp)
  const loadRepairSla = useCallback(() => {
    dispatch(fetchRepairSlaRequest(selectedSegment === 'all' ? null : selectedSegment))
  }, [dispatch, selectedSegment])

  useEffect(() => {
    loadRepairSla()
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadRepairSla()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [loadRepairSla])

  const currentRepairSla = repairSlaScope === selectedSegment ? repairSla : null
  const repairSlaSummary = useMemo(
    () => (currentRepairSla ? summarizeRepairSla(currentRepairSla) : null),
    [currentRepairSla]
  )

  // Hộp thoại phiếu sửa chữa quá hạn: tải lại cả thẻ KPI lẫn danh sách để hai số luôn khớp nhau
  const [isOverdueOpen, setIsOverdueOpen] = useState(false)
  const loadOverdueRepairs = useCallback(() => {
    loadRepairSla()
    dispatch(fetchOpenRepairsRequest(selectedSegment === 'all' ? null : selectedSegment))
  }, [dispatch, loadRepairSla, selectedSegment])
  // Báo cáo PDF cũng liệt kê phiếu quá hạn: tải khi mở hộp thoại và mỗi lần đổi tuyến trong đó
  const isReportOpen = reportOpenedAt !== null
  useEffect(() => {
    if (isReportOpen) loadOverdueRepairs()
  }, [isReportOpen, loadOverdueRepairs])
  // Không gửi `to` thì backend trả `to` = đêm nay, chính là mốc nó dùng để tính quá hạn
  const overdueRepairs = useMemo(
    () =>
      listOverdueRepairs(
        openRepairs.items,
        currentRepairSla?.to ?? getLocalTodayYmd(),
        selectedSegment === 'all' ? null : selectedSegment
      ),
    [openRepairs.items, currentRepairSla?.to, selectedSegment]
  )

  const isMaintenanceLoadingRef = useRef(false)
  useEffect(() => {
    isMaintenanceLoadingRef.current = maintenance.isLoading
  }, [maintenance.isLoading])

  // Hạn bảo dưỡng tủ / node: tải khi vào trang, làm mới theo nhịp và ngay khi quay lại tab trình duyệt
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') dispatch(fetchDashboardMaintenanceRequest())
    }
    refresh()
    const timer = window.setInterval(() => {
      // Mạng chậm hơn một nhịp: chờ lượt đang chạy, vì lượt mới sẽ huỷ lượt cũ và bảng không bao giờ tải xong
      if (!isMaintenanceLoadingRef.current) refresh()
    }, MAINTENANCE_REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [dispatch])

  // Tự động làm mới trạng thái chẩn đoán IoT và danh sách sự cố mỗi 5 giây (khớp với chu kỳ 5s của IotDiagnosticJob trên Backend)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        dispatch(fetchDashboardIotRequest())
      }
    }, 5_000)
    return () => window.clearInterval(timer)
  }, [dispatch])

  // Map tên tuyến đường
  const segmentNameMap: Record<string, string> = useMemo(() => {
    const map: Record<string, string> = {}
    segmentsList.forEach((s) => {
      if (s.segment_id) {
        map[s.segment_id] = s.segment_name || s.segment_id
      }
    })
    return map
  }, [segmentsList])

  // --- TÍNH TOÁN DỮ LIỆU KPI & BIỂU ĐỒ (ĐỒNG BỘ 100% VỚI DATABASE) ---

  // 1. Phân bố trạng thái từng tuyến đường: lấy thẳng từ statistics/fixture-status (backend tính).
  //    Cột chưa được quét phủ là "chưa quét", không tự coi là bình thường.
  const dynamicSegments = useMemo(() => {
    return segmentsList.map((seg) => {
      const segId = seg.segment_id || ''
      const rows = fixtureStatusRows.filter((r) => r.segment_id === segId)
      const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((acc, r) => acc + pick(r), 0)

      return {
        id: segId,
        name: seg.segment_name || segId,
        poleCount: sum((r) => r.pole_count),
        normal: sum((r) => r.normal),
        dim: sum((r) => r.dim),
        out: sum((r) => r.out),
        unknown: sum((r) => r.unknown),
      }
    })
  }, [segmentsList, fixtureStatusRows])

  // 2. KPI Tình trạng đèn
  const fixtureKpis = useMemo(() => {
    const activeSegments =
      selectedSegment === 'all'
        ? dynamicSegments
        : dynamicSegments.filter((s) => s.id === selectedSegment)

    const totalPoles = activeSegments.reduce((acc, s) => acc + s.poleCount, 0)
    const totalNormal = activeSegments.reduce((acc, s) => acc + s.normal, 0)
    const totalDim = activeSegments.reduce((acc, s) => acc + s.dim, 0)
    const totalOut = activeSegments.reduce((acc, s) => acc + s.out, 0)
    const totalUnknown = activeSegments.reduce((acc, s) => acc + s.unknown, 0)

    return {
      totalPoles,
      totalNormal,
      totalDim,
      totalOut,
      totalUnknown,
    }
  }, [dynamicSegments, selectedSegment])

  // 3. KPI Bảo hành (Điều kiện: Đã hết hạn hoặc sắp hết trong ngưỡng WARRANTY_EXPIRING_WITHIN_DAYS ngày)
  const warrantyKpis = useMemo(() => {
    const items = warrantyList.items || []
    const filtered =
      selectedSegment === 'all'
        ? items
        : items.filter((i) => i.segment_id === selectedSegment)

    const expiringCount = filtered.filter(
      (i) => i.days_remaining != null && i.days_remaining >= 0 && i.days_remaining <= WARRANTY_EXPIRING_WITHIN_DAYS
    ).length
    const expiredCount = filtered.filter(
      (i) => i.days_remaining != null && i.days_remaining < 0
    ).length

    return { expiringCount, expiredCount, items: filtered }
  }, [warrantyList, selectedSegment])

  // 4. Biểu đồ Cột Stacked Bar Chart (Cập nhật tương tác mượt mà theo Tuyến đường)
  const barChartData = useMemo(() => {
    // Khi chọn 1 tuyến cụ thể: Hiển thị chi tiết của tuyến đó
    if (selectedSegment !== 'all') {
      const seg = dynamicSegments.find((s) => s.id === selectedSegment)
      if (seg) {
        return [
          {
            id: seg.id,
            name: seg.name,
            fullName: seg.name,
            normal: seg.normal,
            dim: seg.dim,
            out: seg.out,
            unknown: seg.unknown,
          },
        ]
      }
    }

    // Khi chọn "Toàn bộ": Hiển thị các tuyến trong danh sách lọc
    return dynamicSegments.map((s) => ({
      id: s.id,
      name: s.name,
      fullName: s.name,
      normal: s.normal,
      dim: s.dim,
      out: s.out,
      unknown: s.unknown,
    }))
  }, [dynamicSegments, selectedSegment])

  // 5. Biểu đồ Donut cơ cấu trạng thái chiếu sáng
  const donutChartData = useMemo(() => {
    return [
      { name: 'Bình thường', value: fixtureKpis.totalNormal, color: '#10b981' },
      { name: 'Sáng yếu', value: fixtureKpis.totalDim, color: '#f59e0b' },
      { name: 'Mất sáng', value: fixtureKpis.totalOut, color: '#ef4444' },
      { name: 'Chưa quét', value: fixtureKpis.totalUnknown, color: '#cbd5e1' },
    ]
  }, [fixtureKpis])

  // 7. Lọc Danh sách Sự cố & Node IoT theo Tuyến đường
  const selectedSegmentFeeders = useMemo(() => {
    if (selectedSegment === 'all') return null
    return new Set(segmentFeederMap[selectedSegment] || [])
  }, [selectedSegment, segmentFeederMap])

  const filteredIotSummary = useMemo(() => {
    if (!selectedSegmentFeeders) return iotSummary
    return iotSummary.filter((n) => n.feeder_id && selectedSegmentFeeders.has(n.feeder_id))
  }, [iotSummary, selectedSegmentFeeders])

  const segmentFaults = useMemo(() => {
    if (selectedSegment === 'all') return faultsList
    return faultsList.filter(
      (f) =>
        f.segment_id === selectedSegment ||
        (Boolean(f.feeder_id) && Boolean(selectedSegmentFeeders?.has(f.feeder_id as string)))
    )
  }, [faultsList, selectedSegment, selectedSegmentFeeders])

  // KPI "Sự cố đang mở": bỏ sự cố đã xử lý xong (resolved / verified) và bị từ chối
  const openFaultKpis = useMemo(() => {
    const open = segmentFaults.filter(isOpenFault)
    return {
      total: open.length,
      detected: open.filter((f) => f.fault_status === 'detected').length,
      confirmed: open.filter((f) => f.fault_status === 'confirmed').length,
      inProgress: open.filter((f) => f.fault_status === 'in_progress').length,
      unassigned: open.filter((f) => getFaultProgressInfo(f).key === 'unassigned').length,
    }
  }, [segmentFaults])

  // KPI bảo dưỡng tủ, node: tính cho cả xã vì tủ và node không gắn theo tuyến
  const maintenanceKpis = useMemo(
    () => ({ ...countMaintenanceDue(maintenance.items, getLocalTodayYmd()), isLoaded: maintenance.isLoaded }),
    [maintenance.items, maintenance.isLoaded]
  )

  const faultTypeCounts = useMemo(() => countFaultTypes(segmentFaults), [segmentFaults])

  // "Cần xử lý ngay": sự cố chưa phân lịch, kèm lỗi IoT chưa báo Admin (đã báo thì Quản lý hết việc)
  const urgentFaults = useMemo(() => {
    const severityRank = (sev?: FaultItem['severity']) =>
      sev === 'critical' ? 3 : sev === 'high' ? 2 : sev === 'medium' ? 1 : 0

    return segmentFaults
      .filter((f) => {
        const { key } = getFaultProgressInfo(f)
        return (
          (key === 'unassigned' || key === 'admin_not_reported') &&
          Boolean(f.pole_id || f.segment_id || f.origin_node_id || f.feeder_id || f.cabinet_id)
        )
      })
      .sort((a, b) => {
        // 1. Theo mức độ nghiêm trọng giảm dần (-severity: critical -> high -> medium -> low) đúng chuẩn BE
        const sevDiff = severityRank(b.severity) - severityRank(a.severity)
        if (sevDiff !== 0) return sevDiff

        // 2. Theo điểm ưu tiên giảm dần (nếu có, null xếp sau)
        const aHasScore = typeof a.priority_score === 'number' && Number.isFinite(a.priority_score)
        const bHasScore = typeof b.priority_score === 'number' && Number.isFinite(b.priority_score)
        if (aHasScore !== bHasScore) return bHasScore ? 1 : -1
        if (aHasScore && bHasScore && a.priority_score !== b.priority_score) {
          return (b.priority_score as number) - (a.priority_score as number)
        }

        // 3. Cùng mức ưu tiên: sự cố nào phát hiện trước (chờ lâu nhất) ưu tiên lên trước
        const ta = a.detected_at ? Date.parse(a.detected_at) : Number.MAX_SAFE_INTEGER
        const tb = b.detected_at ? Date.parse(b.detected_at) : Number.MAX_SAFE_INTEGER
        if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb

        // 4. Tiebreak theo độ dài mã và mã sự cố tăng dần
        const idA = a.fault_id || ''
        const idB = b.fault_id || ''
        return idA.length - idB.length || idA.localeCompare(idB)
      })
  }, [segmentFaults])

  // Báo cáo PDF chỉ tính sự cố chưa phân lịch, khớp bộ lọc của bảng
  const unassignedFaults = useMemo(
    () => urgentFaults.filter((f) => getFaultProgressInfo(f).key === 'unassigned'),
    [urgentFaults]
  )

  const unlocatedPoleCount = useMemo(() => {
    if (selectedSegment === 'all') return unlocatedPoleSegments.length
    return unlocatedPoleSegments.filter((segId) => segId === selectedSegment).length
  }, [unlocatedPoleSegments, selectedSegment])

  const handleNavigateToCreateGpsSchedule = (segmentId: string, poleIds: string[]) => {
    navigate('/work-schedule', {
      state: {
        openCreateModal: true,
        initialTaskKind: 'pole_gps_update',
        prefillSegmentId: segmentId,
        prefillPoleIds: poleIds,
      },
    })
  }

  // Danh sách cột chưa quét trong thẻ chiếu sáng: mỗi lần chỉ mở một tuyến, mở tới đâu tải tới đó
  const [openUnknownSegmentId, setOpenUnknownSegmentId] = useState<string | null>(null)
  const handleToggleUnknown = (segmentId: string) => {
    if (openUnknownSegmentId === segmentId) {
      setOpenUnknownSegmentId(null)
      return
    }
    setOpenUnknownSegmentId(segmentId)
    dispatch(fetchUnknownPolesRequest(segmentId))
  }
  const unknownPoleRows = useMemo(
    () =>
      openUnknownSegmentId
        ? buildUnknownPoleRows(
            openUnknownSegmentId,
            unlocatedPoles,
            unknownPoles.locatedPoleIds,
            unknownPoles.busyPoleIds
          )
        : [],
    [openUnknownSegmentId, unlocatedPoles, unknownPoles.locatedPoleIds, unknownPoles.busyPoleIds]
  )

  // Kỳ báo cáo chỉ áp cho PDF, không đổi số trên dashboard
  const [periodChoice, setPeriodChoice] = useState<ReportPeriodChoice>(DEFAULT_PERIOD_CHOICE)
  const period = useMemo(
    () => (reportOpenedAt ? resolveReportPeriod(periodChoice, reportOpenedAt) : null),
    [periodChoice, reportOpenedAt]
  )
  const periodSegmentId = selectedSegment === 'all' ? null : selectedSegment
  useEffect(() => {
    if (period) dispatch(fetchReportPeriodRequest({ ...period, segmentId: periodSegmentId }))
  }, [dispatch, period, periodSegmentId])
  // Số của kỳ khác hoặc tuyến khác thì không dùng
  const periodData =
    period &&
    reportPeriod.request?.from === period.from &&
    reportPeriod.request.to === period.to &&
    reportPeriod.request.segmentId === periodSegmentId
      ? reportPeriod.data
      : null

  // Số liệu cho báo cáo PDF: lấy đúng các số dashboard đang hiển thị theo tuyến đang lọc, phần theo kỳ tải riêng
  const reportData: DashboardReportData = useMemo(() => {
    const iotCounts = { total: filteredIotSummary.length, normal: 0, anomaly: 0, stale: 0, nodata: 0 }
    filteredIotSummary.forEach((node) => {
      iotCounts[classifyNodeGroup(node)] += 1
    })
    const screening = periodData?.screening ?? null
    const periodFaults =
      periodData?.faults?.filter(
        (f) =>
          selectedSegment === 'all' ||
          f.segment_id === selectedSegment ||
          (Boolean(f.feeder_id) && Boolean(selectedSegmentFeeders?.has(f.feeder_id as string)))
      ) ?? null
    const segments =
      selectedSegment === 'all' ? dynamicSegments : dynamicSegments.filter((s) => s.id === selectedSegment)

    return {
      communeName: currentUser?.communes?.[0]?.name || '',
      scopeLabel:
        selectedSegment === 'all' ? 'Tất cả các tuyến' : segmentNameMap[selectedSegment] || selectedSegment,
      preparedBy: currentUser?.full_name || currentUser?.username || '',
      generatedAt: reportOpenedAt ?? new Date(0),
      period,
      periodFaults: periodFaults && summarizePeriodFaults(periodFaults),
      missing: {
        lighting: !parts.segments.isLoaded || !parts.fixtures.isLoaded,
        faults: !parts.faults.isLoaded,
        unlocated: !parts.unlocated.isLoaded,
        // Lọc IoT theo tuyến cần biết tuyến có những mạch nào
        iot: !parts.iot.isLoaded || (selectedSegment !== 'all' && !parts.feeders.isLoaded),
        warranty: !parts.warranty.isLoaded,
      },
      staleLabels: stalePartLabels(parts),
      lighting: {
        totalPoles: fixtureKpis.totalPoles,
        normal: fixtureKpis.totalNormal,
        dim: fixtureKpis.totalDim,
        out: fixtureKpis.totalOut,
        unknown: fixtureKpis.totalUnknown,
      },
      segments: segments.map((s) => ({
        ...s,
        missingGps: unlocatedPoleSegments.filter((segId) => segId === s.id).length,
      })),
      faults: {
        ...countFaultTypes(segmentFaults.filter(isOpenFault)),
        total: openFaultKpis.total,
        detected: openFaultKpis.detected,
        confirmed: openFaultKpis.confirmed,
        inProgress: openFaultKpis.inProgress,
        unassigned: unassignedFaults.length,
      },
      urgentFaults: unassignedFaults.slice(0, URGENT_FAULTS_IN_REPORT),
      unlocatedPoleCount,
      unlocatedPolesCapped: polesCapped,
      maintenance: maintenanceKpis.isLoaded
        ? { overdue: maintenanceKpis.overdue, soon: maintenanceKpis.soon, isWholeCommune: selectedSegment !== 'all' }
        : null,
      repairSla: periodData?.repair ? summarizeRepairSla(periodData.repair) : null,
      overdueRepairs: openRepairs.error
        ? null
        : { total: overdueRepairs.length, rows: overdueRepairs.slice(0, OVERDUE_REPAIRS_IN_REPORT) },
      warranty: {
        total: warrantyKpis.items.length,
        expired: warrantyKpis.expiredCount,
        expiring: warrantyKpis.expiringCount,
      },
      iot: iotCounts,
      citizen: screening
        ? { from: screening.from, to: screening.to, source: sourceOf(screening, defaultSourceOf(screening)) }
        : null,
      segmentNameMap,
    }
  }, [
    filteredIotSummary,
    period,
    periodData,
    selectedSegmentFeeders,
    selectedSegment,
    currentUser,
    segmentNameMap,
    reportOpenedAt,
    parts,
    fixtureKpis,
    dynamicSegments,
    segmentFaults,
    openFaultKpis,
    unassignedFaults,
    unlocatedPoleCount,
    unlocatedPoleSegments,
    polesCapped,
    maintenanceKpis,
    openRepairs.error,
    overdueRepairs,
    warrantyKpis,
  ])

  const filteredFaults = useMemo(
    () => (faultTab === 'all' ? segmentFaults : segmentFaults.filter((f) => faultTypeGroup(f.fault_type) === faultTab)),
    [segmentFaults, faultTab]
  )

  return (
    <div className="w-full h-full min-h-0 flex-1 flex flex-col overflow-y-auto text-slate-800 custom-scrollbar select-none">
      {/* NỘI DUNG TRANG */}
      <div className="px-1 pb-2 space-y-4">
        {/* 1. Thanh công cụ Lọc Tuyến Đường */}
        <DashboardToolbar
          selectedSegment={selectedSegment}
          onSegmentChange={setSelectedSegment}
          segments={segmentsList}
          loading={loading}
          onExportReport={() => setReportOpenedAt(new Date())}
        />

        <DataIssueBanner
          missing={missingPartLabels(parts)}
          stale={longStalePartLabels(parts)}
          loading={loading}
          onRetry={() => dispatch(fetchDashboardDataRequest())}
        />

        {/* 2. Dải 4 Thẻ KPI (Click để cuộn xuống bảng tương ứng; thẻ sửa chữa mở danh sách phiếu quá hạn) */}
        <DashboardKpiCards
          openFaultKpis={openFaultKpis}
          faultsPart={parts.faults}
          warrantyPart={parts.warranty}
          repairSla={repairSlaSummary}
          repairSlaError={repairSlaError}
          maintenanceKpis={maintenanceKpis}
          isSegmentFiltered={selectedSegment !== 'all'}
          warrantyKpis={{
            itemsCount: warrantyKpis.items.length,
            expiringCount: warrantyKpis.expiringCount,
            expiredCount: warrantyKpis.expiredCount,
          }}
          onClickPendingFaults={() => handleScrollToFaults('all')}
          onClickRepairSla={() => {
            setIsOverdueOpen(true)
            loadOverdueRepairs()
          }}
          onClickMaintenance={handleScrollToMaintenance}
          onClickWarranty={handleScrollToWarranty}
        />

        {/* 3. Tình trạng chiếu sáng cạnh danh sách sự cố cần xử lý ngay */}
        {/* minmax(0, …): a long unbroken line in "Cần xử lý ngay" must truncate, not widen its column past 1.7 : 1 */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-4 items-stretch">
          <div id="dashboard-charts">
            <LightingStatusCard
              barChartData={barChartData}
              donutChartData={donutChartData}
              selectedSegment={selectedSegment}
              segmentNameMap={segmentNameMap}
              totalPoles={fixtureKpis.totalPoles}
              openUnknownSegmentId={openUnknownSegmentId}
              onToggleUnknown={handleToggleUnknown}
              unassignedUnlocatedCount={
                selectedSegment === 'all' ? unlocatedPoles.filter((p) => !p.segment_id).length : 0
              }
              unknownPanel={
                openUnknownSegmentId && (
                  <UnknownPolesPanel
                    key={openUnknownSegmentId}
                    rows={unknownPoleRows}
                    hiddenCount={Math.max(
                      0,
                      (dynamicSegments.find((s) => s.id === openUnknownSegmentId)?.unknown ?? 0) - unknownPoleRows.length
                    )}
                    capped={polesCapped}
                    loading={unknownPoles.isLoading}
                    error={unknownPoles.error}
                    onRetry={() => dispatch(fetchUnknownPolesRequest(openUnknownSegmentId))}
                    onCreateSchedule={(poleIds) => handleNavigateToCreateGpsSchedule(openUnknownSegmentId, poleIds)}
                  />
                )
              }
            />
          </div>
          {/* xl: thẻ đặt absolute để chiều cao hàng chỉ theo "Tình trạng chiếu sáng"; danh sách dư thì cuộn trong thẻ */}
          <div className="relative xl:min-h-[320px]">
            <UrgentFaultsCard
              faults={urgentFaults}
              isLoaded={parts.faults.isLoaded}
              segmentNameMap={segmentNameMap}
              onCreateSchedule={handleNavigateToCreateSchedule}
            />
          </div>
        </div>

        {/* 4. Bảng sự cố */}
        <div ref={faultsTableRef} id="faults-table-card" className="scroll-mt-4">
          <FaultsTableCard
            faults={filteredFaults}
            activeTab={faultTab}
            onTabChange={setFaultTab}
            segmentNameMap={segmentNameMap}
            onSelectFault={setSelectedFault}
            highlightFaultId={highlightedFaultId}
            onNavigateToCreateSchedule={handleNavigateToCreateSchedule}
            totalCount={segmentFaults.length}
            blackoutCount={faultTypeCounts.blackout}
            dimCount={faultTypeCounts.dim}
            offlineCount={faultTypeCounts.offline}
          />
        </div>

        {/* 4.2. Báo cáo QR của người dân và kết quả CV ON/OFF trên ảnh */}
        <CitizenScreeningCard
          stats={citizenScreeningScope === selectedSegment ? citizenScreening : null}
          loading={citizenScreeningLoading || citizenScreeningScope !== selectedSegment}
          selectedSegment={selectedSegment}
          segmentNameMap={segmentNameMap}
        />

        {/* 4.5. Giám sát thiết bị IoT (1 Card gọn: Donut + Biểu đồ đường) */}
        <IotDiagnosticsCard
          summary={filteredIotSummary}
          servers={iotServers}
          iotLastUpdated={iotLastUpdated}
          loading={loading}
        />

        {/* 5. Bảo dưỡng tủ, node và bảo hành bóng đèn */}
        <div ref={warrantyTableRef} id="warranty-table-card" className="scroll-mt-4">
          <OpsCard
            index={4}
            title="Bảo hành và bảo dưỡng"
            description={
              careTab === 'warranty'
                ? `Chỉ hiển thị bóng hết hạn hoặc sắp hết trong vòng ${WARRANTY_EXPIRING_WITHIN_DAYS} ngày`
                : `Chỉ hiển thị tủ điện, IoT node quá hạn, đến hạn trong vòng ${MAINTENANCE_SOON_DAYS} ngày hoặc đang có phiếu`
            }
            actions={
              <OpsTabs
                value={careTab}
                onChange={setCareTab}
                items={[
                  {
                    key: 'maintenance',
                    label: 'Bảo dưỡng tủ, node',
                    count: maintenance.isLoaded ? maintenance.items.length : undefined,
                  },
                  { key: 'warranty', label: 'Bảo hành bóng đèn', count: warrantyKpis.items.length },
                ]}
              />
            }
            flush
          >
            {careTab === 'warranty' ? (
              <WarrantyTableCard
                // đổi tuyến thì tìm kiếm và số trang của thẻ bắt đầu lại
                key={selectedSegment}
                items={warrantyKpis.items}
                activeTab={warrantyTab}
                onTabChange={setWarrantyTab}
                segmentNameMap={segmentNameMap}
              />
            ) : (
              <MaintenanceTableCard isSegmentFiltered={selectedSegment !== 'all'} onCreate={setMaintenancePrefill} />
            )}
          </OpsCard>
        </div>
      </div>

      {/* Tạo lịch bảo dưỡng ngay trên Dashboard; để ngoài thẻ vì thẻ có hiệu ứng dịch chuyển làm lệch lớp phủ */}
      {maintenancePrefill && <MaintenanceCreateDialog prefill={maintenancePrefill} onClose={closeMaintenanceForm} />}

      {/* Modal xem chi tiết sự cố */}
      <FaultDetailModal
        fault={selectedFault}
        onClose={() => setSelectedFault(null)}
        segmentNameMap={segmentNameMap}
        onNavigateToCreateSchedule={handleNavigateToCreateSchedule}
      />

      {/* Phiếu sửa chữa quá hạn: bấm một phiếu thì mở đúng phiếu đó trên trang Lịch làm việc */}
      <OverdueRepairsModal
        isOpen={isOverdueOpen}
        onClose={() => setIsOverdueOpen(false)}
        sla={repairSlaSummary}
        rows={overdueRepairs}
        loading={openRepairs.isLoading}
        error={openRepairs.error}
        scopeName={selectedSegment === 'all' ? 'tất cả tuyến' : segmentNameMap[selectedSegment] || selectedSegment}
        segmentNameMap={segmentNameMap}
        onRetry={loadOverdueRepairs}
        onOpenOrder={(workOrderId) => navigate(workOrderPath(workOrderId))}
      />

      {/* Hộp thoại xuất báo cáo PDF / gửi email */}
      <DashboardReportModal
        isOpen={reportOpenedAt !== null}
        onClose={() => setReportOpenedAt(null)}
        data={reportData}
        communeId={currentUser?.commune_ids?.[0] || ''}
        segmentId={selectedSegment === 'all' ? null : selectedSegment}
        segments={segmentsList}
        onSegmentChange={setSelectedSegment}
        periodChoice={periodChoice}
        onPeriodChange={setPeriodChoice}
        dataLoading={
          loading ||
          (period !== null && !periodData) ||
          openRepairs.isLoading ||
          (!maintenance.isLoaded && !maintenance.error)
        }
      />
    </div>
  )
}
