import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useCommuneBoundary } from '../../../../../hooks/gis-map/useCommuneBoundary'
import { useSelector, useDispatch } from 'react-redux'
import { toast } from 'sonner'
import { AssetModalFrame, AssetModalHeader, AssetModalFooter, AssetModalError } from '../../common/AssetModal'
import { createManagedAreaControl } from '../../../../../utils/gis-map/MapRecenterControl'
import {
  PlusCircle,
  MapPin,
  CheckCircle2,
  Trash2,
  Route,
  Layers,
  AlertCircle,
  Zap,
} from 'lucide-react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  GOOGLE_HYBRID_STYLE,
  DEFAULT_MAP_CENTER,
  MAP_MAX_ZOOM,
  FIT_BOUNDS_ASSET_ADD_INSTANT,
  FIT_BOUNDS_ASSET_ADD_SMOOTH,
  toLngLatBounds,
  toBoundaryGeoJSON,
  isPointInBounds,
  OUTSIDE_MANAGED_AREA_MESSAGE,
  getCommuneBboxInfo,
} from '../../../../../utils/gis-map/mapUtils'
import type { OrderedPole } from '../../../../../utils/gis-map/segmentPoleOrder'
import { parseLineStringWkt } from '../../../../../utils/gis-map/routeUtils'
import { placeBends, replaceEdgeBends, type LngLat } from '../../../../../utils/gis-map/lineEdit'
import { drawBendHandles } from '../../../../../utils/gis-map/bendHandles'
import { ADDED_COLOR, REMOVED_COLOR, diffRouteLines } from './EditPoleMap'
import {
  isRoadShape,
  segmentLineAfter,
  spliceNewPolesIntoRoute,
} from '../../../../../utils/gis-map/segmentRoadShape'
import { clearSegmentDetail, fetchSegmentDetailRequest } from '../../../../../feature/assets/assetSlice'
import { fetchMapLayersRequest } from '../../../../../feature/map/mapSlice'
import type { RootState } from '../../../../../redux/rootReducer'
import type { PoleListItem } from '../../../../../types/assets/poles'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import { CabinetSearchSelect } from '../../common/CabinetSearchSelect'
import { CollapsibleMapLegend } from '../../../../../components/CollapsibleMapLegend'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'
import { AssetRegisterFields } from '../../common/AssetRegisterFields'
import {
  parseAssetRegister,
  toAssetRegisterDraft,
  type AssetRegisterDraft,
  type AssetRegisterField,
} from '../../../../../utils/assets/assetRegister'

const POLE_REGISTER_FIELDS: AssetRegisterField[] = ['install_date', 'managing_unit']

interface AddPoleModalProps {
  isOpen: boolean
  onClose: () => void
  onAddPole?: (data: PoleListItem) => void
  /** `routeLine`: hình tuyến đã uốn tay trên bản đồ (không uốn thì bỏ trống, saga tự ghép). */
  onAddPoles: (poles: PoleListItem[], routeLine?: [number, number][]) => void
  existingPoleCount: number
  availableSegments?: SegmentListItem[]
  availableCabinets?: CabinetListItem[]
}

interface PoleRowDraft {
  rowId: string
  pole_id: string
  lat: string
  lng: string
  note: string
  near_sensitive_poi: boolean
}

/** Vẽ đoạn sẽ bỏ (đỏ) và đoạn sẽ thêm (xanh lá) giữa tuyến đang lưu `saved` và hình xem trước `preview`. */
const setRouteDiff = (map: maplibregl.Map, saved: LngLat[], preview: LngLat[]) => {
  const diff = diffRouteLines(saved, preview)
  const setLines = (id: string, coordinates: LngLat[][]) =>
    (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiLineString', coordinates },
    })
  setLines('segment-route-removed', diff.removed)
  setLines('segment-route-added', diff.added)
}

