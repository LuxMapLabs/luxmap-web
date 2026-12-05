import { all, call, put, select, takeLatest, takeLeading } from 'redux-saga/effects'
import { toast } from 'sonner'
import { ALL_FAULT_DATA_SOURCES } from '../../constants/enums'
import {
  fetchSegmentsList,
  fetchWarrantyStatistics,
  fetchFaultsList,
  fetchFixtureStatusStatistics,
  fetchDashboardPoles,
  fetchDashboardUnlocatedPoles,
  fetchBusyGpsPoleIds,
  fetchCitizenScreeningStatistics,
  sendDashboardReportEmail,
} from './dashboardAPI'
import type { ReportEmailResult } from '../../types/statistics/report-email'
import { apiErrorMessage } from '../../utils/iot/apiError'
import type { SegmentListItem } from '../../types/assets/segments'
import type { WarrantyList } from '../../types/statistics/warranty'
import { fetchAllWarranty } from './warrantyPaging'
import type { FaultItem } from '../../types/faults/faults'
import type { FixtureStatusStatistics } from '../../types/statistics/fixture-status'
import type { PoleListItem, PoleListItemPagedResult } from '../../types/assets/poles'
import type { IotDiagnosticSummaryItem } from '../../types/iot/diagnostics'
import type { IotServerStatus } from '../../types/iot/servers'
import type { IotFeederHistorySample, IotFeederHistoryResult } from '../../types/iot/feeders'
import type { RootState } from '../../redux/store'
import type { CitizenScreeningStatistics } from '../../types/statistics/citizen-screening'
import { screeningWindow } from '../../utils/dashboard/citizenScreening'
import iotAPI from '../iot/iotAPI'
import {
  fetchDashboardDataRequest,
  fetchDashboardDataSuccess,
  fetchDashboardDataFailure,
  fetchDashboardIotRequest,
  fetchDashboardIotSuccess,
  updateFaultsListSuccess,
  fetchFeederHistoryRequest,
  fetchFeederHistorySuccess,
  fetchCitizenScreeningRequest,
  fetchCitizenScreeningSuccess,
  sendReportEmailRequest,
  sendReportEmailSuccess,
  sendReportEmailFailure,
} from './dashboardSlice'

async function fetchIotSummarySafe(): Promise<IotDiagnosticSummaryItem[]> {
  try {
    const res = await iotAPI.getDiagnosticsSummary({ page: 1, page_size: 200 })
    return res.items || []
  } catch {
    return []
  }
}

