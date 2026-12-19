import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from '../../redux/store'
import {
  fetchCitizenScreeningRequest,
  fetchDashboardDataRequest,
  fetchOpenOrdersRequest,
  fetchRepairSlaRequest,
} from '../../feature/dashboard/dashboardSlice'
import { exportSuperiorCsvRequest, fetchSuperiorWorkOrdersRequest } from '../../feature/dashboard/superiorDashboardSlice'
import { useSegmentDashboardData } from '../../hooks/dashboard/useSegmentDashboardData'
import { defaultSourceOf, sourceOf } from '../../utils/dashboard/citizenScreening'
import { classifyNodeGroup } from '../../utils/dashboard/dashboardDisplay'
import { isOpenFault } from '../../utils/faults/adminReport'
import type { FaultType, TaskKind } from '../../types/common/enums'
import { longStalePartLabels, missingPartLabels } from '../../utils/dashboard/dashboardParts'
import { summarizeRepairSla } from '../../utils/dashboard/repairSla'
import { listOverdueOrders } from '../../utils/dashboard/overdueOrders'
import { DataIssueBanner } from '../dashboard/components/DataIssueBanner'
import { SuperiorToolbar, type SuperiorCsvExportType } from './components/SuperiorToolbar'
import { SuperiorKpiGrid, type SuperiorKpi } from './components/SuperiorKpiGrid'
import { SuperiorOverview, type WorkOrderRow } from './components/SuperiorOverview'

/** Cùng kỳ 30 đêm với dashboard Quản lý để hai bên ra cùng một số */
const PERIOD_DAYS = 30

const COLORS = { blue: '#8FB8DA', indigo: '#A6B4F0', green: '#7CCBA2', amber: '#F2C46B', rose: '#EE8B8B', slate: '#CBD5E1' }

/** Tách sự cố mạch điện khỏi sự cố đèn và thiết bị, để cấp trên thấy lỗi nằm ở đâu */
const FAULT_GROUPS: { label: string; color: string; types: FaultType[] }[] = [
  { label: 'Đèn mất sáng', color: COLORS.rose, types: ['lamp_out'] },
  { label: 'Đèn sáng yếu', color: COLORS.amber, types: ['lamp_dim', 'runtime_decline'] },
  { label: 'Mạch điện', color: COLORS.blue, types: ['segment_outage', 'voltage_anomaly', 'current_anomaly'] },
  { label: 'Thiết bị IoT', color: COLORS.indigo, types: ['node_offline', 'iot_hardware_fault'] },
]

const TASK_KINDS: [TaskKind, string][] = [
  ['survey', 'Khảo sát'],
  ['inspection', 'Kiểm tra'],
  ['repair', 'Sửa chữa'],
  ['maintenance', 'Bảo dưỡng'],
]

/**
 * Tổng quan cho Cấp giám sát: chỉ xem, không có thao tác.
 * Dùng chung dữ liệu và cách tính với dashboard Quản lý; chi tiết nằm ở bên Quản lý.
 */
