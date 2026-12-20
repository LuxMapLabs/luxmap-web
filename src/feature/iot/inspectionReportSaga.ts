import { all, call, put, takeEvery, takeLatest } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import type { IotInspectionReportItem, IotInspectionReportItemPagedResult } from '../../types/iot/inspection-reports'
import { extractApiErrorMessage } from '../work-schedule/workScheduleSaga'
import { inspectionReportAPI } from './inspectionReportAPI'
import {
  completeInspectionReportFailure,
  completeInspectionReportRequest,
  completeInspectionReportSuccess,
  fetchInspectionReportFailure,
  fetchInspectionReportRequest,
  fetchInspectionReportSuccess,
  fetchInspectionReportsFailure,
  fetchInspectionReportsRequest,
  fetchInspectionReportsSuccess,
} from './inspectionReportSlice'

const apiErrorCode = (error: unknown): string | undefined =>
  (error as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code

/** Đọc hết các trang: backend không lọc theo trạng thái nên báo cáo cũ còn chờ có thể nằm ở trang sau */
function* handleFetchReports() {
  try {
    const items: IotInspectionReportItem[] = []
    for (let page = 1; ; page += 1) {
      const res: IotInspectionReportItemPagedResult = yield call(inspectionReportAPI.getMeasurementReports, page)
      const pageItems = res.items ?? []
      items.push(...pageItems)
      if (pageItems.length === 0 || items.length >= (res.total ?? 0)) break
    }
    yield put(fetchInspectionReportsSuccess(items))
  } catch (error: unknown) {
    yield put(fetchInspectionReportsFailure(extractApiErrorMessage(error, 'Không thể tải báo cáo IoT đo sai.')))
  }
}

function* handleFetchReport(action: PayloadAction<string>) {
  const reportId = action.payload
  try {
    const report: IotInspectionReportItem = yield call(inspectionReportAPI.getReport, reportId)
    yield put(fetchInspectionReportSuccess({ reportId, report }))
  } catch (error: unknown) {
    const message =
      apiErrorCode(error) === 'IOT_INSPECTION_REPORT_NOT_FOUND'
        ? 'Không tìm thấy báo cáo này.'
        : extractApiErrorMessage(error, 'Không thể tải chi tiết báo cáo.')
    yield put(fetchInspectionReportFailure({ reportId, error: message }))
  }
}

function* handleCompleteReport(action: PayloadAction<{ reportId: string; note: string }>) {
  const { reportId, note } = action.payload
  try {
    const report: IotInspectionReportItem = yield call(inspectionReportAPI.completeReport, reportId, { note })
    yield put(completeInspectionReportSuccess({ reportId, report }))
    toast.success('Đã hoàn thành và báo lại Quản lý, kỹ sư.')
    // Thay lượt tải danh sách còn dở: kết quả của nó có thể là trước khi hoàn thành
    yield put(fetchInspectionReportsRequest())
  } catch (error: unknown) {
    const isOutdated = apiErrorCode(error) === 'IOT_INSPECTION_REPORT_NOT_ALLOWED'
    const message = isOutdated
      ? 'Phiếu kiểm tra đã bị trả lại hoặc hủy, hoặc sự cố đã đóng, nên không thể hoàn thành báo cáo này.'
      : extractApiErrorMessage(error, 'Không thể hoàn thành báo cáo trên máy chủ.')
    yield put(completeInspectionReportFailure({ reportId, error: message }))
    toast.error(message)
    if (isOutdated) {
      // Không dùng fetchInspectionReportRequest: người dùng có thể đã đóng báo cáo, action đó sẽ mở lại
      yield call(handleFetchReport, fetchInspectionReportRequest(reportId))
      yield put(fetchInspectionReportsRequest())
    }
  }
}

export default function* inspectionReportSaga() {
  yield all([
    takeLatest(fetchInspectionReportsRequest.type, handleFetchReports),
    takeLatest(fetchInspectionReportRequest.type, handleFetchReport),
    takeEvery(completeInspectionReportRequest.type, handleCompleteReport),
  ])
}
