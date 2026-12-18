import { useSegmentPanel } from '../../../hooks/gis-map/useSegmentPanel'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import {
  AlertTriangle,
  Zap,
  X,
  Info,
  Radio,
  Wrench,
  Maximize2,
  ChevronDown,
  MapPin,
  CameraOff,
  Sun,
  Moon,
  Clock,
  History,
  Unplug,
  ChevronRight,
  Pencil,
  PlugZap,
  Upload,
  Loader2,
  Copy,
  ChevronLeft,
} from 'lucide-react'

import type { SegmentInfo, PoleFeature } from '../GisMapPage'
import cabinetSvg from '../../../assets/icons/cabinet.svg'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState, AppDispatch } from '../../../redux/store'
import {
  fetchSegmentPanelRequest,
  fetchPoleDetailRequest,
  clearPoleDetail,
  uploadPolePhotoRequest,
  hidePolePhotoRequest,
} from '../../../feature/map/mapSlice'
import { PolePhotoGalleryModal, MAX_POLE_PHOTOS } from './PolePhotoGalleryModal'
import {
  FeederHistoryModal,
  type FeederHistoryTab,
} from '../../../components/FeederHistoryModal'
import {
  sendCommandRequest,
  resetCommandSend,
  fetchAutoPrefillRequest,
  clearAutoPrefill,
  selectCommandSend,
  selectPendingCommands,
  selectAutoPrefill,
} from '../../../feature/iot/iotMonitorSlice'
import { autoBody, commandBody, type IotAutoType } from '../../../utils/iot/iotCommand'
import { toast } from 'sonner'
import type { FeederControlMode } from '../../../types/common/enums'
import { FeederCommandDialog, type FeederCommandTarget } from './FeederCommandDialog'
import { useFeederCommandModes } from '../../../hooks/iot/useFeederCommandModes'
import { relayWaitClass } from '../../../utils/iot/relayWait'
import { RelayPendingNote, RelaySpinner } from './RelayPending'
import { FeederElectricalSummary } from './FeederElectricalSummary'
import { segmentDisplayCode } from '../../../utils/gis-map/gisSearchUtils'
import { poleStatusConfidenceText, poleStatusSourceLabel } from '../../../utils/gis-map/poleStatusSource'
import { formatDate } from '../../../utils/dateUtils'
import { isManager } from '../../../utils/roleUtils'
import {
  retireFixtureRequest,
  createFixtureRequest,
  updateFixtureRequest,
  updatePoleRequest,
} from '../../../feature/assets/assetSlice'
import { AddFixtureModal } from '../../assets/components/fixtures/components/AddFixtureModal'
import { EditPoleModal } from '../../assets/components/poles/components/EditPoleModal'
import { poleUpdateRequest } from '../../../utils/assets/poleUpdateRequest'
import {
  RetireFixtureModal,
  type RetirableFixture,
} from '../../assets/components/fixtures/components/RetireFixtureModal'
import { useAuthImage } from '../../../hooks/useAuthImage'
import { POLE_LAMP_UI, feederHealthUi, feederLampLabel, poleFeatureLampState, poleLampState } from '../../../utils/gis-map/poleLampState'
import {
  IOT_GATEWAY_STATUS,
  IOT_NODE_STATUS,
  IOT_TONE_COLOR,
  iotStatusBadge,
  type IotTone,
} from '../../../constants/iot'
import { useCabinetIotStatus } from '../../../hooks/iot/useCabinetIotStatus'
import { FixtureLifetime } from '../../assets/components/fixtures/components/FixtureLifetime'
import { getFixtureLifetime, isLifetimeAlert } from '../../../utils/assets/fixtureLifetime'
import { CabinetMaintenanceSection } from './CabinetMaintenanceSection'
import { PoleFaultHistorySection } from './PoleFaultHistorySection'
import {
  formatPoleHeight,
  formatPoleMaterial,
  formatPoleOwnership,
  formatPoleShape,
} from '../../../utils/assets/polePhysical'

const IOT_TONE_ORDER: Record<IotTone, number> = {
  bad: 0,
  warn: 1,
  ok: 2,
  muted: 3,
}

/** Nhãn ngắn cho dòng mạch trong khung tủ (chỗ hẹp); nhãn đầy đủ vẫn ở title. */
const NODE_STATUS_SHORT: Record<string, string> = {
  online: 'online',
  offline: 'mất tín hiệu',
  no_data: 'chưa có số',
  source_unavailable: 'lỗi nguồn đo',
  unconfigured: 'chưa gán nguồn',
}

const OFFLINE_CONTROL_TITLE = 'Node mất tín hiệu, không gửi được lệnh'
const MODE_LABEL: Record<FeederControlMode, string> = { on: 'Bật', off: 'Tắt', auto: 'Auto' }

// Nhãn trạng thái cột: fixture_status + power_state của mạch (poleLampState)
const poleStatusBadge = (p?: { fixture_status?: string | null; power_state?: string | null } | null) => {
  const ui = POLE_LAMP_UI[poleFeatureLampState(p)]
  return { label: ui.label, short: ui.short, className: `border ${ui.badge}` }
}

// Sức khỏe mạch (power_state) và bật/tắt (lamp_state) của GET /assets/feeders; API chưa trả thì ghi '-'
const FEEDER_BADGE_EMPTY = 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
const FeederStateBadges: React.FC<{ powerState?: string | null; lampState?: string | null }> = ({ powerState, lampState }) => {
  const health = feederHealthUi(powerState)
  return (
    <>
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${health?.badge ?? FEEDER_BADGE_EMPTY}`}
        title="Sức khỏe mạch"
      >
        {health?.label ?? '-'}
      </span>
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${FEEDER_BADGE_EMPTY}`}
        title="Bật/tắt"
      >
        {feederLampLabel(lampState)}
      </span>
    </>
  )
}

const fixtureTypeLabel = (type?: string | null) => (type === 'led_road_lamp' ? 'Đèn LED đường phố' : type || '-')

export interface GisDrawerPanelProps {
  selectedPole: PoleFeature | null
  setSelectedPole: (p: PoleFeature | null) => void
  setSelectedSegmentId: (s: string | null) => void
  activeSegmentDetail: SegmentInfo
  handleSelectPole: (f: PoleFeature) => void
  onHoverPole?: (id: string | null) => void
  selectedCabinet?: any
  setSelectedCabinet?: (c: any) => void
  selectedFeeder?: any
  setSelectedFeeder?: (f: any) => void
  cabinets?: any[]
  effectivePoles?: PoleFeature[]
  /** Bắt đầu dời vị trí cột đang chọn trên bản đồ (Quản lý). */
  /** Quản lý: bật chế độ lấy hình tuyến theo đường trên bản đồ nền cho tuyến đang mở. */
}

