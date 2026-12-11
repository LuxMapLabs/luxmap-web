import { all, call, put, select, takeLatest, takeLeading } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import assetAPI from './assetAPI'
import { dashboardMaintenanceChanged } from '../dashboard/dashboardSlice'
import { ASSET_PAGE_SIZE, fetchAllPages } from './fetchAllPages'
import type { WorkbookImportResult } from '../../types/assets/import'
import type {
  SegmentListItem,
  CreateSegmentRequest,
  SegmentDetail,
} from '../../types/assets/segments'
import type { CabinetListItem, CabinetListItemPagedResult, CreateCabinetRequest } from '../../types/assets/cabinets'
import type { FeederListItem, CreateFeederRequest } from '../../types/assets/feeders'
import type {
  PoleListItem,
  PoleListItemPagedResult,
} from '../../types/assets/poles'
import type { RootState } from '../../redux/rootReducer'
import { fetchMapLayersRequest, fetchPoleDetailRequest } from '../map/mapSlice'
import {
  buildSegmentGeometry,
  isSameLine,
  orderedPolesOfSegment,
  reconcileRoute,
} from '../../utils/gis-map/segmentPoleOrder'
import {
  isRoadShape,
  spliceNewPolesIntoRoute,
  spliceRouteAroundPole,
} from '../../utils/gis-map/segmentRoadShape'
import {
  calculateDistanceMeters,
  calculateRouteLengthMeters,
  parseLineStringWkt,
} from '../../utils/gis-map/routeUtils'
import type { CreateFixtureRequest } from '../../types/assets/fixtures'
import type {
  CreateIotNodeRequest,
  IotNodeCredential,
  IotNodeItem,
} from '../../types/assets/iot-nodes'
import type { MaintenanceDueItem, MaintenanceDueItemPagedResult } from '../../types/assets/maintenance-due'
import type { AssetMaintenanceItemPagedResult, CreateAssetMaintenanceRequest } from '../../types/assets/maintenance'
import type { WorkOrderAssignee, WorkOrderAssigneePagedResult } from '../../types/workorders/orders'
import { workScheduleAPI } from '../work-schedule/workScheduleAPI'
import { maintenanceLogErrorMessage } from '../../utils/assets/maintenanceLog'
import {
  styleAssetWorkbook,
  saveWorkbookFile,
} from '../../utils/assets/workbookStyler'
import {
  fetchMaintenanceHistoryRequest,
  fetchMaintenanceHistorySuccess,
  fetchMaintenanceHistoryFailure,
  fetchMaintenancePerformersRequest,
  fetchMaintenancePerformersSuccess,
  fetchMaintenancePerformersFailure,
  fetchMaintenanceTargetsRequest,
  fetchMaintenanceTargetsSuccess,
  fetchMaintenanceTargetsFailure,
  createMaintenanceRequest,
  MAINTENANCE_HISTORY_PAGE_SIZE,
  DEFAULT_MAINTENANCE_DUE_FILTER,
  type MaintenanceHistoryQuery,
  fetchMaintenanceDueRequest,
  fetchMaintenanceDueSuccess,
  fetchMaintenanceDueFailure,
  fetchMaintenanceDueCountRequest,
  fetchMaintenanceDueCountSuccess,
  fetchMaintenanceDueCountFailure,
  MAINTENANCE_DUE_PAGE_SIZE,
  type MaintenanceDueFilter,
  fetchAssetsRequest,
  fetchAssetsSuccess,
  fetchAssetsFailure,
  fetchPoleCodesRequest,
  fetchPoleCodesSuccess,
  fetchPoleCodesFailure,
  refreshFeedersRequest,
  refreshFeedersSuccess,
  importAssetRequest,
  importAssetSuccess,
  importAssetFailure,
  exportWorkbookRequest,
  exportWorkbookSuccess,
  exportWorkbookFailure,
  downloadTemplateRequest,
  downloadTemplateSuccess,
  downloadTemplateFailure,
  createPoleRequest,
  createPolesBulkRequest,
  updatePoleRequest,
  deletePoleRequest,
  createCabinetRequest,
  createCabinetsBulkRequest,
  updateCabinetRequest,
  deleteCabinetRequest,
  createFeederRequest,
  createFeedersBulkRequest,
  updateFeederRequest,
  deleteFeederRequest,
  fetchSegmentDetailRequest,
  fetchSegmentDetailSuccess,
  fetchSegmentDetailFailure,
  fetchIotNodeDetailRequest,
  fetchIotNodeDetailSuccess,
  fetchIotNodeDetailFailure,
  createSegmentRequest,
  updateSegmentRequest,
  deleteSegmentRequest,
  drawSegmentRequest,
  createFixtureRequest,
  createFixturesBulkRequest,
  retireFixtureRequest,
  updateFixtureRequest,
  createIotNodeRequest,
  updateIotNodeRequest,
  deleteIotNodeRequest,
  setIotNodeRelayRequest,
  issueIotNodeCredentialRequest,
  mutationSuccess,
  mutationFailure,
  type ImportAssetPayload,
  type CreatePolePayload,
  type UpdatePolePayload,
  type UpdateCabinetPayload,
  type UpdateFeederPayload,
  type UpdateSegmentPayload,
  type RetireFixturePayload,
  type UpdateFixturePayload,
  type CreateFixturePayload,
  type UpdateIotNodePayload,
  type SetIotNodeRelayPayload,
  type IssueIotNodeCredentialPayload,
} from './assetSlice'
import { NODE_IN_MAINTENANCE_BACKEND_MESSAGE, NODE_IN_MAINTENANCE_MESSAGE } from '../../utils/iot/apiError'

