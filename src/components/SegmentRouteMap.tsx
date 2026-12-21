import React, { useEffect, useRef, useCallback, useMemo } from 'react'
import { useCommuneBoundary } from '../hooks/gis-map/useCommuneBoundary'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useSelector } from 'react-redux'
import type { RootState } from '../redux/rootReducer'
import {
  GOOGLE_HYBRID_STYLE,
  DEFAULT_MAP_CENTER,
  MAP_MAX_ZOOM,
  toLngLatBounds,
  toBoundaryGeoJSON,
  getCommuneBboxInfo,
} from '../utils/gis-map/mapUtils'
import type { CommuneBbox } from '../types/admin/communes'
import { calculateDistanceMeters } from '../utils/gis-map/routeUtils'
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react'

// Chừa lề phải/trên để nhãn ĐẦU/CUỐI TUYẾN không đè lên cột nút điều khiển bản đồ
const ROUTE_FIT_PADDING = { top: 70, bottom: 50, left: 60, right: 90 }
const ROUTE_FIT_SMOOTH = { padding: ROUTE_FIT_PADDING, maxZoom: 17, duration: 400 } as const
const ROUTE_FIT_INSTANT = { padding: ROUTE_FIT_PADDING, maxZoom: 17, duration: 0 } as const

export interface SegmentPoleItem {
  id: string
  code?: string
  coord: [number, number]
  /** Trạng thái đèn kỹ sư báo, quyết định màu ghim: `out` đỏ, `normal` xanh, khác là xám */
  status?: string
  atlas?: string
  /**
   * `segment`: cột có sẵn của tuyến; `neighbor`: cột của tuyến khác ở gần. Hai loại này vẽ chấm nhỏ,
   * rê chuột hoặc phóng gần mới hiện mã cột. Bỏ trống: cột có ghim.
   */
  variant?: 'segment' | 'neighbor'
}

const poleFeature = (p: SegmentPoleItem, isInvalid = false) => ({
  type: 'Feature' as const,
  geometry: { type: 'Point' as const, coordinates: p.coord },
  properties: {
    id: p.id,
    code: p.code || p.id,
    status: p.status || 'normal',
    atlas: p.atlas || '',
    variant: p.variant || '',
    invalid: isInvalid,
  },
})

/** Bản đồ lộ trình một tuyến đường cùng các cột đèn thuộc tuyến (hỗ trợ kéo thả tinh chỉnh vị trí cột khi truyền editablePoleIds). */
export interface SegmentRouteMapProps {
  coordinates?: [number, number][]
  startCoord?: [number, number] // [lng, lat]
  endCoord?: [number, number] // [lng, lat]
  height?: string
  poles?: SegmentPoleItem[]
  communeId?: string | null
  communeBbox?: CommuneBbox | null
  editablePoleIds?: string[]
  invalidPoleIds?: string[]
  /** Cột luôn hiện ghim có nhãn mã cột (kể cả khi không kéo được, ví dụ phiếu đã nghiệm thu) */
  labeledPoleIds?: string[]
  /** Cột có cảnh báo (ghim viền vàng), không chặn lưu */
  warningPoleIds?: string[]
  onPoleLocationChange?: (poleId: string, lng: number, lat: number) => void
  /**
   * Sửa hình tuyến bằng điểm uốn: truyền `onMoveVertex` thì mọi đỉnh (trừ `lockedVertexIndices`, là đỉnh gắn với cột)
   * hiện tay nắm kéo được, giữa hai đỉnh có chấm mờ để kéo thêm điểm uốn, nhấp đúp tay nắm để xoá.
   * Chỉ số đỉnh tính trên `coordinates`.
   */
  lockedVertexIndices?: number[]
  onMoveVertex?: (index: number, coord: [number, number]) => void
  onInsertVertex?: (index: number, coord: [number, number]) => void
  onRemoveVertex?: (index: number) => void
  /** Chỉ xem: không vẽ chấm ở các đỉnh tuyến, còn đường và nhãn đầu / cuối tuyến */
  hideVertices?: boolean
}

const EXISTING_POLE_LAYER = 'segment-poles-existing'
/** Phóng từ mức này thì mã các cột có sẵn tự hiện */
const POLE_LABEL_MIN_ZOOM = 16.5
const MIN_EDGE_FOR_MIDPOINT_M = 6
/** Điểm uốn cách cột có sẵn dưới mức này thì vẽ như chấm cột, để cột không bị tay nắm che mất */
const BEND_ON_POLE_M = 1.5
const roundCoord = (v: number) => Math.round(v * 1000000) / 1000000

// Coordinate validator (checks if longitude and latitude are in valid range)
const isValidCoord = (c?: [number, number]): c is [number, number] => {
  return (
    Array.isArray(c) &&
    c.length === 2 &&
    Number.isFinite(c[0]) &&
    Number.isFinite(c[1]) &&
    c[0] > 50 &&
    c[0] < 180 &&
    c[1] > 0 &&
    c[1] < 90
  )
}

