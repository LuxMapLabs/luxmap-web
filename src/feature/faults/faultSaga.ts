import { all, call, put, takeEvery, takeLatest } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import { faultAPI, type GetFaultsFilter } from './faultAPI'
import type {
  FaultItem,
  FaultItemPagedResult,
  FaultAdminReportResult,
  FaultAdminReportState,
} from '../../types/faults/faults'
import { extractApiErrorMessage } from '../work-schedule/workScheduleSaga'
import { fetchDashboardDataRequest } from '../dashboard/dashboardSlice'
import { fetchFixtureStatusOrNull } from '../dashboard/dashboardAPI'
import { fetchAllPages } from '../assets/fetchAllPages'
import { fetchFaultyPoles } from '../map/faultyPoles'
import type { FaultyPole } from '../../utils/faults/faultyPoles'
import type { FixtureStatusStatistics } from '../../types/statistics/fixture-status'
import {
  fetchFaultListRequest,
  fetchFaultListSuccess,
  fetchFaultListFailure,
  fetchFaultyPolesRequest,
  fetchFaultyPolesSuccess,
  fetchFaultyPolesFailure,
  fetchFaultDetailsRequest,
  fetchFaultDetailsSuccess,
  rejectFaultRequest,
  rejectFaultSuccess,
  rejectFaultFailure,
  reportFaultToAdminRequest,
  reportFaultToAdminSuccess,
  reportFaultToAdminFailure,
  completeAdminReportRequest,
  completeAdminReportSuccess,
  completeAdminReportFailure,
  faultFilterKey,
} from './faultSlice'

/** Mã lỗi backend trong body `{ error: { code } }`; không có thì trả '' */
const apiErrorCode = (error: unknown): string => {
  const data = (error as { response?: { data?: { error?: unknown } } })?.response?.data
  const apiError = data?.error
  if (apiError && typeof apiError === 'object' && 'code' in apiError) {
    const code = (apiError as { code?: unknown }).code
    return typeof code === 'string' ? code : ''
  }
  return ''
}

/** Thông báo riêng cho các lỗi khi từ chối sự cố (WSR-6); mã khác dùng thông báo chung */
const REJECT_FAULT_MESSAGES: Record<string, string> = {
  FAULT_IN_ACTIVE_REPAIR:
    'Sự cố đang nằm trong phiếu sửa chữa chưa đóng nên không thể từ chối. Hủy phiếu sửa chữa trước nếu phiếu chưa bắt đầu.',
  INVALID_STATE_TRANSITION:
    'Sự cố đã vào sửa chữa hoặc không còn ở trạng thái cho phép từ chối. Đã tải lại dữ liệu mới nhất.',
  FAULT_REPORTED_TO_ADMIN:
    'Sự cố đã chuyển cho Admin xử lý nên không thể từ chối. Đã tải lại dữ liệu mới nhất.',
}

/** Thông báo riêng cho các lỗi khi báo lỗi phần cứng cho Admin */
const REPORT_TO_ADMIN_MESSAGES: Record<string, string> = {
  FAULT_ADMIN_NO_RECIPIENT: 'Chưa có Admin đang hoạt động để nhận báo cáo.',
  FAULT_ADMIN_REPORT_NOT_ALLOWED:
    'Sự cố không còn ở trạng thái cho phép báo Admin (đã đóng, đã phục hồi hoặc không phải lỗi phần cứng / mất kết nối). Đã tải lại dữ liệu mới nhất.',
  FAULT_NOT_FOUND: 'Không tìm thấy sự cố hoặc sự cố nằm ngoài phạm vi xã.',
}

/**
 * Tải danh sách sự cố cho một nơi dùng (key).
 * Kết quả của lượt tải cũ (đổi tuyến nhanh) bị reducer bỏ qua nhờ so filterKey.
 */
function* handleFetchFaultList(action: PayloadAction<{ key: string; filter: GetFaultsFilter }>) {
  const { key, filter } = action.payload
  const filterKey = faultFilterKey(filter)
  try {
    const res: FaultItemPagedResult = yield call([faultAPI, faultAPI.getFaults], filter)
    const items = res.items || []
    yield put(
      fetchFaultListSuccess({
        key,
        filterKey,
        faults: items,
        total: res.total ?? items.length,
      })
    )
  } catch (error: unknown) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tải danh sách sự cố từ máy chủ.')
    yield put(fetchFaultListFailure({ key, filterKey, error: errorMsg }))
  }
}

/** Cột mất sáng / sáng yếu của một tuyến và sự cố còn mở của tuyến; số cột chưa có GPS suy từ thống kê của backend */
function* handleFetchFaultyPoles(action: PayloadAction<string>) {
  const segmentId = action.payload
  try {
    const [poles, stats]: [FaultyPole[], FixtureStatusStatistics | null] = yield all([
      call(fetchFaultyPoles, segmentId),
      call(fetchFixtureStatusOrNull, { segment_id: segmentId }),
    ])
    if (!stats) throw new Error('fixture status')
    const total = stats.rows.reduce((sum, r) => sum + r.out + r.dim, 0)
    const faults: FaultItem[] =
      poles.length === 0
        ? []
        : yield* fetchAllPages<FaultItem>(({ page, page_size }) =>
            faultAPI.getFaults({ segment_id: segmentId, status: 'detected,confirmed,in_progress', page, page_size })
          )
    yield put(
      fetchFaultyPolesSuccess({ segmentId, poles, faults, unlocatedCount: Math.max(0, total - poles.length) })
    )
  } catch {
    yield put(fetchFaultyPolesFailure(segmentId))
  }
}