const BACKEND_ERROR_TRANSLATIONS: Record<string, string> = {
  [NODE_IN_MAINTENANCE_BACKEND_MESSAGE]: NODE_IN_MAINTENANCE_MESSAGE,
  'Upload a .xlsx workbook.': 'Chỉ nhận tệp Excel .xlsx. Vui lòng chọn đúng tệp và nạp lại.',
  'That road segment still has poles, faults or fault clusters pointing at it, so it cannot be deleted.':
    'Tuyến đường này vẫn còn cột đèn, sự cố hoặc cụm sự cố liên kết, không thể xóa.',
  'That cabinet still has feeders or a device pointing at it, so it cannot be deleted.':
    'Tủ điện này vẫn còn mạch điện hoặc thiết bị IoT gắn kèm, không thể xóa.',
  'That feeder still has poles wired to it, so it cannot be deleted.':
    'Mạch điện này vẫn còn cột đèn đang đấu nối, không thể xóa.',
  'That pole still has records pointing at it, so it cannot be deleted.':
    'Cột đèn này vẫn còn dữ liệu liên kết (bóng đèn, sự cố hoặc lịch sử bảo trì), không thể xóa.',
  'That device still has relays wired or commands recorded, so it cannot be deleted. Unwire its relays first.':
    'Thiết bị IoT này vẫn còn rơ-le đang đấu nối hoặc lệnh điều khiển ghi nhận, không thể xóa. Vui lòng ngắt kết nối các rơ-le trước.',
  'That feeder was just wired to another relay. Unwire it there first.':
    'Mạch điện này đã được đấu nối vào rơ-le khác. Vui lòng ngắt kết nối trước.',
}

function translateErrorMessage(msg: string): string {
  if (!msg) return msg
  const trimmed = msg.trim()
  if (BACKEND_ERROR_TRANSLATIONS[trimmed]) {
    return BACKEND_ERROR_TRANSLATIONS[trimmed]
  }

  if (/road segment.*still has poles/i.test(trimmed)) {
    return 'Tuyến đường này vẫn còn cột đèn, sự cố hoặc cụm sự cố liên kết, không thể xóa.'
  }
  if (/cabinet.*still has feeders|cabinet.*device pointing/i.test(trimmed)) {
    return 'Tủ điện này vẫn còn mạch điện hoặc thiết bị IoT gắn kèm, không thể xóa.'
  }
  if (/feeder.*still has poles wired/i.test(trimmed)) {
    return 'Mạch điện này vẫn còn cột đèn đang đấu nối, không thể xóa.'
  }
  if (/pole.*still has records/i.test(trimmed)) {
    return 'Cột đèn này vẫn còn dữ liệu liên kết (bóng đèn, sự cố hoặc lịch sử bảo trì), không thể xóa.'
  }
  if (/device.*still has relays wired/i.test(trimmed)) {
    return 'Thiết bị IoT này vẫn còn rơ-le đang đấu nối. Vui lòng ngắt kết nối các rơ-le trước khi xóa.'
  }
  if (/feeder was just wired to another relay/i.test(trimmed)) {
    return 'Mạch điện này đã được đấu nối vào rơ-le khác. Vui lòng ngắt kết nối trước.'
  }

  return msg
}

function getErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { data?: { error?: { message?: string }; message?: string } }
    message?: string
  }
  const rawMsg =
    err?.response?.data?.error?.message || err?.response?.data?.message || err?.message || fallback
  return translateErrorMessage(rawMsg)
}

/**
 * Worker saga tải toàn bộ danh mục tài sản thực tế từ Backend API
 */
export function* handleFetchAssets() {
  try {
    // Đọc hết các trang: backend chỉ trả tối đa 200 dòng mỗi trang
    const [segments, cabinets, feeders, poles]: [
      SegmentListItem[],
      CabinetListItem[],
      FeederListItem[],
      PoleListItem[],
    ] = yield all([
      call(fetchAllPages<SegmentListItem>, assetAPI.getSegments),
      call(fetchAllPages<CabinetListItem>, assetAPI.getCabinets),
      call(fetchAllPages<FeederListItem>, assetAPI.getFeeders),
      call(fetchAllPages<PoleListItem>, assetAPI.getPoles),
    ])

    yield put(fetchAssetsSuccess({ segments, cabinets, feeders, poles }))
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(
      error,
      'Không thể tải dữ liệu danh mục tài sản từ máy chủ Backend.'
    )
    yield put(fetchAssetsFailure(errorMsg))
  }
}

/** Backend cắt page_size ở 200 nên phải đọc từng trang tới khi đủ `total` */
const POLE_CODES_PAGE_SIZE = 200

/** Bảng pole_id → external_ref của mọi cột; lỗi thì giữ bảng cũ, không báo (nơi hiển thị rơi về pole_id). */
function* handleFetchPoleCodes() {
  try {
    const codes: Record<string, string> = {}
    let page = 1
    while (true) {
      const res: PoleListItemPagedResult = yield call(assetAPI.getPoles, {
        page,
        page_size: POLE_CODES_PAGE_SIZE,
      })
      const items = res.items ?? []
      items.forEach((p) => {
        if (p.pole_id && p.external_ref) codes[p.pole_id] = p.external_ref
      })
      if (items.length < POLE_CODES_PAGE_SIZE || page * POLE_CODES_PAGE_SIZE >= (res.total ?? 0)) break
      page += 1
    }
    yield put(fetchPoleCodesSuccess(codes))
  } catch {
    yield put(fetchPoleCodesFailure())
  }
}

/** Làm mới riêng danh sách mạch (power_state) cho GIS; lỗi mạng thì giữ dữ liệu cũ, không báo. */
export function* handleRefreshFeeders() {
  try {
    const feeders: FeederListItem[] = yield* fetchAllPages<FeederListItem>(assetAPI.getFeeders)
    // Đang chờ lệnh điều khiển: giữ màu đèn cũ, saga IoT sẽ cập nhật cùng lúc với nút
    const waiting: boolean = yield select(
      (s: RootState) => Object.keys(s.iotMonitor?.pendingCommands ?? {}).length > 0
    )
    if (waiting) return
    yield put(refreshFeedersSuccess(feeders))
  } catch {
    // giữ nguyên dữ liệu hiện có
  }
}

/**
 * Worker saga nạp file Excel sổ cái tài sản lên Backend API
 */
function* handleImportAsset(action: PayloadAction<ImportAssetPayload>) {
  const { file } = action.payload

  try {
    const result: WorkbookImportResult = (yield call(
      assetAPI.importWorkbook,
      file
    )) as WorkbookImportResult

    yield put(importAssetSuccess(result))

    if (result.committed) {
      const totalChanges =
        (result.segments?.inserted ?? 0) +
        (result.segments?.updated ?? 0) +
        (result.cabinets?.inserted ?? 0) +
        (result.cabinets?.updated ?? 0) +
        (result.feeders?.inserted ?? 0) +
        (result.feeders?.updated ?? 0) +
        (result.poles?.inserted ?? 0) +
        (result.poles?.updated ?? 0) +
        (result.fixtures?.inserted ?? 0) +
        (result.fixtures?.updated ?? 0)

      if (totalChanges > 0) {
        yield put(fetchAssetsRequest())
      }
    }
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể kết nối đến máy chủ Backend để nạp dữ liệu.')
    yield put(importAssetFailure(errorMsg))
    toast.error(`Lỗi nạp dữ liệu: ${errorMsg}`)
  }
}

