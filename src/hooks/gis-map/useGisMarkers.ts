import { useEffect, useRef, useCallback } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { PoleFeature } from '../../pages/gis-map/GisMapPage'
import {
  createPoleMarkerElement,
  createCabinetMarkerElement,
  poleMarkerSignature,
} from '../../utils/gis-map/markerUtils'
import {
  getPoleTooltipHtml,
  getCabinetTooltipHtml,
} from '../../utils/gis-map/tooltipUtils'

interface UseGisMarkersProps {
  map: maplibregl.Map | null
  isMapLoaded: boolean
  filteredFeatures: PoleFeature[]
  cabinets: any[]
  selectedPole: PoleFeature | null
  selectedCabinet: any | null
  popupRef: React.MutableRefObject<maplibregl.Popup | null>
  isHoveringMarkerRef: React.MutableRefObject<boolean>
  activeHoverSourceRef: React.MutableRefObject<'pole' | 'cabinet' | 'feeder' | null>
  onSelectPole: (feature: PoleFeature) => void
  onSelectCabinet: (cabinetData: any, coords: [number, number]) => void
}

/** Gắn lên khung bản đồ khi thu nhỏ dưới `SELECTED_FULL_SIZE_ZOOM`: cột đang chọn thôi phóng to (index.css). */
export const ZOOM_OUT_CLASS = 'gis-zoom-out'
export const SELECTED_FULL_SIZE_ZOOM = 15

/** Tủ điện (và chấm IoT node gắn ở tủ) chỉ hiện từ mức zoom này. */
export const CABINET_MIN_ZOOM = 9.5