export const GisDrawerPanel: React.FC<GisDrawerPanelProps> = ({
  selectedPole,
  setSelectedPole,
  setSelectedSegmentId,
  activeSegmentDetail,
  handleSelectPole,
  onHoverPole,
  selectedCabinet,
  setSelectedCabinet,
  selectedFeeder,
  setSelectedFeeder,
  effectivePoles: propsEffectivePoles = [],
}) => {
  // Khung cột / mạch điện → khung tuyến của nó. Bấm đường tuyến trên
  // bản đồ thường trúng dây mạch nằm chồng lên, nên đây là lối mở khung tuyến chắc chắn.
  const openSegmentPanel = () => {
    if (!activeSegmentDetail.id) return
    setSelectedPole(null)
    setSelectedCabinet?.(null)
    setSelectedFeeder?.(null)
    setSelectedSegmentId(activeSegmentDetail.id)
  }
  const segmentLink = (label: React.ReactNode) =>
    activeSegmentDetail.id ? (
      <button
        type="button"
        onClick={openSegmentPanel}
        title="Mở khung tuyến"
        className="inline-flex items-center gap-0.5 font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
      >
        {label}
        <ChevronRight className="w-3 h-3" />
      </button>
    ) : (
      <strong className="text-slate-900 dark:text-white">{label}</strong>
    )

  // Lightbox Modal state
  const [lightboxImage, setLightboxImage] = useState<{
    url?: string
    originalUrl?: string | null
    title: string
  } | null>(null)
  // Modal xem toàn bộ ảnh tài sản của cột (và gỡ ảnh với Quản lý)
  const [isPhotoGalleryOpen, setIsPhotoGalleryOpen] = useState(false)
  // Ảnh dọc hiện nguyên khung (object-contain) để không bị cắt mất bóng đèn ở đầu cột
  const [isPortraitPhoto, setIsPortraitPhoto] = useState(false)

  // Maintenance Status
  const poleId = selectedPole?.properties?.pole_id || ''
  const dispatch = useDispatch<AppDispatch>()
  const { poleDetail: fetchedPoleDetail, isLoadingPoleDetail, poleDetailError, isUploadingPolePhoto, hidingPolePhotoId } = useSelector((state: RootState) => state.map)
  const poleDetail = fetchedPoleDetail?.pole_id === poleId ? fetchedPoleDetail : null
  const {
    feeders: assetFeeders,
    poles: assetPoles,
    segments: assetSegments,
    cabinets: assetCabinets,
  } = useSelector((state: RootState) => state.assets)
  const { panel: segmentPanel, numbers: poleNumbers } = useSegmentPanel(activeSegmentDetail.id)
  const [onlyFaults, setOnlyFaults] = useState(false)
  useEffect(() => setOnlyFaults(false), [activeSegmentDetail.id])
  const segmentPoles = useMemo(() => {
    if (!segmentPanel || segmentPanel.loading || segmentPanel.error) return []
    return segmentPanel.poles.flatMap((f) => {
      const id = f.properties.pole_id
      const coordinates = f.geometry?.coordinates
      if (!id || !Array.isArray(coordinates) || typeof coordinates[0] !== 'number' || typeof coordinates[1] !== 'number') return []
      const existing = propsEffectivePoles.find((p) => p.properties.pole_id === id)
      return [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [coordinates[0], coordinates[1]] as [number, number] },
        properties: { ...existing?.properties, ...f.properties, lamp_watt: f.properties.lamp_watt ?? undefined, pole_id: id, segment_id: f.properties.segment_id || activeSegmentDetail.id },
      }]
    }).sort((a, b) => (poleNumbers.get(a.properties.pole_id) ?? Infinity) - (poleNumbers.get(b.properties.pole_id) ?? Infinity))
  }, [segmentPanel, propsEffectivePoles, poleNumbers, activeSegmentDetail.id])
  const poleIndex = segmentPoles.findIndex((p) => p.properties.pole_id === poleId)
  const poleNumber = poleNumbers.get(poleId)
  // Bật/Tắt/Auto là capability ControlLighting: chỉ Quản lý; Cấp giám sát chỉ xem
  const canControlLighting = useSelector((state: RootState) => isManager(state.auth.user?.role))
  // Dời cột (EditPoleLocation), tháo bóng và sửa hình tuyến (ManageAssets): trên web chỉ Quản lý có các quyền này
  const canEditAssets = canControlLighting
  const [retiringFixture, setRetiringFixture] = useState<RetirableFixture | null>(null)
  // Sửa thông tin cột / gắn bộ đèn: cùng form với tab Quản lý tài sản, dữ liệu lấy từ danh sách tài sản đã tải
  const [isEditingPole, setIsEditingPole] = useState(false)
  const [isAddingFixture, setIsAddingFixture] = useState(false)
  const [editingFixtureId, setEditingFixtureId] = useState<string | null>(null)
  const poleItem = poleId ? (assetPoles ?? []).find((p) => p.pole_id === poleId) ?? null : null

  // Bật / Tắt / AUTO qua POST /iot/nodes/{nodeId}/command (docs/LUXMAP-IOT-FE.md mục 4), không qua /lighting/commands.
  // AUTO luôn kèm lịch: bấm Auto mở form lịch (điền sẵn lịch đang có trên node), gửi từ form.
  // Hộp xác nhận lệnh: Bật / Tắt hỏi lại trước khi gửi, AUTO mở form lịch
  const [commandTarget, setCommandTarget] = useState<FeederCommandTarget | null>(null)
  const commandSentRef = useRef(false)
  const commandSend = useSelector(selectCommandSend)
  const pendingCommands = useSelector(selectPendingCommands)
  const sendingCommand = commandSend.status === 'sending'
  // Đổi giá trị để đọc lại chế độ mạch (lịch sử lệnh) ngay sau khi gửi lệnh
  const [modeRefresh, setModeRefresh] = useState(0)
  // Modal lịch sử mạch mở trực tiếp trên GIS (Quản lý)
  const [feederHistory, setFeederHistory] = useState<{
    feederId: string
    feederLabel: string | null
    nodeId: string | null
    tab: FeederHistoryTab
  } | null>(null)

  const autoReqSeq = useRef(0)
  const pendingAutoRef = useRef<{
    requestId: string
    feederId: string
    nodeId: string
    mode: FeederControlMode
    info: Pick<FeederCommandTarget, 'feederName' | 'feederCode' | 'poleCount'>
  } | null>(null)
  const autoPrefill = useSelector(selectAutoPrefill)

  useEffect(() => {
    dispatch(resetCommandSend())
    return () => {
      dispatch(clearAutoPrefill())
    }
  }, [dispatch])

  useEffect(() => {
    if (commandSend.status === 'succeeded' && commandSentRef.current) {
      setCommandTarget(null)
      setModeRefresh((n) => n + 1)
      commandSentRef.current = false
      dispatch(resetCommandSend())
    } else if (commandSend.status === 'failed') {
      commandSentRef.current = false
      dispatch(resetCommandSend())
    }
  }, [commandSend.status, dispatch])

  useEffect(() => {
    if (autoPrefill?.status === 'ready' && autoPrefill.requestId === pendingAutoRef.current?.requestId) {
      const { feederId, nodeId, mode, info } = pendingAutoRef.current
      setCommandTarget({ feederId, nodeId, mode, initial: autoPrefill.schedule, ...info })
      pendingAutoRef.current = null
      dispatch(clearAutoPrefill())
    }
  }, [autoPrefill, dispatch])

  const sendFeederCommand = (
    feederId: string,
    nodeId: string,
    mode: FeederControlMode,
    auto?: { type: IotAutoType; schedule?: { day_start: string; night_start: string } }
  ) => {
    commandSentRef.current = true
    const body = auto ? autoBody(auto.type, auto.schedule) : commandBody(mode)
    dispatch(
      sendCommandRequest({
        feederId,
        nodeId,
        mode,
        body,
        cabinetId: selectedCabinet?.cabinet_id || null,
      })
    )
  }

  const handleControlFeederMode = (
    feederId: string,
    mode: FeederControlMode,
    info: Pick<FeederCommandTarget, 'feederName' | 'feederCode' | 'poleCount'> = {}
  ) => {
    // Node gán cho mạch (feederNodeId bên dưới, mỗi node IoT gán đúng một mạch)
    const nodeId = feederNodeId(feederId, selectedFeeder?.feeder_id === feederId ? selectedFeeder : undefined)
    if (!nodeId) {
      toast.error(`Mạch ${feederId} chưa đấu vào node IoT nên không gửi lệnh được.`)
      return
    }
    if (mode !== 'auto') {
      setCommandTarget({ feederId, nodeId, mode, initial: null, ...info })
      return
    }
    const requestId = String(++autoReqSeq.current)
    pendingAutoRef.current = { requestId, feederId, nodeId, mode, info }
    dispatch(fetchAutoPrefillRequest({ requestId, feederId, nodeId }))
  }

  const effectiveFixtureStatus =
    poleDetail?.current_status?.fixture_status || selectedPole?.properties?.fixture_status || 'unknown'
  // Màu / nhãn như marker: power_state lấy cùng nguồn với marker trước, rồi từ chi tiết cột
  const selectedPoleLamp = poleLampState(
    effectiveFixtureStatus,
    selectedPole?.properties?.power_state ?? poleDetail?.power_state
  )
  const openFaultCount =
    poleDetail?.open_faults?.length !== undefined
      ? poleDetail.open_faults.length
      : selectedPole?.properties?.open_fault_count || 0

  const isUnderRepair =
    effectiveFixtureStatus === 'dim' ||
    (openFaultCount > 0 && effectiveFixtureStatus !== 'out')
  const isFaulted = effectiveFixtureStatus === 'out'
  const isUnknown = effectiveFixtureStatus === 'unknown'

  const maintenanceStatus = isUnderRepair
    ? 'repairing'
    : isFaulted
    ? 'fault'
    : isUnknown
    ? 'unknown'
    : 'normal'

  // Fetch real pole detail via Redux Saga (GET /api/v1/map/poles/{pole_id});
  // tải lại khi trạng thái đèn của cột trên bản đồ đổi (chi tiết cột được ưu tiên hơn dữ liệu bản đồ nên không được để cũ)
  const liveFixtureStatus = selectedPole?.properties?.fixture_status
  React.useEffect(() => {
    if (!poleId) {
      dispatch(clearPoleDetail())
      return
    }

    dispatch(fetchPoleDetailRequest(poleId))
  }, [dispatch, poleId, liveFixtureStatus])

  // Bộ đèn đang dùng của cột đang mở (luật web: 1 bộ / cột; bóng trong bộ giống nhau). Chi tiết cột của cột trước còn trong store thì chưa tính.
  const detailOfThisPole = poleDetail?.pole_id === poleId ? poleDetail : null
  const poleFixtures = detailOfThisPole
    ? detailOfThisPole.fixtures?.length
      ? detailOfThisPole.fixtures
      : detailOfThisPole.fixture
      ? [detailOfThisPole.fixture]
      : []
    : []
  const poleLabel = poleId
  // Sửa bộ đèn: cùng form gắn, điền sẵn từ chi tiết cột
  const editingFixture = editingFixtureId ? poleFixtures.find((f) => f.fixture_id === editingFixtureId) : undefined
  const editFixtureTarget =
    editingFixture?.fixture_id && poleItem
      ? {
          fixture: {
            fixture_id: editingFixture.fixture_id,
            fixture_type: editingFixture.fixture_type ?? 'led_road_lamp',
            power_source: editingFixture.power_source ?? 'grid',
            lamp_watt: editingFixture.lamp_watt ?? 0,
            lamp_count: editingFixture.lamp_count ?? 1,
            install_date: editingFixture.install_date ?? null,
            warranty_expiry: editingFixture.warranty_expiry ?? null,
            rated_lifetime_hours: editingFixture.rated_lifetime_hours,
            data_source: poleItem.data_source,
            note: editingFixture.note ?? null,
            // Chi tiết cột trên bản đồ trả hãng / model / mã đèn (RFW-1)
            manufacturer: editingFixture.manufacturer ?? null,
            lamp_model: editingFixture.lamp_model ?? null,
            lamp_code: editingFixture.lamp_code ?? null,
          },
          poleLabel: poleLabel || '',
        }
      : undefined
  // Tuổi thọ chỉ hiện trên GIS khi sắp hết hoặc đã quá
  const lifetimeFixture = poleFixtures[0]
  const showLifetime =
    !!lifetimeFixture &&
    isLifetimeAlert(
      getFixtureLifetime(
        lifetimeFixture.rated_lifetime_hours,
        lifetimeFixture.total_on_hours,
        lifetimeFixture.remaining_lifetime_hours,
      ).state,
    )
  /** Chỉ gắn khi cột chưa có bộ đèn đang dùng; bộ cũ phải tháo trước (như trang Tài sản). */
  const canAddFixture = !!detailOfThisPole && !!poleItem && poleFixtures.length === 0

  const repairPhotos = detailOfThisPole?.repair_photos
  const latestRepairPhoto = repairPhotos?.[0]
  const latestFrame = detailOfThisPole?.recent_frames?.[0]
  const frameThumbUrl = latestFrame?.thumbnail_url || null
  const assetPhotos = detailOfThisPole?.asset_photos || []
  const latestAssetPhoto = assetPhotos[assetPhotos.length - 1]
  const assetPhoto = frameThumbUrl ? undefined : latestAssetPhoto
  const repairCapturedMs = latestRepairPhoto?.captured_at
    ? Date.parse(latestRepairPhoto.captured_at)
    : NaN
  const repairIsNewest =
    Number.isFinite(repairCapturedMs) &&
    [latestFrame?.captured_at, latestAssetPhoto?.created_at].every(
      (date) => !date || Date.parse(date) <= repairCapturedMs
    )
  const repairThumb = useAuthImage(repairIsNewest ? latestRepairPhoto?.thumbnail_url : null)
  const assetThumb = useAuthImage(assetPhoto?.thumbnail_url)
  const lightboxOriginal = useAuthImage(lightboxImage?.originalUrl)
  const lightboxUrl = lightboxOriginal.url || lightboxImage?.url
  const polePhotoUrl = repairThumb.url || frameThumbUrl || assetThumb.url

  React.useEffect(() => {
    setLightboxImage(null)
    setIsPhotoGalleryOpen(false)
  }, [selectedPole?.properties?.pole_id])

  // Upload ảnh tài sản (POST /assets/poles/{id}/photos): chỉ JPEG, tối đa 16 MB
  const polePhotoInputRef = useRef<HTMLInputElement>(null)
  const canUploadPolePhoto = canEditAssets && !!detailOfThisPole
  // Ảnh đã gỡ không tính vào giới hạn; đủ 10 ảnh thì phải gỡ bớt mới tải thêm được
  const thisPolePhotos = detailOfThisPole?.asset_photos || []
  const isPolePhotoFull = thisPolePhotos.length >= MAX_POLE_PHOTOS
  const polePhotoFullHint = `Đã đủ ${MAX_POLE_PHOTOS} ảnh, gỡ bớt để tải thêm`
  const openPolePhotoPicker = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (isPolePhotoFull) {
      toast.error(`${polePhotoFullHint}.`)
      return
    }
    polePhotoInputRef.current?.click()
  }
  const handlePolePhotoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Xoá giá trị để chọn lại cùng một file vẫn kích hoạt onChange
    e.target.value = ''
    if (!file || !poleId) return
    if (file.type !== 'image/jpeg') {
      toast.error('Chỉ chấp nhận ảnh định dạng JPEG.')
      return
    }
    if (file.size > 16 * 1024 * 1024) {
      toast.error('Ảnh vượt quá dung lượng cho phép (tối đa 16 MB).')
      return
    }
    dispatch(uploadPolePhotoRequest({ poleId, file }))
  }

  // Dàn đèn do tủ phụ trách được xác định qua topology edges từ Redux Store
  const { cabinetTopologyEdges } = useSelector((state: RootState) => state.map)

  const selectedCabinetAsset = useMemo(
    () =>
      selectedCabinet?.cabinet_id
        ? (assetCabinets ?? []).find((c) => c.cabinet_id === selectedCabinet.cabinet_id) ?? null
        : null,
    [assetCabinets, selectedCabinet?.cabinet_id]
  )

  const cabinetConnectedPoles = useMemo(() => {
    if (!selectedCabinet) return []
    const cabId = selectedCabinet.cabinet_id
    const segId = selectedCabinet.segment_id

    if (cabinetTopologyEdges && cabinetTopologyEdges.length > 0) {
      const toPoleIds = new Set(
        cabinetTopologyEdges.map((e: any) => e.properties?.to_pole_id).filter(Boolean)
      )
      const matched = (propsEffectivePoles || []).filter((p) =>
        toPoleIds.has(p.properties?.pole_id)
      )
      if (matched.length > 0) return matched
    }

    return (propsEffectivePoles || []).filter(
      (f) =>
        f.properties?.cabinet_id === cabId ||
        (segId && f.properties?.segment_id === segId)
    )
  }, [cabinetTopologyEdges, selectedCabinet, propsEffectivePoles])

  // Danh sách các mạch điện (Feeders) thuộc tủ này
  const cabinetFeeders = useMemo(() => {
    if (!selectedCabinet) return []

    // 1. Ưu tiên đọc trực tiếp từ selectedCabinet.feeders (CabinetFeederState[] từ GET /map/cabinets)
    const beFeeders: any[] = selectedCabinet.feeders || []
    if (beFeeders.length > 0) {
      return beFeeders.map((fState, idx) => {
        const fId = fState.feeder_id || `fdr-${idx}`
        const assetMatch = (assetFeeders || []).find((af) => af.feeder_id === fId)
        const feederPoles = cabinetConnectedPoles.filter(
          (p) => p.properties.feeder_id === fId || (idx === 0 && !p.properties.feeder_id)
        )
        return {
          feeder_id: fId,
          external_ref: assetMatch?.external_ref || fId,
          // Không bịa tên mạch: thiếu tên thì hiện mã mạch thật
          feeder_name: assetMatch?.feeder_name || fId,
          relay_no: fState.relay_no,
          control_mode: fState.control_mode,
          // power_state của /map/cabinets là bật/tắt; sức khỏe chỉ có ở /assets/feeders
          power_state: assetMatch?.power_state,
          lamp_state: assetMatch?.lamp_state ?? fState.power_state,
          mode_reported_at: fState.mode_reported_at,
          pole_count: feederPoles.length || assetMatch?.pole_count || 0,
          cabinet: {
            cabinet_id: selectedCabinet.cabinet_id,
            cabinet_name: selectedCabinet.cabinet_name,
            location: selectedCabinet.location,
            cabinet_source: 'field' as any,
          },
          updated_at: null,
        }
      })
    }

    // 2. Fallback tìm các feeder từ assetFeeders liên kết với tủ này
    const matched = (assetFeeders || []).filter(
      (f) =>
        (f.cabinet?.cabinet_id && f.cabinet.cabinet_id === selectedCabinet.cabinet_id) ||
        (selectedCabinet.feeder_ids && selectedCabinet.feeder_ids.includes(f.feeder_id))
    )
    if (matched.length > 0) return matched

    // 3. Chỉ có mã mạch của tủ (feeder_ids): hiện mã thật, không bịa tên hay số cột.
    //    Tủ chưa có mạch thì để trống, không tạo mạch giả.
    return (selectedCabinet.feeder_ids || []).map((fId: string) => ({
      feeder_id: fId,
      external_ref: fId,
      feeder_name: fId,
      commune_id: selectedCabinet.commune_id,
      commune_name: selectedCabinet.commune_name,
      has_geometry: false,
      pole_count: cabinetConnectedPoles.filter((p) => p.properties.feeder_id === fId).length,
      cabinet: {
        cabinet_id: selectedCabinet.cabinet_id,
        cabinet_name: selectedCabinet.cabinet_name,
        location: selectedCabinet.location,
        cabinet_source: 'field' as any,
      },
      updated_at: null,
    }))
  }, [selectedCabinet, assetFeeders, cabinetConnectedPoles])

  // Node IoT đang gắn mạch: feeder.node_id của /assets/feeders (null khi chưa gắn hoặc đã gỡ)
  const feederNodeId = (feederId: string, feeder?: any): string | null =>
    (assetFeeders || []).find((af: any) => af.feeder_id === feederId)?.node_id || feeder?.node_id || null
  const cabinetIotCount = cabinetFeeders.filter((f: any) => feederNodeId(f.feeder_id, f)).length
  const selectedFeederNodeId = selectedFeeder
    ? feederNodeId(selectedFeeder.feeder_id || selectedFeeder.external_ref, selectedFeeder)
    : null
  // Tên / mã / số cột của mạch đang mở, hiện trong hộp lệnh (cùng số với khung mạch)
  const selectedFeederInfo = selectedFeeder
    ? {
        feederName: selectedFeeder.feeder_name || undefined,
        feederCode: selectedFeeder.external_ref || selectedFeeder.feeder_id,
        poleCount:
          (propsEffectivePoles ?? []).filter(
            (p) =>
              p.properties.feeder_id === selectedFeeder.feeder_id || p.properties.feeder_id === selectedFeeder.external_ref
          ).length ||
          selectedFeeder.pole_count ||
          undefined,
      }
    : {}
  // Chế độ đang chạy của từng mạch = lệnh success mới nhất trong lịch sử lệnh của node
  const commandModes = useFeederCommandModes(
    [...cabinetFeeders.map((f: any) => feederNodeId(f.feeder_id, f)), selectedFeederNodeId].filter(
      (id): id is string => Boolean(id)
    ),
    modeRefresh
  )
  const modeOf = (nodeId: string | null): FeederControlMode | undefined => (nodeId ? commandModes[nodeId] ?? undefined : undefined)

  const [expandedFeederId, setExpandedFeederId] = useState<string | null>(null)

  React.useEffect(() => {
    setExpandedFeederId(null)
  }, [selectedCabinet?.cabinet_id])

  // Xem riêng một mạch vẫn cần trạng thái node nên đọc theo tủ của mạch đó
  const cabinetId =
    selectedCabinet?.cabinet_id ||
    selectedFeeder?.cabinet?.cabinet_id ||
    (assetFeeders || []).find((af: any) => af.feeder_id === selectedFeeder?.feeder_id)?.cabinet?.cabinet_id ||
    null
  const {
    nodes: cabinetIotNodes,
    servers: cabinetIotServers,
    loading: cabinetIotLoading,
    error: cabinetIotError,
  } = useCabinetIotStatus(cabinetId)

  const isNodeOffline = (nodeId: string | null) =>
    Boolean(nodeId) && cabinetIotNodes.some((n) => n.node_id === nodeId && n.status === 'offline')

  const cabinetNodeGroups = useMemo(() => {
    if (cabinetIotNodes.length === 0) return []
    const countByLabel = new Map<string, { count: number; tone: IotTone; label: string }>()
    for (const n of cabinetIotNodes) {
      const badge = iotStatusBadge(IOT_NODE_STATUS, n.status)
      const existing = countByLabel.get(badge.label)
      if (existing) {
        existing.count += 1
      } else {
        countByLabel.set(badge.label, { count: 1, tone: badge.tone, label: badge.label })
      }
    }
    return Array.from(countByLabel.values()).sort(
      (a, b) => IOT_TONE_ORDER[a.tone] - IOT_TONE_ORDER[b.tone] || a.label.localeCompare(b.label)
    )
  }, [cabinetIotNodes])

  return (
    <>
      {feederHistory && (
        <FeederHistoryModal
          key={`${feederHistory.feederId}-${feederHistory.tab}`}
          feederId={feederHistory.feederId}
          feederLabel={feederHistory.feederLabel}
          nodeId={feederHistory.nodeId}
          initialTab={feederHistory.tab}
          onClose={() => setFeederHistory(null)}
        />
      )}
      {commandTarget && (
        <FeederCommandDialog
          target={commandTarget}
          sending={sendingCommand}
          onSend={(auto) => sendFeederCommand(commandTarget.feederId, commandTarget.nodeId, commandTarget.mode, auto)}
          onClose={() => setCommandTarget(null)}
        />
      )}
      <aside className="w-97.5 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col z-40 shrink-0 font-sans max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:w-full max-md:h-[70%] max-md:border-l-0 max-md:border-t max-md:rounded-t-2xl max-md:overflow-hidden">
        
        {/* Panel Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold shrink-0 ${
                selectedPole
                  ? maintenanceStatus === 'repairing'
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                    : maintenanceStatus === 'fault'
                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                    : maintenanceStatus === 'unknown'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : selectedCabinet
                  ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                  : selectedFeeder
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  : activeSegmentDetail.hasActiveSegmentFault
                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {selectedPole ? (
                maintenanceStatus === 'repairing' ? (
                  <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                ) : maintenanceStatus === 'fault' ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                ) : (
                  <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                )
              ) : selectedCabinet ? (
                <img
                  src={cabinetSvg}
                  className="w-4.5 h-4.5 shrink-0"
                  alt="Tủ điện"
                />
              ) : selectedFeeder ? (
                <Zap className="w-4 h-4 text-amber-500" />
              ) : (
                <Radio className={`w-4 h-4 ${activeSegmentDetail.hasActiveSegmentFault ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
              )}
            </div>

            <div>
              <div className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5">
                <span>
                  {selectedPole
                    ? selectedPole.properties?.pole_id
                    : selectedCabinet
                    ? selectedCabinet.cabinet_name || selectedCabinet.external_ref || selectedCabinet.cabinet_id
                    : selectedFeeder
                    ? selectedFeeder.feeder_name || selectedFeeder.external_ref || selectedFeeder.feeder_id
                    : activeSegmentDetail.name}
                </span>
                {selectedPole && (
                  <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded border ${POLE_LAMP_UI[selectedPoleLamp].badge}`}>
                    {POLE_LAMP_UI[selectedPoleLamp].label}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {selectedPole
                  ? `${poleDetail?.pole_id === poleId ? poleDetail.segment_name || activeSegmentDetail.name : activeSegmentDetail.name}${poleNumber ? ` · Cột ${poleNumber}/${segmentPoles.length}` : ''}`
                  : selectedCabinet
                  ? [
                      selectedCabinet.external_ref || selectedCabinet.cabinet_name || selectedCabinet.cabinet_id,
                      selectedCabinet.landmark_note || selectedCabinet.atlas
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : selectedFeeder
                  ? [
                      selectedFeeder.external_ref || selectedFeeder.feeder_id,
                      selectedFeeder.cabinet_name ? `Tủ: ${selectedFeeder.cabinet_name}` : null,
                      selectedFeeder.segment_id
                        ? `Tuyến: ${activeSegmentDetail.id === selectedFeeder.segment_id ? segmentDisplayCode(activeSegmentDetail) : selectedFeeder.segment_id}`
                        : null
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : `${segmentDisplayCode(activeSegmentDetail)} · ${activeSegmentDetail.name}`}
              </div>
              {/* Nguồn đã xác lập trạng thái hiện tại (PSS-1/2). determined_at là lần quan sát gần nhất, có thể mới hơn lúc xác lập nguồn */}
              {selectedPole && poleId && poleDetail?.pole_id === poleId && poleDetail.current_status?.source_channel && (() => {
                const status = poleDetail.current_status
                const confidence = poleStatusConfidenceText(status.status_confidence)
                return (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Trạng thái theo:{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {poleStatusSourceLabel(status.source_channel)}
                    </span>
                    {status.work_order_id && (
                      <>
                        {' · phiếu '}
                        <span className="font-mono">{status.work_order_id}</span>
                      </>
                    )}
                    {confidence && ` · tin cậy ${confidence}`}
                    {status.determined_at &&
                      ` · quan sát gần nhất ${new Date(status.determined_at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}`}
                  </div>
                )
              })()}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedPole(null)
              setSelectedSegmentId(null)
              if (setSelectedCabinet) setSelectedCabinet(null)
              if (setSelectedFeeder) setSelectedFeeder(null)
            }}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 p-4 overflow-y-auto space-y-4 custom-scrollbar">
          {selectedPole ? (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={openSegmentPanel} className="text-blue-700 dark:text-blue-400 font-semibold">‹ Quay lại tuyến</button>
                <div className="flex gap-2">
                  <button type="button" aria-label="Cột trước" disabled={!poleNumber || poleIndex <= 0} onClick={() => handleSelectPole(segmentPoles[poleIndex - 1])} className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
                  <button type="button" aria-label="Cột sau" disabled={!poleNumber || poleIndex < 0 || poleIndex >= segmentPoles.length - 1} onClick={() => handleSelectPole(segmentPoles[poleIndex + 1])} className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
                </div>
              </div>

              {isLoadingPoleDetail && <p role="status">Đang tải chi tiết cột…</p>}
              {poleDetailError && <p role="alert">{poleDetailError}</p>}
              {/* 1. Actual Pole Photo */}
              {canUploadPolePhoto && (
                <input
                  ref={polePhotoInputRef}
                  type="file"
                  accept="image/jpeg"
                  className="hidden"
                  data-testid="pole-photo-input"
                  onChange={handlePolePhotoSelected}
                />
              )}
              {polePhotoUrl ? (
                <div
                  onClick={() => {
                    setLightboxImage({
                      url: polePhotoUrl,
                      originalUrl: repairThumb.url ? latestRepairPhoto?.original_url : assetPhoto?.original_url,
                      title: `Ảnh cột đèn: ${selectedPole.properties.pole_id}`,
                    })
                  }}
                  className={`relative ${isPortraitPhoto ? 'h-72' : 'h-44'} rounded-xl overflow-hidden cursor-pointer group border border-slate-200 dark:border-slate-800 bg-slate-900 shadow-2xs`}
                >
                  <img
                    src={polePhotoUrl}
                    alt={selectedPole.properties.pole_id}
                    onLoad={(e) =>
                      setIsPortraitPhoto(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth)
                    }
                    className={`w-full h-full ${isPortraitPhoto ? 'object-contain' : 'object-cover group-hover:scale-105'} transition-transform duration-200`}
                  />
                  {canUploadPolePhoto && (
                    <button
                      type="button"
                      onClick={openPolePhotoPicker}
                      disabled={isUploadingPolePhoto || isPolePhotoFull}
                      title={isPolePhotoFull ? polePhotoFullHint : undefined}
                      className="absolute top-2 right-2 z-10 flex items-center gap-1 px-2 py-1 rounded-md bg-black/50 hover:bg-blue-600 text-white text-[11px] font-medium transition disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                      {isUploadingPolePhoto ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>Tải ảnh</span>
                    </button>
                  )}
                  <div className="absolute inset-0 bg-linear-to-t from-black/50 via-transparent to-transparent flex items-end justify-between p-2.5 text-white">
                    <div className="p-1 rounded bg-black/40 group-hover:bg-blue-600 text-white transition">
                      <Maximize2 className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>
              ) : repairThumb.isLoading || assetThumb.isLoading ? (
                <div className="h-28 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              ) : (
                <div className="h-28 rounded-xl border border-dashed border-slate-200 dark:border-slate-700/60 bg-slate-50 dark:bg-slate-800/40 flex flex-col items-center justify-center p-3 text-center text-slate-400 dark:text-slate-500 text-xs">
                  <CameraOff className="w-6 h-6 mb-1 text-slate-300 dark:text-slate-600" />
                  <span>Chưa có ảnh cột đèn</span>
                  {canUploadPolePhoto && (
                    <button
                      type="button"
                      onClick={openPolePhotoPicker}
                      disabled={isUploadingPolePhoto || isPolePhotoFull}
                      title={isPolePhotoFull ? polePhotoFullHint : undefined}
                      className="mt-2 flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 text-[11px] font-medium transition disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                      {isUploadingPolePhoto ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>Tải ảnh lên</span>
                    </button>
                  )}
                </div>
              )}
              {(thisPolePhotos.length > 0 || latestRepairPhoto) && (
                <div className="-mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    {latestRepairPhoto ? 'Ảnh tải lên' : 'Ảnh cột'}: {thisPolePhotos.length}/{MAX_POLE_PHOTOS}
                    {latestRepairPhoto ? ' · Có ảnh sau sửa' : ''}
                    {canUploadPolePhoto && isPolePhotoFull && (
                      <span className="ml-1 text-amber-600 dark:text-amber-400">· {polePhotoFullHint}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsPhotoGalleryOpen(true)}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Xem tất cả
                  </button>
                </div>
              )}

                  {/* 2. Technical Specs Card (Core Asset Identity) */}
                  {(() => {
                    const physOwned = poleDetail?.is_owned ?? poleItem?.is_owned
                    const physMaterial = poleDetail?.material ?? poleItem?.material
                    const physMaterialOther =
                      poleDetail?.material_other ?? poleItem?.material_other
                    const physHeight = poleDetail?.height_m ?? poleItem?.height_m
                    const physShape =
                      poleDetail?.cross_section_shape ?? poleItem?.cross_section_shape
                    const physShapeOther =
                      poleDetail?.cross_section_shape_other ?? poleItem?.cross_section_shape_other
                    const physSize =
                      poleDetail?.cross_section_size_mm ?? poleItem?.cross_section_size_mm
                    const physManagingUnit = poleItem?.managing_unit?.trim()

                    return (
                      <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/60 pb-1.5">
                          <span className="font-bold text-slate-800 dark:text-slate-200 text-xs flex items-center gap-1.5">
                            <Info className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            <span>Thông số kỹ thuật</span>
                          </span>
                          {physOwned && (
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold border bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800">
                              {formatPoleOwnership(true)}
                            </span>
                          )}
                        </div>

                        {/* Nhóm 1: Định danh & định vị */}
                        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11.5px] text-slate-600 dark:text-slate-400">
                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Mã khảo sát
                            </span>
                            <span className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-slate-900 dark:text-white">
                              {poleItem?.external_ref || '-'}
                              {poleItem?.external_ref && (
                                <button
                                  type="button"
                                  aria-label="Sao chép mã khảo sát"
                                  onClick={() =>
                                    navigator.clipboard
                                      ?.writeText(poleItem.external_ref || '')
                                      .then(
                                        () => toast.success('Đã sao chép mã khảo sát'),
                                        () => toast.error('Không thể sao chép mã khảo sát')
                                      )
                                  }
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Tuyến
                            </span>
                            <div className="mt-0.5 truncate">
                              {selectedPole.properties.segment_id === activeSegmentDetail.id ? (
                                segmentLink(activeSegmentDetail.fullName || activeSegmentDetail.name)
                              ) : (
                                <strong className="text-slate-900 dark:text-white">Chưa gán</strong>
                              )}
                            </div>
                          </div>

                          <div className="col-span-2 min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Tọa độ GPS
                            </span>
                            <strong className="mt-0.5 block text-slate-900 dark:text-white font-mono font-semibold tabular-nums">
                              {selectedPole.geometry.coordinates[1].toFixed(5)}° N, {selectedPole.geometry.coordinates[0].toFixed(5)}° E
                            </strong>
                          </div>

                          {physManagingUnit && (
                            <div className="col-span-2 min-w-0">
                              <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                                Đơn vị quản lý
                              </span>
                              <strong className="mt-0.5 block font-semibold text-slate-900 dark:text-white break-words">
                                {physManagingUnit}
                              </strong>
                            </div>
                          )}

                          {selectedPole.properties.near_sensitive_poi && (
                            <div className="col-span-2 min-w-0">
                              <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                                Vị trí nhạy cảm
                              </span>
                              <span className="mt-0.5 inline-flex items-center gap-1.5 text-violet-700 dark:text-violet-300 font-semibold">
                                <span className="w-3.5 h-3.5 rounded-full bg-violet-600 text-white flex items-center justify-center text-[8px] font-bold">
                                  !
                                </span>
                                Gần trường học
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Nhóm 2: Bộ đèn & bảo hành */}
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid grid-cols-2 gap-x-4 gap-y-2 text-[11.5px] text-slate-600 dark:text-slate-400">
                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Bộ đèn
                            </span>
                            <strong className="mt-0.5 block font-semibold text-slate-900 dark:text-white leading-snug">
                              {fixtureTypeLabel(poleDetail?.fixture?.fixture_type || selectedPole.properties.fixture_type)}
                              {(poleDetail?.fixture?.lamp_watt || selectedPole.properties.lamp_watt) &&
                                ` (${poleDetail?.fixture?.lamp_watt || selectedPole.properties.lamp_watt}W)`}
                            </strong>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Nguồn cấp
                            </span>
                            <strong className="mt-0.5 block font-semibold text-slate-900 dark:text-white">
                              {selectedPole.properties.power_source === 'grid' ? 'Điện lưới' : '-'}
                            </strong>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Lắp đặt
                            </span>
                            <span className="mt-0.5 block font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                              {formatDate(poleDetail?.fixture?.install_date || selectedPole.properties.install_date) || '—'}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Hạn bảo hành
                            </span>
                            <span className="mt-0.5 block font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                              {formatDate(poleDetail?.fixture?.warranty_expiry || selectedPole.properties.warranty_expiry) || '—'}
                            </span>
                          </div>

                          {showLifetime && lifetimeFixture && (
                            <div className="col-span-2 min-w-0">
                              <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                Tuổi thọ
                              </span>
                              <FixtureLifetime
                                variant="compact"
                                ratedHours={lifetimeFixture.rated_lifetime_hours}
                                onHours={lifetimeFixture.total_on_hours}
                                remainingHours={lifetimeFixture.remaining_lifetime_hours}
                              />
                            </div>
                          )}
                        </div>

                        {/* Nhóm 3: Kết cấu thân trụ */}
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid grid-cols-2 gap-x-4 gap-y-2 text-[11.5px] text-slate-600 dark:text-slate-400">
                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Chất liệu trụ
                            </span>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              <strong className="font-semibold text-slate-900 dark:text-white leading-snug break-words">
                                {formatPoleMaterial(physMaterial, physMaterialOther)}
                              </strong>
                              {physMaterial === 'other' && physMaterialOther?.trim() && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-[9.5px] font-medium text-slate-600 dark:text-slate-300">
                                  Khác
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Chiều cao trụ
                            </span>
                            <strong className="mt-0.5 block font-semibold text-slate-900 dark:text-white tabular-nums">
                              {formatPoleHeight(physHeight)}
                            </strong>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Tiết diện trụ
                            </span>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              <strong className="font-semibold text-slate-900 dark:text-white leading-snug break-words">
                                {formatPoleShape(physShape, physShapeOther)}
                              </strong>
                              {physShape === 'other' && physShapeOther?.trim() && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-[9.5px] font-medium text-slate-600 dark:text-slate-300">
                                  Khác
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                              Kích thước ngang
                            </span>
                            <strong className="mt-0.5 block font-semibold text-slate-900 dark:text-white tabular-nums">
                              {physSize != null ? `${physSize} mm` : '-'}
                            </strong>
                          </div>
                        </div>

                        {/* Nhóm 4: Ghi chú vị trí */}
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 text-[11.5px]">
                          <span className="flex items-center gap-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                            <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                            <span>Ghi chú vị trí</span>
                          </span>
                          <span className="mt-0.5 block font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                            {selectedPole.properties.atlas || selectedPole.properties.atlas_note || '-'}
                          </span>
                        </div>
                      </div>
                    )
                  })()}

                  {/* Thao tác trên cột (Quản lý): sửa cột (cả vị trí GPS, trong form), gắn / tháo từng bộ đèn */}
                  {canEditAssets && (
                    <div className="bg-white dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 shadow-2xs space-y-2">
                      <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Thao tác</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsEditingPole(true)}
                          disabled={!poleItem}
                          title={poleItem ? 'Sửa mã, tuyến, mạch, ghi chú và vị trí GPS của cột' : 'Đang tải danh sách cột…'}
                          className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold text-[11px] hover:bg-blue-100 dark:hover:bg-blue-900/50 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Pencil className="w-3 h-3" />
                          Sửa cột
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {poleFixtures.length > 0 ? (
                          poleFixtures.map((fixture, idx) => (
                            <div
                              key={fixture.fixture_id || idx}
                              className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800 text-[11px]"
                            >
                              <span className="text-slate-700 dark:text-slate-300">
                                <span className="font-mono font-bold text-slate-900 dark:text-white">
                                  {fixture.fixture_id || 'Bộ đèn'}
                                </span>
                                {typeof fixture.lamp_watt === 'number' &&
                                  ` · ${fixture.lamp_watt} W (${fixture.lamp_count || 1} bóng)`}
                                {fixture.install_date && ` · lắp ${formatDate(fixture.install_date)}`}
                                {(fixture.manufacturer || fixture.lamp_model || fixture.lamp_code) && (
                                  <span className="block text-slate-500 dark:text-slate-400">
                                    {[fixture.manufacturer, fixture.lamp_model].filter(Boolean).join(' ')}
                                    {fixture.lamp_code && (
                                      <>
                                        {(fixture.manufacturer || fixture.lamp_model) && ' · '}
                                        Mã <span className="font-mono">{fixture.lamp_code}</span>
                                      </>
                                    )}
                                  </span>
                                )}
                                {fixture.note && (
                                  <span className="block italic text-slate-500 dark:text-slate-400">
                                    Ghi chú: {fixture.note}
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingFixtureId(fixture.fixture_id)}
                                disabled={!fixture.fixture_id || !poleItem}
                                title="Sửa thông tin nhập sai của bộ đèn"
                                className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                <Pencil className="w-3 h-3" />
                                Sửa
                              </button>
                              <details className="relative">
                                <summary aria-label="Thao tác khác với bộ đèn" className="cursor-pointer list-none px-2 py-1 rounded border border-slate-200 dark:border-slate-700">⋯</summary>
                                <div className="absolute right-0 top-full z-10 p-1 bg-white dark:bg-slate-900 rounded-lg shadow-lg whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setRetiringFixture({
                                    fixture_id: fixture.fixture_id,
                                    pole_id: poleId,
                                    pole_external_ref: poleLabel,
                                    install_date: fixture.install_date ?? null,
                                    lamp_watt: fixture.lamp_watt,
                                    lamp_count: fixture.lamp_count,
                                  })
                                }
                                disabled={!fixture.fixture_id}
                                className="flex items-center gap-1 px-2 py-1 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                <Unplug className="w-3 h-3" />
                                Tháo bộ đèn
                              </button>
                                </div>
                              </details>
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="py-1.5 text-center text-slate-400 dark:text-slate-500 text-[11px]">
                            {detailOfThisPole ? 'Cột chưa có bộ đèn đang dùng' : 'Đang tải bộ đèn…'}
                          </div>
                        )}
                        {canAddFixture && (
                          <button
                            type="button"
                            onClick={() => setIsAddingFixture(true)}
                            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <PlugZap className="w-3.5 h-3.5" />
                            Gắn bộ đèn
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {poleId ? (
                    <PoleFaultHistorySection
                      poleId={poleId}
                      canManage={canEditAssets}
                      openFaultCount={openFaultCount}
                      liveFixtureStatus={liveFixtureStatus}
                      repairPhotos={repairPhotos}
                      onOpenRepairPhoto={(photo) => setLightboxImage({
                        originalUrl: photo.original_url,
                        title: `Ảnh sau sửa chữa · ${photo.fault_id}`,
                      })}
                    />
                  ) : null}

            </div>
          ) : selectedCabinet ? (
            <div className="space-y-4 text-xs">
              {/* Cabinet Details Card */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-3">
                <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <img
                      src={cabinetSvg}
                      className="w-4 h-4 shrink-0"
                      alt="Tủ điện"
                    />
                    <span>Thông số Tủ Điện Điều Khiển</span>
                  </span>
                  
                </div>

                <div className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-400">
                  <div className="flex justify-between">
                    <span>Mã hiệu quản lý:</span>
                    <strong className="text-slate-900 dark:text-white font-mono">{selectedCabinet.external_ref || selectedCabinet.cabinet_name || selectedCabinet.cabinet_id}</strong>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0 flex items-center gap-1 font-medium">
                      <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      Ghi chú vị trí:
                    </span>
                    <span className="text-slate-900 dark:text-slate-100 font-semibold text-right max-w-55">
                      {selectedCabinet.atlas || selectedCabinet.landmark_note || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tuyến đường cấp nguồn:</span>
                    <strong className="text-blue-700 dark:text-blue-400 font-bold">{selectedCabinet.segment_name}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Số lượng mạch điện (Feeders):</span>
                    <strong className="text-purple-700 dark:text-purple-400 font-bold font-mono">
                      {cabinetFeeders.length} mạch nguồn
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tổng số đèn quản lý:</span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {cabinetConnectedPoles.length || selectedCabinet.total_poles_managed || 0} cột đèn
                    </strong>
                  </div>
                </div>

                </div>

              {/* Electrical Specs Card */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2">
                <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200 dark:border-slate-700/60 pb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Hệ thống IoT Giám sát từ xa</span>
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded font-semibold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono">
                    {cabinetIotCount > 0 ? `${cabinetIotCount}/${cabinetFeeders.length} mạch có IoT` : 'Chưa gắn thiết bị'}
                  </span>
                </div>

                {cabinetIotLoading && cabinetIotNodes.length === 0 ? (
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 py-0.5">
                    Đang tải trạng thái IoT…
                  </div>
                ) : cabinetIotError && cabinetIotNodes.length === 0 ? (
                  <div className="text-[11.5px] text-rose-600 dark:text-rose-400 py-0.5">
                    {cabinetIotError}
                  </div>
                ) : cabinetIotNodes.length === 0 ? (
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 py-0.5">
                    Chưa có node IoT gắn tủ này.
                  </div>
                ) : (
                  <div className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-400">
                    {/* Dòng Trạm IoT */}
                    <div className="flex items-start gap-2">
                      <span className="text-slate-500 dark:text-slate-400 shrink-0 w-16 font-medium">Trạm IoT</span>
                      <div className="flex-1 space-y-1 min-w-0">
                        {cabinetIotServers.length > 0 ? (
                          cabinetIotServers.map((server) => {
                            const badge = iotStatusBadge(IOT_GATEWAY_STATUS, server.status)
                            return (
                              <div key={server.server_id} className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ background: IOT_TONE_COLOR[badge.tone] }}
                                />
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                  {server.server_id}
                                </span>
                                <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {badge.label}
                                </span>
                              </div>
                            )
                          })
                        ) : (
                          <span className="text-slate-600 dark:text-slate-400">-</span>
                        )}
                      </div>
                    </div>

                    {/* Dòng Node */}
                    <div className="flex items-start gap-2">
                      <span className="text-slate-500 dark:text-slate-400 shrink-0 w-16 font-medium">Node</span>
                      <div className="flex-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                        {cabinetNodeGroups.map((group, idx) => (
                          <React.Fragment key={group.label}>
                            {idx > 0 && <span className="text-slate-400 dark:text-slate-500"> · </span>}
                            <span className={`whitespace-nowrap ${group.tone === 'bad' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}`}>
                              {group.count} {group.label}
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Feeder Circuits Section with Individual On/Off Controls */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5">
                <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                    <span className="truncate">Danh sách Mạch điện của Tủ ({cabinetFeeders.length} mạch)</span>
                  </span>
                </div>

                <div className="space-y-1.5">
                  {cabinetFeeders.length === 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Tủ này chưa có mạch điện.</p>
                  )}
                  {cabinetFeeders.map((feeder: any, idx: number) => {
                    const fId = feeder.feeder_id || feeder.external_ref || `fdr-${idx}`
                    const nodeId = feederNodeId(fId, feeder)
                    // Mất tín hiệu: không biết đèn đang bật hay tắt, chỉ ghi lại lệnh cuối
                    const offline = isNodeOffline(nodeId)
                    const lastMode = modeOf(nodeId)
                    const currentMode = offline ? undefined : lastMode
                    const pending = nodeId ? pendingCommands[nodeId]?.mode : undefined
                    const feederPoles = cabinetConnectedPoles.filter(
                      (p) => p.properties.feeder_id === fId || (idx === 0 && !p.properties.feeder_id)
                    )
                    const poleCount = feederPoles.length || feeder.pole_count || 0
                    const fName = feeder.feeder_name || `Mạch ${idx + 1}`
                    const fCode = feeder.external_ref || fId
                    const isExpanded = expandedFeederId === fId

                    const nodeObj = nodeId ? cabinetIotNodes.find((n) => n.node_id === nodeId) : undefined
                    const nodeBadge = nodeId
                      ? iotStatusBadge(IOT_NODE_STATUS, nodeObj ? nodeObj.status : undefined)
                      : null
                    const nodeStatusShort = nodeId
                      ? (nodeObj?.status ? NODE_STATUS_SHORT[nodeObj.status] : undefined) ?? 'không rõ'
                      : ''
                    const nodeToneClass =
                      nodeBadge?.tone === 'bad'
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : nodeBadge?.tone === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'

                    return (
                      <div
                        key={fId}
                        className={`px-2.5 py-2 rounded-xl border transition-all ${
                          currentMode === 'off'
                            ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-300 dark:border-slate-600'
                            : currentMode === 'on'
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60'
                            : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/60 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 max-md:flex-col max-md:items-stretch">
                          {/* Vùng trái: button bấm để mở/đóng */}
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-controls={`feeder-detail-${fId}`}
                            title={fName}
                            onClick={() => setExpandedFeederId((prev) => (prev === fId ? null : fId))}
                            className="flex-1 min-w-0 text-left cursor-pointer group rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {nodeBadge ? (
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ background: IOT_TONE_COLOR[nodeBadge.tone] }}
                                  />
                                ) : (
                                  <span className="w-2 h-2 rounded-full shrink-0 border border-slate-400 dark:border-slate-500 bg-transparent" />
                                )}
                                <span className="font-bold text-slate-800 dark:text-slate-100 text-xs truncate">
                                  {fName}
                                </span>
                                <span className="sr-only">{fCode}</span>
                              </div>
                              <ChevronDown
                                className={`w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 shrink-0 transition-transform motion-reduce:transition-none ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />
                            </div>
                            <div className="mt-0.5 pl-3.5 flex items-center gap-1 min-w-0 text-[10.5px]">
                              {nodeId ? (
                                <>
                                  <span className="font-mono font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                                    {nodeId}
                                  </span>
                                  <span className="text-slate-400 dark:text-slate-500 shrink-0">·</span>
                                  <span className={`truncate ${nodeToneClass}`} title={nodeBadge?.label}>
                                    {nodeStatusShort}
                                  </span>
                                </>
                              ) : (
                                <span className="text-slate-400 dark:text-slate-500">
                                  Chưa gắn IoT
                                </span>
                              )}
                            </div>
                            {offline && lastMode && (
                              <div className="pl-3.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                                Lệnh cuối: {MODE_LABEL[lastMode]}
                              </div>
                            )}
                          </button>

                          {/* 3-State Segmented Control: ON / OFF / AUTO */}
                          {canControlLighting && (
                            <div
                              title={offline ? OFFLINE_CONTROL_TITLE : undefined}
                              className={`inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0 max-md:[&>button]:flex-1 max-md:[&>button]:justify-center ${offline ? 'opacity-50' : ''}`}
                            >
                              <button
                                type="button"
                                onClick={() => handleControlFeederMode(fId, 'on', { feederName: fName, feederCode: fCode, poleCount })}
                                disabled={offline || Boolean(pending)}
                                aria-pressed={currentMode === 'on'}
                                className={`${relayWaitClass(pending, 'on')} max-md:min-h-11 max-md:px-3! px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer disabled:cursor-not-allowed focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                  currentMode === 'on'
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 enabled:hover:text-emerald-600'
                                }`}
                                title="Bật nguồn cưỡng bức ngay lập tức"
                              >
                                {pending === 'on' && <RelaySpinner />}
                                Bật
                              </button>

                              <button
                                type="button"
                                onClick={() => handleControlFeederMode(fId, 'off', { feederName: fName, feederCode: fCode, poleCount })}
                                disabled={offline || Boolean(pending)}
                                aria-pressed={currentMode === 'off'}
                                className={`${relayWaitClass(pending, 'off')} max-md:min-h-11 max-md:px-3! px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer disabled:cursor-not-allowed focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                  currentMode === 'off'
                                    ? 'bg-rose-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 enabled:hover:text-rose-600'
                                }`}
                                title="Ngắt nguồn cưỡng bức (Tắt)"
                              >
                                {pending === 'off' && <RelaySpinner />}
                                Tắt
                              </button>

                              <button
                                type="button"
                                onClick={() => handleControlFeederMode(fId, 'auto', { feederName: fName, feederCode: fCode, poleCount })}
                                disabled={offline || Boolean(pending)}
                                aria-pressed={currentMode === 'auto'}
                                className={`${relayWaitClass(pending, 'auto')} max-md:min-h-11 max-md:px-3! px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer disabled:cursor-not-allowed focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                  currentMode === 'auto'
                                    ? 'bg-indigo-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 enabled:hover:text-indigo-600'
                                }`}
                                title="Chạy tự động theo lịch hẹn giờ"
                              >
                                {pending === 'auto' && <RelaySpinner />}
                                Auto
                              </button>
                            </div>
                          )}
                        </div>

                        {canControlLighting && <RelayPendingNote nodeId={nodeId} className="mt-1 text-right" />}

                        {/* Vùng chi tiết chỉ render khi mở */}
                        {isExpanded && (
                          <div id={`feeder-detail-${fId}`} className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/60 space-y-2">
                            <div className="flex items-center gap-2">
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-slate-500 dark:text-slate-400 min-w-0">
                                <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                                  {fCode}
                                </span>
                                <FeederStateBadges powerState={feeder.power_state} lampState={feeder.lamp_state} />
                                <span className="whitespace-nowrap">{poleCount} cột đèn</span>
                              </div>
                              {canControlLighting && (
                                <button
                                  type="button"
                                  onClick={() => setFeederHistory({ feederId: fId, feederLabel: fCode, nodeId, tab: 'electrical' })}
                                  title="Xem lịch sử mạch"
                                  aria-label="Xem lịch sử mạch"
                                  className="ml-auto shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <History className="w-3.5 h-3.5" />
                                  Lịch sử
                                </button>
                              )}
                            </div>
                            <FeederElectricalSummary feederId={fId} nodeId={nodeId} offline={offline} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {selectedCabinet.cabinet_id ? (
                <CabinetMaintenanceSection
                  cabinetId={selectedCabinet.cabinet_id}
                  cabinetLabel={
                    selectedCabinet.cabinet_name || selectedCabinet.external_ref || selectedCabinet.cabinet_id
                  }
                  communeId={selectedCabinetAsset?.commune_id ?? selectedCabinet.commune_id ?? null}
                  canManage={canEditAssets}
                  hasAssetMeta={selectedCabinetAsset !== null}
                  intervalMonths={selectedCabinetAsset?.maintenance_interval_months}
                  lastMaintainedAt={selectedCabinetAsset?.last_maintained_at}
                  nextMaintenanceDue={selectedCabinetAsset?.next_maintenance_due}
                  maintenanceStatus={selectedCabinetAsset?.maintenance_status}
                  activeWorkOrderId={selectedCabinetAsset?.active_maintenance_work_order_id}
                />
              ) : null}
              </div>
          ) : selectedFeeder ? (
            <div className="space-y-4 text-xs">
              {/* Số đo điện của mạch (từ node IoT gán cho mạch) */}
              {(() => {
                const selId = selectedFeeder.feeder_id || selectedFeeder.external_ref
                const nodeId = feederNodeId(selId, selectedFeeder)
                return (
                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">Số đo điện của mạch</span>
                      {canControlLighting && (
                        <button
                          type="button"
                          onClick={() =>
                            setFeederHistory({
                              feederId: selId,
                              feederLabel: selectedFeeder.external_ref || selId,
                              nodeId,
                              tab: 'electrical',
                            })
                          }
                          title="Xem lịch sử mạch"
                          aria-label="Xem lịch sử mạch"
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          Lịch sử
                        </button>
                      )}
                    </div>
                    <FeederElectricalSummary feederId={selId} nodeId={nodeId} offline={isNodeOffline(nodeId)} />
                  </div>
                )
              })()}
              {/* 1. Feeder Control Card with 3-Mode Tri-State Buttons */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-3">
                <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                    <span>{canControlLighting ? 'Điều khiển nguồn Mạch điện (IoT)' : 'Nguồn Mạch điện'}</span>
                  </span>
                  {(() => {
                    const mode: FeederControlMode | undefined = selectedFeeder.control_mode
                    if (!mode || isNodeOffline(selectedFeederNodeId)) return null
                    return (
                      <span
                        className={`text-[9.5px] font-bold px-2 py-0.5 rounded ${
                          mode === 'on'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                            : mode === 'off'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300'
                            : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300'
                        }`}
                      >
                        {mode === 'on' ? 'Chế độ: Bật' : mode === 'off' ? 'Chế độ: Tắt' : 'Chế độ: Tự động'}
                      </span>
                    )
                  })()}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-700/60 gap-3">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="font-bold text-slate-900 dark:text-white text-xs truncate">
                      {selectedFeeder.feeder_name || selectedFeeder.external_ref || selectedFeeder.feeder_id}
                    </div>
                    {canControlLighting && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isNodeOffline(selectedFeederNodeId) ? OFFLINE_CONTROL_TITLE : 'Chuyển đổi trạng thái nguồn rơ-le điều khiển mạch'}
                      </div>
                    )}
                    {isNodeOffline(selectedFeederNodeId) && modeOf(selectedFeederNodeId) && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Lệnh cuối: {MODE_LABEL[modeOf(selectedFeederNodeId)!]}
                      </div>
                    )}
                  </div>

                  {/* 3-Mode Tri-State Control Buttons */}
                  {(() => {
                    const selId = selectedFeeder.feeder_id || selectedFeeder.external_ref
                    const offline = isNodeOffline(selectedFeederNodeId)
                    const currentMode = offline ? undefined : modeOf(selectedFeederNodeId)
                    const pending = selectedFeederNodeId ? pendingCommands[selectedFeederNodeId]?.mode : undefined
                    if (!canControlLighting) return null
                    return (
                      <div
                        title={offline ? OFFLINE_CONTROL_TITLE : undefined}
                        className={`inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0 max-md:[&>button]:flex-1 max-md:[&>button]:justify-center ${offline ? 'opacity-50' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => handleControlFeederMode(selId, 'on', selectedFeederInfo)}
                          disabled={offline || Boolean(pending)}
                          aria-pressed={currentMode === 'on'}
                          className={`${relayWaitClass(pending, 'on')} max-md:min-h-11 max-md:px-3! px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer disabled:cursor-not-allowed ${
                            currentMode === 'on'
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 enabled:hover:text-emerald-600'
                          }`}
                          title="Bật nguồn cưỡng bức ngay lập tức"
                        >
                          {pending === 'on' ? <RelaySpinner /> : <Sun className="w-3.5 h-3.5" />}
                          <span>Bật</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleControlFeederMode(selId, 'off', selectedFeederInfo)}
                          disabled={offline || Boolean(pending)}
                          aria-pressed={currentMode === 'off'}
                          className={`${relayWaitClass(pending, 'off')} max-md:min-h-11 max-md:px-3! px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer disabled:cursor-not-allowed ${
                            currentMode === 'off'
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 enabled:hover:text-rose-600'
                          }`}
                          title="Ngắt nguồn cưỡng bức (Tắt)"
                        >
                          {pending === 'off' ? <RelaySpinner /> : <Moon className="w-3.5 h-3.5" />}
                          <span>Tắt</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleControlFeederMode(selId, 'auto', selectedFeederInfo)}
                          disabled={offline || Boolean(pending)}
                          aria-pressed={currentMode === 'auto'}
                          className={`${relayWaitClass(pending, 'auto')} max-md:min-h-11 max-md:px-3! px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer disabled:cursor-not-allowed ${
                            currentMode === 'auto'
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 enabled:hover:text-indigo-600'
                          }`}
                          title="Chạy tự động theo lịch hẹn giờ"
                        >
                          {pending === 'auto' ? <RelaySpinner /> : <Clock className="w-3.5 h-3.5" />}
                          <span>Auto</span>
                        </button>
                      </div>
                    )
                  })()}
                </div>
                {canControlLighting && <RelayPendingNote nodeId={selectedFeederNodeId} className="text-right" />}
              </div>

              {/* 2. Feeder Specifications Card */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5">
                <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Thông số Kỹ thuật Mạch điện</span>
                  </span>
                </div>

                <div className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-400">
                      <div className="flex justify-between">
                    <span>Mã hiệu mạch:</span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {selectedFeeder.external_ref || selectedFeeder.feeder_id}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tủ cấp nguồn:</span>
                    <strong className="text-indigo-700 dark:text-indigo-400 font-bold">
                      {selectedFeeder.cabinet_name || selectedFeeder.cabinet_id || selectedFeeder.from_id || 'Chưa gán'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tuyến đường:</span>
                    {activeSegmentDetail.id === selectedFeeder.segment_id ? (
                      segmentLink(selectedFeeder.segment_name || activeSegmentDetail.name)
                    ) : (
                      <strong className="text-blue-700 dark:text-blue-400 font-semibold">
                        {selectedFeeder.segment_name || selectedFeeder.segment_id || 'Chưa gán'}
                      </strong>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span>Số cột đèn quản lý:</span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {propsEffectivePoles.filter(
                        (p) =>
                          p.properties.feeder_id === selectedFeeder.feeder_id ||
                          p.properties.feeder_id === selectedFeeder.external_ref
                      ).length || selectedFeeder.pole_count || 0} cột đèn
                    </strong>
                  </div>
                  {(() => {
                    // Luôn đọc từ GET /assets/feeders theo id (selectedFeeder có thể là thuộc tính cạnh topology)
                    const af = (assetFeeders || []).find(
                      (x: any) => x.feeder_id === (selectedFeeder.feeder_id || selectedFeeder.external_ref)
                    )
                    return (
                      <>
                        <div className="flex justify-between">
                          <span>Sức khỏe mạch:</span>
                          <strong className="text-slate-900 dark:text-white">{feederHealthUi(af?.power_state)?.label ?? '-'}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Mạch:</span>
                          <strong className="text-slate-900 dark:text-white">{feederLampLabel(af?.lamp_state)}</strong>
                        </div>
                      </>
                    )
                  })()}
                </div>
              </div>

              {/* 3. Poles on this Feeder Card */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                    Danh sách Cột đèn thuộc Mạch ({selectedFeeder.external_ref || selectedFeeder.feeder_id})
                  </p>
                </div>

                <div className="space-y-1 max-h-60 overflow-y-auto custom-scrollbar pr-0.5">
                  {propsEffectivePoles
                    .filter(
                      (p) =>
                        p.properties.feeder_id === selectedFeeder.feeder_id ||
                        p.properties.feeder_id === selectedFeeder.external_ref
                    )
                    .map((f: PoleFeature, index: number) => {
                      const statusBadge = poleStatusBadge(f.properties)
                      const lampLabel = f.properties.lamp_code || `Đèn số ${index + 1}`

                      return (
                        <div
                          key={f.properties.pole_id}
                          title={assetPoles.find((p) => p.pole_id === f.properties.pole_id)?.external_ref || undefined}
                          onClick={() => handleSelectPole(f)}
                          className="p-2 bg-slate-50 dark:bg-slate-800/60 hover:bg-blue-50/80 dark:hover:bg-slate-700/60 rounded-lg cursor-pointer flex items-center justify-between border border-slate-100 dark:border-slate-700/60 hover:border-blue-200 dark:hover:border-blue-700/50 transition group"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold font-mono text-slate-800 dark:text-slate-200 text-xs group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                              {f.properties.pole_id}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              {lampLabel}
                            </span>
                          </div>
                          <span className={`text-[9.5px] px-2 py-0.5 rounded font-bold ${statusBadge.className}`}>
                            {statusBadge.label}
                          </span>
                        </div>
                      )
                    })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* 1. Segment Overview Card */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2">
                <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Thông tin tuyến</span>
                  </span>
                  {activeSegmentDetail.hasActiveSegmentFault && (
                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded border bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800">
                      Sự cố mất điện lộ nguồn
                    </span>
                  )}
                </div>
                <div className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-400">
                  <div className="flex justify-between">
                    <span>Mã tuyến:</span>
                    <strong className="text-slate-900 dark:text-white font-mono">{segmentDisplayCode(activeSegmentDetail)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tên tuyến:</span>
                    <strong className="text-slate-900 dark:text-white">{activeSegmentDetail.name}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Cấp đường:</span>
                    <strong className="text-slate-900 dark:text-white">
                      {activeSegmentDetail.road_class === 'urban'
                        ? 'Đường đô thị'
                        : activeSegmentDetail.road_class === 'rural'
                        ? 'Đường nông thôn'
                        : activeSegmentDetail.road_class === 'inter_commune'
                        ? 'Đường liên xã'
                        : activeSegmentDetail.road_class || 'Đường giao thông'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Chiều dài tuyến:</span>
                    <strong className="text-slate-900 dark:text-white">{activeSegmentDetail.lengthM} m</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tổng số cột:</span>
                    <strong className="text-slate-900 dark:text-white">{activeSegmentDetail.poleCount} cột</strong>
                  </div>
                </div>
              </div>

              {/* 2. Pole List on this Segment */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                    Danh sách cột ({activeSegmentDetail.name})
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    {activeSegmentDetail.poleCount} cột
                  </span>
                </div>
                <div className="flex gap-2">
                  <button type="button" aria-pressed={!onlyFaults} onClick={() => setOnlyFaults(false)} className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 aria-pressed:bg-blue-100 dark:aria-pressed:bg-blue-950">Tất cả</button>
                  <button type="button" aria-pressed={onlyFaults} onClick={() => setOnlyFaults(true)} className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 aria-pressed:bg-blue-100 dark:aria-pressed:bg-blue-950">Có sự cố</button>
                </div>
                {!segmentPanel || segmentPanel.loading ? <p role="status">Đang tải danh sách cột…</p> : segmentPanel.error ? <p role="alert">{segmentPanel.error} <button type="button" onClick={() => dispatch(fetchSegmentPanelRequest(activeSegmentDetail.id))}>Thử lại</button></p> : !segmentPoles.some((f) => !onlyFaults || (f.properties.open_fault_count || 0) > 0) && <p>Không có cột phù hợp.</p>}
                <div className="space-y-1.5 max-h-80 overflow-y-auto custom-scrollbar pr-0.5">
                  {segmentPoles
                    .filter((f) => !onlyFaults || (f.properties.open_fault_count || 0) > 0)
                    .map((f: PoleFeature) => (
                      <button
                        type="button"
                        onMouseEnter={() => onHoverPole?.(f.properties.pole_id)}
                        onMouseLeave={() => onHoverPole?.(null)}
                        onFocus={() => onHoverPole?.(f.properties.pole_id)}
                        onBlur={() => onHoverPole?.(null)}
                        key={f.properties.pole_id}
                        title={assetPoles.find((p) => p.pole_id === f.properties.pole_id)?.external_ref || undefined}
                        onClick={() => handleSelectPole(f)}
                        className="w-full text-left p-2.5 bg-slate-50 dark:bg-slate-800/60 hover:bg-blue-50/80 dark:hover:bg-slate-700/60 rounded-lg cursor-pointer flex items-center justify-between border border-slate-100 dark:border-slate-700/60 hover:border-blue-200 dark:hover:border-blue-700/50 transition group"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-bold font-mono text-slate-800 dark:text-slate-200 text-xs group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                            {poleNumbers.has(f.properties.pole_id) && `Cột ${poleNumbers.get(f.properties.pole_id)} · `}{f.properties.pole_id}
                          </span>
                          {f.properties.near_sensitive_poi && (
                            <span
                              className="w-3.5 h-3.5 rounded-full bg-violet-600 text-white flex items-center justify-center text-[8px] font-bold shrink-0 shadow-xs"
                              title="Gần trường học"
                            >
                              !
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-rose-600 dark:text-rose-400">{f.properties.open_fault_count ?? '-'} sự cố mở</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded font-medium ${poleStatusBadge(f.properties).className}`}>
                          {poleFeatureLampState(f.properties) === 'unknown' ? 'Chưa rõ' : f.properties.fixture_status === 'out' ? 'Tắt' : poleStatusBadge(f.properties).short}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>

      </aside>

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lightboxImage.title}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                setLightboxImage(null)
              }
            }}
            className="relative max-w-4xl w-full bg-slate-950 rounded-xl overflow-hidden border border-slate-800 shadow-2xl flex flex-col"
          >
            <div className="p-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-white">
              <h3 className="font-semibold text-xs text-slate-200">{lightboxImage.title}</h3>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Đóng ảnh"
                autoFocus
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2 flex items-center justify-center bg-black min-h-72 max-h-[70dvh] md:max-h-[70vh]">
              {lightboxUrl ? (
                <img
                  src={lightboxUrl}
                  alt={lightboxImage.title}
                  className="max-h-[65dvh] md:max-h-[65vh] w-auto object-contain rounded"
                />
              ) : (
                <p role="status" className="text-sm text-slate-300">
                  {lightboxOriginal.hasError ? 'Không tải được ảnh gốc' : 'Đang tải ảnh gốc…'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedPole && (
        <PolePhotoGalleryModal
          isOpen={isPhotoGalleryOpen}
          poleLabel={selectedPole.properties.pole_id || '-'}
          photos={thisPolePhotos}
          repairPhoto={latestRepairPhoto}
          canHide={canEditAssets}
          hidingPhotoId={hidingPolePhotoId}
          onHide={(photoId) => poleId && dispatch(hidePolePhotoRequest({ poleId, photoId }))}
          onClose={() => setIsPhotoGalleryOpen(false)}
        />
      )}

      {/* Tháo bộ đèn: cùng form với tab Quản lý tài sản; xong thì tải lại chi tiết cột và lớp bản đồ */}
      <RetireFixtureModal
        isOpen={retiringFixture !== null}
        onClose={() => setRetiringFixture(null)}
        fixture={retiringFixture}
        onConfirm={(fixtureId, req) => dispatch(retireFixtureRequest({ fixtureId, data: req, poleId }))}
      />

      {/* Gắn bộ đèn / sửa thông tin cột: xong thì tải lại chi tiết cột và lớp bản đồ */}
      {poleItem && (
        <AddFixtureModal
          isOpen={isAddingFixture}
          onClose={() => setIsAddingFixture(false)}
          poles={[poleItem]}
          fixedPole={poleItem}
          onAddFixture={(data) => dispatch(createFixtureRequest({ data, poleId }))}
        />
      )}
      {editFixtureTarget && (
        <AddFixtureModal
          isOpen
          onClose={() => setEditingFixtureId(null)}
          poles={poleItem ? [poleItem] : []}
          editFixture={editFixtureTarget}
          onUpdateFixture={(fixtureId, data) => dispatch(updateFixtureRequest({ fixtureId, data, poleId }))}
        />
      )}
      <EditPoleModal
        isOpen={isEditingPole}
        pole={poleItem}
        segments={assetSegments}
        cabinets={assetCabinets}
        allPoles={assetPoles}
        onClose={() => setIsEditingPole(false)}
        onSave={(updated, routeLine) => {
          if (!updated.pole_id) return
          dispatch(
            updatePoleRequest({
              poleId: updated.pole_id,
              data: poleUpdateRequest(updated),
              refreshMap: true,
              routeLine,
            })
          )
        }}
      />
    </>
  )
}