function getLocalISODate(): string {
  const d = new Date()
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function* styleOrRaw(raw: ArrayBuffer, kind: 'template' | 'export') {
  try {
    const styled: ArrayBuffer = (yield call(styleAssetWorkbook, raw, kind)) as ArrayBuffer
    return styled
  } catch (err: unknown) {
    console.error('Không thể tân trang workbook, sử dụng dữ liệu thô:', err)
    return raw
  }
}

/**
 * Worker saga xuất file Excel sổ cái tài sản từ Backend API
 */
function* handleExportWorkbook() {
  try {
    const exported: ArrayBuffer = (yield call(assetAPI.exportWorkbook)) as ArrayBuffer
    const file: ArrayBuffer = yield* styleOrRaw(exported, 'export')
    const fileName = `Tai-san-${getLocalISODate()}.xlsx`
    yield call(saveWorkbookFile, file, fileName)
    yield put(exportWorkbookSuccess())
    toast.success(`Đã tải ${fileName}`)
  } catch (error: unknown) {
    yield put(exportWorkbookFailure())
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 413) {
      toast.error('Có quá nhiều tài sản để xuất trong một tệp. Vui lòng liên hệ quản trị viên.')
    } else {
      toast.error('Không xuất được dữ liệu tài sản. Vui lòng thử lại.')
    }
  }
}

/**
 * Worker saga tải tệp mẫu Excel sổ cái tài sản
 */
function* handleDownloadTemplate() {
  try {
    const raw: ArrayBuffer = (yield call(assetAPI.getTemplateWorkbook)) as ArrayBuffer
    const file: ArrayBuffer = yield* styleOrRaw(raw, 'template')
    const fileName = 'Mau-nap-tai-san.xlsx'
    yield call(saveWorkbookFile, file, fileName)
    yield put(downloadTemplateSuccess())
  } catch {
    yield put(downloadTemplateFailure())
    toast.error('Không tải được tệp mẫu. Vui lòng thử lại.')
  }
}

// ====================================================
// MUTATION WORKER SAGAS (REDUX-SAGA FIRST ARCHITECTURE)
// ====================================================

function* fetchAllPoles() {
  return yield* fetchAllPages<PoleListItem>(assetAPI.getPoles)
}

interface SegmentSpliceTarget {
  poleId: string
  coord: [number, number]
  segmentId: string
  /** Hình đã uốn tay trên form: có thì lưu đúng hình này thay cho hình tự ghép. */
  line?: [number, number][]
}

/** Cột mới thêm vào tuyến (chưa có id thật), để ghép vào hình thật. */
interface InsertedPole {
  segmentId: string
  coord: [number, number]
  /** Hình tuyến đã uốn tay trên form thêm cột (cả tuyến, gồm cột mới). */
  routeLine?: [number, number][]
}

/** Lưu hình tuyến mới `coords`; hình không đổi thì không gọi API. */
function* writeSegmentLine(segmentId: string, detail: SegmentDetail, coords: [number, number][]) {
  const geomWkt = `LINESTRING(${coords.map(([lng, lat]) => `${lng} ${lat}`).join(', ')})`
  if (isSameLine(geomWkt, detail.geom_wkt)) return
  const seg = detail.segment
  yield call(assetAPI.updateSegment, segmentId, {
    external_ref: seg.external_ref,
    segment_name: seg.segment_name,
    road_class: seg.road_class,
    length_m: calculateRouteLengthMeters(coords),
    geom_wkt: geomWkt,
    data_source: seg.data_source,
  })
}

/**
 * Ghép hình tuyến đang lưu qua vị trí mới của cột (chỉ thay đoạn giữa hai cột kề) rồi lưu.
 * Trả false nếu không ghép được (tuyến < 2 đỉnh, cột không thuộc tuyến); hình không đổi thì không gọi API.
 */
function* saveSplicedSegment(
  detail: SegmentDetail,
  previous: ReturnType<typeof orderedPolesOfSegment>,
  splice: SegmentSpliceTarget
) {
  const storedLine = detail.geom_wkt ? parseLineStringWkt(detail.geom_wkt) : []
  if (storedLine.length < 2 || !previous.some((p) => p.id === splice.poleId)) return false
  const spliced =
    splice.line && splice.line.length >= 2
      ? splice.line
      : spliceRouteAroundPole(storedLine, previous, splice.poleId, splice.coord)
  if (!spliced) return false
  yield* writeSegmentLine(splice.segmentId, detail, spliced)
  return true
}

/**
 * Sau khi cột được tạo / dời / đổi tuyến, cập nhật lại hình các tuyến bị ảnh hưởng.
 * - Khi có `splice` (dời cột tại chỗ trên cùng tuyến đã có hình >= 2 đỉnh): chỉ thay đoạn giữa hai cột kề
 *   bằng `spliceRouteAroundPole`, giữ nguyên các phần tuyến còn lại.
 * - Tuyến có hình thật (`isRoadShape`): ghép các cột mới (`inserted`) vào khúc giữa hai cột kề như form sửa cột,
 *   phần còn lại giữ nguyên; không có cột mới thì giữ nguyên hình.
 * - Tuyến chưa có hình hoặc bản nháp nối cột được dựng lại từ các cột (giữ điểm uốn đã có).
 *   Backend không tự vẽ lại; lỗi chỉ cảnh báo để mở "Sửa tuyến" lưu lại.
 *
 * `before`: danh sách cột trước khi lưu (vị trí cũ, để nhận ra đỉnh nào của đường cũ là cột nào).
 */
