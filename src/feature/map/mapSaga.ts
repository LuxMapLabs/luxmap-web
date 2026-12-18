import assetAPI from '../assets/assetAPI'
import type { SegmentDetail } from '../../types/assets/segments'
import { all, call, put, select, takeLatest } from 'redux-saga/effects'
import type { RootState } from '../../redux/store'
import type { MapBounds } from '../../types/auth/me'
import { toBboxParam } from '../../utils/gis-map/mapUtils'
import type { PayloadAction } from '@reduxjs/toolkit'
import mapAPI from './mapAPI'
import type {
  CabinetPropertiesFeatureCollection,
  CabinetTopology,
  CabinetTopologyEdgePropertiesFeature,
} from '../../types/map/cabinets'
import type { PolePropertiesFeatureCollection, PoleMapDetail } from '../../types/map/poles'
import type { SegmentPropertiesFeatureCollection } from '../../types/map/segments'
import type { CommunePropertiesFeatureCollection } from '../../types/map/communes'
import type { PoleAssetPhotoItem } from '../../types/assets/poles'
import { toast } from 'sonner'
import { newClientOpId } from '../../utils/clientOpId'
import {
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
  fetchPoleDetailRequest,
  fetchPoleDetailSuccess,
  fetchPoleDetailFailure,
  uploadPolePhotoRequest,
  uploadPolePhotoSuccess,
  uploadPolePhotoDone,
  hidePolePhotoRequest,
  hidePolePhotoSuccess,
  hidePolePhotoDone,
  setPoleCoverRequest,
  setPoleCoverSuccess,
  setPoleCoverDone,
} from './mapSlice'

/** Dữ liệu toàn tuyến, độc lập với bbox / bộ lọc đang xem trên bản đồ. */
export function* handleFetchSegmentPanel(action: PayloadAction<string>) {
  const segmentId = action.payload
  try {
    const bounds: MapBounds | null | undefined = yield select((state: RootState) => state.auth.user?.map_bounds)
    const bbox = toBboxParam(bounds?.bbox)
    if (!bbox) throw new Error('Chưa có phạm vi bản đồ của tài khoản để tải trạng thái cột.')
    const [detail, poles]: [SegmentDetail | null, PolePropertiesFeatureCollection] = yield all([
      call(function* () {
        try {
          const detail: SegmentDetail = yield call(assetAPI.getSegmentDetail, segmentId)
          return detail
        }
        catch { return null }
      }),
      call(mapAPI.getPoles, { bbox, segment_id: segmentId }),
    ])
    yield put(fetchSegmentPanelSuccess({ segmentId, geomWkt: detail?.geom_wkt || null, poles: poles.features || [], loading: false, error: null }))
  } catch (error) {
    yield put(fetchSegmentPanelFailure({ segmentId, error: error instanceof Error ? error.message : 'Không thể tải danh sách cột.' }))
  }
}

/**
 * Worker saga tải toàn bộ các lớp dữ liệu bản đồ không gian từ Backend
 */
function* handleFetchMapLayers(
  action: PayloadAction<{ bbox?: string; status?: string; segment_id?: string } | undefined>
) {
  try {
    // No explicit bbox: the account's communes (GET /auth/me map_bounds), not a hard-coded area.
    const mapBounds: MapBounds | null | undefined = yield select((state: RootState) => state.auth.user?.map_bounds)
    const bbox = action.payload?.bbox || toBboxParam(mapBounds?.bbox)
    if (!bbox) return

    const commonParams = { bbox }
    const polesParams: { bbox: string; status?: string; segment_id?: string } = { bbox }

    // Backend chỉ chấp nhận các giá trị FixtureStatus cụ thể (normal, dim, out, unknown) qua CSV
    if (action.payload?.status && action.payload.status !== 'all') {
      polesParams.status = action.payload.status
    }
    if (action.payload?.segment_id && action.payload.segment_id !== 'all') {
      polesParams.segment_id = action.payload.segment_id
    }

    const [cabsRes, segsRes, polesRes]: [
      CabinetPropertiesFeatureCollection,
      SegmentPropertiesFeatureCollection,
      PolePropertiesFeatureCollection
    ] = yield all([
      call(mapAPI.getCabinets, commonParams),
      call(mapAPI.getSegments, commonParams),
      call(mapAPI.getPoles, polesParams),
    ])

    // Lấy sơ đồ topology các cạnh mạch điện từ Backend cho toàn bộ tủ điện trong khu vực
    const cabList = cabsRes.features || []
    const cabinetIds: string[] = cabList
      .map((c) => c.properties?.cabinet_id)
      .filter((id): id is string => Boolean(id))

    let allTopologyEdges: CabinetTopologyEdgePropertiesFeature[] = []
    if (cabinetIds.length > 0) {
      try {
        const topologyResults: (CabinetTopology | null)[] = yield all(
          cabinetIds.map((cabId) =>
            call(function* () {
              try {
                const res: CabinetTopology = yield call(
                  mapAPI.getCabinetTopology,
                  cabId
                )
                return res
              } catch {
                return null
              }
            })
          )
        )
        allTopologyEdges = topologyResults.flatMap((res) => res?.features || [])
      } catch {
        // Không để lỗi topology ảnh hưởng đến việc load lớp tủ, tuyến, cột
      }
    }

    yield put(
      fetchMapLayersSuccess({
        cabinets: cabList,
        segments: segsRes.features || [],
        poles: polesRes.features || [],
        allTopologyEdges,
      })
    )
  } catch (error: any) {
    const errorMsg =
      error?.response?.data?.message ||
      error?.message ||
      'Không thể tải dữ liệu bản đồ từ máy chủ Backend.'
    yield put(fetchMapLayersFailure(errorMsg))
  }
}