async function fetchIotServersSafe(): Promise<IotServerStatus[]> {
  try {
    return (await iotAPI.getServers()) || []
  } catch {
    return []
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
 * Worker Saga tải toàn bộ dữ liệu Dashboard (Tuyến đường, Bảo hành <= 30 ngày, Danh sách sự cố, Tổng hợp IoT)
 */
function* handleFetchDashboardData() {
  try {
    const [
      segments,
      warrantyRes,
      faultsRes,
      fixtureStatusRes,
      poles,
      unlocatedPolesRes,
      busyGpsPoleIds,
      iotSummary,
      iotServers,
    ]: [
      SegmentListItem[],
      WarrantyList,
      FaultItem[],
      FixtureStatusStatistics,
      PoleListItem[],
      PoleListItemPagedResult,
      string[],
      IotDiagnosticSummaryItem[],
      IotServerStatus[]
    ] = yield all([
      call(fetchSegmentsList),
      call(fetchAllWarranty, (paging: { page: number; page_size: number }) =>
        fetchWarrantyStatistics({ within_days: 30, status: 'expired,expiring', ...paging })
      ),
      call(fetchFaultsList, {
        sort: '-detected_at',
        page_size: 100,
        data_source: ALL_FAULT_DATA_SOURCES,
      }),
      call(fetchFixtureStatusStatistics, { group_by: 'segment' }),
      call(fetchDashboardPoles),
      call(fetchDashboardUnlocatedPoles),
      call(fetchBusyGpsPoleIds),
      call(fetchIotSummarySafe),
      call(fetchIotServersSafe),
    ])

    const validWarrantyItems = (warrantyRes?.items || []).filter(
      (i) => i.days_remaining != null && i.days_remaining <= 30
    )

    const finalWarranty: WarrantyList = {
      ...warrantyRes,
      total: validWarrantyItems.length,
      items: validWarrantyItems,
    }

    const poleList = poles || []
    const isMissingGps = (pole: PoleListItem) =>
      !pole.location ||
      typeof pole.location.lat !== 'number' ||
      typeof pole.location.lng !== 'number'

    const busySet = new Set(busyGpsPoleIds || [])
    const rawUnlocatedItems = (unlocatedPolesRes?.items || []).filter(isMissingGps)
    const allUnlocatedItems =
      rawUnlocatedItems.length > 0 ? rawUnlocatedItems : poleList.filter(isMissingGps)
    const fallbackUnlocatedItems = allUnlocatedItems.filter(
      (pole) => !pole.pole_id || !busySet.has(pole.pole_id)
    )

    const unlocatedPoleSegments = fallbackUnlocatedItems.map((pole) => pole.segment_id ?? null)
    const rawUnlocatedTotal =
      typeof unlocatedPolesRes?.total === 'number' && unlocatedPolesRes.total > 0
        ? unlocatedPolesRes.total
        : allUnlocatedItems.length
    const polesCapped =
      rawUnlocatedTotal > allUnlocatedItems.length || allUnlocatedItems.length >= 200

    yield put(
      fetchDashboardDataSuccess({
        segments: segments || [],
        warranty: finalWarranty,
        faults: faultsRes || [],
        fixtureStatusRows: fixtureStatusRes?.rows || [],
        iotSummary: iotSummary || [],
        iotServers: iotServers || [],
        segmentFeederMap: buildSegmentFeederMap(poleList),
        unlocatedPoles: fallbackUnlocatedItems,
        unlocatedPoleSegments,
        polesCapped,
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
    IotDiagnosticSummaryItem[],
    IotServerStatus[],
    FaultItem[],
    PoleListItemPagedResult,
    string[]
  ] = yield all([
    call(fetchIotSummarySafe),
    call(fetchIotServersSafe),
    call(fetchFaultsList, {
      sort: '-detected_at',
      page_size: 100,
      data_source: ALL_FAULT_DATA_SOURCES,
    }),
    call(fetchDashboardUnlocatedPoles),
    call(fetchBusyGpsPoleIds),
  ])

  const isMissingGps = (pole: PoleListItem) =>
    !pole.location ||
    typeof pole.location.lat !== 'number' ||
    typeof pole.location.lng !== 'number'

  const busySet = new Set(busyGpsPoleIds || [])
  const rawUnlocatedItems = (unlocatedPolesRes?.items || []).filter(isMissingGps)
  const unlocatedPoles = rawUnlocatedItems.filter(
    (pole) => !pole.pole_id || !busySet.has(pole.pole_id)
  )
  const unlocatedPoleSegments = unlocatedPoles.map((pole) => pole.segment_id ?? null)
  const rawUnlocatedTotal =
    typeof unlocatedPolesRes?.total === 'number' && unlocatedPolesRes.total > 0
      ? unlocatedPolesRes.total
      : rawUnlocatedItems.length
  const polesCapped =
    rawUnlocatedTotal > rawUnlocatedItems.length || rawUnlocatedItems.length >= 200

  yield put(
    fetchDashboardIotSuccess({
      iotSummary,
      iotServers,
      unlocatedPoles,
      unlocatedPoleSegments,
      polesCapped,
    })
  )
  if (faults) {
    yield put(updateFaultsListSuccess(faults))
  }
}


function* handleFetchFeederHistory(action: ReturnType<typeof fetchFeederHistoryRequest>) {
  const requestedFeederId = action.payload
  try {
    const res: IotFeederHistoryResult = yield call(
      iotAPI.getFeederElectricalHistory,
      requestedFeederId,
      { page: 1, page_size: 20, sort_by: 'measured_at' }
    )
    const activeFeederId: string | null = yield select(
      (state: RootState) => state.dashboard.selectedFeederId
    )
    if (activeFeederId && activeFeederId !== requestedFeederId) {
      return
    }
    const items: IotFeederHistorySample[] = [...(res?.items || [])].sort((a, b) => {
      const ta = Date.parse(a.measured_at || a.received_at || '')
      const tb = Date.parse(b.measured_at || b.received_at || '')
      if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb
      return 0
    })
    yield put(fetchFeederHistorySuccess(items))
  } catch {
    const activeFeederId: string | null = yield select(
      (state: RootState) => state.dashboard.selectedFeederId
    )
    if (!activeFeederId || activeFeederId === requestedFeederId) {
      const existing: IotFeederHistorySample[] = yield select(
        (state: RootState) => state.dashboard.selectedFeederHistory
      )
      yield put(fetchFeederHistorySuccess(existing))
    }
  }
}

function* handleFetchCitizenScreening(action: ReturnType<typeof fetchCitizenScreeningRequest>) {
  const stats: CitizenScreeningStatistics | null = yield call(fetchCitizenScreeningStatistics, {
    ...screeningWindow(new Date()),
    segment_id: action.payload ?? undefined,
  })
  yield put(fetchCitizenScreeningSuccess(stats))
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

    const sentNames = result.recipients
      .filter((r) => r.status === 'sent')
      .map((r) => r.display_name || '-')
      .join(', ')
    if (result.failed_count > 0) {
      const failedNames = result.recipients
        .filter((r) => r.status === 'failed')
        .map((r) => r.display_name || '-')
        .join(', ')
      toast.warning(`Đã gửi ${result.sent_count} thư, chưa gửi được tới: ${failedNames}.`)
    } else {
      toast.success(`Đã gửi báo cáo tới: ${sentNames}.`)
    }
  } catch (error) {
    const message = reportEmailErrorMessage(error)
    yield put(sendReportEmailFailure(message))
    toast.error(message)
  }
}

export default function* dashboardSaga() {
  yield takeLatest(fetchDashboardDataRequest.type, handleFetchDashboardData)
  yield takeLatest(fetchDashboardIotRequest.type, handleFetchDashboardIot)
  yield takeLatest(fetchFeederHistoryRequest.type, handleFetchFeederHistory)
  yield takeLatest(fetchCitizenScreeningRequest.type, handleFetchCitizenScreening)
  yield takeLeading(sendReportEmailRequest.type, handleSendReportEmail)
}
