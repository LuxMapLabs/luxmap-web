import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { NOTIFICATION_TARGET_PARAMS } from '../../utils/notifications/notificationRoute'
import type { RootState, AppDispatch } from '../../redux/store'
import {
  fetchDashboardDataRequest,
  fetchDashboardIotRequest,
  fetchCitizenScreeningRequest,
  fetchRepairSlaRequest,
  fetchOpenOrdersRequest,
  fetchUnknownPolesRequest,
  fetchUnknownPoleListRequest,
  fetchDashboardMaintenanceRequest,
} from '../../feature/dashboard/dashboardSlice'
import type { FaultItem } from '../../types/faults/faults'
import { summarizeLabels } from '../../utils/work-schedule/dispatchNote'
import {
  MAX_FAULTS_PER_ORDER,
  buildFaultPrefill,
  buildSegmentFaultsPrefill,
  type CreateSchedulePrefill,
} from '../../utils/work-schedule/createSchedule'
import { usePoleCode } from '../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../hooks/assets/useAssetCodes'
import { useSegmentDashboardData } from '../../hooks/dashboard/useSegmentDashboardData'
import { CreateScheduleDialog } from '../work-schedule/components/CreateScheduleDialog'

import { DashboardToolbar } from './components/DashboardToolbar'
import { DashboardKpiCards } from './components/DashboardKpiCards'
import { LightingStatusCard } from './components/DashboardCharts'
import { WarrantyTableCard, type WarrantyFilter } from './components/WarrantyTableCard'
import { MaintenanceTableCard, type MaintenancePrefill } from './components/MaintenanceTableCard'
import { MaintenanceCreateDialog } from './components/MaintenanceCreateDialog'
import { OpsCard } from '../../components/ops/OpsCard'
import { OpsTabs } from '../../components/ops/OpsTabs'
import { FaultsTableCard, type FaultsTab } from './components/FaultsTableCard'
import { UnknownPolesPanel } from './components/UnknownPolesPanel'
import { UrgentFaultsCard } from './components/UrgentFaultsCard'
import { OverdueOrdersModal } from './components/OverdueOrdersModal'
import { DataIssueBanner } from './components/DataIssueBanner'
import { FaultDetailModal } from './components/FaultDetailModal'
import { CitizenPoleReportPicker } from './components/CitizenPoleReportPicker'
import { CitizenPoleReviewModal } from './components/CitizenPoleReviewModal'
import { IotDiagnosticsCard } from './components/IotDiagnosticsCard'
import { countFaultTypes, faultTypeGroup } from '../../utils/dashboard/dashboardDisplay'
import { CitizenScreeningCard } from './components/CitizenScreeningCard'
import { DashboardReportDialog } from './components/report/DashboardReportDialog'
import { MAX_POLES_PER_GPS_ORDER, buildUnknownPoleRows } from '../../utils/dashboard/unknownPoles'
import { longStalePartLabels, missingPartLabels } from '../../utils/dashboard/dashboardParts'
import { summarizeRepairSla } from '../../utils/dashboard/repairSla'
import { listOverdueOrders } from '../../utils/dashboard/overdueOrders'
import { WorkSchedulePage } from '../work-schedule/WorkSchedulePage'
import { useCitizenPoleActions } from './useCitizenPoleActions'
import { CitizenPoleFaultPicker } from './components/CitizenPoleFaultPicker'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'
import { MAINTENANCE_SOON_DAYS, countMaintenanceDue } from '../../utils/dashboard/maintenanceList'
import { isAdminHandledFault } from '../../utils/faults/adminReport'
import { planSegmentFaults, type SegmentFaultPlan } from '../../utils/faults/faultyPoles'
import { getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'

export const CITIZEN_SCREENING_REFRESH_MS = 60_000
/**
 * Backend không đẩy tin: kỹ sư báo hoàn thành trên điện thoại thì Dashboard thấy sau tối đa từng này.
 * Thao tác trên web đã làm mới bảng ngay, nên nhịp này chỉ để bắt thay đổi từ mobile; mỗi lượt đọc toàn bộ danh sách
 */
export const MAINTENANCE_REFRESH_MS = 60_000

export const ManagerDashboardPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>()

  // Refs cuộn mượt đến các bảng/biểu đồ tương ứng khi click thẻ KPI
  const faultsTableRef = useRef<HTMLDivElement>(null)
  const warrantyTableRef = useRef<HTMLDivElement>(null)

  // Redux Global State (được quản lý và nạp bởi Redux-Saga)
  const {
    segmentsList,
    faultsList,
    faultyPoles,
    iotServers,
    unlocatedPoles,
    iotLastUpdated,
    citizenScreening,
    citizenScreeningScope,
    citizenScreeningLoading,
    repairSla,
    repairSlaScope,
    openOrders,
    unknownPoles,
    unknownPoleList,
    fixtureStatusRows,
    maintenance,
    parts,
    loading,
  } = useSelector((state: RootState) => state.dashboard)

  // State Filters
  const [selectedSegment, setSelectedSegment] = useState<string>('all')
  const {
    segmentNameMap,
    dynamicSegments,
    fixtureKpis,
    warrantyKpis,
    filteredIotSummary,
    segmentFaults,
    openFaultKpis,
    urgentFaults,
  } = useSegmentDashboardData(selectedSegment)
  const [faultTab, setFaultTab] = useState<FaultsTab>('all')
  const [warrantyTab, setWarrantyTab] = useState<WarrantyFilter>('all')

  const [careTab, setCareTab] = useState<'maintenance' | 'warranty'>('maintenance')

  // Modal State
  const [maintenancePrefill, setMaintenancePrefill] = useState<MaintenancePrefill | null>(null)
  const closeMaintenanceForm = useCallback(() => setMaintenancePrefill(null), [])
  const [openedMaintenanceOrder, setOpenedMaintenanceOrder] = useState<string | null>(null)
  const [schedulePrefill, setSchedulePrefill] = useState<CreateSchedulePrefill | null>(null)
  const poleCode = usePoleCode()
  const { cabinetCode, feederCode } = useAssetCodes()
  const [selectedFault, setSelectedFault] = useState<FaultItem | null>(null)
  // Modal đang mở theo bản mới nhất sau mỗi lần tải lại; sự cố rời khỏi danh sách thì giữ bản lúc mở
  const openedFault = selectedFault
    ? faultsList.find((f) => f.fault_id === selectedFault.fault_id) ?? selectedFault
    : null
  // Thời điểm mở hộp thoại xuất báo cáo; null = đang đóng
  const [reportOpenedAt, setReportOpenedAt] = useState<Date | null>(null)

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

  // Tuyến đang tải danh sách cột chưa quét để mở form; mở form khác thì bỏ lượt chờ này
  const [pendingUnknownSegmentId, setPendingUnknownSegmentId] = useState<string | null>(null)
  const openSchedule = (prefill: CreateSchedulePrefill) => {
    setPendingUnknownSegmentId(null)
    setSchedulePrefill(prefill)
  }

  // Mở form tạo phiếu ngay trên Dashboard (hỗ trợ cả sự cố cột/tuyến lẫn tự động gom các sự cố IoT chưa phân lịch của cùng Node)
  const handleCreateSchedule = (fault: FaultItem) => {
    // Sự cố do Admin sửa: mở chi tiết để xem tiến độ hoặc bấm "Liên hệ Admin", không tạo lịch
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

    openSchedule(
      buildFaultPrefill(fault, targetTaskKind, groupedFaultIds, combinedNote, { poleCode, cabinetCode, feederCode })
    )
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

  // Phiếu sửa chữa đúng hạn và phiếu chưa xong: tải theo tuyến đang lọc và khi quay lại tab (không làm mới theo nhịp)
  const loadRepairSla = useCallback(() => {
    dispatch(fetchRepairSlaRequest(selectedSegment === 'all' ? null : selectedSegment))
  }, [dispatch, selectedSegment])
  const loadOverdueOrders = useCallback(() => {
    loadRepairSla()
    dispatch(fetchOpenOrdersRequest(selectedSegment === 'all' ? null : selectedSegment))
  }, [dispatch, loadRepairSla, selectedSegment])

  useEffect(() => {
    loadOverdueOrders()
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadOverdueOrders()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [loadOverdueOrders])

  const refreshCitizenScreening = useCallback(() => {
    dispatch(fetchCitizenScreeningRequest(selectedSegment === 'all' ? null : selectedSegment))
  }, [dispatch, selectedSegment])

  const closeMaintenanceOrder = useCallback(() => {
    setOpenedMaintenanceOrder(null)
    dispatch(fetchDashboardMaintenanceRequest())
    dispatch(fetchDashboardDataRequest())
    loadOverdueOrders()
    refreshCitizenScreening()
  }, [dispatch, loadOverdueOrders, refreshCitizenScreening])

  // Bấm một dòng ở bảng cột bị báo: mở sự cố, phiếu hoặc hàng chờ của cột đó
  const citizenPole = useCitizenPoleActions({
    openFault: setSelectedFault,
    openOrder: setOpenedMaintenanceOrder,
    refresh: refreshCitizenScreening,
  })

  const currentRepairSla = repairSlaScope === selectedSegment ? repairSla : null
  const repairSlaSummary = useMemo(
    () => (currentRepairSla ? summarizeRepairSla(currentRepairSla) : null),
    [currentRepairSla]
  )

  const [isOverdueOpen, setIsOverdueOpen] = useState(false)
  const overdueOrders = useMemo(
    () => listOverdueOrders(openOrders.items, selectedSegment === 'all' ? null : selectedSegment),
    [openOrders.items, selectedSegment]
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
      ...(fixtureKpis.totalDim > 0 ? [{ name: 'Sáng yếu', value: fixtureKpis.totalDim, color: '#f59e0b' }] : []),
      { name: 'Mất sáng', value: fixtureKpis.totalOut, color: '#ef4444' },
      { name: 'Chưa quét', value: fixtureKpis.totalUnknown, color: '#cbd5e1' },
    ]
  }, [fixtureKpis])

  // KPI bảo dưỡng tủ, node: tính cho cả xã vì tủ và node không gắn theo tuyến
  const maintenanceKpis = useMemo(
    () => ({ ...countMaintenanceDue(maintenance.items, getLocalTodayYmd()), isLoaded: maintenance.isLoaded }),
    [maintenance.items, maintenance.isLoaded]
  )

  const faultTypeCounts = useMemo(() => countFaultTypes(segmentFaults), [segmentFaults])

  // Cột mất sáng / sáng yếu của từng tuyến: bao nhiêu cột đã có phiếu, bao nhiêu cột lập lịch được ngay
  const faultPlans = useMemo(() => {
    if (!parts.faults.isLoaded) return null
    return Object.fromEntries(
      barChartData.map(({ id }) => [
        id,
        {
          lamp_out: planSegmentFaults(id, 'lamp_out', faultsList, faultyPoles),
          lamp_dim: planSegmentFaults(id, 'lamp_dim', faultsList, faultyPoles),
        },
      ])
    )
  }, [parts.faults.isLoaded, barChartData, faultsList, faultyPoles])

  // Nút cạnh số cột mất sáng / sáng yếu của một tuyến
  const handleSegmentFaultAction = (
    segmentId: string,
    faultType: 'lamp_out' | 'lamp_dim',
    action: SegmentFaultPlan['action']
  ) => {
    const label = faultType === 'lamp_out' ? 'mất sáng' : 'sáng yếu'
    const segmentName = segmentNameMap[segmentId] || segmentId
    // Nhiều phiếu thì thẻ đã cho chọn, tới đây luôn là một phiếu
    if (action.kind === 'view') {
      setOpenedMaintenanceOrder(action.workOrderIds[0])
      return
    }
    // Đếm theo trạng thái cột nên có thể có cột hỏng mà chưa ai ghi nhận sự cố: đi khảo sát mới có sự cố để sửa
    const result = buildSegmentFaultsPrefill(segmentId, segmentName, faultType, faultsList)
    if (!result) {
      openSchedule({ initialPhase: 'survey', initialSegmentId: segmentId })
      return
    }
    openSchedule(result.prefill)
    if (result.remaining > 0) {
      toast.warning(`Mỗi phiếu tối đa ${MAX_FAULTS_PER_ORDER} sự cố, còn ${result.remaining} sự cố để phiếu sau.`)
    }
    if (result.needsInspection > 0) {
      toast.info(
        `Còn ${result.needsInspection} sự cố ${label} phải kiểm tra trước nên chưa gộp vào phiếu sửa chữa này. Tạo xong, bấm lại để lập phiếu kiểm tra.`
      )
    }
  }

  // Bấm "chưa quét": tải danh sách cột của tuyến, tải xong thì mở form chọn sẵn các cột chưa có phiếu
  const handleScheduleUnknown = (segmentId: string) => {
    setPendingUnknownSegmentId(segmentId)
    dispatch(fetchUnknownPolesRequest(segmentId))
  }
  useEffect(() => {
    if (!pendingUnknownSegmentId || unknownPoles.segmentId !== pendingUnknownSegmentId || unknownPoles.isLoading) return
    const segmentId = pendingUnknownSegmentId
    setPendingUnknownSegmentId(null)
    if (unknownPoles.error) {
      toast.error('Không tải được danh sách cột chưa quét. Vui lòng bấm lại.')
      return
    }
    const rows = buildUnknownPoleRows(unknownPoles.unlocatedPoleIds, unknownPoles.locatedPoleIds, unknownPoles.busyPoleIds)
    if (rows.length === 0) {
      toast.info('Tuyến này không còn cột chưa quét. Đang cập nhật lại số liệu.')
      dispatch(fetchDashboardDataRequest())
      return
    }
    const freePoleIds = rows.filter((r) => !r.busy).map((r) => r.poleId)
    if (freePoleIds.length === 0) {
      toast.info('Các cột chưa quét trên tuyến này đều đang có phiếu cập nhật.')
      return
    }
    setSchedulePrefill({
      initialPhase: 'pole_gps_update',
      initialSegmentId: segmentId,
      initialPoleIds: freePoleIds.slice(0, MAX_POLES_PER_GPS_ORDER),
    })
    const busyCount = rows.length - freePoleIds.length
    if (freePoleIds.length > MAX_POLES_PER_GPS_ORDER) {
      toast.warning(`Mỗi phiếu tối đa ${MAX_POLES_PER_GPS_ORDER} cột, còn ${freePoleIds.length - MAX_POLES_PER_GPS_ORDER} cột để phiếu sau.`)
    } else if (busyCount > 0) {
      toast.info(`Đã bỏ qua ${busyCount} cột đang có phiếu cập nhật.`)
    }
  }, [pendingUnknownSegmentId, unknownPoles, dispatch])

  // Tab "Cột chưa quét": tải khi mở tab, tách khỏi danh sách sự cố
  useEffect(() => {
    if (faultTab === 'unknown') dispatch(fetchUnknownPoleListRequest())
  }, [faultTab, dispatch])
  const scopedUnknownPoles = useMemo(
    () =>
      selectedSegment === 'all'
        ? unknownPoleList.poles
        : unknownPoleList.poles.filter((p) => p.segmentId === selectedSegment),
    [unknownPoleList.poles, selectedSegment]
  )
  // Chưa mở tab thì lấy số của backend, kể cả cột chưa gán tuyến
  const unknownCount = unknownPoleList.isLoaded
    ? scopedUnknownPoles.length
    : selectedSegment === 'all'
    ? fixtureStatusRows.reduce((sum, r) => sum + r.unknown, 0)
    : fixtureKpis.totalUnknown
  const handleScheduleUnknownPoles = (segmentId: string, poleIds: string[]) => {
    openSchedule({
      initialPhase: 'pole_gps_update',
      initialSegmentId: segmentId,
      initialPoleIds: poleIds.slice(0, MAX_POLES_PER_GPS_ORDER),
    })
    if (poleIds.length > MAX_POLES_PER_GPS_ORDER) {
      toast.warning(`Mỗi phiếu tối đa ${MAX_POLES_PER_GPS_ORDER} cột, còn ${poleIds.length - MAX_POLES_PER_GPS_ORDER} cột để phiếu sau.`)
    }
  }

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

        {/* 2. Dải 4 Thẻ KPI (Click để cuộn xuống bảng tương ứng; thẻ phiếu quá hạn mở danh sách) */}
        <DashboardKpiCards
          openFaultKpis={openFaultKpis}
          faultsPart={parts.faults}
          warrantyPart={parts.warranty}
          repairSla={repairSlaSummary}
          overdueKpis={
            openOrders.isLoaded && openOrders.scope === selectedSegment
              ? { overdue: overdueOrders.length, open: openOrders.items.length }
              : null
          }
          overdueError={openOrders.error}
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
            loadOverdueOrders()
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
              loadingUnknownSegmentId={pendingUnknownSegmentId}
              onScheduleUnknown={handleScheduleUnknown}
              faultPlans={faultPlans}
              onFaultAction={handleSegmentFaultAction}
              unassignedUnlocatedCount={
                selectedSegment === 'all' ? unlocatedPoles.filter((p) => !p.segment_id).length : 0
              }
            />
          </div>
          {/* xl: thẻ đặt absolute để chiều cao hàng chỉ theo "Tình trạng chiếu sáng"; danh sách dư thì cuộn trong thẻ */}
          <div className="relative xl:min-h-[320px]">
            <UrgentFaultsCard
              faults={urgentFaults}
              isLoaded={parts.faults.isLoaded}
              segmentNameMap={segmentNameMap}
              onCreateSchedule={handleCreateSchedule}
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
            onNavigateToCreateSchedule={handleCreateSchedule}
            totalCount={segmentFaults.length}
            blackoutCount={faultTypeCounts.blackout}
            offlineCount={faultTypeCounts.offline}
            unknownCount={unknownCount}
            unknownPanel={
              <UnknownPolesPanel
                poles={scopedUnknownPoles}
                segmentNameMap={segmentNameMap}
                isLoaded={unknownPoleList.isLoaded}
                isLoading={unknownPoleList.isLoading}
                error={unknownPoleList.error}
                onRetry={() => dispatch(fetchUnknownPoleListRequest())}
                onSchedule={handleScheduleUnknownPoles}
              />
            }
          />
        </div>

        {/* 4.2. Báo cáo QR của người dân và kết quả CV ON/OFF trên ảnh */}
        <CitizenScreeningCard
          stats={citizenScreeningScope === selectedSegment ? citizenScreening : null}
          loading={citizenScreeningLoading || citizenScreeningScope !== selectedSegment}
          selectedSegment={selectedSegment}
          segmentNameMap={segmentNameMap}
          onOpenPole={citizenPole.openPole}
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
              <MaintenanceTableCard
                isSegmentFiltered={selectedSegment !== 'all'}
                onCreate={setMaintenancePrefill}
                onOpenOrder={setOpenedMaintenanceOrder}
              />
            )}
          </OpsCard>
        </div>
      </div>

      {/* Tạo lịch bảo dưỡng ngay trên Dashboard; để ngoài thẻ vì thẻ có hiệu ứng dịch chuyển làm lệch lớp phủ */}
      {maintenancePrefill && <MaintenanceCreateDialog prefill={maintenancePrefill} onClose={closeMaintenanceForm} />}

      {/* Tạo phiếu kiểm tra, sửa chữa, cập nhật vị trí cột ngay trên Dashboard */}
      {schedulePrefill && (
        <CreateScheduleDialog isOpen prefill={schedulePrefill} onClose={() => setSchedulePrefill(null)} />
      )}

      {citizenPole.choices && (
        <CitizenPoleFaultPicker
          faults={citizenPole.choices.faults}
          onPick={(fault) => citizenPole.openChoice(citizenPole.choices!.state, fault)}
          onClose={citizenPole.closeChoices}
        />
      )}

      {citizenPole.reportChoices && (
        <CitizenPoleReportPicker
          reports={citizenPole.reportChoices}
          onPick={citizenPole.openReport}
          onClose={citizenPole.closeReportChoices}
        />
      )}

      {/* Duyệt báo cáo công dân của cột ngay tại đây; quyết định xong thì tải lại số liệu */}
      <CitizenPoleReviewModal onDecided={refreshCitizenScreening} />

      {/* Modal xem chi tiết sự cố */}
      <FaultDetailModal
        fault={openedFault}
        onClose={() => setSelectedFault(null)}
        segmentNameMap={segmentNameMap}
        onNavigateToCreateSchedule={handleCreateSchedule}
      />

      {/* Phiếu mở ngay tại đây; đóng thì tải lại số liệu vì có thể vừa duyệt / trả phiếu */}
      {openedMaintenanceOrder && (
        <WorkSchedulePage
          key={openedMaintenanceOrder}
          embeddedOrder={{ workOrderId: openedMaintenanceOrder, onClose: closeMaintenanceOrder }}
        />
      )}
      {/* Phiếu quá hạn: bấm một phiếu thì đóng danh sách và mở phiếu đó */}
      <OverdueOrdersModal
        isOpen={isOverdueOpen}
        onClose={() => setIsOverdueOpen(false)}
        sla={repairSlaSummary}
        rows={overdueOrders}
        loading={openOrders.isLoading}
        error={openOrders.error}
        scopeName={selectedSegment === 'all' ? 'tất cả tuyến' : segmentNameMap[selectedSegment] || selectedSegment}
        segmentNameMap={segmentNameMap}
        onRetry={loadOverdueOrders}
        onOpenOrder={(workOrderId) => {
          setIsOverdueOpen(false)
          setOpenedMaintenanceOrder(workOrderId)
        }}
      />

      {/* Hộp thoại xuất báo cáo PDF / gửi email */}
      {reportOpenedAt && (
        <DashboardReportDialog
          openedAt={reportOpenedAt}
          initialSegment={selectedSegment}
          onClose={() => setReportOpenedAt(null)}
        />
      )}
    </div>
  )
}
