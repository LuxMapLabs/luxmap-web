import { useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../redux/rootReducer'
import { clearFaultList, fetchFaultListRequest } from '../../feature/faults/faultSlice'
import { isInspectionCandidate, isRepairCandidate } from '../../utils/work-schedule/nearbySegments'

/** Backend trả tối đa từng này sự cố mỗi trang */
const PAGE_SIZE = 200

export type FaultCountPhase = 'inspection' | 'repair'

/** Cùng trạng thái và bộ lọc với ô chọn cột (Kiểm tra) / chọn sự cố (Sửa chữa) để số đếm khớp danh sách chọn được */
const PHASE_CONFIG = {
  inspection: { status: 'detected,confirmed', isCandidate: isInspectionCandidate },
  repair: { status: 'confirmed,in_progress', isCandidate: isRepairCandidate },
} as const

/**
 * Số sự cố đang chờ xử lý của từng tuyến và tuyến có sự cố mới nhất, cho ô chọn tuyến của form Tạo sự vụ.
 * Tải một trang sự cố cả xã (mới nhất trước) mỗi khi bật; tắt thì xoá danh sách để lần mở sau không dùng số cũ.
 * Xã có hơn 200 sự cố đang mở thì số đếm chỉ tính trên 200 sự cố mới nhất.
 */
export function useSegmentFaultCounts(phase: FaultCountPhase | null) {
  const dispatch = useDispatch()
  const key = phase ? `segment-fault-counts:${phase}` : ''
  const entry = useSelector((state: RootState) => (key ? state.faults.lists[key] : undefined))

  useEffect(() => {
    if (!phase) return
    const listKey = `segment-fault-counts:${phase}`
    dispatch(
      fetchFaultListRequest({
        key: listKey,
        filter: { status: PHASE_CONFIG[phase].status, sort: '-detected_at', page_size: PAGE_SIZE },
      })
    )
    return () => {
      dispatch(clearFaultList(listKey))
    }
  }, [phase, dispatch])

  return useMemo(() => {
    const counts: Record<string, number> = {}
    let latestSegmentId: string | null = null
    if (phase && entry && !entry.isLoading) {
      const { isCandidate } = PHASE_CONFIG[phase]
      // Danh sách đã xếp sự cố mới nhất trước: tuyến đầu tiên gặp là tuyến có sự cố mới nhất
      for (const fault of entry.faults) {
        if (!fault.segment_id || !isCandidate(fault)) continue
        counts[fault.segment_id] = (counts[fault.segment_id] ?? 0) + 1
        latestSegmentId ??= fault.segment_id
      }
    }
    return {
      counts,
      latestSegmentId,
      isLoaded: Boolean(phase && entry && !entry.isLoading && !entry.error),
    }
  }, [phase, entry])
}
