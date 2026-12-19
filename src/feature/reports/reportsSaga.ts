import { call, put, takeLatest } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import { reportsAPI } from './reportsAPI'
import type { SuperiorReportItem } from '../../types/reports/report'
import {
  fetchReportsRequest,
  fetchReportsSuccess,
  fetchReportsFailure,
  openReportRequest,
  openReportDetailSuccess,
  openReportDetailFailure,
  type FetchReportsRequest,
} from './reportsSlice'

/** Tải danh sách lệnh công tác đã nghiệm thu của tháng đang chọn (loại công tác và từ khóa lọc ở trình duyệt) */
export function* handleFetchReports(action: PayloadAction<FetchReportsRequest>) {
  const { month, year, communeNames } = action.payload
  try {
    const reports: SuperiorReportItem[] = yield call(
      [reportsAPI, reportsAPI.getVerifiedReports],
      { taskKind: 'all', month, year },
      communeNames
    )
    yield put(fetchReportsSuccess(reports))
  } catch {
    yield put(fetchReportsFailure())
    toast.error('Không thể đồng bộ danh sách báo cáo từ máy chủ')
  }
}

/** Bổ sung chi tiết (ghi chú, mốc thời gian, ảnh hiện trường); lỗi thì giữ bản tóm tắt và cho tải lại */
export function* handleOpenReport(action: PayloadAction<SuperiorReportItem>) {
  try {
    const detail: SuperiorReportItem = yield call([reportsAPI, reportsAPI.getReportDetail], action.payload)
    yield put(openReportDetailSuccess(detail))
  } catch {
    yield put(openReportDetailFailure(action.payload.workOrderId))
  }
}

export default function* reportsSaga() {
  yield takeLatest(fetchReportsRequest.type, handleFetchReports)
  yield takeLatest(openReportRequest.type, handleOpenReport)
}
