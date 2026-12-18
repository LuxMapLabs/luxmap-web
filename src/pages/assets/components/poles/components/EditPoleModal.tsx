import React, { useState, useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { CheckCircle2, Edit3, MapPin, Zap } from 'lucide-react'
import {
  AssetModalFrame,
  AssetModalHeader,
  AssetModalFooter,
  AssetModalError,
} from '../../common/AssetModal'
import type { FeatureCollection, Feature } from 'geojson'
import type { RootState } from '../../../../../redux/rootReducer'
import { useCloseAfterMutation } from '../../../../../hooks/assets/useCloseAfterMutation'
import type { PoleListItem } from '../../../../../types/assets/poles'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import { parseLineStringWkt } from '../../../../../utils/gis-map/routeUtils'
import { orderedPolesOfSegment } from '../../../../../utils/gis-map/segmentPoleOrder'
import { placeBends, replaceEdgeBends, type LngLat } from '../../../../../utils/gis-map/lineEdit'
import {
  isRoadShape,
  segmentLineAfter,
  spliceNewPolesIntoRoute,
  spliceRouteAroundPole,
} from '../../../../../utils/gis-map/segmentRoadShape'
import {
  clearSegmentDetail,
  fetchSegmentDetailRequest,
} from '../../../../../feature/assets/assetSlice'
import { DEFAULT_MAP_CENTER } from '../../../../../utils/gis-map/mapUtils'
import { CabinetSearchSelect } from '../../common/CabinetSearchSelect'
import { OpsSelect } from '../../../../../components/ops/OpsSelect'
import { EditPoleMap } from './EditPoleMap'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'
import { AssetRegisterFields } from '../../common/AssetRegisterFields'
import {
  parseAssetRegister,
  toAssetRegisterDraft,
  type AssetRegisterDraft,
  type AssetRegisterField,
} from '../../../../../utils/assets/assetRegister'
import {
  parsePolePhysical,
  toPolePhysicalDraft,
  updatePolePhysicalDraft,
  type PolePhysicalDraft,
} from '../../../../../utils/assets/polePhysical'
import { PoleOwnershipSwitch, PolePhysicalFields } from './PolePhysicalFields'

const POLE_REGISTER_FIELDS: AssetRegisterField[] = ['install_date', 'managing_unit']

export interface EditPoleModalProps {
  isOpen: boolean
  pole: PoleListItem | null
  segments?: SegmentListItem[]
  cabinets?: CabinetListItem[]
  allPoles?: PoleListItem[]
  onClose: () => void
  /** `routeLine`: hình tuyến đã uốn tay quanh cột vừa dời (không uốn thì bỏ trống, saga tự ghép). */
  onSave: (updatedPole: PoleListItem, routeLine?: [number, number][]) => void
}

const EditPoleModalInner: React.FC<EditPoleModalProps & { pole: PoleListItem }> = ({
  pole,
  segments = [],
  cabinets = [],
  allPoles = [],
  onClose,
  onSave,
}) => {
  // Lưu xong mới đóng form; lỗi thì giữ form để sửa lại
  const { isSaving, markSent } = useCloseAfterMutation(onClose)

  // Lấy mapBounds từ Redux store
  const mapBounds = useSelector((state: RootState) => state?.auth?.user?.map_bounds)

  const fallbackLat =
    typeof mapBounds?.center?.lat === 'number' && Number.isFinite(mapBounds.center.lat)
      ? mapBounds.center.lat
      : DEFAULT_MAP_CENTER[1]
  const fallbackLng =
    typeof mapBounds?.center?.lng === 'number' && Number.isFinite(mapBounds.center.lng)
      ? mapBounds.center.lng
      : DEFAULT_MAP_CENTER[0]

  const initialLat =
    typeof pole.location?.lat === 'number' &&
    Number.isFinite(pole.location.lat) &&
    pole.location.lat !== 0
      ? pole.location.lat
      : fallbackLat
  const initialLng =
    typeof pole.location?.lng === 'number' &&
    Number.isFinite(pole.location.lng) &&
    pole.location.lng !== 0
      ? pole.location.lng
      : fallbackLng

  // Form State khởi tạo trực tiếp từ dữ liệu thực tế của cột đang sửa
  const [externalRef, setExternalRef] = useState(pole.external_ref || '')
  const [segmentId, setSegmentId] = useState(pole.segment_id || '')
  const [cabinetId, setCabinetId] = useState(pole.cabinet_id || '')
  const [selectedFeederId, setSelectedFeederId] = useState(pole.feeder_id || '')
  const [nearSensitivePoi, setNearSensitivePoi] = useState(Boolean(pole.near_sensitive_poi))
  const [noteText, setNoteText] = useState(pole.note || '')
  const [register, setRegister] = useState<AssetRegisterDraft>(() => toAssetRegisterDraft(pole))
  const [physical, setPhysical] = useState<PolePhysicalDraft>(() => toPolePhysicalDraft(pole))
  const [lat, setLat] = useState<number>(initialLat)
  const [lng, setLng] = useState<number>(initialLng)
  const [latStr, setLatStr] = useState<string>(initialLat.toFixed(6))
  const [lngStr, setLngStr] = useState<string>(initialLng.toFixed(6))
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  // Cột chưa có GPS chỉ hiện bản đồ khi người dùng chủ động bấm gắn vị trí
  const [hasPosition, setHasPosition] = useState<boolean>(Boolean(pole.location))
  // Điểm uốn kéo tay trên khúc tuyến vừa vẽ lại quanh cột (theo cạnh, kéo cột thì khúc đó tự bỏ)
  const [bends, setBends] = useState<LngLat[]>([])

  // Danh sách mạch điện từ Redux store
  const allFeeders = useSelector((state: RootState) => state.assets.feeders)

  // Đồng bộ lại state nếu pole object thay đổi từ ngoài
  useEffect(() => {
    if (pole) {
      setExternalRef(pole.external_ref || '')
      setSegmentId(pole.segment_id || '')
      setCabinetId(pole.cabinet_id || '')
      setSelectedFeederId(pole.feeder_id || '')
      setNearSensitivePoi(Boolean(pole.near_sensitive_poi))
      setNoteText(pole.note || '')
      setRegister(toAssetRegisterDraft(pole))
      setPhysical(toPolePhysicalDraft(pole))

      if (
        typeof pole.location?.lat === 'number' &&
        Number.isFinite(pole.location.lat) &&
        pole.location.lat !== 0
      ) {
        setLat(pole.location.lat)
        setLatStr(pole.location.lat.toFixed(6))
      }
      if (
        typeof pole.location?.lng === 'number' &&
        Number.isFinite(pole.location.lng) &&
        pole.location.lng !== 0
      ) {
        setLng(pole.location.lng)
        setLngStr(pole.location.lng.toFixed(6))
      }
      setErrorMsg(null)
    }
  }, [pole])

  // Hình tuyến đang lưu của tuyến được chọn (kèm điểm uốn), lấy từ Backend
  const dispatch = useDispatch()
  const segmentDetail = useSelector((state: RootState) => state.assets?.segmentDetail)
  useEffect(() => {
    if (!segmentId) return
    dispatch(fetchSegmentDetailRequest(segmentId))
    return () => {
      dispatch(clearSegmentDetail())
    }
  }, [dispatch, segmentId])
  const isSegmentDetailReady =
    !segmentId || (segmentDetail?.segmentId === segmentId && segmentDetail.isSettled)
  const storedGeomWkt = isSegmentDetailReady && segmentId ? (segmentDetail?.geomWkt ?? null) : null

  // Đường xem trước và đường đang lưu (đứng yên để đối chiếu).
  // Khi dời cột tại chỗ trên tuyến đã có hình: chỉ thay đoạn giữa hai cột kề, giữ nguyên phần còn lại.
  // Các trường hợp khác (chưa có hình, gắn GPS mới, đổi tuyến): dùng segmentLineAfter như mặc định.
  const segmentLine = useMemo(() => {
    if (!segmentId) {
      return {
        roadShape: false,
        spliced: false,
        line: [] as [number, number][],
        savedLine: [] as [number, number][],
      }
    }
    const storedLine = storedGeomWkt ? parseLineStringWkt(storedGeomWkt) : []
    const poleId = pole.pole_id
    const previous = orderedPolesOfSegment(allPoles, segmentId)

    if (
      storedLine.length >= 2 &&
      Boolean(pole.location) &&
      segmentId === (pole.segment_id || '') &&
      hasPosition &&
      poleId
    ) {
      const spliced = spliceRouteAroundPole(storedLine, previous, poleId, [lng, lat])
      if (spliced) {
        return {
          roadShape: false,
          spliced: true,
          line: spliced,
          savedLine: storedLine,
        }
      }
    }

    // Đổi sang tuyến hình thật / gắn GPS mới: ghép cột vào khúc giữa hai cột kề như form thêm cột
    const others = previous.filter((p) => p.id !== poleId)
    if (storedLine.length >= 2 && hasPosition && poleId && isRoadShape(others, storedGeomWkt)) {
      return {
        roadShape: false,
        spliced: true,
        line: spliceNewPolesIntoRoute(storedLine, others, [{ id: poleId, coord: [lng, lat] }]) ?? storedLine,
        savedLine: storedLine,
      }
    }

    const saved = segmentLineAfter(previous, storedGeomWkt, previous)
    const current = orderedPolesOfSegment(allPoles, segmentId, poleId)
    if (hasPosition && poleId) current.push({ id: poleId, coord: [lng, lat] })
    const preview = segmentLineAfter(previous, storedGeomWkt, current)
    return {
      roadShape: preview.roadShape,
      spliced: false,
      line: preview.line,
      savedLine: saved.line,
    }
  }, [
    allPoles,
    segmentId,
    pole.pole_id,
    pole.location,
    pole.segment_id,
    hasPosition,
    lng,
    lat,
    storedGeomWkt,
  ])
  const savedSegmentCoords = segmentLine.savedLine
  // Chỉ uốn được khi tuyến được ghép quanh cột; điểm uốn giữ nguyên khi kéo cột, chỉ mất khi nhấp đúp xoá
  const placed = useMemo(
    () =>
      segmentLine.spliced
        ? placeBends(segmentLine.line, segmentLine.savedLine, bends)
        : { line: segmentLine.line, edges: [] },
    [segmentLine, bends]
  )
  const segmentCoords = placed.line
  const bendEdges = placed.edges
  const bentRouteLine = segmentLine.spliced && bends.length > 0 ? segmentCoords : undefined

  // Vị trí gốc đã lưu của cột (nếu có)
  const originCoord = useMemo<[number, number] | undefined>(() => {
    if (
      pole.location &&
      typeof pole.location.lng === 'number' &&
      typeof pole.location.lat === 'number' &&
      Number.isFinite(pole.location.lng) &&
      Number.isFinite(pole.location.lat) &&
      pole.location.lng !== 0 &&
      pole.location.lat !== 0
    ) {
      return [pole.location.lng, pole.location.lat]
    }
    return undefined
  }, [pole.location])

  // Trích xuất các cột khác trên cùng tuyến đường (GeoJSON FeatureCollection)
  const otherPolesGeoJSON = useMemo<FeatureCollection>(() => {
    if (!segmentId) {
      return { type: 'FeatureCollection', features: [] }
    }
    const features: Feature[] = allPoles
      .filter(
        (p) =>
          p.segment_id === segmentId &&
          p.pole_id !== pole?.pole_id &&
          p.location &&
          Number.isFinite(p.location.lng) &&
          Number.isFinite(p.location.lat)
      )
      .map((p) => ({
        type: 'Feature',
        properties: {
          id: p.pole_id,
          code: p.external_ref || '',
          cabinet_id: p.cabinet_id || p.feeder_id,
        },
        geometry: {
          type: 'Point',
          coordinates: [p.location.lng, p.location.lat],
        },
      }))

    return {
      type: 'FeatureCollection',
      features,
    }
  }, [allPoles, segmentId, pole?.pole_id])

  // Tủ cấp nguồn: mọi tủ cùng xã với cột. BE chỉ bắt mạch cùng xã với cột, không bắt tủ thuộc tuyến.
  const communeCabinets = useMemo(
    () => (cabinets || []).filter((c) => !pole?.commune_id || c.commune_id === pole.commune_id),
    [cabinets, pole?.commune_id]
  )

  // Đổi tuyến không đổi danh sách tủ nên giữ tủ đã chọn
  const handleSegmentChange = (newSegId: string) => {
    setSegmentId(newSegId)
  }

  // Tủ điện đang được chọn
  const currentCabinet = useMemo(() => {
    return findByIdOrRef(cabinets, (c) => c.cabinet_id, cabinetId)
  }, [cabinets, cabinetId])

  // Danh sách mạch điện khả dụng của Tủ điện đang chọn
  const availableFeeders = useMemo(() => {
    if (!cabinetId || !allFeeders) return []
    const cabId = currentCabinet?.cabinet_id || cabinetId
    const cabExt = currentCabinet?.external_ref
    return allFeeders.filter((f) => {
      if (
        f.cabinet?.cabinet_id &&
        (f.cabinet.cabinet_id === cabId || f.cabinet.cabinet_id === cabExt)
      )
        return true
      if (currentCabinet?.feeder_ids?.includes(f.feeder_id || '')) return true
      if (cabExt && f.external_ref && f.external_ref.toLowerCase().includes(cabExt.toLowerCase()))
        return true
      return false
    })
  }, [allFeeders, cabinetId, currentCabinet])

  // Tự động gán mạch nếu tủ chỉ có 1 mạch hoặc mạch hiện tại không hợp lệ
  useEffect(() => {
    if (availableFeeders.length === 1) {
      setSelectedFeederId(availableFeeders[0].feeder_id || '')
    } else if (availableFeeders.length > 1) {
      if (!selectedFeederId || !availableFeeders.some((f) => f.feeder_id === selectedFeederId)) {
        setSelectedFeederId(availableFeeders[0].feeder_id || '')
      }
    } else {
      setSelectedFeederId('')
    }
  }, [availableFeeders, selectedFeederId])

  // Validate và chuẩn hóa tọa độ (cột đặt tự do, không bám tim đường)
  const validateAndFormatCoords = (
    rawLngStr: string,
    rawLatStr: string
  ): { lng: number; lat: number } | null => {
    const trimmedLat = rawLatStr.trim()
    const trimmedLng = rawLngStr.trim()

    if (!trimmedLat || !trimmedLng) {
      setErrorMsg('Vui lòng nhập đầy đủ Vĩ độ và Kinh độ!')
      return null
    }

    const parsedNLat = parseFloat(trimmedLat)
    const parsedNLng = parseFloat(trimmedLng)

    if (isNaN(parsedNLat) || isNaN(parsedNLng)) {
      setErrorMsg('Tọa độ GIS không hợp lệ! Vui lòng nhập số thực cho Vĩ độ và Kinh độ.')
      return null
    }

    if (parsedNLat < -90 || parsedNLat > 90 || parsedNLng < -180 || parsedNLng > 180) {
      setErrorMsg('Tọa độ vượt quá phạm vi địa lý hợp lệ (Vĩ độ: -90..90, Kinh độ: -180..180)!')
      return null
    }

    setErrorMsg(null)
    return { lng: Number(parsedNLng.toFixed(6)), lat: Number(parsedNLat.toFixed(6)) }
  }

  const handleCoordBlur = () => {
    const result = validateAndFormatCoords(lngStr, latStr)
    if (result) {
      setLng(result.lng)
      setLat(result.lat)
      setLngStr(result.lng.toFixed(6))
      setLatStr(result.lat.toFixed(6))
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!segmentId) {
      setErrorMsg('Vui lòng chọn Tuyến đường chiếu sáng!')
      return
    }

    const validatedCoords = hasPosition ? validateAndFormatCoords(lngStr, latStr) : null
    if (hasPosition && !validatedCoords) {
      return
    }

    // Hình tuyến chưa tải xong thì đường xem trước (và điểm uốn) chưa đúng
    if (validatedCoords && !isSegmentDetailReady) {
      setErrorMsg('Đang tải hình tuyến, thử lại sau giây lát.')
      return
    }

    const parsedRegister = parseAssetRegister(register)
    if (parsedRegister.error !== null) {
      setErrorMsg(parsedRegister.error)
      return
    }

    const parsedPhysical = parsePolePhysical(physical)
    if (parsedPhysical.error !== null) {
      setErrorMsg(parsedPhysical.error)
      return
    }

    const selectedCab = findByIdOrRef(cabinets, (c) => c.cabinet_id, cabinetId)

    const effectiveFeederId =
      selectedFeederId ||
      availableFeeders[0]?.feeder_id ||
      (currentCabinet?.feeder_ids?.[0]?.startsWith('FDR-') ? currentCabinet.feeder_ids[0] : null) ||
      null

    const updated: PoleListItem = {
      ...pole,
      external_ref: externalRef.trim() || pole.external_ref,
      segment_id: segmentId || null,
      feeder_id: effectiveFeederId,
      cabinet_id: cabinetId || null,
      cabinet_name: selectedCab?.cabinet_name || null,
      near_sensitive_poi: nearSensitivePoi,
      note: noteText.trim() ? noteText.trim() : null,
      install_date: parsedRegister.values.install_date,
      managing_unit: parsedRegister.values.managing_unit,
      is_owned: parsedPhysical.values.is_owned,
      material: parsedPhysical.values.material,
      material_other: parsedPhysical.values.material_other,
      height_m: parsedPhysical.values.height_m,
      cross_section_size_mm: parsedPhysical.values.cross_section_size_mm,
      cross_section_shape: parsedPhysical.values.cross_section_shape,
      cross_section_shape_other: parsedPhysical.values.cross_section_shape_other,
      // Kiểu sinh từ BE chưa cho location null, nhưng cột chưa có GPS thì BE trả null
      location: validatedCoords
        ? { lat: validatedCoords.lat, lng: validatedCoords.lng }
        : (null as unknown as PoleListItem['location']),
      updated_at: new Date().toISOString(),
    }

    onSave(updated, bentRouteLine)
    markSent()
  }

  return (
    <AssetModalFrame widthClass="max-w-6xl">
      <AssetModalHeader
        icon={<Edit3 className="w-5 h-5" />}
        accent="blue"
        title={`Chỉnh sửa cột đèn: ${pole.external_ref || 'Chưa cấp mã'}`}
        subtitle="Hiệu chỉnh thông số kỹ thuật, kết cấu trụ và vị trí trên bản đồ"
        onClose={onClose}
      />

      <AssetModalError message={errorMsg} />

      {/* Body Form Layout 2 Cột */}
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        <div className="grid grid-cols-1 md:grid-cols-12 max-md:block flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
          {/* CỘT TRÁI: FORM THÔNG SỐ */}
          <div className="md:col-span-5 p-4 sm:p-5 space-y-5 border-b md:border-b-0 md:border-r border-slate-100 dark:border-slate-800 overflow-y-auto text-xs">
            {/* 1. Định danh & nguồn cấp */}
            <section className="space-y-3">
              <h4 className="text-[13px] font-bold text-slate-900 dark:text-white">
                Định danh & nguồn cấp
              </h4>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1 min-w-0">
                  <label
                    htmlFor={`edit-pole-ref-${pole.pole_id || 'new'}`}
                    className="font-semibold text-slate-700 dark:text-slate-300 block"
                  >
                    Mã cột (Tem cột) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id={`edit-pole-ref-${pole.pole_id || 'new'}`}
                    type="text"
                    required
                    value={externalRef}
                    onChange={(e) => setExternalRef(e.target.value)}
                    placeholder="VD: C-01, P.12..."
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label
                    htmlFor={`edit-pole-segment-${pole.pole_id || 'new'}`}
                    className="font-semibold text-slate-700 dark:text-slate-300 block"
                  >
                    Tuyến đường chiếu sáng <span className="text-rose-500">*</span>
                  </label>
                  <OpsSelect
                    id={`edit-pole-segment-${pole.pole_id || 'new'}`}
                    ariaLabel="Tuyến đường chiếu sáng"
                    value={segmentId}
                    onChange={handleSegmentChange}
                    hideTriggerIcon
                    hideOptionIcons
                    showTriggerBadge={false}
                    className="w-full"
                    triggerClassName="w-full h-10 px-3 bg-slate-50 dark:bg-slate-950 font-semibold"
                    popoverClassName="w-full"
                    options={[
                      { value: '', label: '-- Chọn tuyến đường --' },
                      ...segments.map((s) => ({
                        value: s.segment_id || '',
                        label: s.segment_name || s.external_ref || 'Tuyến không tên',
                      })),
                    ]}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Tủ điện quản lý</span>
                </label>
                <CabinetSearchSelect
                  cabinets={communeCabinets}
                  value={cabinetId}
                  onChange={(newCab) => {
                    setCabinetId(newCab)
                    setSelectedFeederId('')
                  }}
                  placeholder={
                    communeCabinets.length === 0
                      ? '(Xã này chưa có tủ điện)'
                      : '-- Chọn tủ điện quản lý --'
                  }
                  disabled={communeCabinets.length === 0}
                  disabledPlaceholder="(Xã này chưa có tủ điện)"
                  accentColor="indigo"
                  allowClear={true}
                  getId={(c) => c.cabinet_id || c.external_ref || ''}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`edit-pole-feeder-${pole.pole_id || 'new'}`}
                  className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span>Mạch điện (Lộ xuất tuyến)</span>
                </label>
                <OpsSelect
                  id={`edit-pole-feeder-${pole.pole_id || 'new'}`}
                  ariaLabel="Mạch điện (Lộ xuất tuyến)"
                  value={selectedFeederId}
                  onChange={setSelectedFeederId}
                  disabled={!cabinetId}
                  hideTriggerIcon
                  hideOptionIcons
                  showTriggerBadge={false}
                  className="w-full"
                  triggerClassName="w-full h-10 px-3 bg-slate-50 dark:bg-slate-950 font-semibold"
                  popoverClassName="w-full"
                  options={[
                    {
                      value: '',
                      label: !cabinetId
                        ? '-- Vui lòng chọn tủ điện trước --'
                        : availableFeeders.length === 0
                          ? '(Tủ này chưa có mạch điện khả dụng)'
                          : '-- Chọn mạch điện cấp nguồn --',
                    },
                    ...availableFeeders.map((f) => ({
                      value: f.feeder_id || '',
                      label: `⚡️ ${f.feeder_name || f.external_ref || '-'} (${f.external_ref || 'Chưa cấp mã'})`,
                    })),
                  ]}
                />
                {cabinetId && availableFeeders.length === 1 && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    ✓ Đã tự động chọn mạch duy nhất của tủ này
                  </p>
                )}
                {cabinetId && availableFeeders.length === 0 && (
                  <p className="text-[11px] text-rose-500 dark:text-rose-400">
                    ⚠ Tủ này chưa có mạch điện nào. Vui lòng thêm mạch tại Tab Mạch điện.
                  </p>
                )}
              </div>

              <label
                htmlFor="edit-near-sensitive-poi-gis"
                className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center gap-2 cursor-pointer"
              >
                <input
                  id="edit-near-sensitive-poi-gis"
                  type="checkbox"
                  checked={nearSensitivePoi}
                  onChange={(e) => setNearSensitivePoi(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer shrink-0"
                />
                <span className="font-semibold text-slate-700 dark:text-slate-300 select-none leading-tight">
                  Gần khu vực nhạy cảm (trường học, bệnh viện, ngã tư lớn)
                </span>
              </label>
            </section>

            {/* 2. Kết cấu & kích thước trụ */}
            <section className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h4 className="text-[13px] font-bold text-slate-900 dark:text-white">
                Kết cấu & kích thước trụ
              </h4>
              <PolePhysicalFields
                value={physical}
                onChange={(field, val) => {
                  setPhysical((prev) => updatePolePhysicalDraft(prev, field, val))
                  setErrorMsg(null)
                }}
                idPrefix={`edit-pole-phys-${pole.pole_id || 'new'}`}
                showOwnership={false}
              />
            </section>

            {/* 3. Quyền sở hữu & hồ sơ quản lý */}
            <section className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h4 className="text-[13px] font-bold text-slate-900 dark:text-white">
                Quyền sở hữu & hồ sơ quản lý
              </h4>
              <PoleOwnershipSwitch
                id={`edit-pole-owned-${pole.pole_id || 'new'}`}
                checked={physical.is_owned}
                onChange={(checked) =>
                  setPhysical((prev) => ({ ...prev, is_owned: checked }))
                }
              />
              <AssetRegisterFields
                fields={POLE_REGISTER_FIELDS}
                value={register}
                onChange={(field, value) => setRegister((prev) => ({ ...prev, [field]: value }))}
                idPrefix={`edit-pole-${pole.pole_id || 'new'}`}
                installDateLabel="Ngày dựng cột"
                labelClassName="block mb-1 font-semibold text-slate-700 dark:text-slate-300"
                inputClassName="w-full h-10 px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                datePickerClassName="h-10! bg-slate-50! dark:bg-slate-950! border-slate-200!"
              />

              <div className="space-y-1">
                <label
                  htmlFor={`edit-pole-note-${pole.pole_id || 'new'}`}
                  className="block font-semibold text-slate-700 dark:text-slate-300"
                >
                  Ghi chú hiện trường
                </label>
                <textarea
                  id={`edit-pole-note-${pole.pole_id || 'new'}`}
                  rows={2}
                  maxLength={1000}
                  value={noteText}
                  onChange={(e) => {
                    setNoteText(e.target.value)
                    setErrorMsg(null)
                  }}
                  placeholder="Ghi chú điểm tham chiếu, tình trạng trụ..."
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
                <div className="text-right text-[10px] font-normal text-slate-400 tabular-nums">
                  {noteText.length}/1000
                </div>
              </div>
            </section>

            {/* 4. Tọa độ số hiển thị & cho phép nhập tay */}
            {!hasPosition ? (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
                  <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Cột chưa có GPS</span>
                  </div>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Cột chưa hiện trên bản đồ. Khi đã biết vị trí, bấm nút bên dưới để chọn trên bản
                    đồ.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLatStr('')
                      setLngStr('')
                      setHasPosition(true)
                    }}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg cursor-pointer"
                  >
                    Gắn vị trí cho cột
                  </button>
                </div>
              </div>
            ) : (
              <>
                <section className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[13px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-amber-500" />
                      <span>Tọa độ GPS</span>
                    </h4>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Có thể nhập tay
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">
                        Kinh độ (Lng):
                      </label>
                      <input
                        type="text"
                        value={lngStr}
                        onChange={(e) => {
                          setLngStr(e.target.value)
                          setErrorMsg(null)
                        }}
                        onBlur={handleCoordBlur}
                        placeholder="VD: 106.489639"
                        className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 shadow-2xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">
                        Vĩ độ (Lat):
                      </label>
                      <input
                        type="text"
                        value={latStr}
                        onChange={(e) => {
                          setLatStr(e.target.value)
                          setErrorMsg(null)
                        }}
                        onBlur={handleCoordBlur}
                        placeholder="VD: 10.970187"
                        className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 shadow-2xs"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 italic">
                    💡 Nhập tay tọa độ hoặc kéo ghim cam / click bản đồ để định vị lại. Đoạn giữa
                    hai cột kề sẽ được thay (đỏ bỏ, xanh lá thêm); kéo chấm trên đoạn xanh lá để uốn.
                  </p>
                </section>
              </>
            )}
          </div>

          {/* CỘT PHẢI: BẢN ĐỒ GIS THEO NGỮ CẢNH (58% width trên md) */}
          {hasPosition ? (
            <EditPoleMap
              key={pole.pole_id || pole.external_ref || 'edit-pole-map'}
              lat={lat}
              lng={lng}
              segmentCoords={segmentCoords}
              savedSegmentCoords={savedSegmentCoords}
              previewKind={segmentLine.roadShape ? 'link' : 'route'}
              bendEdges={bendEdges}
              onBendChange={(key, edgeBends) => {
                const edge = bendEdges.find((e) => e.key === key)
                if (edge) setBends((prev) => replaceEdgeBends(prev, edge, edgeBends))
              }}
              originCoord={originCoord}
              otherPolesGeoJSON={otherPolesGeoJSON}
              communeId={pole.commune_id}
              currentCabinet={currentCabinet}
              onChangeCoords={({ lat: newLat, lng: newLng }) => {
                setLat(newLat)
                setLng(newLng)
                setLatStr(newLat.toFixed(6))
                setLngStr(newLng.toFixed(6))
                setErrorMsg(null)
              }}
            />
          ) : null}
        </div>

        <AssetModalFooter
          onCancel={onClose}
          submitLabel={isSaving ? 'Đang lưu…' : 'Lưu thay đổi'}
          submitIcon={<CheckCircle2 className="w-4 h-4" />}
          loading={isSaving}
        />
      </form>
    </AssetModalFrame>
  )
}

export const EditPoleModal: React.FC<EditPoleModalProps> = (props) => {
  if (!props.isOpen || !props.pole) return null
  return (
    <EditPoleModalInner
      key={props.pole.pole_id || props.pole.external_ref || 'edit-pole-dialog'}
      {...props}
      pole={props.pole}
    />
  )
}

export default EditPoleModal
