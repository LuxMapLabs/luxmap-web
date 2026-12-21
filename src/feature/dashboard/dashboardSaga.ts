import { all, call, put, select, takeLatest, takeLeading, delay, race, take } from 'redux-saga/effects'
import { toast } from 'sonner'
import { ALL_FAULT_DATA_SOURCES } from '../../constants/enums'
import {
  fetchSegmentsListOrNull,
  fetchWarrantyOrNull,
  fetchFaultsListOrNull,
  fetchFixtureStatusOrNull,
  fetchDashboardPoles,
  fetchDashboardUnlocatedPoles,
  fetchBusyGpsPoleIds,
  fetchOpenMaintenanceOrders,
  fetchCitizenScreeningStatistics,
  fetchRepairTimelinessOrNull,
  fetchOpenWorkOrders,
  sendDashboardReportEmail,
  fetchReportEmailStatus,
  fetchReportSchedule,
  saveReportSchedule,
} from './dashboardAPI'
import assetAPI from '../assets/assetAPI'
import { ASSET_PAGE_SIZE, fetchAllPages } from '../assets/fetchAllPages'
import {
  cancelWorkOrderSuccess,
  createWorkOrderSuccess,
  returnWorkOrderSuccess,
  verifyWorkOrderSuccess,
} from '../work-schedule/workScheduleSlice'
import type { CabinetListItem } from '../../types/assets/cabinets'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'
import type { WorkOrderStatus } from '../../types/common/enums'
import type { WorkOrderItem } from '../../types/workorders/orders'
import { buildUnknownPoleRows, type UnknownPole } from '../../utils/dashboard/unknownPoles'
import { isShownOnDashboard } from '../../utils/dashboard/maintenanceList'
import { getLocalTodayYmd } from '../../utils/work-schedule/scheduleRules'
import type { ReportEmailResult, ReportSchedule } from '../../types/statistics/report-email'
import { apiErrorMessage } from '../../utils/iot/apiError'
import type { SegmentListItem } from '../../types/assets/segments'
import type { WarrantyList } from '../../types/statistics/warranty'
import { fetchAllWarranty } from './warrantyPaging'
import type { FaultItem } from '../../types/faults/faults'
import type { FixtureStatusStatistics } from '../../types/statistics/fixture-status'
import type { PoleListItem, PoleListItemPagedResult } from '../../types/assets/poles'
import type { IotDiagnosticSummaryItem } from '../../types/iot/diagnostics'
import type { IotServerStatus } from '../../types/iot/servers'
import type { CitizenScreeningStatistics } from '../../types/statistics/citizen-screening'
import type { RepairTimelinessStatistics } from '../../types/statistics/repair-timeliness'
import { screeningWindow } from '../../utils/dashboard/citizenScreening'
import type { PolePropertiesFeatureCollection } from '../../types/map/poles'
import iotAPI from '../iot/iotAPI'
import faultAPI from '../faults/faultAPI'
import { rejectFaultSuccess } from '../faults/faultSlice'
import type { FaultItemPagedResult } from '../../types/faults/faults'
import { mapAPI } from '../map/mapAPI'
import { VIETNAM_BBOX, fetchFaultyPoles } from '../map/faultyPoles'
import type { FaultyPole } from '../../utils/faults/faultyPoles'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'
import {
  fetchDashboardDataRequest,
  fetchDashboardDataSuccess,
  fetchDashboardDataFailure,
  fetchDashboardIotRequest,
  fetchDashboardIotSuccess,
  fetchCitizenScreeningRequest,
  fetchCitizenScreeningSuccess,
  fetchCitizenPoleRequest,
  fetchCitizenPoleSuccess,
  clearCitizenPole,
  fetchRepairSlaRequest,
  fetchRepairSlaSuccess,
  fetchOpenOrdersRequest,
  fetchOpenOrdersSuccess,
  fetchOpenOrdersFailure,
  fetchReportScopeRequest,
  fetchReportScopeSuccess,
  fetchUnknownPolesRequest,
  fetchUnknownPolesSuccess,
  fetchUnknownPolesFailure,
  fetchUnknownPoleListRequest,
  fetchUnknownPoleListSuccess,
  fetchUnknownPoleListFailure,
  fetchDashboardMaintenanceRequest,
  fetchDashboardMaintenanceSuccess,
  fetchDashboardMaintenanceFailure,
  dashboardMaintenanceChanged,
  type DashboardMaintenance,
  type DashboardUnknownPoleList,
  type DashboardUnlocated,
  sendReportEmailRequest,
  sendReportEmailSuccess,
  sendReportEmailFailure,
  resetReportEmail,
  reportEmailProgress,
  fetchReportScheduleRequest,
  saveReportScheduleRequest,
  reportScheduleSuccess,
  reportScheduleFailure,
  fetchReportPeriodRequest,
  fetchReportPeriodSuccess,
} from './dashboardSlice'
import { faultNight } from '../../utils/dashboard/reportPeriod'

