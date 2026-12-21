import { useMemo } from 'react'
import { useSelector } from 'react-redux'
import type { RootState } from '../../redux/rootReducer'
import type { FaultItem } from '../../types/faults/faults'
import { getFaultProgressInfo } from '../../pages/dashboard/components/FaultsTableCard'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'
import { isOpenFault } from '../../utils/faults/adminReport'
import { waitingSince } from '../../utils/dashboard/dashboardDisplay'

/**
 * Số liệu dashboard của một phạm vi (`all` hoặc segment_id), tính từ dữ liệu đã tải trong store.
 * Trang dashboard và hộp thoại xuất báo cáo cùng dùng, mỗi nơi giữ tuyến đang chọn riêng.
 */
export function useSegmentDashboardData(selectedSegment: string) {
  const {
    segmentsList,
    warrantyList,
    faultsList,
    fixtureStatusRows,
    iotSummary,
    segmentFeederMap,
    unlocatedPoleSegments,
  } = useSelector((state: RootState) => state.dashboard)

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

        // 3. Cùng mức ưu tiên: sự cố nào chờ lâu nhất ưu tiên lên trước
        const sa = waitingSince(a)
        const sb = waitingSince(b)
        const ta = sa ? Date.parse(sa) : Number.MAX_SAFE_INTEGER
        const tb = sb ? Date.parse(sb) : Number.MAX_SAFE_INTEGER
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

  return {
    segmentNameMap,
    dynamicSegments,
    fixtureKpis,
    warrantyKpis,
    filteredIotSummary,
    segmentFaults,
    openFaultKpis,
    urgentFaults,
    unassignedFaults,
    unlocatedPoleCount,
  }
}
