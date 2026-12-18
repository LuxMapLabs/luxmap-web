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
  ChevronDown,
  ChevronUp,
  RotateCcw,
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
import { OpsSelect } from '../../../../../components/ops/OpsSelect'
import { CollapsibleMapLegend } from '../../../../../components/CollapsibleMapLegend'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'
import { AssetRegisterFields } from '../../common/AssetRegisterFields'
import {
  MANAGING_UNIT_MAX_LENGTH,
  parseAssetRegister,
  toAssetRegisterDraft,
  type AssetRegisterDraft,
  type AssetRegisterField,
} from '../../../../../utils/assets/assetRegister'
import {
  POLE_MATERIAL_OPTIONS,
  POLE_OTHER_MAX_LENGTH,
  POLE_SHAPE_OPTIONS,
  formatPoleMaterial,
  formatPoleOwnership,
  formatPoleShape,
  parsePolePhysical,
  requiresOtherShapeDescription,
  summarizePolePhysical,
  toPolePhysicalDraft,
  updatePolePhysicalDraft,
  type PolePhysicalDraft,
} from '../../../../../utils/assets/polePhysical'
import { PoleOwnershipSwitch, PolePhysicalFields } from './PolePhysicalFields'

const POLE_REGISTER_FIELDS: AssetRegisterField[] = ['install_date', 'managing_unit']

interface SharedPoleTemplate {
  is_owned: boolean
  managing_unit: string
  material: PolePhysicalDraft['material']
  material_other: string
  cross_section_shape: PolePhysicalDraft['cross_section_shape']
  cross_section_shape_other: string
}

const EMPTY_SHARED_TEMPLATE: SharedPoleTemplate = {
  is_owned: false,
  managing_unit: '',
  material: '',
  material_other: '',
  cross_section_shape: '',
  cross_section_shape_other: '',
}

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
  physical: PolePhysicalDraft
  register: AssetRegisterDraft
}