/** Tải chi tiết từng sự cố; mã nào lỗi thì đưa vào failedIds, không làm hỏng cả danh sách */
function* fetchOneFault(id: string) {
  try {
    const fault: FaultItem = yield call([faultAPI, faultAPI.getFaultDetail], id)
    return fault || null
  } catch {
    return null
  }
}

function* handleFetchFaultDetails(action: PayloadAction<string[]>) {
  const ids = action.payload
  const results: (FaultItem | null)[] = yield all(ids.map((id) => call(fetchOneFault, id)))
  const faults: FaultItem[] = []
  const failedIds: string[] = []
  results.forEach((fault, idx) => {
    if (fault) faults.push(fault)
    else failedIds.push(ids[idx])
  })
  yield put(fetchFaultDetailsSuccess({ requestKey: ids.join(','), faults, failedIds }))
}

/** Quản lý từ chối sự cố kèm lý do; xong thì tải lại dữ liệu dashboard */
function* handleRejectFault(action: PayloadAction<{ faultId: string; note: string }>) {
  const { faultId, note } = action.payload
  try {
    yield call([faultAPI, faultAPI.patchFault], faultId, { fault_status: 'rejected', note })
    yield put(rejectFaultSuccess(faultId))
    toast.success('Đã từ chối sự cố.')
    yield put(fetchDashboardDataRequest())
  } catch (error: unknown) {
    const code = apiErrorCode(error)
    const errorMsg =
      REJECT_FAULT_MESSAGES[code] || extractApiErrorMessage(error, 'Không thể từ chối sự cố trên máy chủ.')
    yield put(rejectFaultFailure(errorMsg))
    toast.error(errorMsg)
    // Trạng thái sự cố đã đổi ở nơi khác: tải lại để nút hiển thị đúng allowed_actions mới
    if (code in REJECT_FAULT_MESSAGES) {
      yield put(fetchDashboardDataRequest())
    }
  }
}

/** Quản lý báo lỗi phần cứng IoT cho Admin; gọi lại cùng sự cố thì BE trả lượt báo cũ */
function* handleReportFaultToAdmin(action: PayloadAction<{ faultId: string; note: string }>) {
  const { faultId, note } = action.payload
  try {
    const result: FaultAdminReportResult = yield call(
      [faultAPI, faultAPI.reportToAdmin],
      faultId,
      note ? { note } : {}
    )
    yield put(reportFaultToAdminSuccess(result))
    toast.success('Đã báo Admin về sự cố IoT.')
    // Tải lại để nhãn tiến độ trên bảng và thẻ đổi theo admin_report mới
    yield put(fetchDashboardDataRequest())
  } catch (error: unknown) {
    const code = apiErrorCode(error)
    const errorMsg =
      REPORT_TO_ADMIN_MESSAGES[code] || extractApiErrorMessage(error, 'Không thể gửi báo cáo cho Admin.')
    yield put(reportFaultToAdminFailure(errorMsg))
    toast.error(errorMsg)
    if (code === 'FAULT_ADMIN_REPORT_NOT_ALLOWED') {
      yield put(fetchDashboardDataRequest())
    }
  }
}

/** Thông báo riêng cho các lỗi khi Admin hoàn thành sự cố */
const COMPLETE_ADMIN_REPORT_MESSAGES: Record<string, string> = {
  FAULT_ADMIN_REPORT_NOT_ALLOWED: 'Sự cố chưa được báo Admin hoặc đã đóng.',
  FAULT_IN_ACTIVE_REPAIR: 'Sự cố đang thuộc phiếu sửa chữa chưa đóng nên chưa thể hoàn thành.',
  FAULT_NOT_FOUND: 'Không tìm thấy sự cố.',
}

/** Admin hoàn thành sự cố IoT đã được Quản lý báo */
function* handleCompleteAdminReport(action: PayloadAction<{ faultId: string; note: string }>) {
  const { faultId, note } = action.payload
  try {
    const report: FaultAdminReportState = yield call(
      [faultAPI, faultAPI.completeAdminReport],
      faultId,
      note ? { note } : {}
    )
    yield put(completeAdminReportSuccess({ faultId, report }))
    toast.success('Đã hoàn thành sự cố và báo lại Quản lý.')
  } catch (error: unknown) {
    const errorMsg =
      COMPLETE_ADMIN_REPORT_MESSAGES[apiErrorCode(error)] ||
      extractApiErrorMessage(error, 'Không thể hoàn thành sự cố trên máy chủ.')
    yield put(completeAdminReportFailure(errorMsg))
    toast.error(errorMsg)
  }
}

export default function* faultSaga() {
  yield all([
    takeEvery(fetchFaultListRequest.type, handleFetchFaultList),
    takeEvery(fetchFaultyPolesRequest.type, handleFetchFaultyPoles),
    takeLatest(fetchFaultDetailsRequest.type, handleFetchFaultDetails),
    takeLatest(rejectFaultRequest.type, handleRejectFault),
    takeLatest(reportFaultToAdminRequest.type, handleReportFaultToAdmin),
    takeLatest(completeAdminReportRequest.type, handleCompleteAdminReport),
  ])
}