async function fetchIotSummarySafe(): Promise<IotDiagnosticSummaryItem[] | null> {
  try {
    const res = await iotAPI.getDiagnosticsSummary({ page: 1, page_size: 200 })
    return res.items || []
  } catch {
    return null
  }
}

async function fetchFaultyPolesSafe(): Promise<FaultyPole[] | null> {
  try {
    return await fetchFaultyPoles()
  } catch {
    return null
  }
}

const RECENT_FAULTS = 100

/**
 * Sự cố cho Dashboard: 100 sự cố mới nhất (mọi trạng thái) cộng mọi sự cố còn mở cũ hơn.
 * Xã có chưa tới 100 sự cố thì lượt đầu đã đủ, không gọi thêm. Lỗi ở bất kỳ trang nào cũng trả `null`.
 */
async function loadDashboardFaults(): Promise<FaultItem[] | null> {
  const base = { sort: '-detected_at', data_source: ALL_FAULT_DATA_SOURCES }
  const recent = await fetchFaultsListOrNull({ ...base, page_size: RECENT_FAULTS })
  if (!recent || recent.length < RECENT_FAULTS) return recent

  const recentIds = new Set(recent.map((f) => f.fault_id))
  const faults = [...recent]
  for (let page = 1; ; page++) {
    const open = await fetchFaultsListOrNull({
      ...base,
      status: 'detected,confirmed,in_progress',
      page,
      page_size: ASSET_PAGE_SIZE,
    })
    if (!open) return null
    faults.push(...open.filter((f) => !recentIds.has(f.fault_id)))
    if (open.length < ASSET_PAGE_SIZE) return faults
  }
}

async function fetchIotServersSafe(): Promise<IotServerStatus[] | null> {
  try {
    return (await iotAPI.getServers()) || []
  } catch {
    return null
  }
}

/** Mọi bóng quá hạn / sắp hết bảo hành; lỗi ở bất kỳ trang nào cũng trả `null`, không trả danh sách thiếu */
async function fetchDashboardWarranty(): Promise<WarrantyList | null> {
  try {
    const list = await fetchAllWarranty(async (paging) => {
      const page = await fetchWarrantyOrNull({
        within_days: WARRANTY_EXPIRING_WITHIN_DAYS,
        status: 'expired,expiring',
        ...paging,
      })
      if (!page) throw new Error('warranty')
      return page
    })
    const items = list.items.filter(
      (i) => i.days_remaining != null && i.days_remaining <= WARRANTY_EXPIRING_WITHIN_DAYS
    )
    return { ...list, total: items.length, items }
  } catch {
    return null
  }
}