function* syncSegmentGeometries(
  segmentIds: string[],
  before: PoleListItem[],
  splice?: SegmentSpliceTarget,
  inserted: InsertedPole[] = []
) {
  let failed = false
  const ids = [...new Set(segmentIds.filter(Boolean))]
  if (ids.length === 0) return failed

  let after: PoleListItem[] = []
  try {
    after = yield* fetchAllPoles()
  } catch {
    return true
  }

  for (const segmentId of ids) {
    try {
      const detail = (yield call(assetAPI.getSegmentDetail, segmentId)) as SegmentDetail
      const previous = orderedPolesOfSegment(before, segmentId)

      if (splice && segmentId === splice.segmentId) {
        const saved: boolean = yield* saveSplicedSegment(detail, previous, splice)
        if (saved) continue
      }

      const drawn = inserted.find((p) => p.segmentId === segmentId && (p.routeLine?.length ?? 0) >= 2)
      if (drawn?.routeLine) {
        yield* writeSegmentLine(segmentId, detail, drawn.routeLine)
        continue
      }

      if (isRoadShape(previous, detail.geom_wkt)) {
        const added = inserted
          .filter((p) => p.segmentId === segmentId)
          .map((p, i) => ({ id: `new-pole-${i}`, coord: p.coord }))
        const spliced = spliceNewPolesIntoRoute(parseLineStringWkt(detail.geom_wkt), previous, added)
        if (spliced) yield* writeSegmentLine(segmentId, detail, spliced)
        continue
      }
      const route = reconcileRoute(
        previous,
        detail.geom_wkt,
        orderedPolesOfSegment(after, segmentId)
      )
      const geometry = buildSegmentGeometry(route)
      // Chưa đủ 2 cột có GPS thì chưa dựng được đường; đường không đổi thì khỏi gọi API
      if (!geometry || isSameLine(geometry.geomWkt, detail.geom_wkt)) continue

      const seg = detail.segment
      yield call(assetAPI.updateSegment, segmentId, {
        external_ref: seg.external_ref,
        segment_name: seg.segment_name,
        road_class: seg.road_class,
        // Có hình thì chiều dài lấy theo hình đo được, thay cho số khai theo sổ sách
        length_m: geometry.lengthM,
        geom_wkt: geometry.geomWkt,
        data_source: seg.data_source,
      })
    } catch {
      failed = true
    }
  }
  return failed
}

/** `POINT(lng lat)` của form cột; null nếu không đọc được. */
const pointOfWkt = (wkt: string | null | undefined): [number, number] | null => {
  const m = typeof wkt === 'string' ? /^\s*POINT\s*\(\s*(\S+)\s+(\S+)\s*\)\s*$/i.exec(wkt) : null
  if (!m) return null
  const lng = Number(m[1])
  const lat = Number(m[2])
  return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null
}

/** Cột vừa tạo có tuyến và tọa độ, để ghép vào hình thật của tuyến. */
const insertedPolesOf = (items: CreatePolePayload[]): InsertedPole[] =>
  items.flatMap(({ pole: p, routeLine }) => {
    const coord = pointOfWkt(p.geom_wkt)
    return p.segment_id && coord ? [{ segmentId: p.segment_id, coord, routeLine }] : []
  })

const warnSegmentNotSynced = () =>
  toast.warning(
    'Cột đã lưu nhưng hình tuyến chưa cập nhật. Mở "Sửa tuyến" và lưu lại để vẽ lại đường.'
  )

export function* handleCreatePole(action: PayloadAction<CreatePolePayload>) {
  try {
    const { pole, fixture } = action.payload
    const before: PoleListItem[] = yield select((state: RootState) => state.assets.poles)
    yield call(assetAPI.createPole, pole)

    if (fixture) {
      yield call(assetAPI.createFixture, fixture)
    }

    const failed: boolean = yield* syncSegmentGeometries(
      pole.segment_id && pole.geom_wkt ? [pole.segment_id] : [],
      before,
      undefined,
      insertedPolesOf([action.payload])
    )
    if (failed) warnSegmentNotSynced()

    yield put(mutationSuccess())
    toast.success(`Đã lưu thành công cột đèn "${pole.external_ref || 'mới'}" vào Hệ thống!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể lưu cột đèn vào hệ thống')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi tạo cột: ${errorMsg}`)
  }
}

function* handleCreatePolesBulk(action: PayloadAction<CreatePolePayload[]>) {
  try {
    const list = action.payload
    const before: PoleListItem[] = yield select((state: RootState) => state.assets.poles)
    for (const item of list) {
      yield call(assetAPI.createPole, item.pole)
      if (item.fixture) {
        yield call(assetAPI.createFixture, item.fixture)
      }
    }

    // Mỗi tuyến chỉ cập nhật hình một lần sau khi đã thêm xong cả loạt cột
    const failed: boolean = yield* syncSegmentGeometries(
      list.flatMap((item) =>
        item.pole.segment_id && item.pole.geom_wkt ? [item.pole.segment_id] : []
      ),
      before,
      undefined,
      insertedPolesOf(list)
    )
    if (failed) warnSegmentNotSynced()

    yield put(mutationSuccess())
    toast.success(`Đã lưu thành công ${list.length} cột đèn vào Hệ thống!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể lưu danh sách cột đèn vào hệ thống')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi tạo danh sách cột: ${errorMsg}`)
  }
}

