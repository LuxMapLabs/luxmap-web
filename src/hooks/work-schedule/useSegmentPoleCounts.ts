import { useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../redux/rootReducer'
import {
  clearSuggestedSegments,
  fetchSuggestedSegmentsRequest,
} from '../../feature/work-schedule/workScheduleSlice'

export type PoleSuggestionKind = 'missing_gps' | 'survey_needed'

/**
 * Số cột đang chờ lên lịch của từng tuyến và tuyến có nhiều cột nhất, cho ô chọn tuyến của phiếu
 * Cập nhật vị trí (`missing_gps`) và Khảo sát (`survey_needed`). Bằng nhau thì lấy tuyến có cột chờ lâu hơn.
 */
export function useSegmentPoleCounts(kind: PoleSuggestionKind | null) {
  const dispatch = useDispatch()
  const entry = useSelector((state: RootState) => state.workSchedule.suggestedSegments)

  useEffect(() => {
    if (!kind) return
    dispatch(fetchSuggestedSegmentsRequest(kind))
    return () => {
      dispatch(clearSuggestedSegments())
    }
  }, [kind, dispatch])

  return useMemo(() => {
    const segmentIds = kind && entry?.kind === kind ? entry.segmentIds : null
    const counts: Record<string, number> = {}
    for (const id of segmentIds ?? []) counts[id] = (counts[id] ?? 0) + 1
    let topSegmentId: string | null = null
    for (const [id, count] of Object.entries(counts)) {
      if (!topSegmentId || count > counts[topSegmentId]) topSegmentId = id
    }
    return { counts, topSegmentId, isLoaded: segmentIds !== null }
  }, [kind, entry])
}
