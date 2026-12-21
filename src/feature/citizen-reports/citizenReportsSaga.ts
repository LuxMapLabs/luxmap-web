import { all, call, put, takeLatest } from 'redux-saga/effects'
import { toast } from 'sonner'
import {
  citizenReportsAPI,
  CitizenReportsListParams,
} from './citizenReportsAPI'
import {
  fetchReportsRequest,
  fetchReportsSuccess,
  fetchReportsFailure,
  fetchPendingCountRequest,
  fetchPendingCountSuccess,
  fetchReportDetailRequest,
  fetchReportDetailSuccess,
  fetchReportDetailFailure,
  acceptReportRequest,
  acceptReportSuccess,
  acceptReportFailure,
  mergeReportRequest,
  mergeReportSuccess,
  mergeReportFailure,
  rejectReportRequest,
  rejectReportSuccess,
  rejectReportFailure,
  fetchFaultPhotosRequest,
  fetchFaultPhotosSuccess,
  fetchFaultPhotosFailure,
  fetchPoleReportsRequest,
  fetchPoleReportsSuccess,
  fetchPoleReportsFailure,
} from './citizenReportsSlice'
import type {
  CitizenReportItemPagedResult,
  CitizenReportDetail,
} from '../../types/citizen-reports/citizen-reports'

// 1. Worker fetch toàn bộ danh sách phản ánh công dân (hỗ trợ lọc client-side)
function* handleFetchReports(): Generator<unknown, void, unknown> {
  try {
    const params: CitizenReportsListParams = {
      status: 'pending,accepted,merged,rejected',
      page: 1,
      page_size: 200,
    }
    const result = (yield call(citizenReportsAPI.list, params)) as CitizenReportItemPagedResult

    yield put(
      fetchReportsSuccess({
        items: result.items || [],
        total: result.total || (result.items ? result.items.length : 0),
        page: 1,
        pageSize: 10,
      })
    )
  } catch (error: unknown) {
    const err = error as { response?: { data?: { message?: string; detail?: string } }; message?: string }
    const msg =
      err?.response?.data?.message ||
      err?.response?.data?.detail ||
      err?.message ||
      'Không thể tải danh sách phản ánh công dân.'
    yield put(fetchReportsFailure(msg))
    toast.error(msg)
  }
}

// 2. Worker fetch số lượng pending cho badge
function* handleFetchPendingCount(): Generator<unknown, void, unknown> {
  try {
    const result = (yield call(citizenReportsAPI.list, {
      status: 'pending',
      page: 1,
      page_size: 1,
    })) as CitizenReportItemPagedResult
    yield put(fetchPendingCountSuccess(result.total || 0))
  } catch {
    // Silent fail cho badge để không làm gián đoạn UI
  }
}

// 3. Worker fetch chi tiết phản ánh
function* handleFetchReportDetail(
  action: ReturnType<typeof fetchReportDetailRequest>
): Generator<unknown, void, unknown> {
  try {
    const detail = (yield call(citizenReportsAPI.detail, action.payload)) as CitizenReportDetail
    yield put(fetchReportDetailSuccess(detail))
  } catch (error: unknown) {
    const err = error as { response?: { data?: { message?: string; detail?: string } }; message?: string }
    const msg =
      err?.response?.data?.message ||
      err?.response?.data?.detail ||
      err?.message ||
      'Không thể tải chi tiết phản ánh công dân.'
    yield put(fetchReportDetailFailure(msg))
    toast.error(msg)
  }
}

// Sự cố không mang mã phản ánh: lọc phản ánh của cột theo fault_id. Danh sách mặc định chỉ trả pending nên phải hỏi đủ trạng thái.
function* handleFetchFaultPhotos(
  action: ReturnType<typeof fetchFaultPhotosRequest>
): Generator<unknown, void, unknown> {
  const { faultId, poleId } = action.payload
  try {
    const page = (yield call(citizenReportsAPI.list, {
      pole_id: poleId,
      status: 'pending,accepted,merged,rejected',
      page_size: 200,
    })) as CitizenReportItemPagedResult
    const ids = (page.items || []).filter((r) => r.fault_id === faultId).map((r) => r.report_id || '')
    const reports = (yield all(ids.filter(Boolean).map((id) => call(citizenReportsAPI.detail, id)))) as CitizenReportDetail[]
    yield put(fetchFaultPhotosSuccess({ faultId, reports }))
  } catch {
    yield put(fetchFaultPhotosFailure({ faultId, error: 'Không tải được ảnh người dân gửi.' }))
  }
}

// Báo cáo của một cột theo trạng thái: Dashboard dùng để mở popup duyệt tại chỗ
function* handleFetchPoleReports(
  action: ReturnType<typeof fetchPoleReportsRequest>
): Generator<unknown, void, unknown> {
  const { poleId, statuses } = action.payload
  try {
    const page = (yield call(citizenReportsAPI.list, {
      pole_id: poleId,
      status: statuses.join(','),
      page_size: 200,
    })) as CitizenReportItemPagedResult
    yield put(fetchPoleReportsSuccess({ poleId, items: page.items || [] }))
  } catch {
    yield put(fetchPoleReportsFailure({ poleId, error: 'Không tải được báo cáo của cột này.' }))
  }
}