/** Cột thiếu GPS, tách cột đang có phiếu cập nhật vị trí; thiếu một trong hai nguồn thì trả `null` */
function summarizeUnlocated(
  res: PoleListItemPagedResult | null,
  busyPoleIds: string[] | null
): DashboardUnlocated | null {
  if (!res || !busyPoleIds) return null
  const busy = new Set(busyPoleIds)
  const items = (res.items || []).filter(
    (pole) => typeof pole.location?.lat !== 'number' || typeof pole.location?.lng !== 'number'
  )
  return {
    poles: items.filter((pole) => !pole.pole_id || !busy.has(pole.pole_id)),
    segments: items.map((pole) => pole.segment_id ?? null),
    capped: (res.total ?? 0) > items.length || items.length >= 200,
  }
}

function buildSegmentFeederMap(poles: PoleListItem[]): Record<string, string[]> {
  const map: Record<string, Set<string>> = {}
  poles.forEach((pole) => {
    if (pole.segment_id && pole.feeder_id) {
      if (!map[pole.segment_id]) map[pole.segment_id] = new Set()
      map[pole.segment_id].add(pole.feeder_id)
    }
  })
  const result: Record<string, string[]> = {}
  Object.entries(map).forEach(([segId, feeders]) => {
    result[segId] = Array.from(feeders)
  })
  return result
}

/**
 * Worker Saga tải toàn bộ dữ liệu Dashboard (Tuyến đường, Bảo hành trong ngưỡng sắp hết hạn, Danh sách sự cố, Tổng hợp IoT)
 */
function* handleFetchDashboardData() {
  try {
    const [
      segments,
      warranty,
      faults,
      fixtureStatus,
      poles,
      unlocatedPolesRes,
      busyGpsPoleIds,
      iotSummary,
      iotServers,
      faultyPoles,
    ]: [
      SegmentListItem[] | null,
      WarrantyList | null,
      FaultItem[] | null,
      FixtureStatusStatistics | null,
      PoleListItem[] | null,
      PoleListItemPagedResult | null,
      string[] | null,
      IotDiagnosticSummaryItem[] | null,
      IotServerStatus[] | null,
      FaultyPole[] | null
    ] = yield all([
      call(fetchSegmentsListOrNull),
      call(fetchDashboardWarranty),
      call(loadDashboardFaults),
      call(fetchFixtureStatusOrNull, { group_by: 'segment' }),
      call(fetchDashboardPoles),
      call(fetchDashboardUnlocatedPoles),
      call(fetchBusyGpsPoleIds),
      call(fetchIotSummarySafe),
      call(fetchIotServersSafe),
      call(fetchFaultyPolesSafe),
    ])

    yield put(
      fetchDashboardDataSuccess({
        segments,
        warranty,
        faults,
        fixtureStatusRows: fixtureStatus?.rows ?? null,
        faultyPoles,
        iotSummary,
        iotServers,
        segmentFeederMap: poles && buildSegmentFeederMap(poles),
        unlocated: summarizeUnlocated(unlocatedPolesRes, busyGpsPoleIds),
      })
    )
  } catch (error: unknown) {
    const errObj = error as { response?: { data?: { message?: string } }; message?: string }
    const errorMsg =
      errObj?.response?.data?.message ||
      errObj?.message ||
      'Không thể đồng bộ dữ liệu dashboard mới nhất từ máy chủ.'
    yield put(fetchDashboardDataFailure(errorMsg))
    toast.error(errorMsg)
  }
}

function* handleFetchDashboardIot() {
  const [iotSummary, iotServers, faults, unlocatedPolesRes, busyGpsPoleIds]: [
    IotDiagnosticSummaryItem[] | null,
    IotServerStatus[] | null,
    FaultItem[] | null,
    PoleListItemPagedResult | null,
    string[] | null
  ] = yield all([
    call(fetchIotSummarySafe),
    call(fetchIotServersSafe),
    call(loadDashboardFaults),
    call(fetchDashboardUnlocatedPoles),
    call(fetchBusyGpsPoleIds),
  ])

  yield put(
    fetchDashboardIotSuccess({
      iotSummary,
      iotServers,
      faults,
      unlocated: summarizeUnlocated(unlocatedPolesRes, busyGpsPoleIds),
    })
  )
}

