import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../redux/rootReducer'
import { fetchFaultyPolesRequest } from '../../feature/faults/faultSlice'
import { listBlockedPoles } from '../../utils/faults/faultyPoles'

/** Cột mất sáng / sáng yếu của các tuyến trong phiếu, tách ra các cột không chọn được vào loại phiếu đang lập */
export function useFaultyPoles(segmentIds: string[], phase: 'inspection' | 'repair') {
  const dispatch = useDispatch()
  const bySegment = useSelector((state: RootState) => state.faults.faultyPoles)
  const fetchedRef = useRef(new Set<string>())
  // Cha tạo mảng mới mỗi lần render nên theo dõi bằng chuỗi
  const segmentKey = segmentIds.filter(Boolean).join(',')
  const ids = useMemo(() => (segmentKey ? segmentKey.split(',') : []), [segmentKey])

  const refresh = useCallback(() => ids.forEach((id) => dispatch(fetchFaultyPolesRequest(id))), [dispatch, ids])

  // Tuyến chỉ tải khi mới được thêm
  useEffect(() => {
    ids
      .filter((id) => !fetchedRef.current.has(id))
      .forEach((id) => {
        fetchedRef.current.add(id)
        dispatch(fetchFaultyPolesRequest(id))
      })
  }, [dispatch, ids])

  return useMemo(() => {
    const entries = ids.map((id) => bySegment[id])
    const isLoading = entries.some((e) => !e || e.isLoading)
    const isError = !isLoading && entries.some((e) => e.error)
    const ready = isLoading || isError ? [] : entries
    const poles = ready.flatMap((e) => e.poles)
    return {
      isLoading,
      isError,
      isReady: !isLoading && !isError,
      poleIds: new Set(poles.map((p) => p.poleId)),
      blocked: listBlockedPoles(poles, ready.flatMap((e) => e.faults), phase),
      unlocatedCount: ready.reduce((sum, e) => sum + e.unlocatedCount, 0),
      refresh,
    }
  }, [bySegment, ids, phase, refresh])
}