export function* handleUpdatePole(action: PayloadAction<UpdatePolePayload>) {
  try {
    const { poleId, data, routeLine } = action.payload
    const before: PoleListItem[] = yield select((state: RootState) => state.assets.poles)
    const old = before.find((p) => p.pole_id === poleId)
    // Vị trí đổi luôn qua PUT /poles (không đo hành lang; /location là của lịch công tác và mobile).
    // Cột dời trước, rồi hình tuyến mới ghép qua vị trí mới: lúc lưu tuyến, cột đã nằm ngay trên đường.
    const to = pointOfWkt(data.geom_wkt)
    const from: [number, number] | null = old?.location
      ? [old.location.lng, old.location.lat]
      : null
    const moved =
      to !== null &&
      from !== null &&
      (old?.segment_id ?? null) === (data.segment_id ?? null) &&
      calculateDistanceMeters(from, to) >= 0.01
    const splice: SegmentSpliceTarget | undefined =
      moved && to && data.segment_id
        ? { poleId, coord: to, segmentId: data.segment_id, line: routeLine }
        : undefined
    yield call(assetAPI.updatePole, poleId, data)

    // Tuyến cũ (nếu cột đã có GPS) mất / dời cột, tuyến mới (nếu cột có GPS) nhận cột
    const affected = [
      old?.location && old.segment_id ? old.segment_id : '',
      data.segment_id && data.geom_wkt ? data.segment_id : '',
    ]
    // Đổi tuyến / gắn GPS mới: cột vào tuyến mới như cột vừa thêm (tuyến hình thật thì ghép vào khúc giữa hai cột kề)
    const inserted: InsertedPole[] =
      !splice && to && data.segment_id ? [{ segmentId: data.segment_id, coord: to, routeLine }] : []
    const failed: boolean = yield* syncSegmentGeometries(affected, before, splice, inserted)
    if (failed) warnSegmentNotSynced()

    yield put(mutationSuccess())
    toast.success(`Đã cập nhật thông số cột đèn "${data.external_ref || poleId}"!`)
    yield put(fetchAssetsRequest())
    if (action.payload.refreshMap) {
      yield put(fetchPoleDetailRequest(poleId))
      yield put(fetchMapLayersRequest())
    }
  } catch (error: unknown) {
    const errorMsg =
      poleOffSegmentMessage(error) ?? getErrorMessage(error, 'Không thể cập nhật cột đèn')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi cập nhật cột: ${errorMsg}`)
  }
}

/**
 * ID tủ vừa tạo. BE trả ID trong header Location nhưng CORS không cho trình duyệt đọc header này,
 * nên tìm lại theo mã tham chiếu (duy nhất trong một xã). Không thấy thì trả null.
 */
function* resolveCreatedCabinetId(createdCabId: string | null, data: CreateCabinetRequest) {
  if (createdCabId) return createdCabId
  const ref = data.external_ref?.trim().toLowerCase()
  if (!ref) return null
  let seen = 0
  for (let page = 1; ; page++) {
    const res = (yield call(assetAPI.getCabinets, { page, page_size: ASSET_PAGE_SIZE })) as CabinetListItemPagedResult
    const items = res.items ?? []
    const hit = items.find(
      (c) =>
        c.external_ref?.trim().toLowerCase() === ref &&
        (!data.commune_id || !c.commune_id || c.commune_id === data.commune_id)
    )
    if (hit) return hit.cabinet_id ?? null
    seen += items.length
    const total = typeof res.total === 'number' ? res.total : seen
    if (items.length === 0 || seen >= total) return null
  }
}

/** Tự tạo Lộ xuất tuyến đầu tiên cho tủ mới; không xác định được tủ thì bỏ qua để không sinh mạch không gắn tủ. */
function* createFirstFeeder(createdCabId: string | null, data: CreateCabinetRequest) {
  try {
    const cabinetId = (yield call(resolveCreatedCabinetId, createdCabId, data)) as string | null
    if (!cabinetId) {
      console.warn('Could not find the new cabinet, skipped its first feeder:', data.external_ref)
      return
    }
    yield call(assetAPI.createFeeder, {
      feeder_name: `Lộ 1 - ${data.cabinet_name || data.external_ref || 'Tủ điện'}`,
      external_ref: data.external_ref ? `FDR-${data.external_ref}` : null,
      cabinet_id: cabinetId,
      commune_id: data.commune_id ?? null,
    })
  } catch (feederErr) {
    console.warn('Could not auto-create feeder for cabinet:', feederErr)
  }
}

function* handleCreateCabinet(action: PayloadAction<CreateCabinetRequest>) {
  try {
    const data = action.payload
    const createdCabId = (yield call(assetAPI.createCabinet, data)) as string | null
    yield call(createFirstFeeder, createdCabId, data)

    yield put(mutationSuccess())
    toast.success(
      `Đã lưu thành công tủ điện "${data.cabinet_name || data.external_ref}" và khởi tạo Lộ xuất tuyến!`
    )
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể lưu tủ điện vào hệ thống')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi tạo tủ điện: ${errorMsg}`)
  }
}

export function* handleCreateCabinetsBulk(action: PayloadAction<CreateCabinetRequest[]>) {
  try {
    const list = action.payload
    for (const item of list) {
      const createdCabId = (yield call(assetAPI.createCabinet, item)) as string | null
      yield call(createFirstFeeder, createdCabId, item)
    }

    yield put(mutationSuccess())
    toast.success(`Đã lưu thành công ${list.length} tủ điện vào Hệ thống!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể lưu danh sách tủ điện vào hệ thống')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi tạo danh sách tủ điện: ${errorMsg}`)
  }
}

function* handleUpdateCabinet(action: PayloadAction<UpdateCabinetPayload>) {
  try {
    const { cabinetId, data } = action.payload
    yield call(assetAPI.updateCabinet, cabinetId, data)

    yield put(mutationSuccess())
    toast.success(`Đã cập nhật thông số tủ điện "${data.cabinet_name || cabinetId}"!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể cập nhật tủ điện')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi cập nhật tủ điện: ${errorMsg}`)
  }
}

function* handleCreateFeeder(action: PayloadAction<CreateFeederRequest>) {
  try {
    const data = action.payload
    yield call(assetAPI.createFeeder, data)

    yield put(mutationSuccess())
    toast.success(`Đã tạo mạch xuất tuyến "${data.feeder_name || data.external_ref}" thành công!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể tạo mạch điện')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi tạo mạch điện: ${errorMsg}`)
  }
}

function* handleCreateFeedersBulk(action: PayloadAction<CreateFeederRequest[]>) {
  try {
    const list = action.payload
    for (const item of list) {
      yield call(assetAPI.createFeeder, item)
    }

    yield put(mutationSuccess())
    toast.success(`Đã thêm thành công ${list.length} mạch xuất tuyến mới!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể tạo danh sách mạch điện')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi thêm danh sách mạch điện: ${errorMsg}`)
  }
}

function* handleUpdateFeeder(action: PayloadAction<UpdateFeederPayload>) {
  try {
    const { feederId, data } = action.payload
    yield call(assetAPI.updateFeeder, feederId, data)

    yield put(mutationSuccess())
    toast.success(`Đã cập nhật mạch điện "${data.feeder_name || feederId}"!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể cập nhật mạch điện')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi cập nhật mạch điện: ${errorMsg}`)
  }
}

function* handleDeletePole(action: PayloadAction<string>) {
  try {
    const poleId = action.payload
    yield call(assetAPI.deletePole, poleId)

    yield put(mutationSuccess())
    toast.success(`Đã xóa cột đèn "${poleId}" thành công!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể xóa cột đèn')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi xóa cột đèn: ${errorMsg}`)
  }
}

function* handleDeleteCabinet(action: PayloadAction<string>) {
  try {
    const cabinetId = action.payload
    yield call(assetAPI.deleteCabinet, cabinetId)

    yield put(mutationSuccess())
    toast.success(`Đã xóa tủ điện "${cabinetId}" thành công!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể xóa tủ điện')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi xóa tủ điện: ${errorMsg}`)
  }
}

