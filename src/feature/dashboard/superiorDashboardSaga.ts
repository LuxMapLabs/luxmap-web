import { call, put, takeLatest, takeLeading } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import { downloadStatisticsCsv, fetchWorkOrderStatisticsOrNull, ON_TIME_TASK_KINDS } from './dashboardAPI'
import { screeningWindow } from '../../utils/dashboard/citizenScreening'
import type { WorkOrderStatusStatistics } from '../../types/statistics/work-orders'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'
import {
  exportSuperiorCsvRequest,
  fetchSuperiorWorkOrdersRequest,
  fetchSuperiorWorkOrdersSuccess,
  type SuperiorCsvExportRequest,
  type StatisticsCsvType,
} from './superiorDashboardSlice'

const toDateOnly = (d: Date) => d.toISOString().split('T')[0]

/** Khoảng ngày [from, to] của chu kỳ thống kê tính lùi từ hôm nay */
function periodRange(periodDays: number): { from: string; to: string } {
  const today = new Date()
  const fromDate = new Date()
  fromDate.setDate(today.getDate() - periodDays)
  return { from: toDateOnly(fromDate), to: toDateOnly(today) }
}

/** Phiếu công tác theo loại trong 30 đêm gần nhất, cùng kỳ với các số còn lại */
export function* handleFetchSuperiorWorkOrders(action: ReturnType<typeof fetchSuperiorWorkOrdersRequest>) {
  const stats: WorkOrderStatusStatistics | null = yield call(fetchWorkOrderStatisticsOrNull, {
    ...screeningWindow(new Date()),
    segment_id: action.payload ?? undefined,
    group_by: 'task_kind',
  })
  yield put(fetchSuperiorWorkOrdersSuccess(stats))
}

/** Tải lần lượt các báo cáo CSV đã chọn (mỗi báo cáo một file) */
export function* handleExportSuperiorCsv(action: PayloadAction<SuperiorCsvExportRequest>) {
  const { types, communeId, communeCode, segmentId, periodDays } = action.payload
  const todayStr = toDateOnly(new Date())
  const toastId = toast.loading(`Đang tải báo cáo 1/${types.length}...`)
  const failed: StatisticsCsvType[] = []

  for (const [index, type] of types.entries()) {
    toast.loading(`Đang tải báo cáo ${index + 1}/${types.length}...`, { id: toastId })
    const params: Record<string, string | number> = { commune_id: communeId }
    if (segmentId) params.segment_id = segmentId
    if (type === 'warranty') params.within_days = WARRANTY_EXPIRING_WITHIN_DAYS
    if (type === 'repair-timeliness' || type === 'citizen-feedback' || type === 'work-orders') {
      const range = periodRange(periodDays)
      params.from = range.from
      params.to = range.to
    }
    if (type === 'repair-timeliness') params.task_kind = ON_TIME_TASK_KINDS
    try {
      yield call(downloadStatisticsCsv, type, params, `${type}-${communeCode}-${todayStr}.csv`)
    } catch {
      failed.push(type)
    }
  }

  if (failed.length === 0) {
    toast.success(`Đã tải ${types.length} báo cáo CSV`, { id: toastId })
  } else if (failed.length === types.length) {
    toast.error('Không thể xuất file CSV từ máy chủ', { id: toastId })
  } else {
    toast.warning(`Đã tải ${types.length - failed.length}/${types.length} báo cáo, lỗi: ${failed.join(', ')}`, {
      id: toastId,
    })
  }
}

export default function* superiorDashboardSaga() {
  yield takeLatest(fetchSuperiorWorkOrdersRequest.type, handleFetchSuperiorWorkOrders)
  yield takeLeading(exportSuperiorCsvRequest.type, handleExportSuperiorCsv)
}