function* handleFetchCitizenScreening(action: ReturnType<typeof fetchCitizenScreeningRequest>) {
  const stats: CitizenScreeningStatistics | null = yield call(fetchCitizenScreeningStatistics, {
    ...screeningWindow(new Date()),
    segment_id: action.payload ?? undefined,
  })
  yield put(fetchCitizenScreeningSuccess(stats))
}

/** Sự cố của cột vừa bấm ở bảng "Cột bị báo nhiều nhất" */
function* handleFetchCitizenPole(action: ReturnType<typeof fetchCitizenPoleRequest>) {
  const { poleId } = action.payload
  try {
    const res: FaultItemPagedResult = yield call([faultAPI, faultAPI.getFaults], {
      pole_id: poleId,
      page_size: 200,
      sort: '-detected_at',
    })
    yield put(fetchCitizenPoleSuccess({ poleId, faults: res.items ?? [] }))
  } catch (error: unknown) {
    toast.error(apiErrorMessage(error, 'Không tải được sự cố của cột. Vui lòng bấm lại.'))
    yield put(clearCitizenPole())
  }
}

/** Vừa tạo phiếu hoặc từ chối sự cố thì cột "Tình trạng" đổi: tải lại ngay, không chờ nhịp 60 giây */
function* refreshCitizenScreening() {
  const scope: string | null = yield select(
    (state: { dashboard: { citizenScreeningScope: string | null } }) => state.dashboard.citizenScreeningScope
  )
  if (scope) yield put(fetchCitizenScreeningRequest(scope === 'all' ? null : scope))
}

/** Phiếu sửa chữa đúng hạn: không gửi from / to để backend tự lấy 30 đêm gần nhất */
function* handleFetchRepairSla(action: ReturnType<typeof fetchRepairSlaRequest>) {
  const stats: RepairTimelinessStatistics | null = yield call(fetchRepairTimelinessOrNull, {
    segment_id: action.payload ?? undefined,
  })
  yield put(fetchRepairSlaSuccess(stats))
}

/** Số liệu theo tuyến của báo cáo PDF, tách khỏi số liệu dashboard đang hiển thị; phần nào lỗi thì `null` */
function* handleFetchReportScope(action: ReturnType<typeof fetchReportScopeRequest>) {
  const segment_id = action.payload ?? undefined
  const [repairSla, openOrders]: [RepairTimelinessStatistics | null, WorkOrderItem[] | null] = yield all([
    call(fetchRepairTimelinessOrNull, { segment_id }),
    call(loadOpenOrdersOrNull, segment_id),
  ])
  yield put(fetchReportScopeSuccess({ repairSla, openOrders }))
}

function* loadOpenOrdersOrNull(segment_id: string | undefined) {
  try {
    const orders: WorkOrderItem[] = yield* fetchAllPages<WorkOrderItem>(({ page, page_size }) =>
      fetchOpenWorkOrders({ segment_id, page, page_size })
    )
    return orders
  } catch {
    return null
  }
}

function* handleFetchOpenOrders(action: ReturnType<typeof fetchOpenOrdersRequest>) {
  try {
    const orders: WorkOrderItem[] = yield* fetchAllPages<WorkOrderItem>(({ page, page_size }) =>
      fetchOpenWorkOrders({ segment_id: action.payload ?? undefined, page, page_size })
    )
    yield put(fetchOpenOrdersSuccess(orders))
  } catch {
    yield put(fetchOpenOrdersFailure())
  }
}

interface PoleRef {
  poleId: string
  segmentId: string | null
}

/**
 * Mọi cột thiếu GPS của xã. Backend không lọc được theo tuyến nên phải đọc hết các trang:
 * chỉ đọc trang đầu thì tuyến có cột nằm ở trang sau sẽ bị coi là không còn cột nào.
 */