/**
 * Worker saga lấy sơ đồ cạnh topology Trụ → Cột của một Tủ điện
 */
function* handleFetchCabinetTopology(action: PayloadAction<string>) {
  const cabinetId = action.payload
  try {
    const topologyRes: CabinetTopology = yield call(
      mapAPI.getCabinetTopology,
      cabinetId
    )
    yield put(
      fetchCabinetTopologySuccess({
        cabinetId,
        edges: topologyRes.features || [],
      })
    )
  } catch (error: any) {
    const errorMsg =
      error?.response?.data?.message ||
      error?.message ||
      `Không thể tải sơ đồ topology cho tủ ${cabinetId}.`
    yield put(fetchCabinetTopologyFailure(errorMsg))
  }
}

/**
 * Worker saga lấy thông tin chi tiết một cột điện trên bản đồ
 */
function* handleFetchPoleDetail(action: PayloadAction<string>) {
  const poleId = action.payload
  try {
    const poleDetail: PoleMapDetail = yield call(mapAPI.getPoleDetail, poleId)
    yield put(fetchPoleDetailSuccess(poleDetail))
  } catch (error: any) {
    const errorMsg =
      error?.response?.data?.message ||
      error?.message ||
      `Không thể tải chi tiết cột ${poleId}.`
    yield put(fetchPoleDetailFailure(errorMsg))
  }
}

const uploadPolePhotoErrorMessage = (status?: number, code?: string): string => {
  if (code === 'ASSET_PHOTO_LIMIT_REACHED') return 'Cột đã đủ 10 ảnh, không thể tải thêm.'
  if (status === 413) return 'Ảnh vượt quá dung lượng cho phép (tối đa 16 MB).'
  if (code === 'UNSUPPORTED_IMAGE_FORMAT' || status === 415) return 'Chỉ chấp nhận ảnh định dạng JPEG.'
  if (status === 400) return 'Ảnh không hợp lệ hoặc quá lớn (tối đa 40 triệu điểm ảnh).'
  if (status === 403) return 'Bạn không có quyền tải ảnh cho cột này.'
  if (status === 404) return 'Không tìm thấy cột đèn.'
  if (status === 503) return 'Kho lưu trữ ảnh đang tạm thời không khả dụng. Vui lòng thử lại sau.'
  return 'Không thể tải ảnh cột lên. Vui lòng thử lại.'
}

/**
 * Worker saga tải một ảnh tài sản lên gallery của cột, xong thì thêm ngay vào chi tiết cột đang mở
 */
function* handleUploadPolePhoto(action: PayloadAction<{ poleId: string; file: File }>) {
  const { poleId, file } = action.payload
  try {
    const photo: PoleAssetPhotoItem = yield call(mapAPI.uploadPolePhoto, poleId, file, newClientOpId())
    yield put(uploadPolePhotoSuccess({ poleId, photo }))
    // Panel ưu tiên ảnh khung khảo sát: có khung thì ảnh vừa tải không thay ảnh đang hiện, báo rõ để khỏi tưởng lỗi
    const detail: PoleMapDetail | null = yield select((state: RootState) => state.map.poleDetail)
    const hasSurveyFrame = detail?.pole_id === poleId && (detail.recent_frames?.length ?? 0) > 0
    const hasChosenCover = detail?.pole_id === poleId && (detail.asset_photos || []).some((p) => p.is_cover)
    toast.success(
      hasSurveyFrame && !hasChosenCover
        ? 'Đã thêm ảnh vào hồ sơ cột. Panel vẫn hiện ảnh khảo sát vì được ưu tiên.'
        : 'Đã tải ảnh cột lên'
    )
  } catch (error: unknown) {
    const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } })?.response
    toast.error(uploadPolePhotoErrorMessage(response?.status, response?.data?.error?.code))
  } finally {
    yield put(uploadPolePhotoDone())
  }
}