function* handleDeleteFeeder(action: PayloadAction<string>) {
  try {
    const feederId = action.payload
    yield call(assetAPI.deleteFeeder, feederId)

    yield put(mutationSuccess())
    toast.success(`Đã xóa mạch điện "${feederId}" thành công!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể xóa mạch điện')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi xóa mạch điện: ${errorMsg}`)
  }
}

function* handleDeleteSegment(action: PayloadAction<string>) {
  try {
    const segmentId = action.payload
    yield call(assetAPI.deleteSegment, segmentId)

    yield put(mutationSuccess())
    toast.success(`Đã xóa tuyến đường "${segmentId}" thành công!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể xóa tuyến đường')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi xóa tuyến đường: ${errorMsg}`)
  }
}

function* handleDrawSegment(action: PayloadAction<string>) {
  try {
    const segmentId = action.payload
    const before: PoleListItem[] = yield select((state: RootState) => state.assets.poles)
    const failed: boolean = yield* syncSegmentGeometries([segmentId], before)
    if (failed) throw new Error('Không vẽ được hình tuyến từ các cột hiện có')

    yield put(mutationSuccess())
    toast.success('Đã vẽ hình tuyến từ các cột có GPS!')
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể vẽ hình tuyến')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi vẽ tuyến: ${errorMsg}`)
  }
}

// Không báo lỗi bằng toast: form sửa tuyến tự rơi về thứ tự suy ra và đã có lời nhắc cho người dùng.
function* handleFetchSegmentDetail(action: PayloadAction<string>) {
  const segmentId = action.payload
  try {
    const detail = (yield call(assetAPI.getSegmentDetail, segmentId)) as SegmentDetail
    yield put(fetchSegmentDetailSuccess({ segmentId, geomWkt: detail.geom_wkt }))
  } catch {
    yield put(fetchSegmentDetailFailure(segmentId))
  }
}

// Lỗi hiện ngay trong khối bảo dưỡng của popup node, không bật toast
function* handleFetchIotNodeDetail(action: PayloadAction<string>) {
  const nodeId = action.payload
  try {
    const detail = (yield call(assetAPI.getIotNodeDetail, nodeId)) as IotNodeItem
    yield put(fetchIotNodeDetailSuccess(detail))
  } catch (error: unknown) {
    yield put(
      fetchIotNodeDetailFailure({ nodeId, error: getErrorMessage(error, 'Không tải được thông tin bảo dưỡng của node') })
    )
  }
}

/** Đổi bộ lọc tab Bảo dưỡng thành tham số API */
export function maintenanceDueParams(filter: MaintenanceDueFilter) {
  return {
    status: filter.statuses.join(','),
    ...(filter.assetKind ? { asset_kind: filter.assetKind } : {}),
    ...(filter.cabinetId ? { cabinet_id: filter.cabinetId } : {}),
    page: filter.page,
    page_size: MAINTENANCE_DUE_PAGE_SIZE,
  }
}

// Lỗi hiện ngay trong tab Bảo dưỡng (kèm nút Tải lại), không bật toast
export function* handleFetchMaintenanceDue(action: PayloadAction<MaintenanceDueFilter>) {
  try {
    const result = (yield call(assetAPI.getMaintenanceDue, maintenanceDueParams(action.payload))) as MaintenanceDueItemPagedResult
    // Trang đang xem không còn dòng nào (tài sản vừa đổi trạng thái): lùi về trang cuối còn dữ liệu
    const lastPage = Math.max(1, Math.ceil((result.total ?? 0) / MAINTENANCE_DUE_PAGE_SIZE))
    if (action.payload.page > lastPage) {
      yield put(fetchMaintenanceDueRequest({ ...action.payload, page: lastPage }))
      return
    }
    yield put(fetchMaintenanceDueSuccess({ items: result.items || [], total: result.total ?? 0 }))
  } catch (error: unknown) {
    yield put(fetchMaintenanceDueFailure(getErrorMessage(error, 'Không tải được danh sách bảo dưỡng')))
  }
}

// Số trên tab: chỉ cần total của Quá hạn + Đến hạn; lỗi thì để trống, không làm phiền người dùng
export function* handleFetchMaintenanceDueCount() {
  try {
    const result = (yield call(assetAPI.getMaintenanceDue, {
      status: 'overdue,due',
      page: 1,
      page_size: 1,
    })) as MaintenanceDueItemPagedResult
    yield put(fetchMaintenanceDueCountSuccess(result.total ?? 0))
  } catch {
    // Tab hiện '-' thay cho số; danh sách trong tab tự báo lỗi khi tải
    yield put(fetchMaintenanceDueCountFailure())
  }
}

// Lỗi hiện ngay trong khối lịch sử, không bật toast
export function* handleFetchMaintenanceHistory(action: PayloadAction<MaintenanceHistoryQuery>) {
  const { assetKind, assetId, page } = action.payload
  try {
    const result = (yield call(assetAPI.getMaintenanceHistory, {
      asset_kind: assetKind,
      asset_id: assetId,
      page,
      page_size: MAINTENANCE_HISTORY_PAGE_SIZE,
    })) as AssetMaintenanceItemPagedResult
    yield put(fetchMaintenanceHistorySuccess({ items: result.items || [], total: result.total ?? 0 }))
  } catch (error: unknown) {
    yield put(fetchMaintenanceHistoryFailure(getErrorMessage(error, 'Không tải được lịch sử bảo dưỡng')))
  }
}

// /work-orders/assignees luôn trả 50 người mỗi trang (bỏ qua page_size): đọc tới khi đủ total
export function* handleFetchMaintenancePerformers(action: PayloadAction<string>) {
  try {
    const all: WorkOrderAssignee[] = []
    for (let page = 1; ; page++) {
      const result = (yield call(
        [workScheduleAPI, workScheduleAPI.getAssignees],
        action.payload,
        page
      )) as WorkOrderAssigneePagedResult
      const items = result.items || []
      all.push(...items)
      if (items.length === 0 || all.length >= (result.total ?? 0)) break
    }
    yield put(fetchMaintenancePerformersSuccess(all))
  } catch (error: unknown) {
    yield put(fetchMaintenancePerformersFailure(getErrorMessage(error, 'Không tải được danh sách kỹ sư')))
  }
}