async function loadUnlocatedPoles(): Promise<PoleRef[]> {
  const poles: PoleRef[] = []
  for (let page = 1, seen = 0; ; page++) {
    const res = await fetchDashboardUnlocatedPoles(page)
    if (!res) throw new Error('unlocated poles')
    const items = res.items || []
    poles.push(...items.flatMap((p) => (p.pole_id ? [{ poleId: p.pole_id, segmentId: p.segment_id ?? null }] : [])))
    seen += items.length
    if (items.length < ASSET_PAGE_SIZE || seen >= (res.total ?? 0)) return poles
  }
}

/** Cột đã có GPS nhưng chưa có trạng thái đèn trên một tuyến, kèm các cột đang nằm trong phiếu cập nhật vị trí */
function* handleFetchUnknownPoles(action: ReturnType<typeof fetchUnknownPolesRequest>) {
  try {
    const [res, busyPoleIds, unlocated]: [PolePropertiesFeatureCollection, string[] | null, PoleRef[]] = yield all([
      call(mapAPI.getPoles, {
        bbox: VIETNAM_BBOX,
        segment_id: action.payload,
        status: 'unknown',
        data_source: ALL_FAULT_DATA_SOURCES,
      }),
      call(fetchBusyGpsPoleIds),
      call(loadUnlocatedPoles),
    ])
    // Không biết cột nào đang có phiếu thì báo lỗi để thử lại, không cho chọn nhầm
    if (!busyPoleIds) throw new Error('busy poles')
    const locatedPoleIds = (res.features || [])
      .map((f) => f.properties?.pole_id)
      .filter((id): id is string => Boolean(id))
    const unlocatedPoleIds = unlocated.filter((p) => p.segmentId === action.payload).map((p) => p.poleId)
    yield put(fetchUnknownPolesSuccess({ locatedPoleIds, unlocatedPoleIds, busyPoleIds }))
  } catch {
    yield put(fetchUnknownPolesFailure())
  }
}

/** Như trên nhưng cho mọi tuyến, kể cả cột chưa gán tuyến */
function* handleFetchUnknownPoleList() {
  try {
    const [res, busyPoleIds, unlocated]: [PolePropertiesFeatureCollection, string[] | null, PoleRef[]] = yield all([
      call(mapAPI.getPoles, { bbox: VIETNAM_BBOX, status: 'unknown', data_source: ALL_FAULT_DATA_SOURCES }),
      call(fetchBusyGpsPoleIds),
      call(loadUnlocatedPoles),
    ])
    if (!busyPoleIds) throw new Error('busy poles')
    const located: PoleRef[] = (res.features || []).flatMap(({ properties: p }) =>
      p?.pole_id ? [{ poleId: p.pole_id, segmentId: p.segment_id ?? null }] : []
    )
    const segmentOf = new Map([...located, ...unlocated].map((p) => [p.poleId, p.segmentId]))
    const poles: UnknownPole[] = buildUnknownPoleRows(
      unlocated.map((p) => p.poleId),
      located.map((p) => p.poleId),
      busyPoleIds
    ).map((row) => ({ ...row, segmentId: segmentOf.get(row.poleId) ?? null }))
    yield put(fetchUnknownPoleListSuccess(poles))
  } catch {
    yield put(fetchUnknownPoleListFailure())
  }
}

/** Vừa tạo phiếu: cột trong phiếu phải chuyển sang "Đang có phiếu". Chưa mở tab thì thôi. */
function* handleWorkOrderCreated() {
  const isLoaded: boolean = yield select(
    (state: { dashboard: { unknownPoleList: DashboardUnknownPoleList } }) => state.dashboard.unknownPoleList.isLoaded
  )
  if (isLoaded) yield put(fetchUnknownPoleListRequest())
}

/**
 * Sự cố phát hiện trong kỳ. Backend chưa lọc theo ngày nên đọc từ mới tới cũ, gặp sự cố trước đầu kỳ thì dừng.
 * Lỗi ở bất kỳ trang nào cũng trả `null`, không trả danh sách thiếu.
 */