// 4. Worker xử lý Chấp thuận (Accept)
function* handleAcceptReport(
  action: ReturnType<typeof acceptReportRequest>
): Generator<unknown, void, unknown> {
  const { reportId, data } = action.payload
  try {
    const updated = (yield call(citizenReportsAPI.accept, reportId, data)) as CitizenReportDetail
    yield put(acceptReportSuccess(updated))
    toast.success('Đã chấp thuận phản ánh và tạo sự cố chiếu sáng thành công!')
    // Tải lại danh sách và badge
    yield put(fetchReportsRequest())
    yield put(fetchPendingCountRequest())
  } catch (error: unknown) {
    const err = error as {
      response?: {
        status?: number
        data?: { code?: string; detail?: string; message?: string }
      }
      message?: string
    }
    const status = err?.response?.status
    const errorData = err?.response?.data

    if (status === 409) {
      if (errorData?.code === 'CITIZEN_REPORT_CHANGED' || errorData?.detail?.includes('changed')) {
        toast.warning(
          'Nội dung phản ánh vừa có thêm lượt gửi mới từ người dân. Đang tự động cập nhật lại thông tin...'
        )
        yield put(fetchReportDetailRequest(reportId))
        yield put(acceptReportFailure('Dữ liệu đã thay đổi, vui lòng kiểm tra lại.'))
        return
      }

      if (errorData?.code === 'POLE_LOCATION_REQUIRED') {
        const msg = 'Cột đèn này chưa có GPS nên chưa duyệt được phản ánh. Vui lòng gắn vị trí cho cột trước.'
        toast.error(msg)
        yield put(acceptReportFailure(msg))
        return
      }

      if (errorData?.code === 'OPEN_FAULT_EXISTS' || errorData?.detail?.includes('already has open fault')) {
        const msg = 'Cột đèn này đã có sự cố mở cùng loại. Vui lòng chuyển sang tính năng Gộp (Merge)!'
        toast.error(msg)
        yield put(acceptReportFailure(msg))
        return
      }
    }

    const msg =
      errorData?.message ||
      errorData?.detail ||
      err?.message ||
      'Không thể chấp thuận phản ánh công dân.'
    yield put(acceptReportFailure(msg))
    toast.error(msg)
  }
}

// 5. Worker xử lý Gộp (Merge)
function* handleMergeReport(
  action: ReturnType<typeof mergeReportRequest>
): Generator<unknown, void, unknown> {
  const { reportId, data } = action.payload
  try {
    const updated = (yield call(citizenReportsAPI.merge, reportId, data)) as CitizenReportDetail
    yield put(mergeReportSuccess(updated))
    toast.success('Đã gộp phản ánh vào sự cố đang mở thành công!')
    // Tải lại danh sách và badge
    yield put(fetchReportsRequest())
    yield put(fetchPendingCountRequest())
  } catch (error: unknown) {
    const err = error as {
      response?: {
        status?: number
        data?: { code?: string; detail?: string; message?: string }
      }
      message?: string
    }
    const status = err?.response?.status
    const errorData = err?.response?.data

    if (status === 409 && (errorData?.code === 'CITIZEN_REPORT_CHANGED' || errorData?.detail?.includes('changed'))) {
      toast.warning(
        'Nội dung phản ánh vừa có thêm lượt gửi mới từ người dân. Đang tự động cập nhật lại thông tin...'
      )
      yield put(fetchReportDetailRequest(reportId))
      yield put(mergeReportFailure('Dữ liệu đã thay đổi, vui lòng kiểm tra lại.'))
      return
    }

    const msg =
      errorData?.message ||
      errorData?.detail ||
      err?.message ||
      'Không thể gộp phản ánh công dân.'
    yield put(mergeReportFailure(msg))
    toast.error(msg)
  }
}

// 6. Worker xử lý Từ chối (Reject)
function* handleRejectReport(
  action: ReturnType<typeof rejectReportRequest>
): Generator<unknown, void, unknown> {
  const { reportId, data } = action.payload
  try {
    const updated = (yield call(citizenReportsAPI.reject, reportId, data)) as CitizenReportDetail
    yield put(rejectReportSuccess(updated))
    toast.success('Đã từ chối phản ánh công dân thành công.')
    // Tải lại danh sách và badge
    yield put(fetchReportsRequest())
    yield put(fetchPendingCountRequest())
  } catch (error: unknown) {
    const err = error as {
      response?: {
        status?: number
        data?: { code?: string; detail?: string; message?: string }
      }
      message?: string
    }
    const status = err?.response?.status
    const errorData = err?.response?.data

    if (status === 409 && (errorData?.code === 'CITIZEN_REPORT_CHANGED' || errorData?.detail?.includes('changed'))) {
      toast.warning(
        'Nội dung phản ánh vừa có thêm lượt gửi mới từ người dân. Đang tự động cập nhật lại thông tin...'
      )
      yield put(fetchReportDetailRequest(reportId))
      yield put(rejectReportFailure('Dữ liệu đã thay đổi, vui lòng kiểm tra lại.'))
      return
    }

    const msg =
      errorData?.message ||
      errorData?.detail ||
      err?.message ||
      'Không thể từ chối phản ánh công dân.'
    yield put(rejectReportFailure(msg))
    toast.error(msg)
  }
}

export function* citizenReportsSaga() {
  yield takeLatest(fetchReportsRequest.type, handleFetchReports)
  yield takeLatest(fetchPendingCountRequest.type, handleFetchPendingCount)
  yield takeLatest(fetchReportDetailRequest.type, handleFetchReportDetail)
  yield takeLatest(fetchFaultPhotosRequest.type, handleFetchFaultPhotos)
  yield takeLatest(fetchPoleReportsRequest.type, handleFetchPoleReports)
  yield takeLatest(acceptReportRequest.type, handleAcceptReport)
  yield takeLatest(mergeReportRequest.type, handleMergeReport)
  yield takeLatest(rejectReportRequest.type, handleRejectReport)
}