// Form Tạo sự vụ: đọc hết tủ điện + IoT node (đủ 4 trạng thái), kèm phiếu bảo dưỡng đang giữ từng tài sản
export function* handleFetchMaintenanceTargets() {
  try {
    const all: MaintenanceDueItem[] = []
    for (let page = 1; ; page++) {
      const result = (yield call(assetAPI.getMaintenanceDue, {
        status: 'overdue,due,upcoming,unknown',
        page,
        page_size: 200,
      })) as MaintenanceDueItemPagedResult
      const items = result.items || []
      all.push(...items)
      if (items.length === 0 || all.length >= (result.total ?? 0)) break
    }
    yield put(fetchMaintenanceTargetsSuccess(all))
  } catch (error: unknown) {
    yield put(fetchMaintenanceTargetsFailure(getErrorMessage(error, 'Không tải được danh sách tài sản cần bảo dưỡng')))
  }
}

// Lỗi hiện trong form (mutationError) để Quản lý sửa hoặc lưu lại, không bật toast
export function* handleCreateMaintenance(action: PayloadAction<CreateAssetMaintenanceRequest>) {
  const { asset_kind, asset_id } = action.payload
  try {
    yield call(assetAPI.createMaintenance, action.payload)
  } catch (error: unknown) {
    yield put(mutationFailure(maintenanceLogErrorMessage(error)))
    return
  }
  yield put(mutationSuccess())
  toast.success('Đã ghi nhận bảo dưỡng.')

  const assets = (yield select((state: RootState) => state.assets)) as RootState['assets']
  const history = assets.maintenanceHistory?.query
  if (history && history.assetKind === asset_kind && history.assetId === asset_id) {
    yield put(fetchMaintenanceHistoryRequest({ ...history, page: 1 }))
  }
  if (asset_kind === 'iot_node') {
    if (asset_id && assets.iotNodeDetail?.nodeId === asset_id) yield put(fetchIotNodeDetailRequest(asset_id))
  } else {
    // Tủ và cột đọc mốc bảo dưỡng từ danh sách tài sản
    yield put(fetchAssetsRequest())
  }
  if (asset_kind !== 'pole') {
    yield put(fetchMaintenanceDueRequest(assets.maintenanceDue?.filter ?? DEFAULT_MAINTENANCE_DUE_FILTER))
    yield put(fetchMaintenanceDueCountRequest())
    yield put(dashboardMaintenanceChanged())
  }
}

function* handleCreateSegment(action: PayloadAction<CreateSegmentRequest>) {
  try {
    const data = action.payload
    yield call(assetAPI.createSegment, data)

    yield put(mutationSuccess())
    toast.success(`Đã tạo tuyến đường mới "${data.segment_name}" thành công!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể tạo tuyến đường')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi tạo tuyến đường: ${errorMsg}`)
  }
}

function* handleUpdateSegment(action: PayloadAction<UpdateSegmentPayload>) {
  try {
    const { segmentId, data } = action.payload
    yield call(assetAPI.updateSegment, segmentId, data)

    yield put(mutationSuccess())
    toast.success(`Đã cập nhật thông tin tuyến đường "${data.segment_name}"!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể cập nhật tuyến đường')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi cập nhật tuyến đường: ${errorMsg}`)
  }
}

export function* handleCreateFixture(action: PayloadAction<CreateFixturePayload>) {
  try {
    const { data, poleId } = action.payload
    yield call(assetAPI.createFixture, data)

    yield put(mutationSuccess())
    toast.success('Đã gắn bộ đèn mới!')
    yield put(fetchAssetsRequest())
    if (poleId) {
      yield put(fetchPoleDetailRequest(poleId))
      yield put(fetchMapLayersRequest())
    }
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể gắn bộ đèn')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi gắn bộ đèn: ${errorMsg}`)
  }
}

function* handleCreateFixturesBulk(action: PayloadAction<CreateFixtureRequest[]>) {
  try {
    const list = action.payload
    for (const item of list) {
      yield call(assetAPI.createFixture, item)
    }

    yield put(mutationSuccess())
    toast.success(`Đã thêm thành công ${list.length} bóng đèn mới!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể thêm danh sách bóng đèn')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi thêm danh sách bóng đèn: ${errorMsg}`)
  }
}

export function* handleUpdateFixture(action: PayloadAction<UpdateFixturePayload>) {
  try {
    const { fixtureId, data, poleId } = action.payload
    yield call(assetAPI.updateFixture, fixtureId, data)

    yield put(mutationSuccess())
    toast.success(`Đã lưu thông tin bộ đèn "${fixtureId}"!`)
    yield put(fetchAssetsRequest())
    if (poleId) {
      yield put(fetchPoleDetailRequest(poleId))
      yield put(fetchMapLayersRequest())
    }
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể sửa bộ đèn')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi khi sửa bộ đèn: ${errorMsg}`)
  }
}

export function* handleRetireFixture(action: PayloadAction<RetireFixturePayload>) {
  try {
    const { fixtureId, data, poleId } = action.payload
    yield call(assetAPI.retireFixture, fixtureId, data)

    yield put(mutationSuccess())
    toast.success(
      data.removed_date
        ? `Đã đăng ký tháo dỡ bóng đèn "${fixtureId}"!`
        : `Đã kích hoạt lại bóng đèn "${fixtureId}"!`
    )
    yield put(fetchAssetsRequest())
    // Tháo từ Bản đồ GIS: cột đang mở và lớp bản đồ hiện ngay bóng đã tháo
    if (poleId) {
      yield put(fetchPoleDetailRequest(poleId))
      yield put(fetchMapLayersRequest())
    }
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể thao tác bóng đèn')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi thao tác bóng đèn: ${errorMsg}`)
  }
}

const formatMeters = (m: number) => `${m.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m`

/** 409 `POLE_OFF_SEGMENT`: vị trí mới ra ngoài hành lang khảo sát quanh tuyến của cột. Backend gửi kèm số đo thật. */
function poleOffSegmentMessage(error: unknown): string | null {
  const body = (
    error as {
      response?: {
        data?: { error?: { code?: string; details?: { distance_m?: number; corridor_m?: number } } }
      }
    }
  )?.response?.data?.error
  if (body?.code !== 'POLE_OFF_SEGMENT') return null
  const { distance_m: distance, corridor_m: corridor } = body.details ?? {}
  const far = typeof distance === 'number' ? `cách tuyến ${formatMeters(distance)}, ` : ''
  const limit = typeof corridor === 'number' ? ` ${formatMeters(corridor)}` : ''
  return `Vị trí mới ${far}nằm ngoài hành lang${limit} quanh tuyến của cột nên không lưu. Muốn đưa cột sang tuyến khác thì sửa cột ở Quản lý tài sản.`
}