// Check if coordinate matches an existing pole within tolerance (~10m)
const isMatchingPoleCoord = (pt: [number, number], poles: SegmentPoleItem[], threshold = 0.0001): boolean => {
  if (!poles || poles.length === 0 || !isValidCoord(pt)) return false
  return poles.some((p) => isValidCoord(p.coord) && Math.hypot(p.coord[0] - pt[0], p.coord[1] - pt[1]) < threshold)
}

// Mốc đỉnh của lộ trình: cột đèn vàng viền đen, mốc thường trắng viền xanh, đầu/cuối tô màu riêng.
// Đang sửa tuyến mà điểm uốn nằm đúng cột có sẵn (isOnPole) thì vẽ nhỏ, cùng màu với chấm cột.
const createVertexMarkerElement = (
  isStart: boolean,
  isEnd: boolean,
  isSingle: boolean,
  isPole: boolean,
  isOnPole = false
) => {
  const el = document.createElement('div')
  el.className = 'segment-vertex-handle'
  el.style.width = '22px'
  el.style.height = '22px'
  el.style.display = 'flex'
  el.style.alignItems = 'center'
  el.style.justifyContent = 'center'
  el.style.userSelect = 'none'
  el.style.pointerEvents = 'auto'
  el.style.zIndex = isPole ? '20' : '30'

  const isSmall = isOnPole && !isStart && !isEnd && !isSingle
  const size = isSmall ? 7 : 13
  const ringColor = isPole || isSmall ? '#0f172a' : isSingle || isStart ? '#10b981' : isEnd ? '#f43f5e' : '#0284c7'
  const coreColor = isPole ? '#fde047' : isSmall ? '#2dd4bf' : isSingle || isStart ? '#10b981' : isEnd ? '#f43f5e' : '#ffffff'
  const shadow = isPole ? '0 1px 6px rgba(0,0,0,0.65)' : '0 2px 8px rgba(2, 132, 199, 0.7)'

  el.innerHTML = `
    <div class="vertex-dot" style="
      pointer-events: none;
      box-sizing: content-box;
      width: ${size}px;
      height: ${size}px;
      border-radius: 50%;
      background: ${coreColor};
      border: ${isSmall ? 1 : 2.5}px solid ${ringColor};
      box-shadow: ${shadow};
    "></div>
  `
  return el
}

// Nhãn ĐẦU / CUỐI TUYẾN (huy hiệu nhỏ có mũi nhọn chỉ xuống)
const createTerminalPinElement = (isStart: boolean, label: string) => {
  const el = document.createElement('div')
  el.className = 'segment-terminal-pin'
  el.style.display = 'flex'
  el.style.flexDirection = 'column'
  el.style.alignItems = 'center'
  // Nhãn chỉ để xem: cho chuột đi xuyên qua để không che tay nắm điểm uốn ở hai đầu tuyến
  el.style.pointerEvents = 'none'
  el.style.zIndex = '40'
  el.style.userSelect = 'none'

  const themeColor = isStart ? '#10b981' : '#f43f5e'

  el.innerHTML = `
    <div class="pin-badge" style="
      position: relative;
      display: flex;
      align-items: center;
      gap: 3.5px;
      padding: 2px 6px;
      background: ${themeColor};
      color: #ffffff;
      font-size: 9px;
      font-weight: 700;
      font-family: inherit;
      border-radius: 5px;
      box-shadow: 0 2px 5px rgba(0,0,0,0.4);
      transform: translateY(-2px);
      letter-spacing: 0.2px;
      white-space: nowrap;
    ">
      <span style="display: inline-block; width: 4.5px; height: 4.5px; border-radius: 50%; background: #ffffff;"></span>
      <span>${label}</span>
    </div>
    <div style="
      width: 0;
      height: 0;
      border-left: 3.5px solid transparent;
      border-right: 3.5px solid transparent;
      border-top: 5px solid ${themeColor};
      margin-top: -2px;
    "></div>
  `
  return el
}

// Chấm mờ giữa hai đỉnh: kéo ra để thêm điểm uốn
const createMidpointElement = () => {
  const el = document.createElement('div')
  el.className = 'segment-midpoint-handle'
  el.style.width = '18px'
  el.style.height = '18px'
  el.style.display = 'flex'
  el.style.alignItems = 'center'
  el.style.justifyContent = 'center'
  el.style.cursor = 'copy'
  el.style.zIndex = '25'
  el.title = 'Kéo để thêm điểm uốn'
  el.innerHTML = `
    <div style="
      pointer-events: none;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: rgba(255,255,255,0.55);
      border: 1.5px solid rgba(2,132,199,0.85);
    "></div>
  `
  return el
}

/** Vị trí cột: lỗi (chặn lưu), cần xem lại, hoặc bình thường. Chỉ đổi viền ghim, không đổi màu trạng thái đèn. */
type PinIssue = 'invalid' | 'warning' | 'none'

interface PinLook {
  /** Trạng thái đèn kỹ sư báo */
  status?: string
  issue: PinIssue
  isEditable: boolean
}

