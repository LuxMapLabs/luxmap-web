import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { CabinetPropertiesFeature, CabinetTopologyEdgePropertiesFeature } from '../../types/map/cabinets'
import type { PolePropertiesFeature, PoleMapDetail } from '../../types/map/poles'
import type { SegmentPropertiesFeature } from '../../types/map/segments'
import type { CommunePropertiesFeature } from '../../types/map/communes'
import type { PoleAssetPhotoItem } from '../../types/assets/poles'

export interface SegmentPanelState {
  segmentId: string
  poles: PolePropertiesFeature[]
  geomWkt: string | null
  loading: boolean
  error: string | null
}

export interface MapState {
  segmentPanel: SegmentPanelState | null
  poles: PolePropertiesFeature[]
  cabinets: CabinetPropertiesFeature[]
  segments: SegmentPropertiesFeature[]
  isLoadingMap: boolean
  mapError: string | null

  // Ranh giới các địa bàn của tài khoản (GET /map/communes)
  communeBoundaries: CommunePropertiesFeature[]
  isLoadingBoundaries: boolean
  boundariesLoaded: boolean

  // All Topology Edges (Toàn bộ các đường dây mạch điện PostGIS từ Backend khi load map)
  allTopologyEdges: CabinetTopologyEdgePropertiesFeature[]

  // Cabinet Topology
  selectedCabinetId: string | null
  cabinetTopologyEdges: CabinetTopologyEdgePropertiesFeature[]
  isLoadingTopology: boolean
  topologyError: string | null

  // Pole Detail
  selectedPoleId: string | null
  poleDetail: PoleMapDetail | null
  isLoadingPoleDetail: boolean
  poleDetailError: string | null
  isUploadingPolePhoto: boolean
  hidingPolePhotoId: string | null
  coveringPolePhotoId: string | null
}

const initialState: MapState = {
  segmentPanel: null,
  poles: [],
  cabinets: [],
  segments: [],
  isLoadingMap: false,
  mapError: null,

  communeBoundaries: [],
  isLoadingBoundaries: false,
  boundariesLoaded: false,

  allTopologyEdges: [],

  selectedCabinetId: null,
  cabinetTopologyEdges: [],
  isLoadingTopology: false,
  topologyError: null,

  selectedPoleId: null,
  poleDetail: null,
  isLoadingPoleDetail: false,
  poleDetailError: null,
  isUploadingPolePhoto: false,
  hidingPolePhotoId: null,
  coveringPolePhotoId: null,
}

export interface FetchMapLayersSuccessPayload {
  poles: PolePropertiesFeature[]
  cabinets: CabinetPropertiesFeature[]
  segments: SegmentPropertiesFeature[]
  allTopologyEdges?: CabinetTopologyEdgePropertiesFeature[]
}

