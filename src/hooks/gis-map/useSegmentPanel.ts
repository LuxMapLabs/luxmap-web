import { useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../redux/store'
import { fetchSegmentPanelRequest } from '../../feature/map/mapSlice'
import { segmentPoleNumbers } from '../../utils/gis-map/segmentPoleOrder'

export function useSegmentPanel(segmentId?: string | null) {
  const dispatch = useDispatch()
  const panel = useSelector((state: RootState) => state.map.segmentPanel)
  useEffect(() => {
    if (segmentId) dispatch(fetchSegmentPanelRequest(segmentId))
  }, [dispatch, segmentId])
  const current = panel?.segmentId === segmentId ? panel : null
  const numbers = useMemo(() => segmentPoleNumbers(
    (current?.poles || []).flatMap((p) => {
      const coord = p.geometry?.coordinates
      return p.properties.pole_id && Array.isArray(coord) && typeof coord[0] === 'number' && typeof coord[1] === 'number'
        ? [{ id: p.properties.pole_id, coord: [coord[0], coord[1]] as [number, number] }]
        : []
    }), current?.geomWkt
  ), [current])
  return { panel: current, numbers }
}