export async function loadPeriodFaults(from: string, to: string): Promise<FaultItem[] | null> {
  const faults: FaultItem[] = []
  for (let page = 1; ; page++) {
    const items = await fetchFaultsListOrNull({
      sort: '-detected_at',
      data_source: ALL_FAULT_DATA_SOURCES,
      page,
      page_size: ASSET_PAGE_SIZE,
    })
    if (!items) return null
    faults.push(...items.filter((f) => faultNight(f) >= from && faultNight(f) <= to))
    const oldest = items[items.length - 1]
    if (items.length < ASSET_PAGE_SIZE || (oldest && faultNight(oldest) < from)) return faults
  }
}

function* handleFetchReportPeriod(action: ReturnType<typeof fetchReportPeriodRequest>) {
  const { from, to, segmentId } = action.payload
  const query = { from, to, segment_id: segmentId ?? undefined }
  const [repair, screening, faults]: [
    RepairTimelinessStatistics | null,
    CitizenScreeningStatistics | null,
    FaultItem[] | null
  ] = yield all([
    call(fetchRepairTimelinessOrNull, query),
    call(fetchCitizenScreeningStatistics, query),
    call(loadPeriodFaults, from, to),
  ])
  yield put(fetchReportPeriodSuccess({ repair, screening, faults }))
}

type MaintenanceStateSlice = { dashboard: { maintenance: DashboardMaintenance } }

/** Tên tủ chỉ để hiển thị: tải lỗi thì dùng tên của lần trước, bảng vẫn hiện (kèm mã tủ nếu chưa có tên) */
function* loadCabinetNames() {
  try {
    const cabinets: CabinetListItem[] = yield* fetchAllPages<CabinetListItem>(assetAPI.getCabinets)
    return Object.fromEntries(
      cabinets.filter((c) => c.cabinet_id).map((c) => [c.cabinet_id, c.cabinet_name || c.external_ref || c.cabinet_id])
    )
  } catch {
    return (yield select((state: MaintenanceStateSlice) => state.dashboard.maintenance.cabinetNames)) as Record<string, string>
  }
}

/** Trạng thái phiếu đang giữ thiết bị: tải lỗi thì dùng trạng thái của lần trước, bảng vẫn hiện */
function* loadOrderStatuses() {
  try {
    const orders: WorkOrderItem[] = yield* fetchAllPages<WorkOrderItem>(fetchOpenMaintenanceOrders)
    return Object.fromEntries(orders.filter((o) => o.work_order_id && o.wo_status).map((o) => [o.work_order_id, o.wo_status]))
  } catch {
    return (yield select((state: MaintenanceStateSlice) => state.dashboard.maintenance.orderStatuses)) as Record<string, WorkOrderStatus>
  }
}

/** Lỗi hiện ngay trong tab Bảo dưỡng, không bật toast vì danh sách tự làm mới liên tục */
function* handleFetchDashboardMaintenance() {
  try {
    // Đọc đủ mọi trạng thái: thiết bị đang có phiếu vẫn phải hiện dù hạn mới còn xa hoặc chưa có hạn
    const [assets, orderStatuses]: [MaintenanceDueItem[], Record<string, WorkOrderStatus>] = yield all([
      call(fetchAllPages<MaintenanceDueItem>, (paging) =>
        assetAPI.getMaintenanceDue({
          status: 'overdue,due,upcoming,unknown',
          page: paging.page,
          page_size: ASSET_PAGE_SIZE,
        })
      ),
      call(loadOrderStatuses),
    ])
    // Tên tủ hầu như không đổi: chỉ tải lại cả danh sách tủ khi gặp tủ chưa biết tên
    let cabinetNames: Record<string, string> = yield select(
      (state: MaintenanceStateSlice) => state.dashboard.maintenance.cabinetNames
    )
    const cabinetIds = assets.map((a) => (a.asset_kind === 'iot_node' ? a.cabinet_id : a.asset_id))
    if (cabinetIds.some((id) => id && !cabinetNames[id])) cabinetNames = yield call(loadCabinetNames)
    const today = getLocalTodayYmd()
    const unknown = assets.filter((item) => !item.next_maintenance_due)
    yield put(
      fetchDashboardMaintenanceSuccess({
        items: assets.filter((item) => isShownOnDashboard(item, today)),
        unknownCounts: {
          cabinet: unknown.filter((item) => item.asset_kind !== 'iot_node').length,
          iotNode: unknown.filter((item) => item.asset_kind === 'iot_node').length,
        },
        cabinetNames,
        orderStatuses,
      })
    )
  } catch (error: unknown) {
    yield put(fetchDashboardMaintenanceFailure(apiErrorMessage(error, 'Không tải được danh sách bảo dưỡng')))
  }
}