export const SuperiorDashboardPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>()
  const user = useSelector((state: RootState) => state.auth.user)
  const {
    segmentsList,
    parts,
    loading,
    repairSla,
    repairSlaScope,
    openOrders,
    citizenScreening,
    citizenScreeningScope,
  } = useSelector((state: RootState) => state.dashboard)

  const [segment, setSegment] = useState('all')
  const {
    dynamicSegments,
    fixtureKpis,
    warrantyKpis,
    openFaultKpis,
    segmentFaults,
    filteredIotSummary,
    unlocatedPoleCount,
  } =
    useSegmentDashboardData(segment)
  const workOrders = useSelector((state: RootState) => state.superiorDashboard.workOrders)

  const load = useCallback(() => {
    const segmentId = segment === 'all' ? null : segment
    dispatch(fetchRepairSlaRequest(segmentId))
    dispatch(fetchOpenOrdersRequest(segmentId))
    dispatch(fetchCitizenScreeningRequest(segmentId))
    dispatch(fetchSuperiorWorkOrdersRequest(segmentId))
  }, [dispatch, segment])
  const loadCommune = useCallback(() => dispatch(fetchDashboardDataRequest()), [dispatch])
  useEffect(() => {
    loadCommune()
  }, [loadCommune])
  useEffect(() => load(), [load])
  const refresh = () => {
    loadCommune()
    load()
  }

  const [isFullscreen, setIsFullscreen] = useState(false)
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }
  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  const commune = user?.communes?.[0]
  const handleExportCsv = (types: SuperiorCsvExportType[]) => {
    dispatch(
      exportSuperiorCsvRequest({
        types,
        communeId: user?.commune_ids?.[0] || commune?.commune_id || '',
        communeCode: commune?.commune_id || '',
        segmentId: segment === 'all' ? null : segment,
        periodDays: PERIOD_DAYS,
      })
    )
  }

  const repair = useMemo(
    () => (repairSla && repairSlaScope === segment ? summarizeRepairSla(repairSla) : null),
    [repairSla, repairSlaScope, segment]
  )

  // Cùng luật quá hạn với dashboard Quản lý, chỉ lấy phiếu sửa chữa cho khớp với khối sửa chữa
  const overdueRepairs =
    openOrders.isLoaded && openOrders.scope === segment
      ? listOverdueOrders(openOrders.items, segment === 'all' ? null : segment).filter(
          (row) => row.order.task_kind === 'repair'
        ).length
      : null

  const warranty = parts.warranty.isLoaded ? warrantyKpis : null
  const lightingLoaded = parts.segments.isLoaded && parts.fixtures.isLoaded
  const faultsLoaded = parts.faults.isLoaded
  // Lọc IoT theo tuyến cần biết tuyến có những mạch nào
  const iotLoaded = parts.iot.isLoaded && (segment === 'all' || parts.feeders.isLoaded)

  const openFaults = segmentFaults.filter(isOpenFault)
  const byTypes = (types: FaultType[]) => openFaults.filter((f) => f.fault_type && types.includes(f.fault_type)).length
  const bySource = (channel: string) => openFaults.filter((f) => f.source_channel === channel).length
  const iotCount = (group: string) => filteredIotSummary.filter((n) => classifyNodeGroup(n) === group).length
  const screening = citizenScreeningScope === segment ? citizenScreening : null
  const citizen = screening ? sourceOf(screening, defaultSourceOf(screening)) : null

  const workRows: WorkOrderRow[] | null =
    workOrders.scope === segment && workOrders.stats
      ? TASK_KINDS.map(([kind, label]) => {
          const rows = workOrders.stats!.rows.filter((r) => r.task_kind === kind)
          const total = (key: 'open' | 'assigned' | 'in_progress' | 'done' | 'verified') =>
            rows.reduce((acc, r) => acc + r[key], 0)
          return {
            label,
            parts: [
              { label: 'Chờ giao', value: total('open'), color: COLORS.slate },
              { label: 'Đã giao', value: total('assigned'), color: COLORS.blue },
              { label: 'Đang làm', value: total('in_progress'), color: COLORS.amber },
              { label: 'Chờ nghiệm thu', value: total('done'), color: COLORS.indigo },
              { label: 'Đã nghiệm thu', value: total('verified'), color: COLORS.green },
            ],
          }
        })
      : null

  const kpis: SuperiorKpi[] = [
    {
      label: 'Cột sáng bình thường',
      value:
        lightingLoaded && fixtureKpis.totalPoles > 0
          ? `${Math.round((fixtureKpis.totalNormal / fixtureKpis.totalPoles) * 100)}%`
          : null,
      note: lightingLoaded ? `${fixtureKpis.totalNormal} trên ${fixtureKpis.totalPoles} cột` : 'Chưa có số liệu',
    },
    {
      label: 'Sự cố đang mở',
      value: faultsLoaded ? String(openFaultKpis.total) : null,
      note: faultsLoaded ? `${openFaultKpis.unassigned} chưa phân lịch` : 'Chưa có số liệu',
    },
    {
      label: 'Sửa chữa đúng hạn (30 đêm)',
      value: repair?.onTimeRate != null ? `${Math.round(repair.onTimeRate * 100)}%` : null,
      note: repair
        ? `${repair.completed} phiếu đã xong, ${overdueRepairs ?? '-'} phiếu đang quá hạn`
        : 'Chưa có số liệu',
    },
    // Hạn bảo dưỡng tủ, node không có ở đây: backend chỉ cho Quản lý đọc
    {
      label: 'Bóng đèn cần theo dõi bảo hành',
      value: warranty ? String(warranty.expiredCount + warranty.expiringCount) : null,
      note: warranty
        ? `${warranty.expiredCount} đã hết hạn, ${warranty.expiringCount} sắp hết hạn`
        : 'Chưa có số liệu',
    },
  ]

  return (
    <div className="w-full h-full min-h-0 flex-1 flex flex-col overflow-y-auto text-slate-800 custom-scrollbar">
      <div className="pt-3 pb-6 pr-1 space-y-4">
        <SuperiorToolbar
          totalPolesCount={segmentsList.reduce((sum, s) => sum + (s.pole_count || 0), 0)}
          segments={segmentsList}
          selectedSegmentId={segment}
          onSelectSegment={setSegment}
          onExportCsv={handleExportCsv}
          onRefresh={refresh}
          isRefreshing={loading}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
        />

        <DataIssueBanner
          missing={missingPartLabels(parts)}
          stale={longStalePartLabels(parts)}
          loading={loading}
          onRetry={refresh}
        />

        <SuperiorKpiGrid items={kpis} />

        <SuperiorOverview
          lighting={{
            parts: lightingLoaded
              ? [
                  { label: 'Bình thường', value: fixtureKpis.totalNormal, color: COLORS.green },
                  ...(fixtureKpis.totalDim > 0
                    ? [{ label: 'Sáng yếu', value: fixtureKpis.totalDim, color: COLORS.amber }]
                    : []),
                  { label: 'Mất sáng', value: fixtureKpis.totalOut, color: COLORS.rose },
                  { label: 'Chưa quét', value: fixtureKpis.totalUnknown, color: COLORS.slate },
                ]
              : null,
            note: parts.unlocated.isLoaded ? `${unlocatedPoleCount} cột chưa có tọa độ GPS` : undefined,
          }}
          segments={lightingLoaded ? dynamicSegments.filter((s) => segment === 'all' || s.id === segment) : null}
          faultStatus={{
            parts: faultsLoaded
              ? [
                  { label: 'Chờ xác nhận', value: openFaultKpis.detected, color: COLORS.rose },
                  { label: 'Đã xác nhận', value: openFaultKpis.confirmed, color: COLORS.amber },
                  { label: 'Đang sửa', value: openFaultKpis.inProgress, color: COLORS.blue },
                ]
              : null,
          }}
          faultType={{
            parts: faultsLoaded
              ? FAULT_GROUPS.map((g) => ({ label: g.label, color: g.color, value: byTypes(g.types) })).filter(
                  (p) => p.label !== 'Đèn sáng yếu' || p.value > 0
                )
              : null,
            note: 'Sự cố đang mở',
          }}
          faultSource={{
            parts: faultsLoaded
              ? [
                  { label: 'Khảo sát AI', value: bySource('cv'), color: COLORS.blue },
                  { label: 'Thiết bị IoT', value: bySource('iot'), color: COLORS.indigo },
                  { label: 'Hiện trường', value: bySource('field_report'), color: COLORS.green },
                ]
              : null,
            note: 'Sự cố đang mở',
          }}
          repair={{
            parts: repair && overdueRepairs !== null
              ? [
                  { label: 'Đúng hạn', value: repair.onTime, color: COLORS.green },
                  { label: 'Trễ hạn', value: repair.late, color: COLORS.amber },
                  { label: 'Đang quá hạn', value: overdueRepairs, color: COLORS.rose },
                  { label: 'Không gắn hạn', value: repair.noDueDate, color: COLORS.slate },
                ]
              : null,
            note: 'Phiếu xong trong 30 đêm và phiếu đang quá hạn',
          }}
          workOrders={workRows}
          warranty={{
            parts: warranty
              ? [
                  { label: 'Đã hết hạn', value: warranty.expiredCount, color: COLORS.rose },
                  { label: 'Sắp hết hạn', value: warranty.expiringCount, color: COLORS.amber },
                ]
              : null,
            note: 'Chỉ tính bóng đã hết hoặc sắp hết hạn',
          }}
          iot={{
            parts: iotLoaded
              ? [
                  { label: 'Bình thường', value: iotCount('normal'), color: COLORS.green },
                  { label: 'Cảnh báo', value: iotCount('anomaly'), color: COLORS.rose },
                  { label: 'Quá hạn tín hiệu', value: iotCount('stale'), color: COLORS.amber },
                  { label: 'Chưa có dữ liệu', value: iotCount('nodata'), color: COLORS.slate },
                ]
              : null,
          }}
          citizen={{
            parts: screening
              ? [
                  { label: 'Chờ duyệt', value: citizen?.by_status.pending ?? 0, color: COLORS.amber },
                  { label: 'Đã duyệt', value: citizen?.by_status.accepted ?? 0, color: COLORS.green },
                  { label: 'Gộp sự cố cũ', value: citizen?.by_status.merged ?? 0, color: COLORS.blue },
                  { label: 'Từ chối', value: citizen?.by_status.rejected ?? 0, color: COLORS.slate },
                ]
              : null,
            note: 'Gửi qua mã QR trong 30 đêm gần nhất',
          }}
        />
      </div>
    </div>
  )
}