const createRowFromTemplate = (
  tpl: SharedPoleTemplate,
  coords: { lat: string; lng: string }
): PoleRowDraft => ({
  rowId: `row-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
  pole_id: '',
  lat: coords.lat,
  lng: coords.lng,
  note: '',
  near_sensitive_poi: false,
  physical: {
    ...toPolePhysicalDraft(),
    is_owned: tpl.is_owned,
    material: tpl.material,
    material_other: tpl.material === 'other' ? tpl.material_other : '',
    cross_section_shape: tpl.cross_section_shape,
    cross_section_shape_other:
      tpl.cross_section_shape === 'other' ? tpl.cross_section_shape_other : '',
  },
  register: {
    ...toAssetRegisterDraft(),
    managing_unit: tpl.managing_unit,
  },
})

const differsFromTemplate = (row: PoleRowDraft, tpl: SharedPoleTemplate): boolean =>
  row.physical.is_owned !== tpl.is_owned ||
  row.physical.material !== tpl.material ||
  (tpl.material === 'other' &&
    row.physical.material_other.trim() !== tpl.material_other.trim()) ||
  row.physical.cross_section_shape !== tpl.cross_section_shape ||
  (tpl.cross_section_shape === 'other' &&
    row.physical.cross_section_shape_other.trim() !== tpl.cross_section_shape_other.trim()) ||
  row.register.managing_unit.trim() !== tpl.managing_unit.trim()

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
  // Mẫu điền sẵn cho cột thêm mới (quyền sở hữu, đơn vị quản lý, chất liệu, tiết diện)
  const [template, setTemplate] = useState<SharedPoleTemplate>(() => ({ ...EMPTY_SHARED_TEMPLATE }))
  const templateRef = useRef(template)
  templateRef.current = template
  const [showRouteSource, setShowRouteSource] = useState(true)
  const [showSharedSpecs, setShowSharedSpecs] = useState(true)
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null)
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

  const currentFeeder = availableFeedersOnCabinet.find((f) => f.feeder_id === selectedFeederId)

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
      setNoGps(false)
      setTemplate({ ...EMPTY_SHARED_TEMPLATE })
      setShowRouteSource(true)
      setShowSharedSpecs(true)
      setExpandedRowId(null)
      setRows([])
      setBends([])
    }
  }, [isOpen])

  // Thêm một cột nháp ở đúng vị trí đã chọn (cột đặt tự do, không bám vào đường)
  const addPoleAtPoint = useCallback((lng: number, lat: number) => {
    setErrorMsg(null)
    if (noGpsRef.current) return
    if (!selectedSegmentIdRef.current) {
      setShowRouteSource(true)
      setErrorMsg('Vui lòng chọn Tuyến đường áp dụng ở mục 1 trước khi cắm cột đèn!')
      return
    }
    // Cột trùng đúng vị trí cột nháp khác thì nhích sang bên để còn thấy và kéo được
    let atLng = lng
    const taken = (x: number) =>
      rowsRef.current.some((r) => Math.abs(parseFloat(r.lng) - x) < 0.000005 && Math.abs(parseFloat(r.lat) - lat) < 0.000005)
    while (taken(atLng)) atLng += 0.00003

    const newRow = createRowFromTemplate(templateRef.current, {
      lat: lat.toFixed(6),
      lng: atLng.toFixed(6),
    })
    setRows((prev) => [...prev, newRow])
  }, [])

  // Handler: Add New Pole Row via button
  const handleAddRow = () => {
    setErrorMsg(null)

    if (!selectedSegmentId) {
      setShowRouteSource(true)
      setErrorMsg('Vui lòng chọn Tuyến đường áp dụng ở mục 1 trước khi thêm cột đèn!')
      return
    }

    if (!selectedCabinetId) {
      setShowRouteSource(true)
      setErrorMsg('Vui lòng chọn Tủ điện điều khiển trực tiếp quản lý các cột đèn này!')
      return
    }

    if (noGps) {
      setRows((prev) => [...prev, createRowFromTemplate(template, { lat: '', lng: '' })])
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
    setExpandedRowId((prev) => (prev === rowId ? null : prev))
    setRows((prev) => prev.filter((r) => r.rowId !== rowId))
  }

  // Handler: Update specific field in row
  const handleUpdateRow = <K extends keyof PoleRowDraft>(rowId: string, field: K, value: PoleRowDraft[K]) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r))
    )
  }

  const updateRowPhysical = <K extends keyof PolePhysicalDraft>(
    rowId: string,
    field: K,
    value: PolePhysicalDraft[K]
  ) => {
    setErrorMsg(null)
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? { ...r, physical: updatePolePhysicalDraft(r.physical, field, value) }
          : r
      )
    )
  }

  const updateRowRegister = (rowId: string, field: AssetRegisterField, value: string) => {
    setErrorMsg(null)
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? { ...r, register: { ...r.register, [field]: value } }
          : r
      )
    )
  }

  const mergeRowWithTemplate = (row: PoleRowDraft, tpl: SharedPoleTemplate): PoleRowDraft => ({
    ...row,
    physical: {
      ...row.physical,
      is_owned: tpl.is_owned,
      material: tpl.material,
      material_other: tpl.material === 'other' ? tpl.material_other : '',
      cross_section_shape: tpl.cross_section_shape,
      cross_section_shape_other:
        tpl.cross_section_shape === 'other' ? tpl.cross_section_shape_other : '',
    },
    register: {
      ...row.register,
      managing_unit: tpl.managing_unit,
    },
  })

  const applyTemplateToRow = (rowId: string) => {
    setErrorMsg(null)
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? mergeRowWithTemplate(r, template) : r))
    )
  }

  const applyTemplateToAllRows = () => {
    setErrorMsg(null)
    setRows((prev) => prev.map((r) => mergeRowWithTemplate(r, template)))
    toast.success(`Đã áp dụng mẫu cho ${rows.length} cột`)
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
      setShowRouteSource(true)
      setErrorMsg('Vui lòng chọn Tuyến đường áp dụng!')
      return
    }

    if (!selectedCabinetId) {
      setShowRouteSource(true)
      setErrorMsg('Vui lòng chọn Tủ điện điều khiển trực tiếp quản lý các cột!')
      return
    }

    if (rows.length === 0) {
      setErrorMsg('Vui lòng bấm "Thêm Cột" hoặc click trên bản đồ để khai báo ít nhất một cột đèn!')
      return
    }

    // Validate each row trực tiếp theo thông số riêng của từng cột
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

      const rowReg = parseAssetRegister(row.register)
      if (rowReg.error !== null) {
        setExpandedRowId(row.rowId)
        setErrorMsg(`Hàng #${i + 1}: ${rowReg.error}`)
        return
      }

      const rowPhys = parsePolePhysical(row.physical)
      if (rowPhys.error !== null) {
        setExpandedRowId(row.rowId)
        setErrorMsg(`Hàng #${i + 1}: ${rowPhys.error}`)
        return
      }

      if (noGps && !row.note.trim()) {
        setErrorMsg(`Hàng #${i + 1}: Cột chưa có GPS cần ghi chú mô tả vị trí.`)
        return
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
        install_date: rowReg.values.install_date,
        managing_unit: rowReg.values.managing_unit,
        is_owned: rowPhys.values.is_owned,
        material: rowPhys.values.material,
        material_other: rowPhys.values.material_other,
        height_m: rowPhys.values.height_m,
        cross_section_size_mm: rowPhys.values.cross_section_size_mm,
        cross_section_shape: rowPhys.values.cross_section_shape,
        cross_section_shape_other: rowPhys.values.cross_section_shape_other,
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

  const poleListSection = (
    <div className="space-y-2.5 shrink-0 flex flex-col">
      <div className="flex items-center justify-between flex-wrap gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-bold text-slate-800 dark:text-slate-100 text-xs flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>3. Danh sách cột đèn</span>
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

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/60 py-7 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
          {noGps ? 'Chưa có cột đèn nào. Bấm' : 'Chưa có cột đèn nào. Click trên bản đồ hoặc bấm'}{' '}
          <button
            type="button"
            onClick={handleAddRow}
            className="text-emerald-600 dark:text-emerald-400 font-bold underline cursor-pointer"
          >
            Thêm Cột
          </button>{' '}
          {noGps ? 'để thêm cột.' : 'để cắm mốc.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((row, index) => {
            const isExpanded = expandedRowId === row.rowId
            const differs = differsFromTemplate(row, template)
            const missingRequiredNote = noGps && !row.note.trim()
            const missingShapeOther =
              requiresOtherShapeDescription(row.physical) &&
              !row.physical.cross_section_shape_other.trim()

            const summaryText = [
              summarizePolePhysical(row.physical),
              row.register.install_date ? `Dựng ${row.register.install_date}` : null,
              row.register.managing_unit.trim() || null,
            ]
              .filter(Boolean)
              .join(' · ')

            return (
              <div
                key={row.rowId}
                data-testid={`pole-card-${index + 1}`}
                className={`rounded-2xl border bg-white dark:bg-slate-900 shadow-2xs overflow-visible transition-colors ${
                  isExpanded
                    ? 'border-teal-400/90 dark:border-teal-700 ring-1 ring-teal-500/15'
                    : missingShapeOther
                      ? 'border-amber-300 dark:border-amber-700'
                      : 'border-slate-200 dark:border-slate-700/80'
                }`}
              >
                {/* Phần 1: Định danh, xóa, ghi chú & điểm nhạy cảm */}
                <div className="p-2.5 space-y-2 rounded-t-2xl">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 font-bold text-[11px] shrink-0">
                      #{index + 1}
                    </span>
                    <input
                      type="text"
                      aria-label={`Mã cột #${index + 1}`}
                      value={row.pole_id}
                      onChange={(e) => handleUpdateRow(row.rowId, 'pole_id', e.target.value)}
                      placeholder="Mã cột (VD: C-01...)"
                      title={noGps ? 'Chưa có GPS' : `Tọa độ: [${row.lng}, ${row.lat}]`}
                      className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#1f3864]"
                    />
                    <button
                      type="button"
                      aria-label={`Xóa cột #${index + 1}`}
                      title="Xóa cột khỏi danh sách"
                      onClick={() => handleDeleteRow(row.rowId)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <input
                    type="text"
                    aria-label={`Ghi chú cột #${index + 1}`}
                    value={row.note}
                    onChange={(e) => {
                      handleUpdateRow(row.rowId, 'note', e.target.value)
                      setErrorMsg(null)
                    }}
                    placeholder={
                      noGps
                        ? 'Bắt buộc mô tả vị trí...'
                        : 'Ghi chú vị trí (VD: Gần ngã 3...)'
                    }
                    className={`w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none ${
                      missingRequiredNote
                        ? 'border-amber-300 dark:border-amber-700 focus:border-amber-500'
                        : 'border-slate-200 dark:border-slate-700 focus:border-[#1f3864]'
                    }`}
                  />

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={row.near_sensitive_poi}
                      onChange={(e) =>
                        handleUpdateRow(row.rowId, 'near_sensitive_poi', e.target.checked)
                      }
                      className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer shrink-0"
                    />
                    <span>
                      Gần điểm nhạy cảm{' '}
                      <span className="text-slate-400 dark:text-slate-500 font-normal">
                        (trường học, bệnh viện, ngã tư)
                      </span>
                    </span>
                  </label>
                </div>

                {/* Thanh tóm tắt + nút mở/thu gọn thông số cột */}
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-label={`Thông số trụ cột #${index + 1}`}
                  onClick={() =>
                    setExpandedRowId((prev) => (prev === row.rowId ? null : row.rowId))
                  }
                  className={`w-full px-3 py-2 bg-slate-50/90 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                    !isExpanded ? 'rounded-b-2xl' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {summaryText}
                    </span>
                    {differs && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 shrink-0">
                        Khác mẫu
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 shrink-0 text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                    <span>{isExpanded ? 'Thu gọn' : 'Thông số trụ'}</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {/* Ngăn chỉnh thông số & hồ sơ của riêng cột */}
                {isExpanded && (
                  <div
                    data-testid={`pole-row-custom-${index + 1}`}
                    className="p-3 space-y-3 border-t border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/30 rounded-b-2xl"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                        Thông số trụ & hồ sơ — Cột #{index + 1}
                      </span>
                      {differs && (
                        <button
                          type="button"
                          onClick={() => applyTemplateToRow(row.rowId)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Lấy lại theo mẫu</span>
                        </button>
                      )}
                    </div>

                    <PolePhysicalFields
                      value={row.physical}
                      onChange={(field, val) => updateRowPhysical(row.rowId, field, val)}
                      idPrefix={`add-pole-row-${row.rowId}`}
                      showOwnership={false}
                      compact
                    />

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/60 space-y-2.5">
                      <PoleOwnershipSwitch
                        id={`add-pole-row-${row.rowId}-is_owned`}
                        checked={row.physical.is_owned}
                        onChange={(checked) =>
                          updateRowPhysical(row.rowId, 'is_owned', checked)
                        }
                        compact
                      />

                      <AssetRegisterFields
                        fields={POLE_REGISTER_FIELDS}
                        value={row.register}
                        onChange={(field, val) => updateRowRegister(row.rowId, field, val)}
                        idPrefix={`add-pole-row-${row.rowId}`}
                        installDateLabel="Ngày dựng cột"
                        labelClassName="block mb-1 font-semibold text-slate-700 dark:text-slate-300 text-xs"
                        inputClassName="w-full h-9 px-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-xs text-slate-900 dark:text-slate-100 shadow-2xs focus:outline-none focus:border-blue-500"
                        datePickerClassName="h-9"
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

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
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 max-md:block overflow-y-auto md:overflow-hidden">
            
            {/* ================= CỘT TRÁI (~42%): TUYẾN & MẪU THÔNG SỐ (LUÔN CỐ ĐỊNH RỘNG) ================= */}
            <div className="p-5 space-y-4 text-xs text-slate-800 dark:text-slate-200 overflow-y-auto border-b md:border-b-0 border-slate-200 dark:border-slate-800 flex flex-col md:col-span-5 md:border-r min-h-0">
              
              {/* SECTION 1: TUYẾN & NGUỒN CẤP (THU GỌN ĐƯỢC) */}
              <div className="p-4 bg-slate-50/70 dark:bg-slate-800/50 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 space-y-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100 text-xs">
                    <Route className="w-4 h-4 text-[#1f3864] dark:text-blue-400" />
                    <span>1. Tuyến & nguồn cấp</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRouteSource((prev) => !prev)}
                    aria-expanded={showRouteSource}
                    aria-label={showRouteSource ? 'Thu gọn Tuyến & nguồn cấp' : 'Mở rộng Tuyến & nguồn cấp'}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    <span>{showRouteSource ? 'Thu gọn' : 'Mở rộng'}</span>
                    {showRouteSource ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {!showRouteSource ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {[
                      currentSegment?.segment_name || 'Chưa chọn tuyến',
                      currentCabinet ? currentCabinet.cabinet_name || currentCabinet.external_ref : null,
                      currentFeeder ? currentFeeder.feeder_name || currentFeeder.external_ref : null,
                      noGps ? 'Chưa biết GPS' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : (
                <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-3">
                  <label className="relative flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
                    <span className="leading-tight">
                      <span className="font-bold text-slate-800 dark:text-slate-100 block">Chưa biết GPS</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Chỉ nhập thông tin cột. Gắn vị trí sau, khi sửa cột.
                      </span>
                    </span>
                    <span className="relative inline-flex shrink-0">
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label="Chưa biết GPS"
                        checked={noGps}
                        onChange={(e) => {
                          const nextNoGps = e.target.checked
                          setNoGps(nextNoGps)
                          setErrorMsg(null)
                          if (!nextNoGps) {
                            const center = mapRef.current?.getCenter()
                            const inArea =
                              center &&
                              isPointInBounds(
                                activeBoundsRef.current,
                                center.lng,
                                center.lat,
                                boundaryRef.current
                              )
                            if (center && inArea) {
                              let offsetIdx = 0
                              setRows((prev) =>
                                prev.map((r) => {
                                  const hasCoords =
                                    r.lat.trim() !== '' &&
                                    r.lng.trim() !== '' &&
                                    Number.isFinite(parseFloat(r.lat)) &&
                                    Number.isFinite(parseFloat(r.lng))
                                  if (hasCoords) return r
                                  const atLng = center.lng + offsetIdx * 0.00003
                                  offsetIdx++
                                  return {
                                    ...r,
                                    lat: center.lat.toFixed(6),
                                    lng: atLng.toFixed(6),
                                  }
                                })
                              )
                            }
                          }
                        }}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className="relative shrink-0 w-9 h-5 rounded-full bg-slate-300 dark:bg-slate-600 peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 transition-colors after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-4"
                      />
                    </span>
                  </label>

                  {/* 1. Select Segment */}
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300 text-xs flex items-center justify-between">
                      <span>
                        Tuyến đường áp dụng <span className="text-rose-500">*</span>
                      </span>
                    </label>
                    <OpsSelect
                      hideTriggerIcon
                      hideOptionIcons
                      showTriggerBadge={false}
                      className="w-full"
                      triggerClassName="w-full h-9 px-2.5 bg-white dark:bg-slate-900 font-bold"
                      popoverClassName="w-full"
                      ariaLabel="Tuyến đường áp dụng"
                      value={selectedSegmentId}
                      onChange={handleSegmentChange}
                      options={[
                        { value: '', label: '-- Chọn tuyến đường áp dụng --' },
                        ...segmentList.map((seg) => ({
                          value: seg.segment_id || '',
                          label: `${seg.segment_name} (${seg.external_ref || '-'} • ${seg.pole_count || 0} cột)`,
                        })),
                      ]}
                    />
                  </div>

                  {/* 2. Select Cabinet */}
                  <div className="space-y-1 min-w-0">
                    <label className="font-semibold text-slate-700 dark:text-slate-300 text-xs block">
                      Tủ điện quản lý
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
                  </div>

                  {/* 3. Select Feeder */}
                  <div className="space-y-1 min-w-0">
                    <label className="font-semibold text-slate-700 dark:text-slate-300 text-xs flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-500" />
                      <span>Mạch điện (Lộ xuất tuyến)</span>
                    </label>
                    <OpsSelect
                      hideTriggerIcon
                      hideOptionIcons
                      showTriggerBadge={false}
                      disabled={!selectedCabinetId}
                      className="w-full"
                      triggerClassName="w-full h-9 px-2.5 bg-white dark:bg-slate-900 font-bold"
                      popoverClassName="w-full"
                      ariaLabel="Mạch điện (Lộ xuất tuyến)"
                      value={selectedFeederId}
                      onChange={setSelectedFeederId}
                      options={[
                        {
                          value: '',
                          label: !selectedCabinetId
                            ? '-- Vui lòng chọn Tủ trước --'
                            : availableFeedersOnCabinet.length > 0
                              ? '-- Chọn mạch điện cấp nguồn --'
                              : '-- Tủ này chưa có mạch điện --',
                        },
                        ...availableFeedersOnCabinet.map((f) => ({
                          value: f.feeder_id || '',
                          label: `⚡️ ${f.feeder_name || f.external_ref || '-'} (${f.external_ref || 'Chưa cấp mã'})`,
                        })),
                      ]}
                    />
                    {selectedCabinetId && availableFeedersOnCabinet.length === 1 && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                        ✓ Đã tự động chọn mạch duy nhất của tủ này
                      </p>
                    )}
                    {selectedCabinetId && availableFeedersOnCabinet.length === 0 && (
                      <p className="text-[10px] text-rose-500 dark:text-rose-400">
                        ⚠ Tủ này chưa có mạch điện nào. Vui lòng thêm mạch tại Tab Mạch điện.
                      </p>
                    )}
                  </div>
                </div>
                )}
              </div>

              {/* SECTION 2: MẪU ĐIỀN SẴN CHO CỘT MỚI (THU GỌN ĐƯỢC) */}
              <div className="p-4 bg-slate-50/70 dark:bg-slate-800/50 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 space-y-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                    2. Mẫu điền sẵn cho cột mới
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSharedSpecs((prev) => !prev)}
                    aria-expanded={showSharedSpecs}
                    aria-label={
                      showSharedSpecs
                        ? 'Thu gọn Mẫu điền sẵn cho cột mới'
                        : 'Mở rộng Mẫu điền sẵn cho cột mới'
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    <span>{showSharedSpecs ? 'Thu gọn' : 'Mở rộng'}</span>
                    {showSharedSpecs ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {!showSharedSpecs ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {[
                      template.is_owned ? formatPoleOwnership(true) : null,
                      template.material
                        ? formatPoleMaterial(template.material, template.material_other)
                        : null,
                      template.cross_section_shape
                        ? formatPoleShape(
                            template.cross_section_shape,
                            template.cross_section_shape_other
                          )
                        : null,
                      template.managing_unit.trim() || null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : (
                  <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                    <PoleOwnershipSwitch
                      id="add-poles-tpl-is_owned"
                      checked={template.is_owned}
                      onChange={(checked) => {
                        setTemplate((prev) => ({ ...prev, is_owned: checked }))
                        setErrorMsg(null)
                      }}
                      compact
                    />

                    <div>
                      <label
                        htmlFor="add-poles-tpl-managing_unit"
                        className="block mb-1 font-semibold text-slate-700 dark:text-slate-300 text-xs"
                      >
                        Đơn vị quản lý
                      </label>
                      <input
                        id="add-poles-tpl-managing_unit"
                        type="text"
                        value={template.managing_unit}
                        maxLength={MANAGING_UNIT_MAX_LENGTH}
                        onChange={(e) => {
                          setTemplate((prev) => ({ ...prev, managing_unit: e.target.value }))
                          setErrorMsg(null)
                        }}
                        placeholder={
                          template.is_owned
                            ? 'VD: UBND xã, BQL chiếu sáng'
                            : 'VD: Điện lực xã, VNPT...'
                        }
                        className="w-full h-9 px-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-xs text-slate-900 dark:text-slate-100 shadow-2xs focus:outline-none focus:border-blue-500 transition-colors"
                      />
                    </div>

                    <div className="grid grid-cols-2 items-start gap-2.5">
                      <div className="min-w-0">
                        <label
                          htmlFor="add-poles-tpl-material"
                          className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Chất liệu trụ
                        </label>
                        <OpsSelect
                          id="add-poles-tpl-material"
                          ariaLabel="Chất liệu trụ"
                          align="left"
                          value={template.material}
                          onChange={(val) => {
                            const nextMaterial = val as PolePhysicalDraft['material']
                            setTemplate((prev) => ({
                              ...prev,
                              material: nextMaterial,
                              material_other: nextMaterial === 'other' ? prev.material_other : '',
                            }))
                            setErrorMsg(null)
                          }}
                          hideTriggerIcon
                          hideOptionIcons
                          showTriggerBadge={false}
                          className="w-full"
                          triggerClassName="w-full h-9 px-2.5 bg-white dark:bg-slate-900 font-semibold"
                          popoverClassName="w-full min-w-[170px]"
                          options={[
                            { value: '', label: '— Chưa rõ —' },
                            ...POLE_MATERIAL_OPTIONS.map((opt) => ({
                              value: opt.value,
                              label: opt.label,
                            })),
                          ]}
                        />
                        {template.material === 'other' && (
                          <input
                            id="add-poles-tpl-material_other"
                            type="text"
                            aria-label="Tên chất liệu khác"
                            value={template.material_other}
                            maxLength={POLE_OTHER_MAX_LENGTH}
                            onChange={(e) => {
                              setTemplate((prev) => ({ ...prev, material_other: e.target.value }))
                              setErrorMsg(null)
                            }}
                            placeholder="VD: Composite, gang..."
                            className="mt-1.5 w-full h-9 px-2.5 bg-slate-50/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 transition-colors"
                          />
                        )}
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor="add-poles-tpl-cross_section_shape"
                          className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Hình dạng tiết diện
                        </label>
                        <OpsSelect
                          id="add-poles-tpl-cross_section_shape"
                          ariaLabel="Hình dạng tiết diện"
                          align="right"
                          value={template.cross_section_shape}
                          onChange={(val) => {
                            const nextShape = val as PolePhysicalDraft['cross_section_shape']
                            setTemplate((prev) => ({
                              ...prev,
                              cross_section_shape: nextShape,
                              cross_section_shape_other:
                                nextShape === 'other' ? prev.cross_section_shape_other : '',
                            }))
                            setErrorMsg(null)
                          }}
                          hideTriggerIcon
                          hideOptionIcons
                          showTriggerBadge={false}
                          className="w-full"
                          triggerClassName="w-full h-9 px-2.5 bg-white dark:bg-slate-900 font-semibold"
                          popoverClassName="w-full min-w-[170px]"
                          options={[
                            { value: '', label: '— Chưa rõ —' },
                            ...POLE_SHAPE_OPTIONS.map((opt) => ({
                              value: opt.value,
                              label: opt.label,
                            })),
                          ]}
                        />
                        {template.cross_section_shape === 'other' && (
                          <input
                            id="add-poles-tpl-cross_section_shape_other"
                            type="text"
                            aria-label="Tên hình dạng khác"
                            value={template.cross_section_shape_other}
                            maxLength={POLE_OTHER_MAX_LENGTH}
                            onChange={(e) => {
                              setTemplate((prev) => ({
                                ...prev,
                                cross_section_shape_other: e.target.value,
                              }))
                              setErrorMsg(null)
                            }}
                            placeholder="VD: Chữ I, cách đo..."
                            className="mt-1.5 w-full h-9 px-2.5 bg-slate-50/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 transition-colors"
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Tự động điền sẵn cho cột thêm mới. Chiều cao, kích thước ngang và ngày dựng nhập riêng ở từng cột.
                      </p>
                      {rows.length > 0 && (
                        <button
                          type="button"
                          onClick={applyTemplateToAllRows}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-[11px] font-semibold hover:bg-teal-100/80 dark:hover:bg-teal-950/70 transition cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Áp dụng mẫu cho {rows.length} cột đã thêm</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 3: KHI CÓ GPS THÌ HIỆN Ở CỘT TRÁI */}
              {!noGps && poleListSection}
            </div>

            {/* ================= CỘT PHẢI (~58%): BẢN ĐỒ GIS HOẶC DANH SÁCH CỘT (CHƯA BIẾT GPS) ================= */}
            <div className="md:col-span-7 min-h-0 flex flex-col md:min-h-[520px] border-t md:border-t-0 border-slate-200 dark:border-slate-800 relative">
              {noGps && (
                <div className="flex-1 min-h-0 p-5 overflow-y-auto bg-slate-50/40 dark:bg-slate-900/40 text-xs text-slate-800 dark:text-slate-200">
                  {poleListSection}
                </div>
              )}
              <div
                className={`flex-1 flex-col h-80 md:h-auto min-h-[520px] max-md:min-h-0 relative bg-blue-50 ${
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