const mapSlice = createSlice({
  name: 'map',
  initialState,
  reducers: {
    fetchSegmentPanelRequest: (state, action: PayloadAction<string>) => {
      state.segmentPanel = { segmentId: action.payload, poles: [], geomWkt: null, loading: true, error: null }
    },
    fetchSegmentPanelSuccess: (state, action: PayloadAction<SegmentPanelState>) => {
      if (state.segmentPanel?.segmentId === action.payload.segmentId) state.segmentPanel = action.payload
    },
    fetchSegmentPanelFailure: (state, action: PayloadAction<{ segmentId: string; error: string }>) => {
      if (state.segmentPanel?.segmentId !== action.payload.segmentId) return
      state.segmentPanel.loading = false
      state.segmentPanel.error = action.payload.error
    },
    // 1. Fetch Map Layers (Poles, Cabinets, Segments)
    fetchMapLayersRequest: (state, _action: PayloadAction<{ bbox?: string } | undefined>) => {
      state.isLoadingMap = true
      state.mapError = null
    },
    fetchMapLayersSuccess: (state, action: PayloadAction<FetchMapLayersSuccessPayload>) => {
      state.isLoadingMap = false
      state.poles = action.payload.poles
      state.cabinets = action.payload.cabinets
      state.segments = action.payload.segments
      state.allTopologyEdges = action.payload.allTopologyEdges || []
      state.mapError = null
    },
    fetchMapLayersFailure: (state, action: PayloadAction<string>) => {
      state.isLoadingMap = false
      state.mapError = action.payload
    },

    // Ranh giới địa bàn
    fetchCommuneBoundariesRequest: (state) => {
      state.isLoadingBoundaries = true
    },
    fetchCommuneBoundariesSuccess: (state, action: PayloadAction<CommunePropertiesFeature[]>) => {
      state.isLoadingBoundaries = false
      state.boundariesLoaded = true
      state.communeBoundaries = action.payload
    },
    fetchCommuneBoundariesFailure: (state) => {
      state.isLoadingBoundaries = false
      state.boundariesLoaded = true
      state.communeBoundaries = []
    },

    // 2. Fetch Cabinet Topology
    fetchCabinetTopologyRequest: (state, action: PayloadAction<string>) => {
      state.selectedCabinetId = action.payload
      state.isLoadingTopology = true
      state.topologyError = null
    },
    fetchCabinetTopologySuccess: (
      state,
      action: PayloadAction<{ cabinetId: string; edges: CabinetTopologyEdgePropertiesFeature[] }>
    ) => {
      state.isLoadingTopology = false
      state.selectedCabinetId = action.payload.cabinetId
      state.cabinetTopologyEdges = action.payload.edges
      state.topologyError = null
    },
    fetchCabinetTopologyFailure: (state, action: PayloadAction<string>) => {
      state.isLoadingTopology = false
      state.topologyError = action.payload
      state.cabinetTopologyEdges = []
    },
    clearCabinetTopology: (state) => {
      state.selectedCabinetId = null
      state.cabinetTopologyEdges = []
      state.isLoadingTopology = false
      state.topologyError = null
    },

    // 3. Fetch Pole Detail
    fetchPoleDetailRequest: (state, action: PayloadAction<string>) => {
      state.selectedPoleId = action.payload
      state.isLoadingPoleDetail = true
      state.poleDetailError = null
    },
    fetchPoleDetailSuccess: (state, action: PayloadAction<PoleMapDetail>) => {
      state.isLoadingPoleDetail = false
      state.poleDetail = action.payload
      state.poleDetailError = null
    },
    fetchPoleDetailFailure: (state, action: PayloadAction<string>) => {
      state.isLoadingPoleDetail = false
      state.poleDetailError = action.payload
    },
    clearPoleDetail: (state) => {
      state.selectedPoleId = null
      state.poleDetail = null
      state.isLoadingPoleDetail = false
      state.poleDetailError = null
    },

    // 4. Upload ảnh tài sản của cột
    uploadPolePhotoRequest: (state, _action: PayloadAction<{ poleId: string; file: File }>) => {
      state.isUploadingPolePhoto = true
    },
    uploadPolePhotoSuccess: (state, action: PayloadAction<{ poleId: string; photo: PoleAssetPhotoItem }>) => {
      const detail = state.poleDetail
      if (!detail || detail.pole_id !== action.payload.poleId) return
      const photos = detail.asset_photos || []
      // Backend trả lại ảnh cũ khi gửi trùng client_op_id, không thêm trùng vào danh sách
      if (photos.some((p) => p.photo_id === action.payload.photo.photo_id)) return
      detail.asset_photos = [...photos, action.payload.photo]
    },
    uploadPolePhotoDone: (state) => {
      state.isUploadingPolePhoto = false
    },

    // 5. Gỡ (ẩn mềm) ảnh tài sản của cột
    hidePolePhotoRequest: (state, action: PayloadAction<{ poleId: string; photoId: string }>) => {
      state.hidingPolePhotoId = action.payload.photoId
    },
    hidePolePhotoSuccess: (state, action: PayloadAction<{ poleId: string; photoId: string }>) => {
      const detail = state.poleDetail
      if (!detail || detail.pole_id !== action.payload.poleId) return
      detail.asset_photos = (detail.asset_photos || []).filter((p) => p.photo_id !== action.payload.photoId)
    },
    hidePolePhotoDone: (state) => {
      state.hidingPolePhotoId = null
    },

    // 6. Chọn (cover = true) / bỏ chọn ảnh chính của cột
    setPoleCoverRequest: (state, action: PayloadAction<{ poleId: string; photoId: string; cover: boolean }>) => {
      state.coveringPolePhotoId = action.payload.photoId
    },
    setPoleCoverSuccess: (state, action: PayloadAction<{ poleId: string; photoId: string; cover: boolean }>) => {
      const { poleId, photoId, cover } = action.payload
      const detail = state.poleDetail
      if (!detail || detail.pole_id !== poleId) return
      detail.asset_photos = (detail.asset_photos || []).map((p) => ({ ...p, is_cover: cover && p.photo_id === photoId }))
    },
    setPoleCoverDone: (state) => {
      state.coveringPolePhotoId = null
    },
  },
})

export const {
  fetchSegmentPanelRequest,
  fetchSegmentPanelSuccess,
  fetchSegmentPanelFailure,
  fetchCommuneBoundariesRequest,
  fetchCommuneBoundariesSuccess,
  fetchCommuneBoundariesFailure,
  fetchMapLayersRequest,
  fetchMapLayersSuccess,
  fetchMapLayersFailure,
  fetchCabinetTopologyRequest,
  fetchCabinetTopologySuccess,
  fetchCabinetTopologyFailure,
  clearCabinetTopology,
  fetchPoleDetailRequest,
  fetchPoleDetailSuccess,
  fetchPoleDetailFailure,
  clearPoleDetail,
  uploadPolePhotoRequest,
  uploadPolePhotoSuccess,
  uploadPolePhotoDone,
  hidePolePhotoRequest,
  hidePolePhotoSuccess,
  hidePolePhotoDone,
  setPoleCoverRequest,
  setPoleCoverSuccess,
  setPoleCoverDone,
} = mapSlice.actions

export default mapSlice.reducer
