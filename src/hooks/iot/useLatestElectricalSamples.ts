/** Hook lấy N mẫu điện gần nhất theo giờ đo của một mạch, tính đến mốc đang xem (null = trực tiếp). */
import { useCallback, useEffect, useId } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch } from '../../redux/store'
import {
  selectLatestSamples,
  setLatestSamplesAnchor,
  startLatestSamples,
  stepLatestSamples,
  stopLatestSamples,
  type IotMonitorState,
} from '../../feature/iot/iotMonitorSlice'
import type { ElectricalPoint } from '../../utils/iot/electricalSeries'

export interface UseLatestElectricalSamplesOptions {
  /** Số mẫu mỗi nhóm. */
  limit: number
  /** Chu kỳ hỏi lại (ms). */
  pollMs: number
}

const EMPTY_POINTS: ElectricalPoint[] = []

export function useLatestElectricalSamples(
  feederId: string | null | undefined,
  { limit, pollMs }: UseLatestElectricalSamplesOptions
) {
  const key = useId()
  const dispatch = useDispatch<AppDispatch>()
  const entry = useSelector((s: { iotMonitor: IotMonitorState }) => selectLatestSamples(s, key))

  useEffect(() => {
    if (!feederId) return
    dispatch(startLatestSamples({ key, feederId, limit, pollMs }))
    return () => {
      dispatch(stopLatestSamples({ key }))
    }
  }, [feederId, limit, pollMs, dispatch, key])

  const setAnchor = useCallback(
    (anchor: number | null) => {
      dispatch(setLatestSamplesAnchor({ key, anchor }))
    },
    [dispatch, key]
  )
  const step = useCallback(
    (direction: -1 | 1) => {
      dispatch(stepLatestSamples({ key, direction }))
    },
    [dispatch, key]
  )

  return {
    /** Các mẫu của nhóm, cũ đến mới. */
    points: entry ? entry.points : EMPTY_POINTS,
    anchor: entry ? entry.anchor : null,
    /** Còn mẫu cũ hơn nhóm đang xem. */
    hasOlder: entry ? entry.total > entry.points.length : false,
    loading: Boolean(feederId) && (entry ? entry.loading : true),
    error: entry ? entry.error : null,
    setAnchor,
    step,
  }
}