const LAMP_COLORS: Record<string, string> = { out: '#dc2626', normal: '#16a34a' }
const LAMP_COLOR_UNKNOWN = '#64748b'
const ISSUE_BORDERS: Record<PinIssue, string> = { invalid: '#f97316', warning: '#fde047', none: '#ffffff' }

const samePinLook = (a: PinLook, b: PinLook) =>
  a.status === b.status && a.issue === b.issue && a.isEditable === b.isEditable

const poleMarkerTitle = (label: string, isEditable: boolean) =>
  isEditable ? `Cột ${label} — Giữ chuột và kéo để chỉnh vị trí, tuyến đi theo cột` : `Cột ${label}`

// Tô lại ghim theo trạng thái đèn, lỗi vị trí và quyền kéo; dùng cả khi tạo mới lẫn khi cập nhật
const applyPinLook = (el: HTMLElement, label: string, { status, issue, isEditable }: PinLook) => {
  const lampColor = LAMP_COLORS[status ?? ''] ?? LAMP_COLOR_UNKNOWN
  el.style.zIndex = isEditable ? '48' : '44'
  el.style.cursor = isEditable ? 'grab' : 'default'
  el.title = poleMarkerTitle(label, isEditable)
  const badge = el.querySelector<HTMLElement>('.draggable-pole-badge')
  const arrow = el.querySelector<HTMLElement>('.draggable-pole-arrow')
  const dot = el.querySelector<HTMLElement>('.draggable-pole-dot')
  const text = el.querySelector<HTMLElement>('.draggable-pole-text')
  if (badge) {
    badge.style.background = lampColor
    badge.style.border = `${issue === 'none' ? 1.5 : 3}px solid ${ISSUE_BORDERS[issue]}`
  }
  if (arrow) arrow.style.borderTopColor = issue === 'none' ? lampColor : ISSUE_BORDERS[issue]
  if (dot) {
    dot.style.background = lampColor
    dot.style.borderColor = ISSUE_BORDERS[issue]
  }
  if (text) text.textContent = `${issue === 'invalid' ? '⚠ ' : ''}${isEditable ? '✥ ' : ''}${label}`
}

// Ghim cột đèn: kéo thả để tinh chỉnh vị trí trên ảnh vệ tinh, hoặc chỉ hiện nhãn khi không sửa được
const createDraggablePoleMarkerElement = (label: string, look: PinLook) => {
  const el = document.createElement('div')
  el.className = 'segment-draggable-pole-pin'
  el.style.display = 'flex'
  el.style.flexDirection = 'column'
  el.style.alignItems = 'center'
  el.style.pointerEvents = 'auto'
  el.style.userSelect = 'none'

  el.innerHTML = `
    <div class="draggable-pole-badge" style="
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 2.5px 7px;
      color: #ffffff;
      font-size: 10px;
      font-weight: 800;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      border-radius: 6px;
      box-shadow: 0 3px 8px rgba(0,0,0,0.45);
      white-space: nowrap;
      transform: translateY(-2px);
    ">
      <span class="draggable-pole-text"></span>
    </div>
    <div class="draggable-pole-arrow" style="
      width: 0;
      height: 0;
      border-left: 4px solid transparent;
      border-right: 4px solid transparent;
      border-top: 5px solid transparent;
      margin-top: -2px;
    "></div>
    <div class="draggable-pole-dot" style="
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2.5px solid #ffffff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.5);
      margin-top: -1px;
    "></div>
  `
  applyPinLook(el, label, look)
  return el
}

const areCoordsEqual = (a: [number, number][], b: [number, number][]): boolean => {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i][0] - b[i][0]) > 0.0000001 || Math.abs(a[i][1] - b[i][1]) > 0.0000001) {
      return false
    }
  }
  return true
}

// Bỏ các điểm trùng nhau liên tiếp
const dedupeConsecutive = (coords: [number, number][]): [number, number][] => {
  const out: [number, number][] = []
  coords.forEach((pt) => {
    const prev = out[out.length - 1]
    if (!prev || Math.abs(prev[0] - pt[0]) > 0.000001 || Math.abs(prev[1] - pt[1]) > 0.000001) out.push(pt)
  })
  return out
}