export function useGisMarkers({
  map,
  isMapLoaded,
  filteredFeatures,
  cabinets,
  selectedPole,
  selectedCabinet,
  popupRef,
  isHoveringMarkerRef,
  activeHoverSourceRef,
  onSelectPole,
  onSelectCabinet,
}: UseGisMarkersProps) {
  // Khoá = pole_id (hoặc toạ độ nếu thiếu): chỉ dựng lại marker có chữ ký đổi
  const hoveredPoleRef = useRef<string | null>(null)
  const poleMarkersRef = useRef<Map<string, { marker: maplibregl.Marker; signature: string }>>(new Map())
  const cabinetMarkersRef = useRef<Map<string, { marker: maplibregl.Marker; signature: string }>>(new Map())
  const lastShowPolesAndLinesRef = useRef<boolean | null>(null)

  // Level of Detail (LOD) visibility based on Zoom level
  const updateZoomVisibility = useCallback(() => {
    if (!map) return
    const zoom = map.getZoom()
    const showPolesAndLines = zoom >= 13.0
    const showCabinets = zoom >= CABINET_MIN_ZOOM
    map.getContainer().classList.toggle(ZOOM_OUT_CLASS, zoom < SELECTED_FULL_SIZE_ZOOM)

    // 1. Pole Markers
    poleMarkersRef.current.forEach(({ marker: m }) => {
      const wrap = m.getElement()?.firstElementChild as HTMLElement | null
      if (wrap) {
        wrap.classList.toggle('gis-marker-visible', showPolesAndLines)
        wrap.classList.toggle('gis-marker-hidden', !showPolesAndLines)
      }
    })

    // 2. Cabinet Markers
    cabinetMarkersRef.current.forEach(({ marker }) => {
      const wrap = marker.getElement()?.firstElementChild as HTMLElement | null
      if (wrap) {
        wrap.classList.toggle('gis-marker-visible', showCabinets)
        wrap.classList.toggle('gis-marker-hidden', !showCabinets)
      }
    })

    // 3. Feeder lines sync with poles
    if (lastShowPolesAndLinesRef.current !== showPolesAndLines) {
      lastShowPolesAndLinesRef.current = showPolesAndLines
      if (map.getLayer('feeder-lines-core')) {
        map.setPaintProperty('feeder-lines-core', 'line-opacity', showPolesAndLines ? 0.95 : 0)
      }
      if (map.getLayer('feeder-lines-glow')) {
        map.setPaintProperty('feeder-lines-glow', 'line-opacity', showPolesAndLines ? 0.45 : 0)
      }
    }
  }, [map])

  // Register Zoom LOD listeners
  useEffect(() => {
    if (!map || !isMapLoaded) return

    const handleZoomChange = () => {
      isHoveringMarkerRef.current = false
      activeHoverSourceRef.current = null
      if (popupRef.current && popupRef.current.isOpen()) {
        popupRef.current.remove()
      }
      updateZoomVisibility()
    }

    map.on('zoomstart', handleZoomChange)
    map.on('zoom', handleZoomChange)
    map.on('zoomend', handleZoomChange)

    updateZoomVisibility()

    return () => {
      map.off('zoomstart', handleZoomChange)
      map.off('zoom', handleZoomChange)
      map.off('zoomend', handleZoomChange)
    }
  }, [map, isMapLoaded, updateZoomVisibility])

  // 1. Render Pole Markers
  useEffect(() => {
    if (!map || !isMapLoaded) return

    const existing = poleMarkersRef.current
    const next = new Map<string, { marker: maplibregl.Marker; signature: string }>()

    const cabinetCoordKeys = new Set(
      cabinets.map((c: any) => {
        const cCoords = c.geometry?.coordinates
        return cCoords ? `${cCoords[0].toFixed(5)},${cCoords[1].toFixed(5)}` : ''
      })
    )

    const visiblePoles = selectedPole && !filteredFeatures.some((p) => p.properties.pole_id === selectedPole.properties.pole_id)
      ? [...filteredFeatures, selectedPole] : filteredFeatures
    visiblePoles.forEach((f: PoleFeature) => {
      const coords = f.geometry.coordinates as [number, number]
      const coordKey = `${coords[0].toFixed(5)},${coords[1].toFixed(5)}`
      const isSelected = selectedPole && selectedPole.properties?.pole_id === f.properties?.pole_id
      const isManagedBySelectedCabinet = Boolean(
        selectedCabinet && selectedCabinet.cabinet_id === f.properties?.cabinet_id
      )
      const isOtherCabinetSelected = Boolean(
        selectedCabinet && selectedCabinet.cabinet_id !== f.properties?.cabinet_id
      )

      // Không vẽ marker cột đèn bên dưới tủ điện khi trùng vị trí để tránh đè layer
      if (cabinetCoordKeys.has(coordKey) && !isSelected) {
        return
      }

      const key = f.properties?.pole_id || coordKey
      const signature = poleMarkerSignature(f, {
        isSelected: Boolean(isSelected),
        isManagedBySelectedCabinet,
        isOtherCabinetSelected,
      })
      const old = existing.get(key)
      if (old && old.signature === signature) {
        // Không có gì đổi: giữ marker cũ, không đụng tới DOM
        next.set(key, old)
        existing.delete(key)
        return
      }

      const el = createPoleMarkerElement({
        feature: f,
        isSelected: Boolean(isSelected),
        isManagedBySelectedCabinet,
        isOtherCabinetSelected,
        onClick: (feature) => {
          if (!map || map.getZoom() < 13.0) return
          if (popupRef.current) popupRef.current.remove()
          activeHoverSourceRef.current = null
          onSelectPole(feature)
        },
        onHover: (feature, c) => {
          if (!map || map.getZoom() < 13.0) return
          activeHoverSourceRef.current = 'pole'
          isHoveringMarkerRef.current = true
          if (popupRef.current) {
            const html = getPoleTooltipHtml({ pole: feature })
            popupRef.current.setLngLat(c).setHTML(html).addTo(map)
          }
        },
        onLeave: () => {
          isHoveringMarkerRef.current = false
          if (activeHoverSourceRef.current === 'pole') {
            activeHoverSourceRef.current = null
            if (popupRef.current) popupRef.current.remove()
          }
        },
      })

      // Marker cũ của cùng cột (nếu có) được thay bằng bản mới
      if (old) {
        old.marker.remove()
        existing.delete(key)
      }
      const marker = new maplibregl.Marker({ element: el }).setLngLat(coords).addTo(map)
      next.set(key, { marker, signature })
    })

    // Marker còn sót lại là cột đã bị lọc / xoá / trùng vị trí với tủ
    existing.forEach(({ marker }) => marker.remove())
    poleMarkersRef.current = next

    updateZoomVisibility()
  }, [map, isMapLoaded, filteredFeatures, selectedPole, selectedCabinet, cabinets, onSelectPole, updateZoomVisibility])

  // 2. Render Cabinet Markers
  useEffect(() => {
    if (!map || !isMapLoaded) return

    const existing = cabinetMarkersRef.current
    const next = new Map<string, { marker: maplibregl.Marker; signature: string }>()

    cabinets.forEach((cab, idx) => {
      const p = cab.properties || {}
      const coords = cab.geometry.coordinates as [number, number]
      const isSelected = selectedCabinet && selectedCabinet.cabinet_id === p.cabinet_id

      // Giống marker cột: dữ liệu làm mới mà tủ này không đổi thì giữ nguyên marker
      const key = p.cabinet_id || `idx-${idx}`
      const signature = JSON.stringify([coords, p, Boolean(isSelected)])
      const old = existing.get(key)
      existing.delete(key)
      if (old && old.signature === signature) {
        next.set(key, old)
        return
      }
      old?.marker.remove()

      const el = createCabinetMarkerElement({
        cabinet: cab,
        isSelected: Boolean(isSelected),
        onClick: (cabinetData, c) => {
          const curZoom = map.getZoom() ?? 0
          if (curZoom < 9.5) return

          if (popupRef.current) popupRef.current.remove()
          activeHoverSourceRef.current = null
          onSelectCabinet(cabinetData, c)
        },
        onHover: (cabinetData, c) => {
          const curZoom = map.getZoom() ?? 0
          if (curZoom < 9.5) return

          activeHoverSourceRef.current = 'cabinet'
          isHoveringMarkerRef.current = true
          if (popupRef.current) {
            const tooltipHtml = getCabinetTooltipHtml({ cabinet: cabinetData })
            popupRef.current.setLngLat(c).setHTML(tooltipHtml).addTo(map)
          }
        },
        onLeave: () => {
          isHoveringMarkerRef.current = false
          if (activeHoverSourceRef.current === 'cabinet') {
            activeHoverSourceRef.current = null
            if (popupRef.current) popupRef.current.remove()
          }
        },
      })

      const marker = new maplibregl.Marker({ element: el }).setLngLat(coords).addTo(map)
      next.set(key, { marker, signature })
    })

    existing.forEach(({ marker }) => marker.remove())
    cabinetMarkersRef.current = next

    updateZoomVisibility()
  }, [map, isMapLoaded, cabinets, selectedCabinet, onSelectCabinet, updateZoomVisibility])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      poleMarkersRef.current.forEach(({ marker }) => marker.remove())
      poleMarkersRef.current = new Map()
      cabinetMarkersRef.current.forEach(({ marker }) => marker.remove())
      cabinetMarkersRef.current = new Map()
    }
  }, [])
  // Chỉ đổi quầng sáng của marker cũ / mới, không tải lại hay dựng marker.
  return useCallback((id: string | null) => {
    const previous = hoveredPoleRef.current && poleMarkersRef.current.get(hoveredPoleRef.current)
    if (previous) previous.marker.getElement().style.filter = ''
    const current = id && poleMarkersRef.current.get(id)
    if (current) current.marker.getElement().style.filter = 'drop-shadow(0 0 6px #2563eb)'
    hoveredPoleRef.current = id
  }, [])
}
