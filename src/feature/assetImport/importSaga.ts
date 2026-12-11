import { call, put, race, take, takeLatest, takeLeading } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { assetAPI } from '../assets/assetAPI'
import { fetchAssetsRequest } from '../assets/assetSlice'
import type {
  CommitReviewedImport,
  ReviewedImportPreview,
  ReviewedImportResult,
} from '../../types/assets/import'
import type { PoleListItem, PoleListItemPagedResult } from '../../types/assets/poles'
import { readFileData, removeRouteRow, type LngLat } from '../../utils/assets/importPositions'
import { mapAPI } from '../map/mapAPI'
import type { CabinetListItemPagedResult } from '../../types/assets/cabinets'
import type { FeederListItemPagedResult } from '../../types/assets/feeders'
import type { SegmentPropertiesFeatureCollection } from '../../types/map/segments'
import type { SegmentListItem, SegmentListItemPagedResult } from '../../types/assets/segments'
import { importAPI } from './importAPI'
import {
  commitFailure,
  commitRequest,
  commitSuccess,
  previewFailure,
  previewRequest,
  previewSuccess,
  removeRouteRequest,
  resetImport,
  type ImportPreviewData,
} from './importSlice'

/** Tệp đang xem trước; File không đưa vào store. */
let currentFile: File | null = null

interface ApiFailure {
  response?: { data?: { error?: { code?: string; message?: string } } }
}

const apiError = (error: unknown) => (error as ApiFailure).response?.data?.error

function* fetchAllPoles() {
  const poles: PoleListItem[] = []
  for (let page = 1; ; page += 1) {
    const result: PoleListItemPagedResult = yield call(assetAPI.getPoles, { page, page_size: 200 })
    const items = result.items ?? []
    poles.push(...items)
    if (items.length === 0 || poles.length >= (result.total ?? 0)) return poles
  }
}

/** Đường vẽ của các tuyến đang có quanh các cột. */
function* fetchSegmentLines(points: LngLat[], list: SegmentListItem[]) {
  if (points.length === 0) return []
  const lngs = points.map(([lng]) => lng)
  const lats = points.map(([, lat]) => lat)
  const pad = 0.002
  const bbox = [
    Math.min(...lngs) - pad,
    Math.min(...lats) - pad,
    Math.max(...lngs) + pad,
    Math.max(...lats) + pad,
  ].join(',')
  const segments: SegmentPropertiesFeatureCollection = yield call(mapAPI.getSegments, { bbox })
  const codes = new Map(list.map((s) => [s.segment_id, s.external_ref]))
  return segments.features
    .filter((f) => f.geometry.type === 'LineString')
    .map((f) => ({
      code: codes.get(f.properties.segment_id ?? '') ?? f.properties.segment_id ?? '',
      line: f.geometry.coordinates as LngLat[],
    }))
}

function* loadPreview(file: File) {
  try {
    const preview: ReviewedImportPreview = yield call(importAPI.preview, file)
    const data: ImportPreviewData = {
      preview,
      existingPoles: [],
      existingCabinets: [],
      existingFeeders: [],
      existingSegments: [],
      segmentList: [],
      file: {
        poles: {},
        cabinets: {},
        segments: {},
        feederCabinet: {},
        poleFeeder: {},
        lampPole: {},
        poleSegment: {},
      },
      mapError: null,
    }
    if (preview.status !== 'invalid') {
      try {
        const buffer: ArrayBuffer = yield call([file, file.arrayBuffer])
        data.file = yield call(readFileData, buffer)
        data.existingPoles = yield call(fetchAllPoles)
        // Mỗi xã chỉ vài tủ và mạch nên một trang là đủ
        const cabinets: CabinetListItemPagedResult = yield call(assetAPI.getCabinets, {
          page_size: 200,
        })
        const feeders: FeederListItemPagedResult = yield call(assetAPI.getFeeders, {
          page_size: 200,
        })
        data.existingCabinets = cabinets.items ?? []
        data.existingFeeders = feeders.items ?? []
        const segments: SegmentListItemPagedResult = yield call(assetAPI.getSegments, {
          page_size: 200,
        })
        data.segmentList = segments.items ?? []
        const points: LngLat[] = [
          ...data.existingPoles.flatMap((p): LngLat[] =>
            p.location?.lng != null && p.location.lat != null
              ? [[p.location.lng, p.location.lat]]
              : []
          ),
          ...Object.values(data.file.poles),
        ]
        data.existingSegments = yield call(fetchSegmentLines, points, data.segmentList)
      } catch {
        data.mapError = 'Không tải được dữ liệu cho bản đồ.'
      }
    }
    yield put(previewSuccess(data))
  } catch (error: unknown) {
    yield put(previewFailure(apiError(error)?.message ?? 'Không xem trước được tệp. Hãy thử lại.'))
  }
}

function* handlePreview(action: PayloadAction<{ file: File }>) {
  currentFile = action.payload.file
  // Đóng cửa sổ thì bỏ luôn lần xem trước đang chạy
  yield race({ done: call(loadPreview, action.payload.file), cancelled: take(resetImport.type) })
}

function* handleCommit(action: PayloadAction<CommitReviewedImport>) {
  try {
    const result: ReviewedImportResult = yield call(importAPI.commit, action.payload)
    yield put(commitSuccess(result))
    if ((result.summary?.inserted ?? 0) + (result.summary?.updated ?? 0) > 0) {
      yield put(fetchAssetsRequest())
    }
  } catch (error: unknown) {
    const detail = apiError(error)
    yield put(
      commitFailure({
        message: detail?.message ?? 'Chưa lưu được. Lựa chọn vẫn còn, bấm lưu lại.',
        stale:
          detail?.code === 'IMPORT_PREVIEW_STALE' || detail?.code === 'IMPORT_SESSION_NOT_FOUND',
      })
    )
  }
}

function* handleRemoveRoute(action: PayloadAction<{ code: string; segmentId: string | null }>) {
  const { code, segmentId } = action.payload
  const file = currentFile
  if (!file) return
  try {
    if (segmentId) {
      yield call(assetAPI.deleteSegment, segmentId)
      yield put(fetchAssetsRequest())
    }
    // Tuyến còn nằm trong tệp thì lúc lưu sẽ được tạo lại, nên phải bỏ dòng đó
    const buffer: ArrayBuffer = yield call([file, file.arrayBuffer])
    const trimmed: ArrayBuffer = yield call(removeRouteRow, buffer, code)
    yield put(previewRequest({ file: new File([trimmed], file.name, { type: file.type }) }))
  } catch (error: unknown) {
    yield put(
      commitFailure({
        message: apiError(error)?.message ?? `Chưa bỏ được tuyến ${code}.`,
        stale: false,
      })
    )
  }
}

export default function* importSaga() {
  yield takeLeading(removeRouteRequest.type, handleRemoveRoute)
  yield takeLatest(previewRequest.type, handlePreview)
  yield takeLeading(commitRequest.type, handleCommit)
}
