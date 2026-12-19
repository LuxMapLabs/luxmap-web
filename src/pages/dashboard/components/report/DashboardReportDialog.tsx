import React, { useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from '../../../../redux/store'
import { fetchReportScopeRequest } from '../../../../feature/dashboard/dashboardSlice'
import { useSegmentDashboardData } from '../../../../hooks/dashboard/useSegmentDashboardData'
import { defaultSourceOf, sourceOf } from '../../../../utils/dashboard/citizenScreening'
import { classifyNodeGroup, countFaultTypes } from '../../../../utils/dashboard/dashboardDisplay'
import { stalePartLabels } from '../../../../utils/dashboard/dashboardParts'
import { countMaintenanceDue } from '../../../../utils/dashboard/maintenanceList'
import { listOverdueRepairs, summarizeRepairSla } from '../../../../utils/dashboard/repairSla'
import { isOpenFault } from '../../../../utils/faults/adminReport'
import { getLocalTodayYmd } from '../../../../utils/work-schedule/scheduleRules'
import { DashboardReportModal } from './DashboardReportModal'
import {
  OVERDUE_REPAIRS_IN_REPORT,
  URGENT_FAULTS_IN_REPORT,
  type DashboardReportData,
} from './DashboardReportTemplate'

interface DashboardReportDialogProps {
  openedAt: Date
  /** Tuyến dashboard đang lọc lúc mở: báo cáo bắt đầu từ tuyến này, sau đó chọn riêng */
  initialSegment: string
  onClose: () => void
}

/** Gom số liệu cho báo cáo PDF theo tuyến chọn trong hộp thoại, không đụng tới bộ lọc của dashboard */
export const DashboardReportDialog: React.FC<DashboardReportDialogProps> = ({ openedAt, initialSegment, onClose }) => {
  const dispatch = useDispatch<AppDispatch>()
  const [segment, setSegment] = useState(initialSegment)
  const currentUser = useSelector((state: RootState) => state.auth.user)
  const { segmentsList, unlocatedPoleSegments, polesCapped, maintenance, parts, reportScope, loading } = useSelector(
    (state: RootState) => state.dashboard
  )
  const {
    segmentNameMap,
    dynamicSegments,
    fixtureKpis,
    warrantyKpis,
    filteredIotSummary,
    segmentFaults,
    openFaultKpis,
    unassignedFaults,
    unlocatedPoleCount,
  } = useSegmentDashboardData(segment)

  useEffect(() => {
    dispatch(fetchReportScopeRequest(segment === 'all' ? null : segment))
  }, [dispatch, segment])

  const maintenanceKpis = useMemo(
    () => ({ ...countMaintenanceDue(maintenance.items, getLocalTodayYmd()), isLoaded: maintenance.isLoaded }),
    [maintenance.items, maintenance.isLoaded]
  )
  // Không gửi `to` thì backend trả `to` = đêm nay, chính là mốc nó dùng để tính quá hạn
  const overdueRepairs = useMemo(
    () =>
      reportScope.openRepairs &&
      listOverdueRepairs(
        reportScope.openRepairs,
        reportScope.repairSla?.to ?? getLocalTodayYmd(),
        segment === 'all' ? null : segment
      ),
    [reportScope.openRepairs, reportScope.repairSla?.to, segment]
  )

  const data: DashboardReportData = useMemo(() => {
    const iotCounts = { total: filteredIotSummary.length, normal: 0, anomaly: 0, stale: 0, nodata: 0 }
    filteredIotSummary.forEach((node) => {
      iotCounts[classifyNodeGroup(node)] += 1
    })
    const screening = reportScope.citizenScreening
    const segments =
      segment === 'all' ? dynamicSegments : dynamicSegments.filter((s) => s.id === segment)

    return {
      communeName: currentUser?.communes?.[0]?.name || '',
      scopeLabel:
        segment === 'all' ? 'Tất cả các tuyến' : segmentNameMap[segment] || segment,
      preparedBy: currentUser?.full_name || currentUser?.username || '',
      generatedAt: openedAt,
      missing: {
        lighting: !parts.segments.isLoaded || !parts.fixtures.isLoaded,
        faults: !parts.faults.isLoaded,
        unlocated: !parts.unlocated.isLoaded,
        // Lọc IoT theo tuyến cần biết tuyến có những mạch nào
        iot: !parts.iot.isLoaded || (segment !== 'all' && !parts.feeders.isLoaded),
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
        ? { overdue: maintenanceKpis.overdue, soon: maintenanceKpis.soon, isWholeCommune: segment !== 'all' }
        : null,
      repairSla: reportScope.repairSla ? summarizeRepairSla(reportScope.repairSla) : null,
      overdueRepairs: overdueRepairs === null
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
    reportScope,
    segment,
    currentUser,
    segmentNameMap,
    openedAt,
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
    overdueRepairs,
    warrantyKpis,
  ])

  return (
    <DashboardReportModal
      isOpen
      onClose={onClose}
      data={data}
      communeId={currentUser?.commune_ids?.[0] || ''}
      segmentId={segment === 'all' ? null : segment}
      segments={segmentsList}
      onSegmentChange={setSegment}
      dataLoading={
        loading ||
        reportScope.isLoading ||
        reportScope.scope !== segment ||
        (!maintenance.isLoaded && !maintenance.error)
      }
    />
  )
}