function* handleCreateIotNode(action: PayloadAction<CreateIotNodeRequest>) {
  try {
    yield call(assetAPI.createIotNode, action.payload)
    yield put(mutationSuccess())
    toast.success('Đã đăng ký thiết bị IoT mới thành công!')
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể đăng ký thiết bị IoT')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi đăng ký thiết bị IoT: ${errorMsg}`)
  }
}

function* handleUpdateIotNode(action: PayloadAction<UpdateIotNodePayload>) {
  try {
    const { nodeId, data } = action.payload
    yield call(assetAPI.updateIotNode, nodeId, data)
    yield put(mutationSuccess())
    toast.success(`Đã cập nhật thiết bị IoT "${nodeId}" thành công!`)
    yield put(fetchAssetsRequest())
    // Popup chi tiết node đang mở cần hạn bảo dưỡng mới do BE tính lại
    yield put(fetchIotNodeDetailRequest(nodeId))
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể cập nhật thiết bị IoT')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi cập nhật thiết bị IoT: ${errorMsg}`)
  }
}

function* handleDeleteIotNode(action: PayloadAction<string>) {
  try {
    const nodeId = action.payload
    yield call(assetAPI.deleteIotNode, nodeId)
    yield put(mutationSuccess())
    toast.success(`Đã xóa thiết bị IoT "${nodeId}" thành công!`)
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể xóa thiết bị IoT')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi xóa thiết bị IoT: ${errorMsg}`)
  }
}

function* handleSetIotNodeRelay(action: PayloadAction<SetIotNodeRelayPayload>) {
  try {
    const { nodeId, relayNo, data } = action.payload
    yield call(assetAPI.setIotNodeRelay, nodeId, relayNo, data)
    yield put(mutationSuccess())
    toast.success(
      data.feeder_id
        ? `Đã đấu nối rơ-le số ${relayNo} vào mạch "${data.feeder_id}"!`
        : `Đã ngắt kết nối rơ-le số ${relayNo}!`
    )
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể cấu hình rơ-le thiết bị IoT')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi cấu hình rơ-le: ${errorMsg}`)
  }
}

function* handleIssueIotNodeCredential(action: PayloadAction<IssueIotNodeCredentialPayload>) {
  try {
    const { nodeId, onSuccess } = action.payload
    const credential: IotNodeCredential = (yield call(
      assetAPI.issueIotNodeCredential,
      nodeId
    )) as IotNodeCredential
    yield put(mutationSuccess())
    toast.success(`Đã cấp secret xác thực mới cho thiết bị IoT "${nodeId}"!`)
    if (onSuccess) {
      onSuccess(credential)
    }
    yield put(fetchAssetsRequest())
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể cấp secret thiết bị IoT')
    yield put(mutationFailure(errorMsg))
    toast.error(`Lỗi cấp secret: ${errorMsg}`)
    action.payload.onError?.()
  }
}

export default function* assetSaga() {
  yield takeLatest(fetchAssetsRequest.type, handleFetchAssets)
  yield takeLatest(fetchPoleCodesRequest.type, handleFetchPoleCodes)
  yield takeLatest(refreshFeedersRequest.type, handleRefreshFeeders)
  yield takeLatest(importAssetRequest.type, handleImportAsset)
  yield takeLeading(exportWorkbookRequest.type, handleExportWorkbook)
  yield takeLeading(downloadTemplateRequest.type, handleDownloadTemplate)
  yield takeLatest(createPoleRequest.type, handleCreatePole)
  yield takeLatest(createPolesBulkRequest.type, handleCreatePolesBulk)
  yield takeLatest(updatePoleRequest.type, handleUpdatePole)
  yield takeLatest(deletePoleRequest.type, handleDeletePole)
  yield takeLatest(createCabinetRequest.type, handleCreateCabinet)
  yield takeLatest(createCabinetsBulkRequest.type, handleCreateCabinetsBulk)
  yield takeLatest(updateCabinetRequest.type, handleUpdateCabinet)
  yield takeLatest(deleteCabinetRequest.type, handleDeleteCabinet)
  yield takeLatest(createFeederRequest.type, handleCreateFeeder)
  yield takeLatest(createFeedersBulkRequest.type, handleCreateFeedersBulk)
  yield takeLatest(updateFeederRequest.type, handleUpdateFeeder)
  yield takeLatest(deleteFeederRequest.type, handleDeleteFeeder)
  yield takeLatest(fetchSegmentDetailRequest.type, handleFetchSegmentDetail)
  yield takeLatest(fetchIotNodeDetailRequest.type, handleFetchIotNodeDetail)
  yield takeLatest(fetchMaintenanceDueRequest.type, handleFetchMaintenanceDue)
  yield takeLatest(fetchMaintenanceDueCountRequest.type, handleFetchMaintenanceDueCount)
  yield takeLatest(fetchMaintenanceHistoryRequest.type, handleFetchMaintenanceHistory)
  yield takeLatest(fetchMaintenancePerformersRequest.type, handleFetchMaintenancePerformers)
  yield takeLatest(fetchMaintenanceTargetsRequest.type, handleFetchMaintenanceTargets)
  yield takeLeading(createMaintenanceRequest.type, handleCreateMaintenance)
  yield takeLatest(createSegmentRequest.type, handleCreateSegment)
  yield takeLatest(updateSegmentRequest.type, handleUpdateSegment)
  yield takeLatest(deleteSegmentRequest.type, handleDeleteSegment)
  yield takeLatest(drawSegmentRequest.type, handleDrawSegment)
  yield takeLatest(createFixtureRequest.type, handleCreateFixture)
  yield takeLatest(createFixturesBulkRequest.type, handleCreateFixturesBulk)
  yield takeLatest(updateFixtureRequest.type, handleUpdateFixture)
  yield takeLatest(retireFixtureRequest.type, handleRetireFixture)
  yield takeLatest(createIotNodeRequest.type, handleCreateIotNode)
  yield takeLatest(updateIotNodeRequest.type, handleUpdateIotNode)
  yield takeLatest(deleteIotNodeRequest.type, handleDeleteIotNode)
  yield takeLatest(setIotNodeRelayRequest.type, handleSetIotNodeRelay)
  yield takeLatest(issueIotNodeCredentialRequest.type, handleIssueIotNodeCredential)
}