/** Phiếu hoặc lần bảo dưỡng vừa đổi trên web: cập nhật ngay, không chờ nhịp làm mới. Chưa mở Dashboard thì thôi. */
function* handleMaintenanceChanged() {
  const isLoaded: boolean = yield select((state: MaintenanceStateSlice) => state.dashboard.maintenance.isLoaded)
  if (isLoaded) yield put(fetchDashboardMaintenanceRequest())
}

type ApiErrorLike = {
  response?: {
    status?: number
    headers?: Record<string, string | undefined>
    data?: { error?: { code?: string; message?: string } }
  }
}

/** Câu báo lỗi khi gửi báo cáo PDF, theo mã lỗi của POST /statistics/report-email (drift DASHBOARD-REPORT-PDF). */
export function reportEmailErrorMessage(error: unknown): string {
  const response = (error as ApiErrorLike)?.response
  const status = response?.status
  const code = response?.data?.error?.code

  if (code === 'NO_REPORT_RECIPIENT') {
    return 'Xã chưa có tài khoản cấp trên đang hoạt động để nhận báo cáo.'
  }
  if (code === 'REPORT_FILE_TOO_LARGE' || status === 413) {
    return 'File báo cáo vượt quá 5 MB. Hãy lọc theo một tuyến rồi xuất lại.'
  }
  if (code === 'UNSUPPORTED_MEDIA_TYPE' || status === 415) {
    return 'File báo cáo không phải PDF hợp lệ. Vui lòng xuất lại báo cáo.'
  }
  if (code === 'SEGMENT_NOT_ACCESSIBLE' || code === 'SEGMENT_NOT_FOUND') {
    return 'Tuyến đang lọc không còn thuộc địa bàn của bạn. Hãy chọn lại tuyến rồi gửi lại.'
  }
  if (status === 429) {
    const seconds = Number(response?.headers?.['retry-after'])
    const wait = Number.isFinite(seconds) && seconds > 0 ? ` sau khoảng ${Math.ceil(seconds / 60)} phút` : ' sau'
    return `Bạn đã gửi báo cáo quá nhiều lần. Vui lòng thử lại${wait}.`
  }
  if (code === 'MAIL_SEND_FAILED' || status === 502) {
    return 'Máy chủ email chưa gửi được báo cáo. Vui lòng thử lại sau.'
  }
  return apiErrorMessage(error, 'Không gửi được báo cáo. Vui lòng thử lại.')
}

export function* handleSendReportEmail(action: ReturnType<typeof sendReportEmailRequest>) {
  const { file, fileName, target, segmentId, note } = action.payload
  try {
    const result: ReportEmailResult = yield call(sendDashboardReportEmail, {
      file,
      fileName,
      target,
      segmentId,
      note: note.trim(),
    })
    yield put(sendReportEmailSuccess(result))
    toast.success(`Đã nhận báo cáo, đang gửi tới ${result.pending_count} người.`)
  } catch (error) {
    const message = reportEmailErrorMessage(error)
    yield put(sendReportEmailFailure(message))
    toast.error(message)
  }
}

const EMAIL_POLL_MS = 2000
const EMAIL_POLL_TIMES = 30

