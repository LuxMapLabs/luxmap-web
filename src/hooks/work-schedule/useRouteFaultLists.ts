import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../redux/rootReducer'
import { fetchFaultListRequest } from '../../feature/faults/faultSlice'
import type { FaultItem } from '../../types/faults/faults'

/** Backend trả tối đa từng này sự cố mỗi trang */
const PAGE_SIZE = 200

/**
 * Sự cố cho form tạo phiếu nhiều tuyến, tách hai nguồn để không bỏ sót và không tải thừa:
 * - Mỗi tuyến đã chọn tải riêng theo segment_id (như trước), nên xã nhiều sự cố cũng không cắt mất sự cố của tuyến đang làm.
 *   Tuyến chỉ tải khi mới được thêm; đổi tuyến chính hay bỏ tuyến không gọi lại tuyến đã có.
 * - Sự cố cả xã (một trang 200) chỉ để gợi ý tuyến gần, tải một lần khi mở form.
 * Nút tải lại gọi lại tất cả.
 */
export function useRouteFaultLists(
  keyPrefix: string,
  status: string,
  segmentIds: string[],
  isCandidate: (f: FaultItem) => boolean
) {
  const dispatch = useDispatch()
  const lists = useSelector((state: RootState) => state.faults.lists)
  const fetchedRef = useRef(new Set<string>())
  const communeKey = `${keyPrefix}:commune`
  const routeKey = useCallback((segmentId: string) => `${keyPrefix}:${segmentId}`, [keyPrefix])

  const fetchCommune = useCallback(
    () =>
      dispatch(
        fetchFaultListRequest({ key: communeKey, filter: { status, page_size: PAGE_SIZE } })
      ),
    [dispatch, communeKey, status]
  )
  const fetchRoute = useCallback(
    (segmentId: string) => {
      fetchedRef.current.add(segmentId)
      dispatch(
        fetchFaultListRequest({
          key: routeKey(segmentId),
          filter: { segment_id: segmentId, status, page_size: PAGE_SIZE },
        })
      )
    },
    [dispatch, routeKey, status]
  )

  const hasRoute = segmentIds.length > 0
  useEffect(() => {
    if (hasRoute) fetchCommune()
  }, [hasRoute, fetchCommune])

  const segmentKey = segmentIds.join(',')
  useEffect(() => {
    segmentIds.filter((id) => id && !fetchedRef.current.has(id)).forEach(fetchRoute)
    // segmentKey thay cho mảng segmentIds: cha tạo mảng mới mỗi lần render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentKey, fetchRoute])

  const refresh = useCallback(() => {
    if (!hasRoute) return
    fetchCommune()
    segmentIds.filter(Boolean).forEach(fetchRoute)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRoute, fetchCommune, fetchRoute, segmentKey])

  const routeEntries = segmentIds.map((id) => lists[routeKey(id)])
  const isLoading = routeEntries.some((e) => !e || e.isLoading)
  const error = routeEntries.find((e) => e?.error)?.error ?? null

  // Sự cố của các tuyến đã chọn, theo thứ tự tuyến (tuyến chính trước)
  const routeFaults = useMemo(() => {
    const seen = new Set<string>()
    return segmentIds.flatMap((id) =>
      (lists[routeKey(id)]?.faults || []).filter((f) => {
        if (!isCandidate(f) || !f.fault_id || seen.has(f.fault_id)) return false
        seen.add(f.fault_id)
        return true
      })
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists, segmentKey, routeKey, isCandidate])

  // Sự cố của tuyến đã nằm trong phiếu khác: không chọn được nữa. Chờ lượt tải của lần mở này,
  // danh sách còn lưu từ lần mở trước có thể đã cũ
  const hasReloadedRef = useRef(false)
  useEffect(() => {
    if (isLoading) hasReloadedRef.current = true
  }, [isLoading])
  const getTakenFaultIds = useCallback(
    (faultIds: string[]) => {
      if (isLoading || !hasReloadedRef.current) return []
      const taken = new Set(
        segmentIds.flatMap((id) =>
          (lists[routeKey(id)]?.faults || []).filter((f) => f.work_order_id).map((f) => f.fault_id)
        )
      )
      return faultIds.filter((id) => taken.has(id))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lists, segmentKey, routeKey, isLoading]
  )

  // Cho gợi ý tuyến gần: sự cố cả xã, bổ sung sự cố của các tuyến đã chọn (đủ mốc đo dù trang cả xã bị cắt)
  const nearbyCandidates = useMemo(() => {
    const ids = new Set(routeFaults.map((f) => f.fault_id))
    const commune = (lists[communeKey]?.faults || []).filter(
      (f) => isCandidate(f) && !ids.has(f.fault_id)
    )
    return [...routeFaults, ...commune]
  }, [lists, communeKey, routeFaults, isCandidate])

  return { routeFaults, nearbyCandidates, isLoading, error, refresh, getTakenFaultIds }
}