export const AddPoleModal: React.FC<AddPoleModalProps> = ({
  isOpen,
  onClose,
  onAddPole,
  onAddPoles,
  existingPoleCount,
  availableSegments,
  availableCabinets,
}) => {
  const segmentList = availableSegments || []

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersMapRef = useRef<Map<string, maplibregl.Marker>>(new Map())
  const cabinetMarkerRef = useRef<maplibregl.Marker | null>(null)
  const existingPolePopupRef = useRef<maplibregl.Popup | null>(null)
  const bendMarkersRef = useRef<maplibregl.Marker[]>([])

  // Redux Store Data & Actions
  const dispatch = useDispatch()
  const mapSegments = useSelector((state: RootState) => state.map.segments)
  const mapPoles = useSelector((state: RootState) => state.map.poles)
  const allPoles = useSelector((state: RootState) => state.assets.poles)

  useEffect(() => {
    if (isOpen && mapSegments.length === 0) {
      dispatch(fetchMapLayersRequest())
    }
  }, [isOpen, mapSegments.length, dispatch])

  // Top Section States
  const [selectedSegmentId, setSelectedSegmentId] = useState('')
  const [selectedCabinetId, setSelectedCabinetId] = useState('')
  const [selectedFeederId, setSelectedFeederId] = useState('')
  // Chưa biết GPS: chỉ nhập thông tin cột, không cắm trên bản đồ
  const [noGps, setNoGps] = useState(false)
  // Ngày dựng cột, đơn vị quản lý: chung cho cả loạt cột
  const [register, setRegister] = useState<AssetRegisterDraft>(() => toAssetRegisterDraft())
  const noGpsRef = useRef(noGps)
  noGpsRef.current = noGps
  useEffect(() => {
    if (!noGps) requestAnimationFrame(() => mapRef.current?.resize())
  }, [noGps])

  // Map Bounds từ Backend để giới hạn không gian địa bàn
  const currentUser = useSelector((state: RootState) => state?.auth?.user)
  const mapBounds = currentUser?.map_bounds
  const userCommunes = currentUser?.communes
  const adminCommunes = useSelector((state: RootState) => state?.adminCommunes?.communes)

  // Danh sách mạch điện từ Redux store
  const allFeeders = useSelector((state: RootState) => state.assets.feeders)

  // Bottom Section: Pole Rows State
  const [rows, setRows] = useState<PoleRowDraft[]>([])
  // Điểm uốn kéo tay trên các khúc tuyến vừa vẽ lại (theo cạnh; kéo cột thì khúc kề cột tự bỏ điểm uốn)
  const [bends, setBends] = useState<LngLat[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Current active metadata
  const currentSegment = segmentList.find((s) => s.segment_id === selectedSegmentId)
  const activeCommuneId = currentSegment?.commune_id || currentUser?.commune_ids?.[0]
  const communeBoundsInfo = useMemo(() => {
    return getCommuneBboxInfo(activeCommuneId, userCommunes, adminCommunes, mapBounds)
  }, [activeCommuneId, userCommunes, adminCommunes, mapBounds])
  const communeBoundary = useCommuneBoundary(activeCommuneId)
  const boundaryRef = useRef(communeBoundary)
  boundaryRef.current = communeBoundary
  const activeBounds = useMemo(
    () => communeBoundsInfo.bounds || toLngLatBounds(mapBounds?.bbox),
    [communeBoundsInfo, mapBounds]
  )
  const activeBoundsRef = useRef(activeBounds)
  activeBoundsRef.current = activeBounds

  // Merged existing poles belonging to the currently selected segment (allPoles + mapPoles)
  const existingPolesOnSegment = useMemo(() => {
    if (!selectedSegmentId) return []

    const polesMap = new Map<
      string,
      {
        pole_id: string
        code: string
        segment_id: string
        lat: number
        lng: number
        cabinet_id?: string | null
      }
    >()

    // 1. From allPoles (state.assets.poles)
    allPoles.forEach((p) => {
      if (
        p.segment_id === selectedSegmentId &&
        p.location &&
        Number.isFinite(p.location.lat) &&
        Number.isFinite(p.location.lng)
      ) {
        const id = p.pole_id || p.external_ref || `${p.location.lng.toFixed(6)}-${p.location.lat.toFixed(6)}`
        polesMap.set(id, {
          pole_id: p.pole_id || id,
          code: p.external_ref || '',
          segment_id: p.segment_id,
          lat: p.location.lat,
          lng: p.location.lng,
          cabinet_id: p.cabinet_id || p.feeder_id || null,
        })
      }
    })

    // 2. From mapPoles (state.map.poles PostGIS GIS)
    mapPoles.forEach((mp) => {
      if (
        mp.properties?.segment_id === selectedSegmentId &&
        mp.geometry?.type === 'Point' &&
        Array.isArray(mp.geometry.coordinates) &&
        mp.geometry.coordinates.length >= 2 &&
        Number.isFinite(mp.geometry.coordinates[0]) &&
        Number.isFinite(mp.geometry.coordinates[1])
      ) {
        const lng = mp.geometry.coordinates[0]
        const lat = mp.geometry.coordinates[1]
        const id = mp.properties.pole_id || `${lng.toFixed(6)}-${lat.toFixed(6)}`
        if (!polesMap.has(id)) {
          polesMap.set(id, {
            pole_id: id,
            code: id,
            segment_id: mp.properties.segment_id,
            lat,
            lng,
            cabinet_id: null,
          })
        }
      }
    })

    return Array.from(polesMap.values())
  }, [allPoles, mapPoles, selectedSegmentId])

  const existingPolesGeoJSON = useMemo(() => {
    return {
      type: 'FeatureCollection' as const,
      features: existingPolesOnSegment.map((p) => ({
        type: 'Feature' as const,
        properties: {
          id: p.pole_id,
          code: p.code,
          segment_id: p.segment_id,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [p.lng, p.lat] as [number, number],
        },
      })),
    }
  }, [existingPolesOnSegment])

  const existingPolesGeoJSONRef = useRef(existingPolesGeoJSON)
  existingPolesGeoJSONRef.current = existingPolesGeoJSON

  // Toàn bộ tủ điện trong địa bàn Manager đang quản lý
  const availableCabinetsOnSegment = useMemo(() => {
    if (!availableCabinets) return []
    return availableCabinets
  }, [availableCabinets])

  const currentCabinet = findByIdOrRef(availableCabinetsOnSegment, (c) => c.cabinet_id, selectedCabinetId)

  // Danh sách mạch điện khả dụng của Tủ điện đang chọn
  const availableFeedersOnCabinet = useMemo(() => {
    if (!selectedCabinetId || !allFeeders) return []
    const cabId = currentCabinet?.cabinet_id || selectedCabinetId
    const cabExt = currentCabinet?.external_ref
    return allFeeders.filter((f) => {
      if (f.cabinet?.cabinet_id && (f.cabinet.cabinet_id === cabId || f.cabinet.cabinet_id === cabExt)) return true
      if (currentCabinet?.feeder_ids?.includes(f.feeder_id || '')) return true
      if (cabExt && f.external_ref && f.external_ref.toLowerCase().includes(cabExt.toLowerCase())) return true
      return false
    })
  }, [allFeeders, selectedCabinetId, currentCabinet])

  // Tự động gán mạch nếu tủ chỉ có 1 mạch hoặc mạch đầu tiên nếu có nhiều mạch
  useEffect(() => {
    if (availableFeedersOnCabinet.length === 1) {
      setSelectedFeederId(availableFeedersOnCabinet[0].feeder_id || '')
    } else if (availableFeedersOnCabinet.length > 1) {
      if (!selectedFeederId || !availableFeedersOnCabinet.some((f) => f.feeder_id === selectedFeederId)) {
        setSelectedFeederId(availableFeedersOnCabinet[0].feeder_id || '')
      }
    } else {
      setSelectedFeederId('')
    }
  }, [availableFeedersOnCabinet, selectedFeederId])

  // Hình tuyến đang lưu (kèm điểm uốn) của tuyến được chọn, lấy từ Backend
  const segmentDetail = useSelector((state: RootState) => state.assets?.segmentDetail)
  useEffect(() => {
    if (!isOpen || !selectedSegmentId) return
    dispatch(fetchSegmentDetailRequest(selectedSegmentId))
    return () => {
      dispatch(clearSegmentDetail())
    }
  }, [dispatch, isOpen, selectedSegmentId])
  const isSegmentDetailReady = segmentDetail?.segmentId === selectedSegmentId && segmentDetail.isSettled
  const storedGeomWkt = isSegmentDetailReady ? segmentDetail.geomWkt : null

  // Tuyến chưa có hình hoặc là đường nối cột: đường chạy theo cột (hình đang lưu + cột hiện hữu + cột đang thêm,
  // điểm uốn đã đặt được giữ), cập nhật khi lưu. Tuyến có hình thật (theo con đường): hình giữ nguyên.
  const existingRoute = useMemo<OrderedPole[]>(
    () => existingPolesOnSegment.map((p) => ({ id: p.pole_id, coord: [p.lng, p.lat] as [number, number] })),
    [existingPolesOnSegment]
  )
  const roadShape = useMemo(() => isRoadShape(existingRoute, storedGeomWkt), [existingRoute, storedGeomWkt])
  const buildPreviewCoords = useCallback(
    (draft: OrderedPole[]): [number, number][] => {
      if (roadShape && storedGeomWkt) {
        // Hình thật: ghép cột mới vào khúc giữa hai cột kề như form sửa cột, phần còn lại giữ nguyên
        const line = parseLineStringWkt(storedGeomWkt)
        return spliceNewPolesIntoRoute(line, existingRoute, draft) ?? line
      }
      return segmentLineAfter(existingRoute, storedGeomWkt, [...existingRoute, ...draft]).line
    },
    [existingRoute, roadShape, storedGeomWkt]
  )
  const buildPreviewCoordsRef = useRef(buildPreviewCoords)
  buildPreviewCoordsRef.current = buildPreviewCoords

  // Các cột đang thêm có tọa độ hợp lệ; `override` thay vị trí một cột (đang kéo)
  const draftPolesOf = (list: PoleRowDraft[], override?: { rowId: string; coord: [number, number] }): OrderedPole[] =>
    list.flatMap((r) => {
      if (override && r.rowId === override.rowId) return [{ id: r.rowId, coord: override.coord }]
      const lat = parseFloat(r.lat)
      const lng = parseFloat(r.lng)
      return Number.isNaN(lat) || Number.isNaN(lng) ? [] : [{ id: r.rowId, coord: [lng, lat] as [number, number] }]
    })

  const baseCoords = useMemo(() => buildPreviewCoords([]), [buildPreviewCoords])
  const segmentCoords = useMemo(
    () => buildPreviewCoords(draftPolesOf(rows)),
    [buildPreviewCoords, rows]
  )
  // Điểm uốn giữ nguyên khi kéo cột, tự ghép vào khúc vừa vẽ lại; chỉ mất khi nhấp đúp xoá
  const placed = useMemo(() => placeBends(segmentCoords, baseCoords, bends), [segmentCoords, baseCoords, bends])
  const bentCoords = placed.line
  const bendEdges = placed.edges

  // Keep refs synchronized for event callbacks
  const selectedSegmentIdRef = useRef(selectedSegmentId)
  selectedSegmentIdRef.current = selectedSegmentId
  const segmentCoordsRef = useRef<[number, number][]>([])
  segmentCoordsRef.current = bentCoords
  const previewCoordsRef = useRef<[number, number][]>([])
  previewCoordsRef.current = segmentCoords
  const bendsRef = useRef(bends)
  bendsRef.current = bends
  const baseCoordsRef = useRef(baseCoords)
  baseCoordsRef.current = baseCoords
  const rowsRef = useRef<PoleRowDraft[]>([])
  rowsRef.current = rows
  const existingPolesOnSegmentRef = useRef(existingPolesOnSegment)
  existingPolesOnSegmentRef.current = existingPolesOnSegment
  const lastMarkerDragEndRef = useRef(0)

  // Handle segment change: reset cabinet selection
  const handleSegmentChange = (newSegmentId: string) => {
    setSelectedSegmentId(newSegmentId)
    setSelectedCabinetId('')
    setErrorMsg(null)
    setBends([])
  }

  // Reset all fields to empty/null when modal opens
  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null)
      setSelectedSegmentId('')
      setSelectedCabinetId('')
      setRegister(toAssetRegisterDraft())
      setRows([])
      setBends([])
    }
  }, [isOpen])

  // Thêm một cột nháp ở đúng vị trí đã chọn (cột đặt tự do, không bám vào đường)
  const addPoleAtPoint = useCallback((lng: number, lat: number) => {
    setErrorMsg(null)
    if (noGpsRef.current) return
    if (!selectedSegmentIdRef.current) {
      setErrorMsg('Vui lòng chọn Tuyến đường áp dụng ở mục 1 trước khi cắm cột đèn!')
      return
    }
    // Cột trùng đúng vị trí cột nháp khác thì nhích sang bên để còn thấy và kéo được
    let atLng = lng
    const taken = (x: number) =>
      rowsRef.current.some((r) => Math.abs(parseFloat(r.lng) - x) < 0.000005 && Math.abs(parseFloat(r.lat) - lat) < 0.000005)
    while (taken(atLng)) atLng += 0.00003

    const newRow: PoleRowDraft = {
      rowId: `row-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      pole_id: '',
      lat: lat.toFixed(6),
      lng: atLng.toFixed(6),
      note: '',
      near_sensitive_poi: false,
    }
    setRows((prev) => [...prev, newRow])
  }, [])

  // Handler: Add New Pole Row via button
  const handleAddRow = () => {
    setErrorMsg(null)

    if (!selectedSegmentId) {
      setErrorMsg('Vui lòng chọn Tuyến đường áp dụng ở mục 1 trước khi thêm cột đèn!')
      return
    }

    if (!selectedCabinetId) {
      setErrorMsg('Vui lòng chọn Tủ điện điều khiển trực tiếp quản lý các cột đèn này!')
      return
    }

    if (noGps) {
      setRows((prev) => [
        ...prev,
        {
          rowId: `row-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          pole_id: '',
          lat: '',
          lng: '',
          note: '',
          near_sensitive_poi: false,
        },
      ])
      return
    }

    // Đặt cột ở giữa vùng bản đồ đang nhìn; người dùng kéo tới đúng chỗ
    const center = mapRef.current?.getCenter()
    if (!center) return
    if (!isPointInBounds(activeBoundsRef.current, center.lng, center.lat, boundaryRef.current)) {
      toast.error(OUTSIDE_MANAGED_AREA_MESSAGE)
      return
    }
    addPoleAtPoint(center.lng, center.lat)
  }

  // Handler: Delete row
  const handleDeleteRow = (rowId: string) => {
    const marker = markersMapRef.current.get(rowId)
    if (marker) {
      marker.remove()
      markersMapRef.current.delete(rowId)
    }
    setRows((prev) => prev.filter((r) => r.rowId !== rowId))
  }

  // Handler: Update specific field in row
  const handleUpdateRow = <K extends keyof PoleRowDraft>(rowId: string, field: K, value: PoleRowDraft[K]) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r))
    )
  }

  // Initialize MapLibre satellite map
  useEffect(() => {
    if (!isOpen || !mapContainerRef.current) return

    const initialCenter: [number, number] =
      communeBoundsInfo.center
        ? communeBoundsInfo.center
        : typeof mapBounds?.center?.lng === 'number' &&
          typeof mapBounds?.center?.lat === 'number' &&
          Number.isFinite(mapBounds.center.lng) &&
          Number.isFinite(mapBounds.center.lat)
        ? [mapBounds.center.lng, mapBounds.center.lat]
        : DEFAULT_MAP_CENTER

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: GOOGLE_HYBRID_STYLE,
      center: initialCenter,
      zoom: 14.5,
      maxZoom: MAP_MAX_ZOOM,
      attributionControl: false,
    })

    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right')
    map.addControl(createManagedAreaControl(() => activeBoundsRef.current), 'top-right')

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        if (mapRef.current) {
          mapRef.current.resize()
        }
      })
      resizeObserver.observe(mapContainerRef.current)
    }

    map.on('load', () => {
      const activeBounds = communeBoundsInfo.bounds || toLngLatBounds(mapBounds?.bbox)

      const bboxGeoJson = toBoundaryGeoJSON(boundaryRef.current, communeBoundsInfo.bbox || mapBounds?.bbox)
      if (!map.getSource('commune-bbox-boundary')) {
        map.addSource('commune-bbox-boundary', {
          type: 'geojson',
          data: bboxGeoJson || { type: 'FeatureCollection', features: [] },
        })

        map.addLayer({
          id: 'commune-bbox-fill',
          type: 'fill',
          source: 'commune-bbox-boundary',
          paint: {
            'fill-color': '#0284c7',
            'fill-opacity': 0.04,
          },
        })

        map.addLayer({
          id: 'commune-bbox-line',
          type: 'line',
          source: 'commune-bbox-boundary',
          paint: {
            'line-color': '#38bdf8',
            'line-width': 2,
            'line-dasharray': [3, 2],
            'line-opacity': 0.85,
          },
        })
      }

      if (!selectedSegmentId && rowsRef.current.length === 0 && activeBounds) {
        map.fitBounds(activeBounds, { padding: 40, duration: 0 })
      }
      setTimeout(() => {
        map.resize()
      }, 100)
      // Add route line source
      if (!map.getSource('segment-route')) {
        map.addSource('segment-route', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: baseCoordsRef.current.length >= 2 ? baseCoordsRef.current : [],
            },
          },
        })

        // Outer glow/casing
        map.addLayer({
          id: 'segment-route-casing',
          type: 'line',
          source: 'segment-route',
          paint: {
            'line-color': '#0284c7',
            'line-width': 7,
            'line-opacity': 0.6,
          },
        })

        // Inner bright route line
        map.addLayer({
          id: 'segment-route-line',
          type: 'line',
          source: 'segment-route',
          paint: {
            'line-color': '#38bdf8',
            'line-width': 4.5,
            'line-opacity': 0.95,
          },
        })
      }

      // Đoạn sẽ bỏ (đỏ nét đứt) và đoạn sẽ thêm (xanh lá nét đứt), như form sửa cột
      if (!map.getSource('segment-route-removed')) {
        const diff = diffRouteLines(baseCoordsRef.current, segmentCoordsRef.current)
        map.addSource('segment-route-removed', {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: diff.removed } },
        })
        map.addLayer({
          id: 'segment-route-removed',
          type: 'line',
          source: 'segment-route-removed',
          paint: { 'line-color': REMOVED_COLOR, 'line-width': 4, 'line-dasharray': [2, 2], 'line-opacity': 0.95 },
        })
        map.addSource('segment-route-added', {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: diff.added } },
        })
        map.addLayer({
          id: 'segment-route-added-casing',
          type: 'line',
          source: 'segment-route-added',
          paint: { 'line-color': '#ffffff', 'line-width': 5.5, 'line-dasharray': [2, 2], 'line-opacity': 0.6 },
        })
        map.addLayer({
          id: 'segment-route-added',
          type: 'line',
          source: 'segment-route-added',
          paint: { 'line-color': ADDED_COLOR, 'line-width': 3.5, 'line-dasharray': [2, 2], 'line-opacity': 0.95 },
        })
      }

      // Add existing poles on segment source & layers
      if (!map.getSource('existing-segment-poles')) {
        map.addSource('existing-segment-poles', {
          type: 'geojson',
          data: existingPolesGeoJSONRef.current,
        })

        // Subtle glow halo
        map.addLayer({
          id: 'existing-poles-glow',
          type: 'circle',
          source: 'existing-segment-poles',
          paint: {
            'circle-color': '#eab308',
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 5, 16, 8],
            'circle-opacity': 0.45,
            'circle-blur': 0.5,
          },
        })

        // Warm LED yellow circle
        map.addLayer({
          id: 'existing-poles-circle',
          type: 'circle',
          source: 'existing-segment-poles',
          paint: {
            'circle-color': '#fde047',
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 5],
            'circle-stroke-width': 1.5,
            'circle-stroke-color': '#ffffff',
          },
        })

        // Hover events for tooltip popup
        map.on('mouseenter', 'existing-poles-circle', (e) => {
          map.getCanvas().style.cursor = 'pointer'
          if (!e.features || !e.features[0]) return

          const feat = e.features[0]
          let coords: [number, number] = [e.lngLat.lng, e.lngLat.lat]
          if (feat.geometry && feat.geometry.type === 'Point' && Array.isArray(feat.geometry.coordinates)) {
            coords = [feat.geometry.coordinates[0], feat.geometry.coordinates[1]]
          }
          const code = feat.properties?.code || 'Cột chưa cấp mã'

          if (!existingPolePopupRef.current) {
            existingPolePopupRef.current = new maplibregl.Popup({
              closeButton: false,
              closeOnClick: false,
              offset: 8,
              className: 'existing-pole-hover-popup',
            })
          }

          existingPolePopupRef.current
            .setLngLat(coords)
            .setHTML(
              `<div style="font-family: inherit; font-size: 11px; font-weight: 700; color: #0f172a; padding: 2px 4px; white-space: nowrap;">` +
                `💡 Cột hiện hữu: <span style="color: #2563eb;">${code}</span>` +
                `</div>`
            )
            .addTo(map)
        })

        map.on('mouseleave', 'existing-poles-circle', () => {
          map.getCanvas().style.cursor = ''
          if (existingPolePopupRef.current) {
            existingPolePopupRef.current.remove()
          }
        })
      }

      // Initial fit bounds
      if (segmentCoordsRef.current.length >= 2) {
        const bounds = new maplibregl.LngLatBounds()
        segmentCoordsRef.current.forEach((coord) => bounds.extend(coord))
        map.fitBounds(bounds, FIT_BOUNDS_ASSET_ADD_INSTANT)
      }
    })

    // Click map to add a pole right where it was clicked
    map.on('click', (e) => {
      // Bỏ qua khi click bắt nguồn từ marker để tránh kéo thả hoặc bấm marker tự thêm cột mới
      if ((e.originalEvent.target as HTMLElement | null)?.closest('.maplibregl-marker')) return
      // Bỏ qua click rơi xuống canvas ngay sau khi thả kéo marker
      if (Date.now() - lastMarkerDragEndRef.current < 300) return
      if (noGpsRef.current) return
      if (!selectedSegmentIdRef.current) return
      if (!isPointInBounds(activeBoundsRef.current, e.lngLat.lng, e.lngLat.lat, boundaryRef.current)) {
        toast.error(OUTSIDE_MANAGED_AREA_MESSAGE)
        return
      }
      addPoleAtPoint(e.lngLat.lng, e.lngLat.lat)
    })

    const markersMap = markersMapRef.current

    return () => {
      resizeObserver?.disconnect()
      if (existingPolePopupRef.current) {
        existingPolePopupRef.current.remove()
        existingPolePopupRef.current = null
      }
      markersMap.forEach((marker) => marker.remove())
      markersMap.clear()
      bendMarkersRef.current.forEach((marker) => marker.remove())
      bendMarkersRef.current = []
      if (cabinetMarkerRef.current) {
        cabinetMarkerRef.current.remove()
        cabinetMarkerRef.current = null
      }
      map.remove()
      mapRef.current = null
    }
  }, [isOpen, addPoleAtPoint, mapBounds])

  // Cập nhật Bbox, giới hạn và khung viền khi communeBoundsInfo hoặc mapBounds thay đổi
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const activeBounds = communeBoundsInfo.bounds || toLngLatBounds(mapBounds?.bbox)

    const source = map.getSource('commune-bbox-boundary') as maplibregl.GeoJSONSource | undefined
    if (source) {
      const bboxGeoJson = toBoundaryGeoJSON(boundaryRef.current, communeBoundsInfo.bbox || mapBounds?.bbox)
      source.setData(bboxGeoJson || ({ type: 'FeatureCollection', features: [] } as any))
    }

    if (!selectedSegmentId && rows.length === 0 && activeBounds) {
      map.fitBounds(activeBounds, { padding: 40, duration: 600 })
    }
  }, [communeBoundsInfo, mapBounds, communeBoundary, selectedSegmentId, rows.length])

  // Synchronize existing poles GeoJSON data when selected segment or allPoles changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const updatePolesSource = () => {
      const source = map.getSource('existing-segment-poles') as maplibregl.GeoJSONSource | undefined
      if (source) {
        source.setData(existingPolesGeoJSON)
      }
    }

    const source = map.getSource('existing-segment-poles') as maplibregl.GeoJSONSource | undefined
    if (source) {
      updatePolesSource()
    } else if (map.isStyleLoaded()) {
      updatePolesSource()
    } else {
      map.once('load', updatePolesSource)
    }
  }, [existingPolesGeoJSON])

  // Vẽ lại đường tuyến mỗi khi nó đổi (thêm / dời cột)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const updateSource = () => {
      const source = map.getSource('segment-route') as maplibregl.GeoJSONSource | undefined
      source?.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: baseCoords.length >= 2 ? baseCoords : [],
        },
      })
      setRouteDiff(map, baseCoords, bentCoords)
    }

    if (map.getSource('segment-route') || map.isStyleLoaded()) {
      updateSource()
    } else {
      map.once('load', updateSource)
    }
  }, [baseCoords, bentCoords])

  // Tay nắm uốn trên các khúc tuyến vừa vẽ lại; đang kéo thì vẽ lại đường ngay
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const draw = () => {
      bendMarkersRef.current.forEach((m) => m.remove())
      bendMarkersRef.current = drawBendHandles(map, bendEdges, {
        onDrag: (key, points) => {
          const edge = bendEdges.find((e) => e.key === key)
          const dragged = edge ? replaceEdgeBends(bendsRef.current, edge, points.slice(1, -1)) : bendsRef.current
          setRouteDiff(map, baseCoordsRef.current, placeBends(previewCoordsRef.current, baseCoordsRef.current, dragged).line)
        },
        onChange: (key, edgeBends) => {
          lastMarkerDragEndRef.current = Date.now()
          const edge = bendEdges.find((e) => e.key === key)
          if (edge) setBends((prev) => replaceEdgeBends(prev, edge, edgeBends))
        },
      })
    }

    if (map.getSource('segment-route') || map.isStyleLoaded()) {
      draw()
    } else {
      map.once('load', draw)
    }
  }, [bendEdges])

  // Chỉ zoom về tuyến khi đổi tuyến hoặc hình tuyến đang lưu đổi, không zoom mỗi lần thêm / kéo cột
  useEffect(() => {
    const map = mapRef.current
    if (!map || baseCoords.length < 2) return
    const fit = () => {
      const bounds = new maplibregl.LngLatBounds()
      baseCoords.forEach((coord) => bounds.extend(coord))
      map.fitBounds(bounds, FIT_BOUNDS_ASSET_ADD_SMOOTH)
    }
    if (map.getSource('segment-route') || map.isStyleLoaded()) fit()
    else map.once('load', fit)
  }, [baseCoords])

  // Update Cabinet Marker on route
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (cabinetMarkerRef.current) {
      cabinetMarkerRef.current.remove()
      cabinetMarkerRef.current = null
    }

    if (
      currentCabinet &&
      currentCabinet.location &&
      Number.isFinite(currentCabinet.location.lat) &&
      Number.isFinite(currentCabinet.location.lng)
    ) {
      const el = document.createElement('div')
      el.className = 'cabinet-marker select-none pointer-events-none'
      el.style.width = '0px'
      el.style.height = '0px'
      el.style.position = 'relative'
      el.innerHTML = `
        <div style="position: absolute; top: -14px; left: -14px; width: 28px; height: 28px; background: linear-gradient(135deg, #7c3aed, #4f46e5); border: 2.5px solid #ffffff; border-radius: 9px; display: flex; align-items: center; justify-content: center; color: #fbbf24; font-size: 13px; font-weight: 800; box-shadow: 0 4px 12px rgba(124, 58, 237, 0.6), 0 2px 6px rgba(0,0,0,0.4); z-index: 2;">
          ⚡
        </div>
        <div style="position: absolute; top: 17px; left: 50%; transform: translateX(-50%); background: rgba(15, 23, 42, 0.92); color: #ffffff; padding: 1.5px 6px; border-radius: 5px; font-size: 9.5px; font-weight: 700; white-space: nowrap; border: 1px solid rgba(255,255,255,0.25); box-shadow: 0 2px 4px rgba(0,0,0,0.5); z-index: 1;">
          ${currentCabinet.cabinet_name || currentCabinet.external_ref || 'Tủ'}
        </div>
      `
      const marker = new maplibregl.Marker({
        element: el,
        anchor: 'center',
      })
        .setLngLat([currentCabinet.location.lng, currentCabinet.location.lat])
        .addTo(map)

      cabinetMarkerRef.current = marker
    }
  }, [currentCabinet])

  // Synchronize Pole Markers (kéo tự do)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const currentRowIds = new Set(rows.map((r) => r.rowId))

    // 1. Remove markers no longer in rows
    markersMapRef.current.forEach((marker, rowId) => {
      if (!currentRowIds.has(rowId)) {
        marker.remove()
        markersMapRef.current.delete(rowId)
      }
    })

    // 2. Add or update markers for rows
    rows.forEach((row, index) => {
      const parsedLat = parseFloat(row.lat)
      const parsedLng = parseFloat(row.lng)
      if (isNaN(parsedLat) || isNaN(parsedLng)) return

      let marker = markersMapRef.current.get(row.rowId)

      if (!marker) {
        // Create new marker element
        const el = document.createElement('div')
        el.className = 'pole-marker cursor-grab active:cursor-grabbing select-none'
        el.innerHTML = `
          <div style="width: 20px; height: 20px; background: #059669; border: 2px solid #ffffff; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #ffffff; font-size: 10px; font-weight: 800; box-shadow: 0 2px 8px rgba(0,0,0,0.4); user-select: none;">
            ${index + 1}
          </div>
        `

        marker = new maplibregl.Marker({
          element: el,
          draggable: true,
        })
          .setLngLat([parsedLng, parsedLat])
          .addTo(map)

        // Ensure marker container is positioned on top layer
        marker.getElement().style.zIndex = '50'

        // Drag start: disable map panning to make dragging responsive
        let dragStartPos = marker.getLngLat()
        marker.on('dragstart', () => {
          dragStartPos = marker!.getLngLat()
          map.dragPan.disable()
        })

        // Kéo tự do; đường xem trước chạy theo cột ngay khi kéo
        marker.on('drag', () => {
          const raw = marker!.getLngLat()
          const draft = draftPolesOf(rowsRef.current, { rowId: row.rowId, coord: [raw.lng, raw.lat] })
          const coords = placeBends(buildPreviewCoordsRef.current(draft), baseCoordsRef.current, bendsRef.current).line
          setRouteDiff(map, baseCoordsRef.current, coords)
        })

        // Drag end: bật lại kéo bản đồ và ghi vị trí mới vào dòng
        marker.on('dragend', () => {
          lastMarkerDragEndRef.current = Date.now()
          map.dragPan.enable()
          const raw = marker!.getLngLat()
          if (!isPointInBounds(activeBoundsRef.current, raw.lng, raw.lat, boundaryRef.current)) {
            marker!.setLngLat(dragStartPos)
            toast.error(OUTSIDE_MANAGED_AREA_MESSAGE)
            setRows((prev) => [...prev])
            return
          }
          setRows((prev) =>
            prev.map((r) =>
              r.rowId === row.rowId ? { ...r, lat: raw.lat.toFixed(6), lng: raw.lng.toFixed(6) } : r
            )
          )
        })

        markersMapRef.current.set(row.rowId, marker)
      } else {
        // Update index number and coordinates
        const el = marker.getElement()
        el.style.zIndex = '50'
        const inner = el.querySelector('div')
        if (inner) {
          inner.innerText = String(index + 1)
        }
        const currentPos = marker.getLngLat()
        if (
          Math.abs(currentPos.lng - parsedLng) > 0.000001 ||
          Math.abs(currentPos.lat - parsedLat) > 0.000001
        ) {
          marker.setLngLat([parsedLng, parsedLat])
        }
      }
    })
  }, [rows])

  if (!isOpen) return null

  // Batch Submit Handler
  const handleBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!selectedSegmentId) {
      setErrorMsg('Vui lòng chọn Tuyến đường áp dụng!')
      return
    }

    if (!selectedCabinetId) {
      setErrorMsg('Vui lòng chọn Tủ điện điều khiển trực tiếp quản lý các cột!')
      return
    }

    if (rows.length === 0) {
      setErrorMsg('Vui lòng bấm "Thêm Cột" hoặc click trên bản đồ để khai báo ít nhất một cột đèn!')
      return
    }

    const parsedRegister = parseAssetRegister(register)
    if (parsedRegister.error !== null) {
      setErrorMsg(parsedRegister.error)
      return
    }

    // Validate each row
    const idSet = new Set<string>()
    const validatedDataList: PoleListItem[] = []

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const trimmedExternalRef = row.pole_id.trim()
      const poleId = trimmedExternalRef || `POLE-${String(existingPoleCount + i + 1).padStart(4, '0')}`

      if (trimmedExternalRef) {
        if (idSet.has(trimmedExternalRef.toLowerCase())) {
          setErrorMsg(`Mã quản lý thực địa "${trimmedExternalRef}" bị trùng lặp trong danh sách khai báo!`)
          return
        }
        idSet.add(trimmedExternalRef.toLowerCase())
      }

      const parsedLat = parseFloat(row.lat)
      const parsedLng = parseFloat(row.lng)

      if (!noGps && (isNaN(parsedLat) || isNaN(parsedLng))) {
        setErrorMsg(`Hàng #${i + 1}: Tọa độ GPS không hợp lệ (Vui lòng chọn vị trí trên bản đồ)!`)
        return
      }

      if (!noGps && (parsedLat < -90 || parsedLat > 90 || parsedLng < -180 || parsedLng > 180)) {
        setErrorMsg(`Hàng #${i + 1}: Tọa độ vượt quá phạm vi địa lý (Lat: -90..90, Lng: -180..180)!`)
        return
      }

      const effectiveFeederId =
        selectedFeederId ||
        availableFeedersOnCabinet[0]?.feeder_id ||
        (currentCabinet?.feeder_ids?.[0]?.startsWith('FDR-') ? currentCabinet.feeder_ids[0] : null) ||
        null

      validatedDataList.push({
        pole_id: poleId,
        external_ref: trimmedExternalRef || null,
        segment_id: selectedSegmentId || null,
        feeder_id: effectiveFeederId,
        cabinet_id: selectedCabinetId || null,
        cabinet_name: currentCabinet?.cabinet_name || null,
        commune_id: currentSegment?.commune_id || activeCommuneId || null,
        commune_name: currentSegment?.commune_name || null,
        data_source: 'field',
        near_sensitive_poi: !!row.near_sensitive_poi,
        // Kiểu sinh từ BE chưa cho location null; cột chưa biết GPS gửi geom_wkt null
        location: noGps
          ? (null as unknown as PoleListItem['location'])
          : { lat: parsedLat, lng: parsedLng },
        note: row.note?.trim() ? row.note.trim() : null,
        install_date: parsedRegister.values.install_date,
        managing_unit: parsedRegister.values.managing_unit,
        updated_at: new Date().toISOString(),
      })
    }

    if (!noGps && selectedSegmentId) {
      if (!isSegmentDetailReady) {
        setErrorMsg('Đang tải hình tuyến để kiểm tra vị trí cột, thử lại sau giây lát.')
        return
      }
    }

    if (onAddPoles) {
      onAddPoles(validatedDataList, !noGps && bends.length > 0 ? bentCoords : undefined)
    } else if (onAddPole && validatedDataList.length > 0) {
      onAddPole(validatedDataList[0])
    }

    onClose()
  }

  return (
    <AssetModalFrame widthClass="max-w-7xl">
      <AssetModalHeader
        icon={<Layers className="w-5 h-5" />}
        accent="blue"
        title="Thêm cột đèn mới vào hệ thống GIS"
        subtitle="Khai báo theo Tuyến đường và Tủ điện quản lý nguồn"
        onClose={onClose}
      />

      <AssetModalError message={errorMsg} />

      {/* Modal Body - 2 Columns Layout */}
      <form onSubmit={handleBatchSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 max-md:block overflow-y-auto md:overflow-hidden">
            
            {/* ================= CỘT TRÁI (~45%): THÔNG SỐ & BẢNG CỘT ĐÈN ================= */}
            <div
              className={`p-5 space-y-4 text-xs text-slate-800 dark:text-slate-200 overflow-y-auto border-b md:border-b-0 border-slate-200 dark:border-slate-800 flex flex-col ${
                noGps ? 'md:col-span-12' : 'md:col-span-5 md:border-r'
              }`}
            >
              
              {/* SECTION 1: TUYẾN ĐƯỜNG & TỦ ĐIỆN */}
              <div className="p-4 bg-slate-50/70 hover:bg-slate-50/90 dark:bg-slate-800/50 dark:hover:bg-slate-800/70 rounded-2xl border border-slate-200/90 hover:border-slate-300 dark:border-slate-700/80 dark:hover:border-slate-600 space-y-3 shadow-2xs hover:shadow-xs transition-all duration-200 shrink-0">
                <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-700/60 pb-2">
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100 text-xs">
                    <Route className="w-4 h-4 text-[#1f3864] dark:text-blue-400 drop-shadow-2xs" />
                    <span>1. Thiết Lập Tuyến Đường & Tủ Điện</span>
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                    (1 Cột - 1 Tủ)
                  </span>
                </div>

                <div className={noGps ? 'grid md:grid-cols-2 gap-3 items-start' : 'space-y-3'}>
                  <label className="md:col-span-2 flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
                    <span className="leading-tight">
                      <span className="font-bold text-slate-800 dark:text-slate-100 block">Chưa biết GPS</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Chỉ nhập thông tin cột. Gắn vị trí sau, khi sửa cột.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label="Chưa biết GPS"
                      checked={noGps}
                      onChange={(e) => {
                        setNoGps(e.target.checked)
                        setRows([])
                        setSelectedCabinetId('')
                        setSelectedFeederId('')
                        setErrorMsg(null)
                      }}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="relative shrink-0 w-9 h-5 rounded-full bg-slate-300 dark:bg-slate-600 peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 transition-colors after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-4"
                    />
                  </label>

                  {/* 1. Select Segment */}
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-300 text-xs flex items-center justify-between">
                      <span>Tuyến đường áp dụng:</span>
                      <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold">
                        (Bắt buộc)
                      </span>
                    </label>
                    <select
                      value={selectedSegmentId}
                      onChange={(e) => handleSegmentChange(e.target.value)}
                      className={`w-full p-2 bg-white dark:bg-slate-900 border rounded-xl font-bold text-xs cursor-pointer shadow-2xs transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#1f3864]/20 focus:border-[#1f3864] ${
                        !selectedSegmentId
                          ? 'text-slate-400 border-slate-300 dark:border-slate-700'
                          : 'text-slate-900 dark:text-slate-100 border-slate-300 hover:border-slate-400 dark:border-slate-600 dark:hover:border-slate-500'
                      }`}
                    >
                      <option value="" disabled className="text-slate-400 font-normal">
                        -- Chọn tuyến đường áp dụng --
                      </option>
                      {segmentList.map((seg) => (
                        <option key={seg.segment_id || ''} value={seg.segment_id || ''} className="text-slate-900 dark:text-slate-100">
                          {seg.segment_name} ({seg.external_ref || '-'} • {seg.pole_count || 0} cột)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 2. Select Cabinet */}
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-300 text-xs flex items-center justify-between">
                      <span>Tủ điện quản lý nguồn:</span>
                      <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">(1 Cột - 1 Tủ)</span>
                    </label>
                    <CabinetSearchSelect
                      cabinets={availableCabinetsOnSegment}
                      value={selectedCabinetId}
                      onChange={(newCabId) => {
                        setSelectedCabinetId(newCabId)
                        setErrorMsg(null)
                      }}
                      placeholder={
                        selectedSegmentId
                          ? availableCabinetsOnSegment.length > 0
                            ? '-- Chọn tủ điện quản lý --'
                            : '-- Chưa có tủ điện phù hợp --'
                          : '-- Vui lòng chọn Tuyến trước --'
                      }
                      disabled={!selectedSegmentId || availableCabinetsOnSegment.length === 0}
                      disabledPlaceholder={
                        !selectedSegmentId
                          ? '-- Vui lòng chọn Tuyến trước --'
                          : '-- Chưa có tủ điện phù hợp --'
                      }
                      accentColor="indigo"
                      allowClear={true}
                      getId={(c) => c.cabinet_id || c.external_ref || ''}
                    />

                    {/* 3. Select Feeder */}
                    <div className="space-y-1 pt-1">
                      <label className="font-bold text-slate-700 dark:text-slate-300 text-xs flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5 text-amber-500" />
                          <span>Mạch điện (Lộ xuất tuyến):</span>
                        </span>
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">(1 Cột - 1 Mạch)</span>
                      </label>
                      <select
                        value={selectedFeederId}
                        onChange={(e) => setSelectedFeederId(e.target.value)}
                        disabled={!selectedCabinetId}
                        className={`w-full p-2 bg-white dark:bg-slate-900 border rounded-xl font-bold text-xs cursor-pointer shadow-2xs transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-slate-100 dark:disabled:bg-slate-800 ${
                          !selectedFeederId
                            ? 'text-slate-400 border-slate-300 dark:border-slate-700'
                            : 'text-slate-900 dark:text-slate-100 border-slate-300 hover:border-slate-400 dark:border-slate-600 dark:hover:border-slate-500'
                        }`}
                      >
                        <option value="" disabled className="text-slate-400 font-normal">
                          {!selectedCabinetId
                            ? '-- Vui lòng chọn Tủ trước --'
                            : availableFeedersOnCabinet.length > 0
                            ? '-- Chọn mạch điện cấp nguồn --'
                            : '-- Tủ này chưa có mạch điện --'}
                        </option>
                        {availableFeedersOnCabinet.map((f) => (
                          <option key={f.feeder_id || f.external_ref} value={f.feeder_id || ''} className="text-slate-900 dark:text-slate-100">
                            ⚡️ {f.feeder_name || f.external_ref || '-'} ({f.external_ref || 'Chưa cấp mã'})
                          </option>
                        ))}
                      </select>
                      {selectedCabinetId && availableFeedersOnCabinet.length === 1 && (
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400 italic">
                          ✓ Đã tự động chọn mạch duy nhất của tủ này
                        </p>
                      )}
                      {selectedCabinetId && availableFeedersOnCabinet.length === 0 && (
                        <p className="text-[10px] text-rose-500 dark:text-rose-400 italic">
                          ⚠ Tủ này chưa có mạch điện nào. Vui lòng thêm mạch tại Tab Mạch điện.
                        </p>
                      )}
                    </div>

                    {/* 4. Sổ tài sản của thân cột, áp dụng cho cả loạt cột (không bắt buộc) */}
                    <div className="space-y-1 pt-1">
                      <AssetRegisterFields
                        fields={POLE_REGISTER_FIELDS}
                        value={register}
                        onChange={(field, value) => setRegister((prev) => ({ ...prev, [field]: value }))}
                        idPrefix="add-poles"
                        installDateLabel="Ngày dựng cột"
                        labelClassName="block mb-1 font-bold text-slate-700 dark:text-slate-300 text-xs"
                        inputClassName="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-xs text-slate-900 dark:text-slate-100 shadow-2xs focus:outline-none focus:border-blue-500"
                      />
                      <p className="text-[10px] text-slate-400 italic">
                        Áp dụng cho mọi cột trong danh sách; để trống nếu chưa biết.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: DANH SÁCH CỘT ĐÈN */}
              <div className="space-y-2 shrink-0 flex flex-col">
                <div className="flex items-center justify-between flex-wrap gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-800 dark:text-slate-100 text-xs flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>2. Danh Sách Cột Đèn</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      {rows.length} cột
                    </span>
                    {currentCabinet && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 flex items-center gap-1">
                        <Zap className="w-3 h-3 text-indigo-500" />
                        <span>{currentCabinet.cabinet_name || currentCabinet.external_ref || '-'}</span>
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="px-3 py-1.5 bg-primary hover:bg-primary/90 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-2xs hover:shadow-xs transition-all duration-150 cursor-pointer shrink-0"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Thêm Cột</span>
                  </button>
                </div>

                {/* Table Container */}
                <div className="border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-2xs flex flex-col">
                  <div className="overflow-x-auto overflow-y-auto max-h-[380px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-bold sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 shadow-2xs">
                        <tr>
                          <th className="py-2 px-2.5 w-10 text-center max-md:w-6 max-md:px-1">STT</th>
                          <th className="py-2 px-2.5 min-w-28 max-md:min-w-0 max-md:px-1">Mã cột</th>
                          <th className="py-2 px-2 text-center w-14 max-md:w-8 max-md:px-1">POI</th>
                          <th className="py-2 px-2.5 min-w-28 max-md:min-w-0 max-md:px-1">Ghi chú</th>
                          <th className="py-2 px-2 w-10 text-center max-md:w-8 max-md:px-1">Xóa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                        {rows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-400 dark:text-slate-500">
                              {noGps ? 'Chưa có cột đèn nào. Bấm' : 'Chưa có cột đèn nào. Click trên bản đồ hoặc bấm'}{' '}
                              <button
                                type="button"
                                onClick={handleAddRow}
                                className="text-emerald-600 dark:text-emerald-400 font-bold underline cursor-pointer"
                              >
                                Thêm Cột
                              </button>{' '}
                              {noGps ? 'để thêm cột.' : 'để cắm mốc.'}
                            </td>
                          </tr>
                        ) : (
                          rows.map((row, index) => (
                            <tr key={row.rowId} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition">
                              <td className="py-1.5 px-2.5 text-center text-slate-400 font-bold text-[11px]">
                                {index + 1}
                              </td>
                              <td className="py-1.5 px-2.5 max-md:px-1">
                                <input
                                  type="text"
                                  value={row.pole_id}
                                  onChange={(e) => handleUpdateRow(row.rowId, 'pole_id', e.target.value)}
                                  placeholder="C-01, P.12..."
                                  title={`Tọa độ: [${row.lng}, ${row.lat}]`}
                                  className="w-full p-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#1f3864]"
                                />
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={row.near_sensitive_poi}
                                  onChange={(e) => handleUpdateRow(row.rowId, 'near_sensitive_poi', e.target.checked)}
                                  title="Gần POI nhạy cảm (trường học, bệnh viện, ngã tư...)"
                                  className="w-4 h-4 rounded text-blue-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-1.5 px-2.5 max-md:px-1">
                                <input
                                  type="text"
                                  value={row.note}
                                  onChange={(e) => handleUpdateRow(row.rowId, 'note', e.target.value)}
                                  placeholder="Gần ngã 3..."
                                  className="w-full p-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                                />
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRow(row.rowId)}
                                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* ================= CỘT PHẢI (~55%): BẢN ĐỒ GIS VỆ TINH ================= */}
            <div
              className={`md:col-span-7 flex-col h-80 md:h-auto min-h-[520px] max-md:min-h-0 relative bg-blue-50 border-t md:border-t-0 ${
                noGps ? 'hidden' : 'flex'
              }`}
            >
              <div ref={mapContainerRef} className="w-full h-full" />

              {/* Map overlay legend */}
              <CollapsibleMapLegend
                title="Bản Đồ Cắm Mốc Cột Đèn"
                icon={<MapPin className="w-3.5 h-3.5 text-emerald-600" />}
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#059669] border border-white inline-block"></span>
                  <span>Cột đang thêm ({rows.length}) - Kéo để đặt vị trí</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#fde047] border border-slate-700/40 inline-block"></span>
                  <span>Cột hiện hữu trên tuyến</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 h-1 bg-sky-400 rounded-full"></span>
                  <span>Tuyến hiện tại</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 border-t-2 border-dashed" style={{ borderColor: REMOVED_COLOR }}></span>
                  <span>Đoạn sẽ bỏ</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 border-t-2 border-dashed" style={{ borderColor: ADDED_COLOR }}></span>
                  <span>Đoạn sẽ thêm</span>
                </div>
                {bendEdges.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-white border-2 border-green-600 inline-block"></span>
                    <span>Kéo chấm trên đoạn mới để uốn · nhấp đúp để bỏ</span>
                  </div>
                )}
                {currentCabinet && (
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 flex items-center justify-center text-[8px]">⚡</span>
                    <span>Tủ điện: {currentCabinet.cabinet_name || currentCabinet.external_ref || '-'}</span>
                  </div>
                )}
              </CollapsibleMapLegend>

              {/* Status overlays */}
              {!selectedSegmentId ? (
                <div className="absolute inset-0 bg-white/90 backdrop-blur-xs flex flex-col items-center justify-center text-center p-4 text-slate-800 z-10">
                  <Route className="w-8 h-8 text-blue-600 mb-2 animate-bounce" />
                  <p className="font-bold text-xs">Chưa chọn tuyến đường</p>
                  <p className="text-[11px] text-slate-600 mt-0.5 max-w-sm">
                    Vui lòng chọn Tuyến đường áp dụng ở cột trái để xem các cột hiện có và cắm mốc cột đèn trên bản đồ vệ tinh.
                  </p>
                </div>
              ) : segmentCoords.length < 2 ? (
                <div className="absolute inset-x-3 top-3 bg-sky-600/90 text-white px-3 py-1.5 rounded-xl shadow-lg flex items-center justify-center gap-2 text-xs font-bold backdrop-blur-xs z-10 pointer-events-none animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Tuyến chưa có đường. Click bản đồ hoặc bấm Thêm Cột để đặt cột; đường sẽ vẽ khi có từ 2 cột.</span>
                </div>
              ) : null}
            </div>
          </div>

          <AssetModalFooter
            onCancel={onClose}
            submitLabel={`Xác nhận lưu (${rows.length} Cột)`}
            submitIcon={<CheckCircle2 className="w-4 h-4" />}
          />
        </form>
    </AssetModalFrame>
  )
}