export const SegmentRouteMap: React.FC<SegmentRouteMapProps> = ({
  coordinates = [],
  startCoord,
  endCoord,
  height = '240px',
  poles = [],
  communeId,
  communeBbox,
  editablePoleIds = [],
  invalidPoleIds = [],
  labeledPoleIds = [],
  warningPoleIds = [],
  onPoleLocationChange,
  lockedVertexIndices,
  onMoveVertex,
  onInsertVertex,
  onRemoveVertex,
  hideVertices = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const loadedRef = useRef(false)
  const startMarkerRef = useRef<maplibregl.Marker | null>(null)
  const endMarkerRef = useRef<maplibregl.Marker | null>(null)
  const vertexMarkersRef = useRef<maplibregl.Marker[]>([])
  const draggablePoleMarkersRef = useRef<
    Map<
      string,
      {
        marker: maplibregl.Marker
        look: PinLook
      }
    >
  >(new Map())
  const draggingPoleIdRef = useRef<string | null>(null)
  // Đang kéo một tay nắm điểm uốn: không dựng lại tay nắm giữa chừng
  const draggingHandleRef = useRef(false)
  const currentCoordsRef = useRef<[number, number][]>([])
  const onPoleLocationChangeRef = useRef(onPoleLocationChange)
  onPoleLocationChangeRef.current = onPoleLocationChange
  const routeEditRef = useRef({ lockedVertexIndices, onMoveVertex, onInsertVertex, onRemoveVertex })
  routeEditRef.current = { lockedVertexIndices, onMoveVertex, onInsertVertex, onRemoveVertex }

  const currentUser = useSelector((state: RootState) => state?.auth?.user)
  const mapBounds = currentUser?.map_bounds
  const userCommunes = currentUser?.communes
  const adminCommunes = useSelector((state: RootState) => state?.adminCommunes?.communes)

  const communeBoundsInfo = useMemo(() => {
    if (communeBbox) {
      const bounds = toLngLatBounds(communeBbox)
      if (bounds) {
        const center: [number, number] = [
          (bounds[0][0] + bounds[1][0]) / 2,
          (bounds[0][1] + bounds[1][1]) / 2,
        ]
        return { bbox: communeBbox, center, bounds }
      }
    }
    return getCommuneBboxInfo(communeId, userCommunes, adminCommunes, mapBounds)
  }, [communeBbox, communeId, userCommunes, adminCommunes, mapBounds])

  const communeBoundary = useCommuneBoundary(communeId)
  const boundaryRef = useRef(communeBoundary)
  boundaryRef.current = communeBoundary

  const polesRef = useRef<SegmentPoleItem[]>(poles)
  polesRef.current = poles

  const startLng = startCoord?.[0]
  const startLat = startCoord?.[1]
  const endLng = endCoord?.[0]
  const endLat = endCoord?.[1]
  const stableStartCoord = useMemo<[number, number] | undefined>(
    () =>
      typeof startLng === 'number' && typeof startLat === 'number'
        ? [startLng, startLat]
        : undefined,
    [startLng, startLat]
  )
  const stableEndCoord = useMemo<[number, number] | undefined>(
    () =>
      typeof endLng === 'number' && typeof endLat === 'number'
        ? [endLng, endLat]
        : undefined,
    [endLng, endLat]
  )

  // Hộp bao của lộ trình + cột đèn
  const getBounds = useCallback((coords?: [number, number][]): maplibregl.LngLatBoundsLike | null => {
    const pts: [number, number][] = []
    const source = coords && coords.length > 0 ? coords : currentCoordsRef.current
    source.forEach((pt) => isValidCoord(pt) && pts.push(pt))
    if (!coords || coords.length === 0) {
      if (isValidCoord(stableStartCoord)) pts.push(stableStartCoord)
      if (isValidCoord(stableEndCoord)) pts.push(stableEndCoord)
    }
    polesRef.current.forEach((p) => isValidCoord(p.coord) && pts.push(p.coord))
    if (pts.length === 0) return null

    let minLng = Math.min(...pts.map((p) => p[0]))
    let maxLng = Math.max(...pts.map((p) => p[0]))
    let minLat = Math.min(...pts.map((p) => p[1]))
    let maxLat = Math.max(...pts.map((p) => p[1]))
    if (minLng === maxLng) {
      minLng -= 0.0015
      maxLng += 0.0015
    }
    if (minLat === maxLat) {
      minLat -= 0.0015
      maxLat += 0.0015
    }
    return [
      [minLng, minLat],
      [maxLng, maxLat],
    ]
  }, [stableStartCoord, stableEndCoord])

  // Vẽ đường lộ trình (không đụng tới tay nắm), dùng cả khi xem trước lúc đang kéo điểm uốn
  const drawLine = useCallback((coords: [number, number][]) => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    const valid = coords.filter(isValidCoord)
    ;(map.getSource('route-line') as maplibregl.GeoJSONSource | undefined)?.setData({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: valid.length >= 2 ? valid : valid.length === 1 ? [valid[0], valid[0]] : [],
      },
      properties: {},
    })
  }, [])

  // Dựng lại mốc đỉnh; khi sửa được tuyến thì mốc là tay nắm điểm uốn kèm chấm giữa hai đỉnh để thêm
  const rebuildVertexHandles = useCallback(
    (coords: [number, number][]) => {
      const map = mapRef.current
      if (!map) return
      vertexMarkersRef.current.forEach((m) => m.remove())
      const edit = routeEditRef.current
      const isEditing = Boolean(edit.onMoveVertex)
      const locked = new Set(edit.lockedVertexIndices ?? [])
      const validCount = coords.filter(isValidCoord).length
      const markers: maplibregl.Marker[] = []

      coords.forEach((pt, idx) => {
        if (hideVertices || !isValidCoord(pt) || (isEditing && locked.has(idx))) return
        const el = createVertexMarkerElement(
          idx === 0,
          idx === coords.length - 1,
          validCount === 1,
          !isEditing && isMatchingPoleCoord(pt, polesRef.current),
          isEditing &&
            polesRef.current.some(
              (p) => p.variant === 'segment' && isValidCoord(p.coord) && calculateDistanceMeters(p.coord, pt) < BEND_ON_POLE_M
            )
        )
        const marker = new maplibregl.Marker({ element: el, anchor: 'center', draggable: isEditing })
          .setLngLat(pt)
          .addTo(map)
        if (isEditing) {
          el.style.cursor = 'move'
          el.title =
            coords.length > 2
              ? 'Điểm uốn — kéo để uốn tuyến, nhấp đúp để xoá'
              : 'Điểm uốn — kéo để uốn tuyến'
          marker.on('dragstart', () => {
            draggingHandleRef.current = true
          })
          marker.on('drag', () => {
            const ll = marker.getLngLat()
            drawLine(coords.map((c, i) => (i === idx ? [ll.lng, ll.lat] : c)))
          })
          marker.on('dragend', () => {
            draggingHandleRef.current = false
            const ll = marker.getLngLat()
            routeEditRef.current.onMoveVertex?.(idx, [roundCoord(ll.lng), roundCoord(ll.lat)])
          })
          // Chặn lan ra bản đồ: nhấp đúp điểm uốn là xoá, nhấp đúp chỗ khác là phóng to
          el.addEventListener('dblclick', (e) => {
            e.preventDefault()
            e.stopPropagation()
            routeEditRef.current.onRemoveVertex?.(idx)
          })
        }
        markers.push(marker)
      })

      if (isEditing && edit.onInsertVertex) {
        for (let i = 0; i < coords.length - 1; i++) {
          const a = coords[i]
          const b = coords[i + 1]
          if (!isValidCoord(a) || !isValidCoord(b) || calculateDistanceMeters(a, b) < MIN_EDGE_FOR_MIDPOINT_M) continue
          const insertAt = i + 1
          const marker = new maplibregl.Marker({ element: createMidpointElement(), anchor: 'center', draggable: true })
            .setLngLat([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
            .addTo(map)
          marker.on('dragstart', () => {
            draggingHandleRef.current = true
          })
          marker.on('drag', () => {
            const ll = marker.getLngLat()
            drawLine([...coords.slice(0, insertAt), [ll.lng, ll.lat], ...coords.slice(insertAt)])
          })
          marker.on('dragend', () => {
            draggingHandleRef.current = false
            const ll = marker.getLngLat()
            routeEditRef.current.onInsertVertex?.(insertAt, [roundCoord(ll.lng), roundCoord(ll.lat)])
          })
          markers.push(marker)
        }
      }
      vertexMarkersRef.current = markers
    },
    [drawLine, hideVertices]
  )

  // Vẽ lại đường, các mốc đỉnh và hai nhãn đầu/cuối theo lộ trình mới
  const renderRoute = useCallback(
    (coords: [number, number][]) => {
      currentCoordsRef.current = coords
      const map = mapRef.current
      if (!map || !loadedRef.current) return

      const valid = coords.filter(isValidCoord)
      drawLine(coords)

      // Khi đang giữ chuột kéo ghim cột / điểm uốn, không xóa/tạo lại DOM mốc đỉnh liên tục để tránh giật lag
      if (!draggingPoleIdRef.current && !draggingHandleRef.current) {
        rebuildVertexHandles(coords)
      }

      const placePin = (
        ref: React.MutableRefObject<maplibregl.Marker | null>,
        coord: [number, number] | undefined,
        isStart: boolean
      ) => {
        if (!isValidCoord(coord)) {
          ref.current?.remove()
          ref.current = null
          return
        }
        if (ref.current) {
          ref.current.setLngLat(coord)
        } else {
          ref.current = new maplibregl.Marker({
            element: createTerminalPinElement(isStart, isStart ? 'ĐẦU TUYẾN' : 'CUỐI TUYẾN'),
            anchor: 'bottom',
          })
            .setLngLat(coord)
            .addTo(map)
        }
      }
      const effectiveStart = valid[0] ?? stableStartCoord
      const effectiveEnd = valid.length > 1 ? valid[valid.length - 1] : stableEndCoord
      const hasDistinctLine =
        valid.length >= 2 ||
        (isValidCoord(effectiveStart) &&
          isValidCoord(effectiveEnd) &&
          calculateDistanceMeters(effectiveStart, effectiveEnd) > 0.5)
      placePin(startMarkerRef, hasDistinctLine ? effectiveStart : undefined, true)
      placePin(endMarkerRef, hasDistinctLine ? effectiveEnd : undefined, false)
    },
    [stableStartCoord, stableEndCoord, drawLine, rebuildVertexHandles]
  )

  // Khởi tạo bản đồ một lần
  useEffect(() => {
    if (!containerRef.current) return
    const draggablePoleMarkers = draggablePoleMarkersRef.current

    const validPoles = poles.filter((p) => isValidCoord(p.coord))
    const validRawCoords = coordinates.filter(isValidCoord)
    const hasStart = isValidCoord(startCoord)
    const hasEnd = isValidCoord(endCoord)

    let initialCoords: [number, number][] = []
    if (validRawCoords.length > 0) {
      initialCoords = [...validRawCoords]
    } else if (validPoles.length > 0) {
      const s = hasStart ? startCoord! : validPoles[0].coord
      const e = hasEnd ? endCoord! : validPoles[validPoles.length - 1].coord
      const sorted = [...validPoles].sort(
        (a, b) => calculateDistanceMeters(s, a.coord) - calculateDistanceMeters(s, b.coord)
      )
      initialCoords = [s, ...sorted.map((p) => p.coord), e]
    } else if (hasStart && hasEnd) {
      initialCoords = [startCoord!, endCoord!]
    }
    // Lộ trình truyền vào giữ nguyên từng đỉnh để chỉ số điểm uốn khớp với `coordinates`
    const route = validRawCoords.length > 0 ? initialCoords : dedupeConsecutive(initialCoords)
    currentCoordsRef.current = route

    const fallbackCenter: [number, number] = communeBoundsInfo.center
      ? communeBoundsInfo.center
      : typeof mapBounds?.center?.lng === 'number' &&
        typeof mapBounds?.center?.lat === 'number' &&
        Number.isFinite(mapBounds.center.lng) &&
        Number.isFinite(mapBounds.center.lat)
      ? [mapBounds.center.lng, mapBounds.center.lat]
      : DEFAULT_MAP_CENTER

    const center: [number, number] =
      route.length > 0 ? route[0] : hasStart ? startCoord! : validPoles.length > 0 ? validPoles[0].coord : fallbackCenter

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: GOOGLE_HYBRID_STYLE,
      center,
      zoom: 15,
      minZoom: 6,
      maxZoom: MAP_MAX_ZOOM,
      attributionControl: false,
    })
    mapRef.current = map

    // Chỉ cho cuộn-zoom sau khi bấm vào bản đồ, để cuộn hộp thoại không bị bản đồ chiếm
    map.scrollZoom.disable()
    map.on('click', () => map.scrollZoom.enable())
    map.on('mouseout', () => map.scrollZoom.disable())

    map.on('load', () => {
      const activeBounds = communeBoundsInfo.bounds || toLngLatBounds(mapBounds?.bbox)

      // Khung ranh giới xã
      const bboxGeoJson = toBoundaryGeoJSON(boundaryRef.current, communeBoundsInfo.bbox || mapBounds?.bbox)
      map.addSource('commune-bbox-boundary', {
        type: 'geojson',
        data: bboxGeoJson || { type: 'FeatureCollection', features: [] },
      })
      map.addLayer({
        id: 'commune-bbox-fill',
        type: 'fill',
        source: 'commune-bbox-boundary',
        paint: { 'fill-color': '#0284c7', 'fill-opacity': 0.04 },
      })
      map.addLayer({
        id: 'commune-bbox-line',
        type: 'line',
        source: 'commune-bbox-boundary',
        paint: { 'line-color': '#38bdf8', 'line-width': 2, 'line-dasharray': [3, 2], 'line-opacity': 0.85 },
      })

      if (route.length === 0 && !hasStart && validPoles.length === 0 && activeBounds) {
        map.fitBounds(activeBounds, { padding: 40, duration: 0 })
      }

      // Đường lộ trình
      map.addSource('route-line', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: route.length >= 2 ? route : [] },
          properties: {},
        },
      })
      map.addLayer({
        id: 'route-line-glow',
        type: 'line',
        source: 'route-line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#0284c7',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 5, 16, 9],
          'line-opacity': 0.45,
          'line-blur': 2,
        },
      })
      map.addLayer({
        id: 'route-line-core',
        type: 'line',
        source: 'route-line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#38bdf8',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.8, 16, 4.5],
          'line-opacity': 0.95,
        },
      })

      // Cột đèn
      map.addSource('segment-poles', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: validPoles.map((p) => poleFeature(p)) },
      })
      // Cột có sẵn của tuyến / cột tuyến khác: chấm nhỏ; cột có lỗi vị trí to hơn và viền cam.
      // Biểu thức theo zoom phải nằm ngoài cùng (luật của MapLibre).
      const EXISTING_FILTER = [
        'in',
        ['get', 'variant'],
        ['literal', ['segment', 'neighbor']],
      ] as maplibregl.FilterSpecification
      map.addLayer({
        id: EXISTING_POLE_LAYER,
        type: 'circle',
        source: 'segment-poles',
        filter: EXISTING_FILTER,
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13,
            ['case', ['get', 'invalid'], 4, 2.5],
            17,
            ['case', ['get', 'invalid'], 6, 4],
          ],
          'circle-color': ['match', ['get', 'variant'], 'neighbor', '#e2e8f0', '#2dd4bf'],
          'circle-stroke-width': ['case', ['get', 'invalid'], 3, 1],
          'circle-stroke-color': ['case', ['get', 'invalid'], ISSUE_BORDERS.invalid, '#0f172a'],
        },
      })
      // Chấm nhỏ dưới ghim cột (cột không có variant)
      map.addLayer({
        id: 'segment-poles-core',
        type: 'circle',
        source: 'segment-poles',
        filter: ['!', EXISTING_FILTER] as maplibregl.FilterSpecification,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2, 16, 3],
          'circle-color': '#fde047',
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#0f172a',
          'circle-opacity': 0.9,
        },
      })
      // Mã cột có sẵn: tự hiện khi phóng thật gần, còn lại rê chuột vào cột nào thì hiện cột đó
      const labelLayout = {
        'text-field': ['get', 'code'] as maplibregl.ExpressionSpecification,
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
        'text-anchor': 'top' as const,
        'text-offset': [0, 0.8] as [number, number],
      }
      const labelPaint = {
        'text-color': ['match', ['get', 'variant'], 'neighbor', '#e2e8f0', '#5eead4'] as maplibregl.ExpressionSpecification,
        'text-halo-color': '#0f172a',
        'text-halo-width': 1.5,
      }
      const hoverFilter = (id: string) => ['==', ['get', 'id'], id] as maplibregl.FilterSpecification
      map.addLayer({
        id: 'segment-poles-label',
        type: 'symbol',
        source: 'segment-poles',
        minzoom: POLE_LABEL_MIN_ZOOM,
        filter: EXISTING_FILTER,
        layout: labelLayout,
        paint: labelPaint,
      })
      map.addLayer({
        id: 'segment-poles-label-hover',
        type: 'symbol',
        source: 'segment-poles',
        filter: hoverFilter(''),
        layout: { ...labelLayout, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: labelPaint,
      })
      map.on('mousemove', EXISTING_POLE_LAYER, (e) =>
        map.setFilter('segment-poles-label-hover', hoverFilter(String(e.features?.[0]?.properties?.id ?? '')))
      )
      map.on('mouseleave', EXISTING_POLE_LAYER, () => map.setFilter('segment-poles-label-hover', hoverFilter('')))

      loadedRef.current = true
      renderRoute(route)
      syncEditableMarkers(polesRef.current, editablePoleIds, invalidPoleIds, labeledPoleIds, warningPoleIds)

      const b = getBounds()
      if (b) map.fitBounds(b, ROUTE_FIT_SMOOTH)
      setTimeout(() => mapRef.current?.resize(), 200)
    })

    // Resize khi hộp thoại hiện ra
    const resizeTimer = setTimeout(() => {
      map.resize()
      const b = getBounds()
      if (b) map.fitBounds(b, ROUTE_FIT_INSTANT)
    }, 220)

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver(() => map.resize())
      resizeObserver.observe(containerRef.current)
    }

    return () => {
      clearTimeout(resizeTimer)
      resizeObserver?.disconnect()
      loadedRef.current = false
      startMarkerRef.current?.remove()
      endMarkerRef.current?.remove()
      startMarkerRef.current = null
      endMarkerRef.current = null
      vertexMarkersRef.current.forEach((m) => m.remove())
      vertexMarkersRef.current = []
      draggablePoleMarkers.forEach((entry) => entry.marker.remove())
      draggablePoleMarkers.clear()
      map.remove()
      mapRef.current = null
    }
    // Bản đồ chỉ khởi tạo một lần; thay đổi lộ trình sau đó được xử lý ở effect bên dưới.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Đồng bộ ghim cột: cột kéo được, cột có lỗi / cảnh báo và cột cần hiện nhãn
  const syncEditableMarkers = useCallback(
    (
      currentPoles: SegmentPoleItem[],
      editableIds: string[],
      invalidIds: string[],
      labeledIds: string[],
      warningIds: string[]
    ) => {
      const map = mapRef.current
      if (!map || !loadedRef.current) return

      const validPoles = currentPoles.filter((p) => isValidCoord(p.coord))
      const polesSource = map.getSource('segment-poles') as maplibregl.GeoJSONSource | undefined
      const invalidSet = new Set(invalidIds)
      polesSource?.setData({
        type: 'FeatureCollection',
        features: validPoles.map((p) => poleFeature(p, invalidSet.has(p.id))),
      })

      const editableSet = new Set(editableIds)
      const labeledSet = new Set(labeledIds)
      const warningSet = new Set(warningIds)

      const activePinPoles = validPoles.filter((p) => editableSet.has(p.id) || labeledSet.has(p.id))
      const activeIds = new Set(activePinPoles.map((p) => p.id))

      // Gỡ bỏ các marker không còn nằm trong danh sách hiển thị
      Array.from(draggablePoleMarkersRef.current.entries()).forEach(([id, entry]) => {
        if (!activeIds.has(id)) {
          entry.marker.remove()
          draggablePoleMarkersRef.current.delete(id)
        }
      })

      activePinPoles.forEach((p) => {
        const isEditable = editableSet.has(p.id)
        const look: PinLook = {
          status: p.status,
          issue: invalidSet.has(p.id) ? 'invalid' : warningSet.has(p.id) ? 'warning' : 'none',
          isEditable,
        }
        const label = p.code || p.id
        const currentEntry = draggablePoleMarkersRef.current.get(p.id)

        if (currentEntry) {
          if (draggingPoleIdRef.current !== p.id) {
            currentEntry.marker.setLngLat(p.coord)
          }
          if (currentEntry.look.isEditable !== isEditable) {
            currentEntry.marker.setDraggable(isEditable)
          }
          if (!samePinLook(currentEntry.look, look)) {
            applyPinLook(currentEntry.marker.getElement(), label, look)
            currentEntry.look = look
          }
        } else {
          const el = createDraggablePoleMarkerElement(label, look)
          const marker = new maplibregl.Marker({
            element: el,
            draggable: isEditable,
            anchor: 'bottom',
          })
            .setLngLat(p.coord)
            .addTo(map)

          let rafId: number | null = null
          marker.on('dragstart', () => {
            draggingPoleIdRef.current = p.id
            el.style.cursor = 'grabbing'
          })
          marker.on('drag', () => {
            if (rafId !== null) return
            rafId = window.requestAnimationFrame(() => {
              rafId = null
              const lngLat = marker.getLngLat()
              onPoleLocationChangeRef.current?.(p.id, roundCoord(lngLat.lng), roundCoord(lngLat.lat))
            })
          })
          marker.on('dragend', () => {
            if (rafId !== null) {
              window.cancelAnimationFrame(rafId)
              rafId = null
            }
            const lngLat = marker.getLngLat()
            draggingPoleIdRef.current = null
            el.style.cursor = 'grab'
            onPoleLocationChangeRef.current?.(p.id, roundCoord(lngLat.lng), roundCoord(lngLat.lat))
            renderRoute(currentCoordsRef.current)
          })

          draggablePoleMarkersRef.current.set(p.id, { marker, look })
        }
      })
    },
    [renderRoute]
  )

  // Cập nhật các ghim cột khi danh sách cột hoặc trạng thái hợp lệ thay đổi
  useEffect(() => {
    syncEditableMarkers(poles, editablePoleIds, invalidPoleIds, labeledPoleIds, warningPoleIds)
  }, [poles, editablePoleIds, invalidPoleIds, labeledPoleIds, warningPoleIds, syncEditableMarkers])

  // Bật / tắt sửa hình tuyến (đổi đỉnh khoá) thì dựng lại tay nắm
  const isEditingRoute = Boolean(onMoveVertex)
  const lockedKey = (lockedVertexIndices ?? []).join(',')
  useEffect(() => {
    if (!mapRef.current || !loadedRef.current) return
    if (!draggingPoleIdRef.current && !draggingHandleRef.current) {
      rebuildVertexHandles(currentCoordsRef.current)
    }
  }, [isEditingRoute, lockedKey, rebuildVertexHandles])

  // Cập nhật khung ranh giới xã khi đổi địa bàn
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    const source = map.getSource('commune-bbox-boundary') as maplibregl.GeoJSONSource | undefined
    const bboxGeoJson = toBoundaryGeoJSON(boundaryRef.current, communeBoundsInfo.bbox || mapBounds?.bbox)
    source?.setData(bboxGeoJson || { type: 'FeatureCollection', features: [] })

    const activeBounds = communeBoundsInfo.bounds || toLngLatBounds(mapBounds?.bbox)
    if (currentCoordsRef.current.length === 0 && activeBounds) {
      map.fitBounds(activeBounds, { padding: 40, duration: 600 })
    }
  }, [communeBoundsInfo, mapBounds, communeBoundary])

  // Vẽ lại khi lộ trình truyền vào đổi
  useEffect(() => {
    if (areCoordsEqual(coordinates, currentCoordsRef.current)) return
    renderRoute(coordinates)
  }, [coordinates, renderRoute])

  const handleFitBounds = () => {
    const map = mapRef.current
    if (!map) return
    const bounds = getBounds()
    if (bounds) {
      map.fitBounds(bounds, ROUTE_FIT_SMOOTH)
    } else if (communeBoundsInfo.bounds) {
      map.fitBounds(communeBoundsInfo.bounds, { padding: 40, duration: 600 })
    } else if (mapBounds?.bbox) {
      const b = toLngLatBounds(mapBounds.bbox)
      if (b) map.fitBounds(b, { padding: 40, duration: 600 })
    }
  }

  const controlClass =
    'w-7 h-7 bg-white/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-700 backdrop-blur-md rounded-lg shadow-md border border-slate-200/80 dark:border-slate-600/80 flex items-center justify-center transition cursor-pointer'

  const effectiveMinHeight = height && height !== '100%' ? height : '340px'

  return (
    <div
      style={{ height, minHeight: effectiveMinHeight }}
      className="relative w-full h-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-inner group"
    >
      <div
        ref={containerRef}
        style={{ height: '100%', width: '100%', minHeight: effectiveMinHeight }}
        className="w-full h-full bg-blue-50"
      />

      <div className="absolute top-2 right-2 z-50 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
          title="Phóng to"
          className={`${controlClass} text-slate-700 dark:text-slate-200`}
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
          title="Thu nhỏ"
          className={`${controlClass} text-slate-700 dark:text-slate-200`}
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleFitBounds}
          title="Bao quát toàn tuyến"
          className={`${controlClass} text-blue-600 dark:text-blue-400`}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
}

export default SegmentRouteMap