/** Theo dõi báo cáo đã xếp hàng tới khi gửi xong; đóng hộp thoại hay gửi lần khác thì dừng */
export function* followReportEmail(action: ReturnType<typeof sendReportEmailSuccess>) {
  let result = action.payload
  for (let i = 0; i < EMAIL_POLL_TIMES && result.pending_count > 0; i++) {
    yield delay(EMAIL_POLL_MS)
    try {
      result = yield call(fetchReportEmailStatus, result.dispatch_id)
    } catch {
      continue
    }
    yield put(reportEmailProgress(result))
  }
  if (result.pending_count > 0) return
  const failed = result.recipients.filter((r) => r.status === 'failed').map((r) => r.display_name || '-')
  if (failed.length > 0) toast.warning(`Đã gửi ${result.sent_count} thư, chưa gửi được tới: ${failed.join(', ')}.`)
  else toast.success(`Đã gửi xong ${result.sent_count} thư.`)
}

function* watchReportEmail(action: ReturnType<typeof sendReportEmailSuccess>) {
  yield race({ done: call(followReportEmail, action), closed: take(resetReportEmail.type) })
}

export function* handleReportSchedule(
  action: ReturnType<typeof fetchReportScheduleRequest> | ReturnType<typeof saveReportScheduleRequest>
) {
  const saving = saveReportScheduleRequest.match(action)
  try {
    const schedule: ReportSchedule = saving
      ? yield call(saveReportSchedule, action.payload)
      : yield call(fetchReportSchedule)
    yield put(reportScheduleSuccess(schedule))
    if (saving) toast.success('Đã lưu lịch gửi báo cáo.')
  } catch (error) {
    yield put(reportScheduleFailure())
    if (saving) toast.error(apiErrorMessage(error, 'Không lưu được lịch gửi. Vui lòng thử lại.'))
  }
}

export default function* dashboardSaga() {
  yield takeLatest(sendReportEmailSuccess.type, watchReportEmail)
  yield takeLatest([fetchReportScheduleRequest.type, saveReportScheduleRequest.type], handleReportSchedule)
  yield takeLatest(fetchDashboardDataRequest.type, handleFetchDashboardData)
  // Nhịp 5 giây: lượt trước chưa xong thì bỏ qua nhịp mới. Huỷ lượt cũ thì API chậm hơn một nhịp là không bao giờ cập nhật
  yield takeLeading(fetchDashboardIotRequest.type, handleFetchDashboardIot)
  yield takeLatest(fetchCitizenScreeningRequest.type, handleFetchCitizenScreening)
  yield takeLatest(fetchCitizenPoleRequest.type, handleFetchCitizenPole)
  yield takeLatest([createWorkOrderSuccess.type, rejectFaultSuccess.type], refreshCitizenScreening)
  yield takeLatest(fetchRepairSlaRequest.type, handleFetchRepairSla)
  yield takeLatest(fetchOpenOrdersRequest.type, handleFetchOpenOrders)
  yield takeLatest(fetchReportScopeRequest.type, handleFetchReportScope)
  yield takeLatest(fetchUnknownPolesRequest.type, handleFetchUnknownPoles)
  yield takeLatest(fetchUnknownPoleListRequest.type, handleFetchUnknownPoleList)
  yield takeLatest(createWorkOrderSuccess.type, handleWorkOrderCreated)
  yield takeLatest(fetchDashboardMaintenanceRequest.type, handleFetchDashboardMaintenance)
  yield takeLatest(
    [
      dashboardMaintenanceChanged.type,
      createWorkOrderSuccess.type,
      verifyWorkOrderSuccess.type,
      returnWorkOrderSuccess.type,
      cancelWorkOrderSuccess.type,
    ],
    handleMaintenanceChanged
  )
  yield takeLatest(fetchReportPeriodRequest.type, handleFetchReportPeriod)
  yield takeLeading(sendReportEmailRequest.type, handleSendReportEmail)
}