/**
 * Worker saga gỡ (ẩn mềm) một ảnh tài sản của cột rồi bỏ nó khỏi chi tiết cột đang mở
 */
function* handleHidePolePhoto(action: PayloadAction<{ poleId: string; photoId: string }>) {
  const { poleId, photoId } = action.payload
  try {
    yield call(mapAPI.hidePolePhoto, poleId, photoId)
    yield put(hidePolePhotoSuccess({ poleId, photoId }))
    toast.success('Đã gỡ ảnh khỏi hồ sơ cột')
  } catch (error: unknown) {
    const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } })?.response
    if (response?.status === 404 && response.data?.error?.code === 'ASSET_PHOTO_NOT_FOUND') {
      // Ảnh đã không còn trên máy chủ (người khác gỡ trước): bỏ khỏi danh sách cho khớp
      yield put(hidePolePhotoSuccess({ poleId, photoId }))
      toast.info('Ảnh này đã được gỡ trước đó')
    } else if (response?.status === 403) {
      toast.error('Bạn không có quyền gỡ ảnh của cột này.')
    } else if (response?.status === 404) {
      toast.error('Không tìm thấy cột đèn.')
    } else {
      toast.error('Không thể gỡ ảnh. Vui lòng thử lại.')
    }
  } finally {
    yield put(hidePolePhotoDone())
  }
}

/**
 * Worker saga chọn / bỏ chọn ảnh chính của cột; backend trả 204 nên tự đổi cờ is_cover trong store
 */
function* handleSetPoleCover(action: PayloadAction<{ poleId: string; photoId: string; cover: boolean }>) {
  const { poleId, photoId, cover } = action.payload
  try {
    if (cover) yield call(mapAPI.setPolePhotoCover, poleId, photoId)
    else yield call(mapAPI.clearPolePhotoCover, poleId)
    yield put(setPoleCoverSuccess({ poleId, photoId, cover }))
    toast.success(cover ? 'Đã đặt làm ảnh chính' : 'Đã bỏ chọn ảnh chính')
  } catch (error: unknown) {
    const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } })?.response
    if (response?.status === 404 && response.data?.error?.code === 'ASSET_PHOTO_NOT_FOUND') {
      yield put(hidePolePhotoSuccess({ poleId, photoId }))
      toast.info('Ảnh này đã được gỡ trước đó')
    } else if (response?.status === 403) {
      toast.error('Bạn không có quyền chọn ảnh chính cho cột này.')
    } else {
      toast.error('Không thể đổi ảnh chính. Vui lòng thử lại.')
    }
  } finally {
    yield put(setPoleCoverDone())
  }
}

/**
 * Worker saga tải ranh giới các địa bàn của tài khoản; lỗi thì coi như chưa có ranh giới (dùng khung bbox)
 */
function* handleFetchCommuneBoundaries() {
  try {
    const res: CommunePropertiesFeatureCollection = yield call(mapAPI.getCommuneBoundaries)
    yield put(fetchCommuneBoundariesSuccess(res.features || []))
  } catch {
    yield put(fetchCommuneBoundariesFailure())
  }
}

export default function* mapSaga() {
  yield takeLatest(fetchSegmentPanelRequest.type, handleFetchSegmentPanel)
  yield takeLatest(fetchCommuneBoundariesRequest.type, handleFetchCommuneBoundaries)
  yield takeLatest(fetchMapLayersRequest.type, handleFetchMapLayers)
  yield takeLatest(fetchCabinetTopologyRequest.type, handleFetchCabinetTopology)
  yield takeLatest(fetchPoleDetailRequest.type, handleFetchPoleDetail)
  yield takeLatest(uploadPolePhotoRequest.type, handleUploadPolePhoto)
  yield takeLatest(hidePolePhotoRequest.type, handleHidePolePhoto)
  yield takeLatest(setPoleCoverRequest.type, handleSetPoleCover)
}
