import { channel, type Channel, type Task } from 'redux-saga'
import { all, call, cancel, fork, put, select, take, takeLatest, takeLeading } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import { mapAPI } from '../map/mapAPI'
import type { PolePropertiesFeatureCollection } from '../../types/map/poles'
import { workScheduleAPI, type GetWorkOrdersFilter } from './workScheduleAPI'
import type {
  WorkOrderItemPagedResult,
  WorkOrderAssigneePagedResult,
  WorkOrderAssignee,
  WorkOrderDetail,
  CreateWorkOrderRequest,
  PatchWorkOrderRequest,
  FollowUpWorkOrderRequest,
  EvidenceItem,
  WorkOrderPolePagedResult,
  WorkOrderAssetItemPagedResult,
  PolePhotoItemPagedResult,
  PolePhotoItem,
  PolePhotoDecisionRequest,
  AutoDispatchPreview,
  SchedulingSuggestionItem,
} from '../../types/workorders/orders'
import type { SchedulingSuggestionKind } from '../../types/common/enums'
import { fetchFaultsList, fetchSegmentsList } from '../dashboard/dashboardAPI'
import type { SurveyRecurringItemPagedResult } from '../../types/survey-schedules/recurring'

import { executeSave, type SaveOp, type SaveResult } from '../../utils/work-schedule/recurringGrid'
import { createInBatches, DISPATCH_TASK_KINDS } from '../../utils/work-schedule/autoDispatch'
import type { FaultItem } from '../../types/faults/faults'
import { faultAPI } from '../faults/faultAPI'
import { fetchAllPages } from '../assets/fetchAllPages'
import { SurveyNotReadyError } from '../../utils/work-schedule/surveyReport'
import { formatYmdToVi } from '../../utils/work-schedule/scheduleRules'
import { buildSurveyConflicts, surveyConflictSegmentIds, surveyFaultTargets } from '../../utils/work-schedule/surveyPreview'
import type { RootState } from '../../redux/rootReducer'
import { fetchDashboardDataRequest } from '../dashboard/dashboardSlice'
import type { SegmentListItem, SegmentDetail } from '../../types/assets/segments'
import type { SetPoleLocationRequest, PoleListItem, PoleListItemPagedResult } from '../../types/assets/poles'
import { fetchAssetsRequest, fetchMaintenanceTargetsRequest } from '../assets/assetSlice'
import assetAPI from '../assets/assetAPI'
import { fetchMapLayersRequest } from '../map/mapSlice'
import { isSameLine, orderedPolesOfSegment } from '../../utils/gis-map/segmentPoleOrder'
import { calculateRouteLengthMeters, parseLineStringWkt } from '../../utils/gis-map/routeUtils'
import { lineToWkt } from '../../utils/gis-map/roadRouting'
import {
  buildInitialRoute,
  checkGpsRoute,
  gpsIssueMessage,
  isBlockingIssue,
  isGpsReportChanged,
  isStoredLineChanged,
  nearbyOtherSegmentPoles,
  routeLine,
  withSegmentLabel,
  type GpsRouteNode,
  type LngLat,
} from '../../utils/work-schedule/gpsReportRoute'
import {
  fetchWorkOrdersRequest,
  fetchWorkOrdersSuccess,
  fetchSegmentNamesSuccess,
  fetchSegmentRefsSuccess,
  fetchWorkOrdersFailure,
  fetchWorkOrderDetailRequest,
  fetchWorkOrderDetailSuccess,
  fetchWorkOrderDetailFailure,
  fetchAssigneesRequest,
  fetchAssigneesSuccess,
  fetchAssigneesFailure,
  fetchBusyGpsPolesRequest,
  fetchBusyGpsPolesSuccess,
  fetchBusyGpsPolesFailure,
  fetchNoStatusPolesRequest,
  fetchNoStatusPolesSuccess,
  fetchSuggestedSegmentsRequest,
  fetchSuggestedSegmentsSuccess,
  clearEditedGpsLocations,
  createWorkOrderRequest,
  createWorkOrderSuccess,
  createWorkOrderFailure,
  patchWorkOrderRequest,
  patchWorkOrderSuccess,
  patchWorkOrderFailure,
  followUpWorkOrderRequest,
  followUpWorkOrderSuccess,
  followUpWorkOrderFailure,
  verifyWorkOrderRequest,
  verifyWorkOrderSuccess,
  verifyWorkOrderFailure,
  setVerifyFixtureIssue,
  cancelWorkOrderRequest,
  cancelWorkOrderSuccess,
  cancelWorkOrderFailure,
  returnWorkOrderRequest,
  returnWorkOrderSuccess,
  returnWorkOrderFailure,
  rejectCancellationRequest,
  rejectCancellationSuccess,
  rejectCancellationFailure,
  closeCaseDetail,
  checkWorkOrderFreshnessRequest,
  setRemoteWorkOrderChange,
  fetchFieldReportDataRequest,
  fetchFieldReportDataSuccess,
  fetchFieldReportDataFailure,
  decidePolePhotoRequest,
  decidePolePhotoSuccess,
  decidePolePhotoFailure,
  fetchCasePreviewRequest,
  fetchCasePreviewSuccess,
  fetchCasePreviewFailure,
  cancelConflictWorkOrderRequest,
  resolveConflictFinished,
  fetchAutoDispatchPreviewRequest,
  fetchAutoDispatchPreviewSuccess,
  fetchAutoDispatchPreviewFailure,
  fetchAutoDispatchKindCountsRequest,
  fetchAutoDispatchKindCountsSuccess,
  clearAutoDispatchKindCounts,
  submitAutoDispatchBatchRequest,
  approveSingleProposalRequest,
  setAutoDispatchProgress,
  autoDispatchFinished,
  fetchUnassignedFaultsCountRequest,
  fetchUnassignedFaultsCountSuccess,
  setInspectionRequiredFaultIds,
  fetchRecurringSchedulesRequest,
  fetchRecurringSchedulesSuccess,
  fetchRecurringModalRequest,
  fetchRecurringModalSuccess,
  fetchRecurringModalFailure,
  saveRecurringGridRequest,
  saveRecurringGridSuccess,
  saveRecurringGridFailure,
  approveCancellationReassignRequest,
  approveCancellationReassignSuccess,
  approveCancellationReassignFailure,
  type CasePreviewRequest,
  type FieldReportDataRequest,
  type AutoDispatchFetchRequest,
} from './workScheduleSlice'
import { ALL_FAULT_DATA_SOURCES, WO_STATUS_LABELS_VN } from '../../constants/enums'
import { poleCode as displayPoleCode } from '../../utils/assets/poleCode'
import { fixtureVerifyIssue, summarizeFixtureChanges } from '../../utils/work-schedule/fixtureChanges'
import { inspectionReportAPI } from '../iot/inspectionReportAPI'

interface ApiErrorDetailPole {
  pole_id?: string
  segment_id?: string
  distance_m?: number
  corridor_m?: number
}

interface ApiErrorPayload {
  code?: string
  message?: string
  details?: Record<string, unknown>
}

interface ApiResponseErrorShape {
  response?: {
    data?: {
      error?: string | ApiErrorPayload
      message?: string
      title?: string
    }
  }
  message?: string
}

function formatOffSegmentPoles(rawPoles: unknown): string {
  if (!Array.isArray(rawPoles) || rawPoles.length === 0) return ''
  return rawPoles
    .map((item) => {
      if (typeof item !== 'object' || item === null) return String(item)
      const p = item as ApiErrorDetailPole
      const poleId = p.pole_id || 'Không rõ'
      if (typeof p.distance_m === 'number' && typeof p.corridor_m === 'number') {
        return `${poleId} (lệch ${p.distance_m}m / tối đa ${p.corridor_m}m)`
      }
      if (typeof p.distance_m === 'number') {
        return `${poleId} (lệch ${p.distance_m}m)`
      }
      return poleId
    })
    .join(', ')
}

function getApiErrorPayload(err: unknown): ApiErrorPayload | undefined {
  const errObj = (err && typeof err === 'object' ? err : {}) as ApiResponseErrorShape
  const apiError = errObj.response?.data?.error
  return apiError && typeof apiError === 'object' ? apiError : undefined
}

/**
 * Phiếu đã đổi trạng thái ở nơi khác (bị hủy, kỹ sư đã nộp báo cáo...) nên thao tác bị từ chối:
 * tải lại danh sách và chi tiết để popup hiện đúng trạng thái thật thay vì dữ liệu cũ.
 */
function* reloadIfStateChanged(err: unknown, workOrderId: string) {
  if (getApiErrorPayload(err)?.code !== 'INVALID_STATE_TRANSITION') return
  yield put(fetchWorkOrdersRequest(undefined))
  yield put(fetchWorkOrderDetailRequest(workOrderId))
}

/** Tên tuyến đã tải trên trang Lịch, để thông báo lỗi nêu tên thay cho mã tuyến */
const selectSegmentNames = (s: RootState): Record<string, string> | undefined => s.workSchedule?.segmentNames

export function extractApiErrorMessage(
  err: unknown,
  fallbackMessage: string,
  segmentNames?: Record<string, string>
): string {
  if (err instanceof SurveyNotReadyError) return err.message
  const errObj = (err && typeof err === 'object' ? err : {}) as ApiResponseErrorShape
  const errData = errObj.response?.data
  const apiError = errData?.error
  if (typeof apiError === 'string') return apiError

  if (apiError && typeof apiError === 'object') {
    const details = apiError.details && typeof apiError.details === 'object' ? apiError.details : undefined
    const code = apiError.code

    if (code === 'INVALID_STATE_TRANSITION' && typeof details?.wo_status === 'string') {
      const statusLabel = WO_STATUS_LABELS_VN[details.wo_status] || details.wo_status
      return `Phiếu công tác hiện đang ở trạng thái "${statusLabel}" nên không thể thực hiện thao tác này. Đã tải lại dữ liệu mới nhất.`
    }

    if (code === 'INVALID_STATE_TRANSITION' && Array.isArray(details?.allowed_follow_up_kinds)) {
      const kindLabels: Record<string, string> = { inspection: 'Kiểm tra', repair: 'Sửa chữa' }
      const kinds = (details.allowed_follow_up_kinds as unknown[])
        .map((k) => kindLabels[String(k)] || String(k))
        .join(' / ')
      return kinds
        ? `Phiếu này chỉ tạo tiếp được phiếu ${kinds}.`
        : 'Phiếu này không tạo tiếp được phiếu nào.'
    }

    if (code === 'INSPECTION_REQUIRED') {
      const count = Array.isArray(details?.fault_ids) ? details.fault_ids.length : 0
      const prefix = typeof details?.index === 'number' ? `Đề xuất thứ ${details.index + 1}: ` : ''
      return `${prefix}Sự cố từ báo cáo người dân cần kiểm tra trước${count > 0 ? ` (${count} sự cố)` : ''}. Hãy tạo phiếu kiểm tra cho các sự cố này trước khi sửa chữa.`
    }

    if (code === 'POLE_OFF_SEGMENT') {
      const polesText = formatOffSegmentPoles(details?.poles)
      if (polesText) {
        return `Cột nằm ngoài hành lang tuyến đường cho phép: ${polesText}. Vui lòng mở Xem GIS để điều chỉnh lại.`
      }
      const distM = typeof details?.distance_m === 'number' ? details.distance_m : undefined
      const corrM = typeof details?.corridor_m === 'number' ? details.corridor_m : undefined
      if (distM !== undefined && corrM !== undefined) {
        return `Vị trí cột điều chỉnh cách tuyến ${distM.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m, nằm ngoài hành lang cho phép (${corrM.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m) quanh tuyến đường.`
      }
      if (distM !== undefined) {
        return `Vị trí cột điều chỉnh cách tuyến ${distM.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m, nằm ngoài hành lang tuyến đường cho phép.`
      }
      return 'Tọa độ cột nằm ngoài phạm vi hành lang tuyến đường cho phép (tối đa 25 m).'
    }
    if (code === 'POLE_ALREADY_IN_WORK_ORDER') {
      const poleId = typeof details?.pole_id === 'string' ? details.pole_id : ''
      const woId = typeof details?.work_order_id === 'string' ? details.work_order_id : ''
      if (poleId && woId) {
        return `Cột ${poleId} đang nằm trong một phiếu công tác khác (${woId}).`
      }
      return 'Cột được chọn đang nằm trong một phiếu công tác khác chưa đóng.'
    }
    if (code === 'FAULT_ALREADY_IN_WORK_ORDER') {
      const faultId = typeof details?.fault_id === 'string' ? details.fault_id : ''
      const woId = typeof details?.work_order_id === 'string' ? details.work_order_id : ''
      if (faultId && woId) {
        return `Sự cố ${faultId} đang nằm trong một phiếu công tác khác (${woId}).`
      }
      return 'Sự cố được chọn đang được xử lý trong một phiếu công tác khác.'
    }

    if (code === 'SURVEY_ALREADY_SCHEDULED') {
      const segmentName = typeof details?.segment_id === 'string' ? segmentNames?.[details.segment_id] : undefined
      const segmentText = segmentName ? `Tuyến "${segmentName}"` : 'Tuyến được chọn'
      const dayText =
        typeof details?.scheduled_date === 'string' ? `ngày ${formatYmdToVi(details.scheduled_date)}` : 'ngày này'
      // Backend để trống work_order_id khi phiếu đang giữ ngày thuộc xã mà Quản lý không xem được
      return typeof details?.work_order_id === 'string'
        ? `${segmentText} đã có phiếu khảo sát ${details.work_order_id} vào ${dayText}. Hãy chọn ngày khác hoặc mở phiếu đó.`
        : `${segmentText} đã có phiếu khảo sát khác vào ${dayText}. Hãy chọn ngày khác.`
    }

    if (code === 'ASSET_ALREADY_IN_MAINTENANCE') {
      const assetId = typeof details?.asset_id === 'string' ? details.asset_id : ''
      const woId = typeof details?.work_order_id === 'string' ? details.work_order_id : ''
      if (assetId && woId) {
        return `Tài sản ${assetId} đang có phiếu bảo dưỡng ${woId}. Hãy chọn lại tài sản rồi tạo phiếu.`
      }
      return 'Có tài sản đang nằm trong phiếu bảo dưỡng khác. Hãy chọn lại tài sản rồi tạo phiếu.'
    }

    if (code === 'VALIDATION_FAILED') {
      const field = typeof details?.field === 'string' ? details.field : ''
      const fieldMessages: Record<string, string> = {
        pole_ids: 'Danh sách cột được chọn không hợp lệ (từ 1 đến 200 cột thuộc cùng tuyến đường).',
        segment_id: 'Tuyến đường được chọn không hợp lệ.',
        segment_ids: 'Danh sách tuyến đường khảo sát không hợp lệ.',
        title: 'Tiêu đề phiếu công tác không hợp lệ (từ 1 đến 200 ký tự).',
        scheduled_date: 'Ngày thực hiện không hợp lệ (không được sau hạn hoàn thành).',
        due_date: 'Hạn hoàn thành không hợp lệ.',
        pole_locations: 'Dữ liệu tọa độ GPS báo cáo không hợp lệ.',
        lat: 'Vĩ độ (Lat) của cột đèn không hợp lệ (phải nằm trong khoảng -90 đến 90).',
        lng: 'Kinh độ (Lng) của cột đèn không hợp lệ (phải nằm trong khoảng -180 đến 180).',
        fault_ids: 'Danh sách sự cố được chọn không hợp lệ.',
        asset_targets: 'Danh sách tài sản bảo dưỡng không hợp lệ (từ 1 đến 200 tủ điện hoặc IoT node cùng xã).',
        fault_outcomes: 'Kết quả kiểm tra sự cố không hợp lệ.',
        note: 'Nội dung ghi chú không hợp lệ (từ 1 đến 500 ký tự).',
      }
      if (field && fieldMessages[field]) {
        return fieldMessages[field]
      }
      return 'Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại các trường thông tin.'
    }

    if (code === 'POLE_VIDEO_NOT_VIEWED') {
      return 'Còn video báo cáo hiện trường chưa được mở xem. Vui lòng bấm "Xem Báo Cáo Hiện Trường Thực Địa" và phát video trước khi duyệt nghiệm thu.'
    }
    if (code === 'POLE_PHOTO_INCONCLUSIVE') {
      return 'Còn báo cáo cột đèn chưa được Kỹ sư hiện trường chốt trạng thái đèn (Bình thường / Có sự cố). Vui lòng bấm "Yêu cầu làm lại" để Kỹ sư cập nhật kết luận.'
    }
    if (
      code === 'POLE_PHOTOS_UNDECIDED' ||
      code === 'UNDECIDED_POLE_PHOTOS' ||
      code === 'POLE_PHOTO_UNDECIDED' ||
      Array.isArray(details?.photo_ids)
    ) {
      return 'Còn báo cáo ảnh/video cột đèn trong phiếu khảo sát chưa được xác nhận. Vui lòng kiểm tra báo cáo hiện trường hoặc yêu cầu kỹ sư cập nhật trước khi nghiệm thu.'
    }

    const mappedByCode: Record<string, string> = {
      INVALID_STATE_TRANSITION: 'Trạng thái phiếu công tác hiện tại không cho phép thực hiện thao tác này.',
      CONCURRENT_MODIFICATION: 'Phiếu công tác vừa được cập nhật ở nơi khác. Vui lòng tải lại và thử lại.',
      AFTER_EVIDENCE_REQUIRED: 'Cần có ảnh chụp sau sửa chữa trước khi hoàn tất phiếu.',
      POLE_EVIDENCE_REQUIRED: 'Mỗi cột có báo cáo tọa độ GPS bắt buộc phải có ít nhất 01 ảnh bằng chứng hiện trường gắn với cột đó.',
      NOTHING_TO_FOLLOW_UP: 'Không có cột đèn nào ghi nhận sự cố hợp lệ từ bước trước để tạo lịch tiếp theo.',
      POLE_PHOTO_ALREADY_DECIDED: 'Báo cáo cột đèn này đã được phê duyệt trước đó.',
      POLE_PHOTO_NOT_FOUND: 'Không tìm thấy dữ liệu ảnh/video báo cáo cột đèn.',
      POLE_PHOTO_TARGET_CHANGED: 'Thông tin cột đèn của báo cáo đã thay đổi trên hệ thống.',
      ASSIGNEE_NOT_ELIGIBLE: 'Kỹ sư được chọn không phụ trách xã / tuyến này. Hãy chọn kỹ sư khác.',
      CROSS_COMMUNE_REFERENCE: 'Dữ liệu được chọn không thuộc cùng địa bàn xã/phường.',
      WORK_ORDER_NOT_FOUND: 'Không tìm thấy phiếu công tác hoặc bạn không có quyền truy cập.',
      ASSET_NOT_FOUND: 'Không tìm thấy tài sản được chọn trong hệ thống.',
      POLE_NOT_FOUND: 'Không tìm thấy cột đèn trong hệ thống.',
      POLE_NOT_IN_WORK_ORDER: 'Cột đèn không nằm trong danh sách của phiếu công tác này.',
      WORK_ORDER_NOT_IN_PROGRESS: 'Phiếu công tác chưa ở trạng thái đang thực hiện.',
      EVIDENCE_KIND_NOT_ALLOWED: 'Loại ảnh bằng chứng không hợp lệ cho loại phiếu công tác này.',
      ATTACHMENT_NOT_ALLOWED: 'Loại phiếu công tác này không hỗ trợ đính kèm file PDF.',
      ATTACHMENT_LIMIT_REACHED: 'Đã đạt giới hạn tối đa 10 file PDF đính kèm cho phiếu này.',
      ATTACHMENT_NOT_FOUND: 'Không tìm thấy file đính kèm.',
      UPLOAD_TOO_LARGE: 'Dung lượng file tải lên vượt quá giới hạn cho phép.',
      UNSUPPORTED_MEDIA_TYPE: 'Định dạng file tải lên không hợp lệ (chỉ chấp nhận file PDF chuẩn).',
      UNSUPPORTED_IMAGE_FORMAT: 'Định dạng ảnh không hợp lệ (chỉ chấp nhận ảnh JPEG).',
      FAULT_NOT_FOUND: 'Không tìm thấy sự cố được chọn.',
      FAULT_STATUS_NOT_ELIGIBLE: 'Trạng thái sự cố hiện tại không hợp lệ để thực hiện thao tác này.',
      SERVER_OWNED_FIELD: 'Yêu cầu chứa trường dữ liệu do máy chủ quản lý không hợp lệ.',
      COMMUNE_FORBIDDEN: 'Bạn không có quyền thao tác trên địa bàn xã/phường này.',
      UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
      SURVEY_SCHEDULE_NOT_FOUND: 'Không tìm thấy lịch khảo sát định kỳ.',
      SURVEY_SCHEDULE_EXISTS: 'Tuyến đường này đã có lịch khảo sát định kỳ trùng ngày.',
      IDEMPOTENCY_CONFLICT: 'Thao tác bị trùng lặp hoặc xung đột dữ liệu. Vui lòng thử lại.',
      SERVER_BUSY: 'Máy chủ đang bận xử lý. Vui lòng thử lại sau giây lát.',
      INTERNAL_ERROR: 'Đã xảy ra lỗi hệ thống trên máy chủ. Vui lòng thử lại sau.',
    }

    if (code && mappedByCode[code]) {
      return mappedByCode[code]
    }

    return fallbackMessage
  }

  return fallbackMessage
}

/**
 * Worker saga tải danh sách lệnh công tác / lịch làm việc
 */
function* handleFetchWorkOrders(action: PayloadAction<GetWorkOrdersFilter | undefined>) {
  try {
    let effectiveFilter = action.payload
    if (!effectiveFilter) {
      const state: RootState = yield select()
      const { currentMonth, currentYear } = state.workSchedule
      const startOfMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`
      const lastDay = new Date(currentYear, currentMonth + 1, 0).getDate()
      const endOfMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(
        lastDay
      ).padStart(2, '0')}`
      effectiveFilter = {
        scheduled_from: startOfMonth,
        scheduled_to: endOfMonth,
      }
    }
    // Tên tuyến chỉ để hiển thị: không tải được thì lịch hiện mã tuyến
    const [firstPage, segments]: [WorkOrderItemPagedResult, SegmentListItem[]] = yield all([
      call(workScheduleAPI.getWorkOrders, effectiveFilter),
      call(fetchSegmentsList),
    ])
    const segmentNames: Record<string, string> = {}
    const segmentRefs: Record<string, string> = {}
    segments.forEach((s) => {
      if (s.segment_id && s.segment_name) segmentNames[s.segment_id] = s.segment_name
      if (s.segment_id && s.external_ref) segmentRefs[s.segment_id] = s.external_ref
    })
    yield put(fetchSegmentNamesSuccess(segmentNames))
    yield put(fetchSegmentRefsSuccess(segmentRefs))
    const allItems = [...(firstPage.items || [])]
    const total = firstPage.total ?? allItems.length
    const pageSize = firstPage.page_size || 50
    let currentPage = firstPage.page || 1

    // Tải tiếp các trang còn lại nếu tháng có nhiều hơn 1 trang lệnh công tác (tối đa 10 trang)
    while (allItems.length < total && currentPage < 10) {
      currentPage += 1
      const nextPage: WorkOrderItemPagedResult = yield call(workScheduleAPI.getWorkOrders, {
        ...effectiveFilter,
        page: currentPage,
      })
      const nextItems = nextPage.items || []
      if (nextItems.length === 0) break
      allItems.push(...nextItems)
      if (nextItems.length < pageSize) break
    }

    yield put(
      fetchWorkOrdersSuccess({
        ...firstPage,
        items: allItems,
        total,
      })
    )
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tải lịch làm việc từ máy chủ')
    yield put(fetchWorkOrdersFailure(errorMsg))
  }
}

/**
 * Worker saga lấy chi tiết một lệnh công tác
 */
function* handleFetchWorkOrderDetail(action: PayloadAction<string>) {
  try {
    const result: WorkOrderDetail = yield call(workScheduleAPI.getWorkOrderDetail, action.payload)
    yield put(fetchWorkOrderDetailSuccess(result))
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tải chi tiết lệnh công tác từ máy chủ')
    yield put(fetchWorkOrderDetailFailure(errorMsg))
  }
}

/**
 * Worker saga tải danh sách kỹ sư hiện trường
 */
function* handleFetchAssignees(action: PayloadAction<string | undefined>) {
  try {
    let communeId = action.payload
    if (!communeId) {
      const state: RootState = yield select()
      communeId = state.auth.user?.commune_ids?.[0]
    }
    if (!communeId) {
      yield put(fetchAssigneesSuccess([]))
      return
    }
    const result: WorkOrderAssigneePagedResult = yield call(workScheduleAPI.getAssignees, communeId)
    yield put(fetchAssigneesSuccess(result.items || []))
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tải danh sách kỹ sư')
    yield put(fetchAssigneesFailure(errorMsg))
  }
}

/**
 * Worker saga tạo mới lệnh công tác
 */
export function* handleCreateWorkOrder(
  action: PayloadAction<{ request: CreateWorkOrderRequest; attachmentFiles?: File[] }>
) {
  try {
    const { request: requestPayload, attachmentFiles } = action.payload
    const created: WorkOrderDetail = yield call(workScheduleAPI.createWorkOrder, requestPayload)

    let failedUploads = 0
    if (attachmentFiles && attachmentFiles.length > 0 && created?.work_order_id) {
      for (const file of attachmentFiles) {
        try {
          yield call(workScheduleAPI.uploadAttachment, created.work_order_id, file)
        } catch {
          failedUploads += 1
        }
      }
    }

    yield put(createWorkOrderSuccess())
    if (failedUploads > 0) {
      toast.warning(
        `Đã tạo lệnh công tác nhưng có ${failedUploads}/${attachmentFiles?.length || 0} file PDF tải lên thất bại.`
      )
    } else {
      toast.success('Đã tạo thành công lệnh công tác mới trên máy chủ!')
    }
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchDashboardDataRequest())
    if (requestPayload.task_kind === 'pole_gps_update' && requestPayload.segment_id) {
      yield put(fetchBusyGpsPolesRequest(requestPayload.segment_id))
    }
    // Popup tủ ở trang Tài sản đọc phiếu đang giữ tủ từ danh sách tài sản
    if (requestPayload.task_kind === 'maintenance') yield put(fetchAssetsRequest())
  } catch (error: any) {
    const segmentNames: Record<string, string> | undefined = yield select(selectSegmentNames)
    const errorMsg = extractApiErrorMessage(error, 'Không thể tạo lệnh công tác trên máy chủ', segmentNames)
    yield put(createWorkOrderFailure(errorMsg))
    toast.error(errorMsg)
    // Tài sản có thể vừa vào phiếu khác hoặc bị xoá: tải lại để form khoá đúng các dòng đó
    if (action.payload.request.task_kind === 'maintenance') yield put(fetchMaintenanceTargetsRequest())
    // WSR-2: sự cố QR chưa qua kiểm tra; trang Lịch gợi ý tạo phiếu kiểm tra cho đúng các sự cố này
    const apiError = getApiErrorPayload(error)
    const faultIds = apiError?.details?.fault_ids
    if (apiError?.code === 'INSPECTION_REQUIRED' && Array.isArray(faultIds) && faultIds.length > 0) {
      yield put(setInspectionRequiredFaultIds(faultIds.filter((id): id is string => typeof id === 'string')))
    }
  }
}

/**
 * Worker saga chỉnh sửa lịch công tác
 */
export function* handlePatchWorkOrder(
  action: PayloadAction<{
    workOrderId: string
    payload: PatchWorkOrderRequest
    newAssigneeId?: string
  }>
) {
  const { workOrderId, payload, newAssigneeId } = action.payload
  try {
    let restError: string | null = null
    if (newAssigneeId) {
      // Đổi kỹ sư: gửi kèm ngày trong cùng một request để không bị lưu ngày mới mà vẫn giữ kỹ sư cũ
      const { scheduled_date, due_date, ...rest } = payload
      yield call(workScheduleAPI.assignWorkOrder, workOrderId, {
        assigned_to: newAssigneeId,
        scheduled_date,
        due_date,
      })
      if (Object.keys(rest).length > 0) {
        // Kỹ sư và ngày đã lưu: lỗi ở bước này chỉ cảnh báo, không báo cả thao tác thất bại
        try {
          yield call(workScheduleAPI.patchWorkOrder, workOrderId, rest)
        } catch (error: unknown) {
          restError = extractApiErrorMessage(error, 'lỗi không xác định')
        }
      }
    } else {
      yield call(workScheduleAPI.patchWorkOrder, workOrderId, payload)
    }
    yield put(patchWorkOrderSuccess())
    if (restError) {
      toast.warning(`Đã đổi kỹ sư và ngày làm việc nhưng chưa lưu được tiêu đề mới: ${restError}`)
    } else {
      toast.success('Đã cập nhật lịch làm việc thành công trên máy chủ!')
    }
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchWorkOrderDetailRequest(workOrderId))
  } catch (error: any) {
    const segmentNames: Record<string, string> | undefined = yield select(selectSegmentNames)
    const errorMsg = extractApiErrorMessage(error, 'Không thể cập nhật lịch làm việc trên máy chủ', segmentNames)
    yield put(patchWorkOrderFailure(errorMsg))
    toast.error(errorMsg)
    yield* reloadIfStateChanged(error, workOrderId)
  }
}

/**
 * Worker saga mở tiếp giai đoạn mới (follow-up)
 */
function* handleFollowUpWorkOrder(
  action: PayloadAction<{
    parentWorkOrderId: string
    payload: FollowUpWorkOrderRequest
    nextPhaseLabel?: string
  }>
) {
  const { parentWorkOrderId, payload, nextPhaseLabel } = action.payload
  try {
    // 1. Nếu mở từ ca khảo sát (chuyển tiếp sang inspection), tự động xác nhận toàn bộ ảnh cột đèn sang backend để tạo lỗi confirmed
    if (payload.task_kind === 'inspection') {
      const managerId: string | null | undefined = yield select((s: RootState) => s.auth?.user?.user_id)
      yield call([workScheduleAPI, workScheduleAPI.confirmAllPendingPolePhotos], parentWorkOrderId, managerId)
    }

    const followUpDetail: WorkOrderDetail = yield call(
      workScheduleAPI.followUpWorkOrder,
      parentWorkOrderId,
      payload
    )
    if (followUpDetail && followUpDetail.work_order_id) {
      yield put(fetchWorkOrderDetailSuccess(followUpDetail))
    }
    yield put(followUpWorkOrderSuccess())
    yield put(closeCaseDetail())
    toast.success(`✓ Đã mở tiếp ${nextPhaseLabel || 'giai đoạn tiếp theo'} cho mã lệnh công tác trên máy chủ!`)
    yield put(fetchWorkOrdersRequest(undefined))
    // Đồng bộ lại dữ liệu lỗi và bản đồ GIS
    yield put(fetchDashboardDataRequest())
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể mở giai đoạn tiếp theo trên máy chủ')
    yield put(followUpWorkOrderFailure(errorMsg))
    toast.error(errorMsg)
    yield* reloadIfStateChanged(error, parentWorkOrderId)
  }
}

/** Backend giới hạn page_size ở 200 cho /assets/poles: đọc lần lượt từng trang tới hết. */
function* fetchAllAssetPoles() {
  const allPoles: PoleListItem[] = []
  for (let page = 1; page <= 20; page++) {
    const res = (yield call(assetAPI.getPoles, {
      page,
      page_size: 200,
    })) as PoleListItemPagedResult
    const items = res.items ?? []
    allPoles.push(...items)
    const total = typeof res.total === 'number' ? res.total : allPoles.length
    if (items.length === 0 || allPoles.length >= total) break
  }
  return allPoles
}

/** Bản tạm Xem GIS không còn khớp dữ liệu hiện tại: bỏ bản tạm và dừng Duyệt, chưa ghi gì lên máy chủ. */
function* rejectOutdatedGpsDraft(workOrderId: string, reason: string) {
  const msg = `Chưa duyệt: ${reason} sau khi bạn lưu tạm nên bản tạm đã được bỏ. Mở "Xem GIS" để xem lại rồi Duyệt.`
  yield put(clearEditedGpsLocations(workOrderId))
  yield put(verifyWorkOrderFailure(msg))
  toast.error(msg)
}

/** Duyệt phiếu kiểm tra xong thì chuyển luôn báo cáo "IoT đo sai" lên Admin; không chuyển thì Admin không thấy. */
function* forwardMeasurementReports(detail?: WorkOrderDetail) {
  const pending = (detail?.inspection_reports ?? []).filter(
    (r) => r.diagnosis === 'iot_measurement_fault' && r.status === 'pending_review' && r.report_id
  )
  let sent = 0
  const failed: string[] = []
  for (const report of pending) {
    try {
      yield call(inspectionReportAPI.reportToAdmin, report.report_id as string)
      sent += 1
    } catch (error: unknown) {
      failed.push(`${report.fault_id || '-'}: ${extractApiErrorMessage(error, 'lỗi máy chủ')}`)
    }
  }
  if (sent > 0) toast.success(`Đã chuyển ${sent} báo cáo IoT đo sai lên Admin.`)
  if (failed.length > 0) toast.warning(`Đã duyệt phiếu nhưng chưa chuyển được lên Admin — ${failed.join('; ')}`)
}

/**
 * Worker saga nghiệm thu và chuyển Superior.
 * Phiếu có báo cáo GPS cột: lưu hình tuyến TRƯỚC (tuyến mới đi qua vị trí mới của các cột) rồi mới nghiệm thu,
 * nên backend đo hành lang 25 m trên tuyến mới; sau cùng ghi tọa độ Quản lý đã kéo chỉnh.
 * Nghiệm thu lỗi thì khôi phục hình tuyến cũ.
 */
export function* handleVerifyWorkOrder(
  action: PayloadAction<{
    workOrderId: string
    note?: string
    editedPoleLocations?: Record<string, SetPoleLocationRequest>
  }>
) {
  const { workOrderId, note, editedPoleLocations } = action.payload
  try {
    const state: RootState = yield select()
    const savedEdits: Record<string, SetPoleLocationRequest> =
      editedPoleLocations || state.workSchedule.editedGpsByWorkOrder?.[workOrderId] || {}
    const savedRoute: GpsRouteNode[] | undefined = state.workSchedule.editedRouteByWorkOrder?.[workOrderId]
    const draftBase = state.workSchedule.editedGpsBaseByWorkOrder?.[workOrderId]
    const editEntries = Object.entries(savedEdits).filter(
      ([poleId, loc]) => Boolean(poleId) && typeof loc?.lat === 'number' && typeof loc?.lng === 'number'
    )

    // 1. Lấy chi tiết lệnh công tác hiện tại
    const currentDetail: WorkOrderDetail =
      state.workSchedule.workOrderDetail?.work_order_id === workOrderId
        ? state.workSchedule.workOrderDetail
        : yield call(workScheduleAPI.getWorkOrderDetail, workOrderId)

    // 1a. Báo cáo GPS cột: dựng hình tuyến mới và kiểm tra trước khi ghi bất cứ gì lên máy chủ
    const reportedPoleLocations = (currentDetail?.pole_locations || []).filter(
      (rp) => Boolean(rp.pole_id) && typeof rp.lat === 'number' && typeof rp.lng === 'number'
    )
    if (
      draftBase &&
      isGpsReportChanged(
        draftBase,
        reportedPoleLocations.map((rp) => ({ id: rp.pole_id as string, coord: [rp.lng as number, rp.lat as number] }))
      )
    ) {
      yield* rejectOutdatedGpsDraft(workOrderId, 'kỹ sư đã gửi GPS mới')
      return
    }
    const targetSegmentId = currentDetail?.segment_id || state.workSchedule.workOrderDetail?.segment_id
    let routeUpdate: { segmentId: string; segDetail: SegmentDetail; newWkt: string; lengthM: number } | null =
      null

    if (reportedPoleLocations.length > 0 && targetSegmentId) {
      const [segDetail, assetPoles]: [SegmentDetail, PoleListItem[]] = yield all([
        call(assetAPI.getSegmentDetail, targetSegmentId),
        call(fetchAllAssetPoles),
      ])
      const storedLine = parseLineStringWkt(segDetail.geom_wkt)
      if (draftBase && isStoredLineChanged(draftBase, storedLine, savedRoute)) {
        yield* rejectOutdatedGpsDraft(workOrderId, 'hình tuyến đã thay đổi')
        return
      }
      const segmentPoles = orderedPolesOfSegment(assetPoles, targetSegmentId)
      const reportedIds = new Set(reportedPoleLocations.map((rp) => rp.pole_id as string))
      const otherPoles = segmentPoles.filter((p) => !reportedIds.has(p.id))
      const reported = reportedPoleLocations.map((rp) => {
        const id = rp.pole_id as string
        const edit = savedEdits[id]
        const engineerCoord: LngLat = [rp.lng as number, rp.lat as number]
        const coord: LngLat =
          typeof edit?.lat === 'number' && typeof edit?.lng === 'number' ? [edit.lng, edit.lat] : engineerCoord
        return { id, engineerCoord, coord }
      })

      // Cột tuyến khác ở gần: cùng cách chọn với popup Xem GIS để Duyệt thẳng cũng chặn giống popup
      const neighborPoles = nearbyOtherSegmentPoles({
        assetPoles,
        segmentId: targetSegmentId,
        excludeIds: reportedIds,
        anchors: reported.map((r) => r.engineerCoord),
        line: storedLine,
      })
      const nodes =
        savedRoute && savedRoute.length >= 2
          ? savedRoute
          : buildInitialRoute(
              storedLine,
              otherPoles,
              reported.map((r) => {
                const loc = assetPoles.find((p) => p.pole_id === r.id)?.location
                return {
                  id: r.id,
                  coord: r.coord,
                  oldCoord: loc ? ([loc.lng, loc.lat] as LngLat) : undefined,
                }
              })
            )
      const line = routeLine(nodes)
      const blocking = checkGpsRoute({
        route: line,
        reported,
        corridorPoles: segmentPoles,
        clearancePoles: [...otherPoles, ...neighborPoles],
      }).filter(isBlockingIssue)
      if (blocking.length > 0) {
        const segments = state.assets?.segments ?? []
        const label = (id: string) => {
          const poleCode = assetPoles.find((p) => p.pole_id === id)?.external_ref || id
          const neighbor = neighborPoles.find((p) => p.id === id)
          return neighbor ? withSegmentLabel(poleCode, neighbor.segmentId, segments) : poleCode
        }
        const msg = `${gpsIssueMessage(blocking[0], label)}. Mở "Xem GIS" để chỉnh lại trước khi Duyệt.`
        yield put(verifyWorkOrderFailure(msg))
        toast.error(msg)
        return
      }

      if (line.length >= 2) {
        const newWkt = lineToWkt(line)
        if (!isSameLine(newWkt, segDetail.geom_wkt)) {
          routeUpdate = {
            segmentId: targetSegmentId,
            segDetail,
            newWkt,
            lengthM: Math.max(1, Math.round(calculateRouteLengthMeters(line))),
          }
        }
      }
    }

    // 1b. Tự động xác nhận ảnh khảo sát cột đèn (chỉ áp dụng cho phiếu survey) để Backend kích hoạt chuyển cột thành 'out' và tạo fault 'confirmed'
    if (!currentDetail?.task_kind || currentDetail.task_kind === 'survey') {
      const managerId: string | null | undefined = yield select((s: RootState) => s.auth?.user?.user_id)
      yield call([workScheduleAPI, workScheduleAPI.confirmAllPendingPolePhotos], workOrderId, managerId)
    }

    // 2. Lưu hình tuyến mới trước khi nghiệm thu; lỗi thì dừng, chưa ghi gì khác
    if (routeUpdate) {
      const seg = routeUpdate.segDetail.segment
      try {
        yield call(assetAPI.updateSegment, routeUpdate.segmentId, {
          external_ref: seg.external_ref,
          segment_name: seg.segment_name,
          road_class: seg.road_class,
          length_m: routeUpdate.lengthM,
          geom_wkt: routeUpdate.newWkt,
          data_source: seg.data_source,
        })
      } catch (routeErr: unknown) {
        const msg = `Chưa duyệt: không lưu được hình tuyến mới — ${extractApiErrorMessage(routeErr, 'lỗi máy chủ')}`
        yield put(verifyWorkOrderFailure(msg))
        toast.error(msg)
        return
      }
    }

    // 3. Nghiệm thu lệnh công tác (backend ghi vị trí cột theo GPS kỹ sư, đo 25 m trên tuyến vừa lưu)
    let verifiedDetail: WorkOrderDetail
    try {
      verifiedDetail = yield call(workScheduleAPI.verifyWorkOrder, workOrderId, { note })
    } catch (verifyErr: unknown) {
      if (routeUpdate) {
        const oldWkt = routeUpdate.segDetail.geom_wkt
        const seg = routeUpdate.segDetail.segment
        let restored = false
        if (oldWkt) {
          try {
            yield call(assetAPI.updateSegment, routeUpdate.segmentId, {
              external_ref: seg.external_ref,
              segment_name: seg.segment_name,
              road_class: seg.road_class,
              length_m: seg.length_m,
              geom_wkt: oldWkt,
              data_source: seg.data_source,
            })
            restored = true
          } catch {
            restored = false
          }
        }
        if (!restored) {
          toast.warning(
            oldWkt
              ? 'Nghiệm thu thất bại và không khôi phục được hình tuyến cũ. Hãy kiểm tra lại tuyến trong Quản lý tài sản.'
              : 'Nghiệm thu thất bại. Tuyến trước đó chưa có hình nên vẫn giữ hình tuyến mới vừa lưu.'
          )
        }
      }
      throw verifyErr
    }

    // 4. Ghi tọa độ Quản lý đã kéo chỉnh (luôn nằm trên tuyến mới nên qua được kiểm tra 25 m)
    let adjustedCount = 0
    const failedAdjustments: string[] = []
    for (const [poleId, loc] of editEntries) {
      try {
        yield call(assetAPI.setPoleLocation, poleId, { lat: loc.lat, lng: loc.lng })
        adjustedCount += 1
      } catch (locErr: unknown) {
        const locMsg = extractApiErrorMessage(
          locErr,
          `Không thể áp dụng tọa độ tinh chỉnh cho cột ${poleId}`
        )
        failedAdjustments.push(`${poleId}: ${locMsg}`)
      }
    }

    if (editEntries.length > 0 || savedRoute) {
      yield put(clearEditedGpsLocations(workOrderId))
    }

    yield put(verifyWorkOrderSuccess())
    yield* forwardMeasurementReports(verifiedDetail)
    if (failedAdjustments.length > 0) {
      toast.warning(
        `Đã duyệt báo cáo nhưng không thể lưu tọa độ tinh chỉnh cho ${failedAdjustments.length} cột — ${failedAdjustments.join('; ')}`
      )
    } else if (currentDetail?.task_kind === 'repair' || verifiedDetail?.task_kind === 'repair') {
      yield put(closeCaseDetail())
      toast.success('🎉 Đã duyệt nghiệm thu sửa chữa và gửi báo cáo lên Cấp trên thành công!')
      // Cột khai "Chưa sửa được" vẫn còn sự cố mở sau khi duyệt (RFC-1)
      const notFixed = summarizeFixtureChanges(verifiedDetail?.fixture_changes ?? currentDetail?.fixture_changes).notFixed
      if (notFixed.length > 0) {
        const codes: Record<string, string> | undefined = state.assets?.poleCodes
        toast.warning(
          `Còn ${notFixed.length} cột chưa sửa được (${notFixed.map((c) => displayPoleCode(codes, c.pole_id)).join(', ')}). Sự cố vẫn mở, cần tạo phiếu sửa chữa mới.`
        )
      }
    } else if (adjustedCount > 0 || routeUpdate) {
      toast.success(
        adjustedCount > 0
          ? `🎉 Đã duyệt báo cáo GPS, cập nhật hình tuyến và tọa độ tinh chỉnh của ${adjustedCount} cột lên bản đồ GIS!`
          : '🎉 Đã duyệt báo cáo GPS và cập nhật hình tuyến lên bản đồ GIS!'
      )
    } else {
      toast.success('🎉 Đã duyệt nghiệm thu báo cáo công tác thành công!')
    }
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchWorkOrderDetailRequest(workOrderId))
    // Đồng bộ lại dữ liệu lỗi, tài sản cột đèn (GPS) và bản đồ GIS thật
    yield put(fetchDashboardDataRequest())
    yield put(fetchAssetsRequest())
    yield put(fetchMapLayersRequest())
  } catch (error: unknown) {
    // Lỗi theo cột của khai báo bộ đèn: nói rõ cột nào, kèm ghi chú gợi ý để Quản lý trả lại cho kỹ sư
    const latest: RootState = yield select()
    const fixtureIssue = fixtureVerifyIssue(getApiErrorPayload(error), (id) => displayPoleCode(latest.assets?.poleCodes, id))
    const errorMsg = fixtureIssue
      ? `Chưa duyệt: ${fixtureIssue.message}`
      : extractApiErrorMessage(error, 'Không thể duyệt nghiệm thu trên máy chủ')
    yield put(verifyWorkOrderFailure(errorMsg))
    if (fixtureIssue) {
      yield put(setVerifyFixtureIssue({ workOrderId, message: errorMsg, returnNote: fixtureIssue.returnNote }))
    }
    toast.error(errorMsg)
    yield* reloadIfStateChanged(error, workOrderId)
  }
}

/**
 * Worker saga hủy lệnh công tác / đóng sự vụ
 */
function* handleCancelWorkOrder(
  action: PayloadAction<{
    workOrderId: string
    note?: string
    successMessage?: string
  }>
) {
  const { workOrderId, note, successMessage } = action.payload
  try {
    yield call(workScheduleAPI.cancelWorkOrder, workOrderId, { note })
    yield put(clearEditedGpsLocations(workOrderId))
    yield put(cancelWorkOrderSuccess())
    yield put(closeCaseDetail())
    toast.info(successMessage || `Đã hủy lịch công tác [${workOrderId}] thành công!`)
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchDashboardDataRequest())
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể hủy sự vụ trên máy chủ')
    yield put(cancelWorkOrderFailure(errorMsg))
    toast.error(errorMsg)
    yield* reloadIfStateChanged(error, workOrderId)
  }
}

/**
 * Worker saga yêu cầu kỹ sư làm lại
 */
function* handleReturnWorkOrder(
  action: PayloadAction<{
    workOrderId: string
    note: string
    dueDate?: string
  }>
) {
  const { workOrderId, note, dueDate } = action.payload
  try {
    yield call(workScheduleAPI.returnWorkOrder, workOrderId, { note })
    yield put(clearEditedGpsLocations(workOrderId))
    yield put(returnWorkOrderSuccess())
    yield put(closeCaseDetail())
    if (dueDate) {
      // Phiếu đã về "Đang thực hiện" nên mới đổi được hạn; lỗi ở bước này không làm mất yêu cầu làm lại đã gửi
      try {
        yield call(workScheduleAPI.patchWorkOrder, workOrderId, { due_date: dueDate })
        toast.success(`✓ Đã gửi yêu cầu làm lại, Kỹ sư hoàn thành trước ${dueDate.split('-').reverse().join('/')} (giữ nguyên phiếu ${workOrderId}).`)
      } catch (patchError: unknown) {
        toast.warning(
          `Đã gửi yêu cầu làm lại nhưng chưa đổi được hạn chót: ${extractApiErrorMessage(patchError, 'lỗi không xác định')}. Phiếu giữ hạn cũ, bạn có thể gia hạn khi phiếu quá hạn.`
        )
      }
    } else {
      toast.success('✓ Đã gửi yêu cầu làm lại cho Kỹ sư hiện trường trên máy chủ!')
    }
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchDashboardDataRequest())
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể gửi yêu cầu làm lại trên máy chủ')
    yield put(returnWorkOrderFailure(errorMsg))
    toast.error(errorMsg)
    yield* reloadIfStateChanged(error, workOrderId)
  }
}

/**
 * Worker saga từ chối (bác bỏ) yêu cầu xin hủy lịch của kỹ sư
 */
function* handleRejectCancellation(
  action: PayloadAction<{
    workOrderId: string
    rejectReason: string
  }>
) {
  const { workOrderId, rejectReason } = action.payload
  try {
    const updated: WorkOrderDetail = yield call(
      workScheduleAPI.rejectCancellation,
      workOrderId,
      rejectReason
    )
    yield put(rejectCancellationSuccess(updated))
    toast.success('✓ Đã gửi phản hồi từ chối yêu cầu hủy về cho Kỹ sư hiện trường!')
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchWorkOrderDetailRequest(workOrderId))
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể gửi phản hồi từ chối yêu cầu hủy')
    yield put(rejectCancellationFailure(errorMsg))
    toast.error(errorMsg)
    yield* reloadIfStateChanged(error, workOrderId)
  }
}

/**
 * Worker saga tải danh sách cột đang nằm trong phiếu pole_gps_update chưa đóng theo tuyến
 */
// Danh sách tài sản không mang trạng thái đèn (đó là dữ liệu của bản đồ) nên đọc từ /map/poles.
// Bản đồ mặc định bỏ calibration_rig, phải hỏi đủ nguồn để cột testbed không bị sót.
function* handleFetchNoStatusPoles(action: PayloadAction<{ segmentId: string; bbox: string }>) {
  try {
    const res: PolePropertiesFeatureCollection = yield call(mapAPI.getPoles, {
      bbox: action.payload.bbox,
      segment_id: action.payload.segmentId,
      data_source: 'field,public_imagery,calibration_rig,simulated',
    })
    const ids = (res.features || [])
      .filter((f) => f.properties?.fixture_status === 'unknown')
      .map((f) => f.properties?.pole_id)
      .filter((id): id is string => Boolean(id))
    yield put(fetchNoStatusPolesSuccess(ids))
  } catch {
    // Chỉ là gợi ý thứ tự: lỗi thì để null, danh sách vẫn chọn được và không khẳng định gì về trạng thái
  }
}

function* handleFetchSuggestedSegments(action: PayloadAction<SchedulingSuggestionKind>) {
  const kind = action.payload
  try {
    const items: SchedulingSuggestionItem[] = yield call(workScheduleAPI.getReadySuggestionItems, kind)
    const segmentIds = items.map((item) => item.segment_id).filter((id): id is string => Boolean(id))
    yield put(fetchSuggestedSegmentsSuccess({ kind, segmentIds }))
  } catch {
    // Chỉ là gợi ý chọn sẵn tuyến: lỗi thì form giữ tuyến mặc định, không chặn việc tạo phiếu
  }
}

function* handleFetchBusyGpsPoles(action: PayloadAction<string>) {
  const segmentId = action.payload
  try {
    const busy = new Set<string>()
    let page = 1
    while (page <= 20) {
      const res: WorkOrderItemPagedResult = yield call(workScheduleAPI.getWorkOrders, {
        task_kind: 'pole_gps_update',
        segment_id: segmentId,
        page,
      })
      const items = res.items || []
      for (const wo of items) {
        if (wo.wo_status !== 'verified' && wo.wo_status !== 'cancelled') {
          for (const pid of wo.pole_ids || []) {
            if (pid) busy.add(pid)
          }
        }
      }
      const pageSize = res.page_size || 50
      const total = res.total ?? 0
      if (items.length === 0 || page * pageSize >= total) break
      page += 1
    }
    yield put(fetchBusyGpsPolesSuccess(Array.from(busy)))
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(
      error,
      'Không thể kiểm tra các cột đang nằm trong phiếu cập nhật vị trí khác'
    )
    yield put(fetchBusyGpsPolesFailure(errorMsg))
  }
}

/**
 * Hỏi lại máy chủ phiếu đang mở có bị đổi ở nơi khác không (kỹ sư bắt đầu / nộp báo cáo / xin hủy, phiên khác hủy lịch).
 * Chỉ bật cờ để popup hiện "Tải lại", KHÔNG ghi đè chi tiết đang xem (form Chỉnh sửa lịch tự đặt lại khi dữ liệu đổi).
 * Lỗi mạng bỏ qua im lặng: lần hỏi sau sẽ thử lại.
 */
export function* handleCheckWorkOrderFreshness(action: PayloadAction<string>) {
  const workOrderId = action.payload
  try {
    const latest: WorkOrderDetail = yield call(workScheduleAPI.getWorkOrderDetail, workOrderId)
    const shown: WorkOrderDetail | null = yield select(
      (state: RootState) => state.workSchedule.workOrderDetail
    )
    if (!shown || shown.work_order_id !== workOrderId) return
    const changed =
      latest.wo_status !== shown.wo_status ||
      latest.cancellation_request_status !== shown.cancellation_request_status ||
      (latest.updated_at ?? null) !== (shown.updated_at ?? null)
    if (changed) {
      yield put(setRemoteWorkOrderChange({ workOrderId, woStatus: latest.wo_status }))
    }
  } catch {
    // Bỏ qua: chỉ là kiểm tra nền
  }
}

/**
 * Tải dữ liệu popup Báo cáo hiện trường: ảnh nghiệm thu, danh sách cột, và ảnh/clip khảo sát (chỉ ca khảo sát).
 * takeLatest hủy lượt tải cũ khi Quản lý mở nhanh sang báo cáo khác.
 */
export function* handleFetchFieldReportData(action: PayloadAction<FieldReportDataRequest>) {
  const { workOrderId, isSurvey, isMaintenance } = action.payload
  try {
    if (isMaintenance) {
      // Phiếu bảo dưỡng không có cột: chỉ cần ảnh quan sát và danh sách tủ / node
      const [evidence, assetsRes]: [EvidenceItem[], WorkOrderAssetItemPagedResult | null] = yield all([
        call([workScheduleAPI, workScheduleAPI.getAllWorkOrderEvidence], workOrderId),
        call(callOrNull<WorkOrderAssetItemPagedResult>, () => workScheduleAPI.getWorkOrderAssets(workOrderId)),
      ])
      yield put(
        fetchFieldReportDataSuccess({
          workOrderId,
          evidence: evidence || [],
          poles: [],
          polePhotos: [],
          assets: assetsRes?.items || [],
          assetsFailed: assetsRes === null,
        })
      )
      return
    }
    const [evidence, polesRes, photosRes]: [
      EvidenceItem[],
      WorkOrderPolePagedResult,
      PolePhotoItemPagedResult | null,
    ] = yield all([
      call([workScheduleAPI, workScheduleAPI.getAllWorkOrderEvidence], workOrderId),
      call([workScheduleAPI, workScheduleAPI.getWorkOrderPoles], workOrderId),
      isSurvey
        ? call([workScheduleAPI, workScheduleAPI.getWorkOrderPolePhotos], workOrderId)
        : null,
    ])
    yield put(
      fetchFieldReportDataSuccess({
        workOrderId,
        evidence: evidence || [],
        poles: polesRes?.items || [],
        polePhotos: photosRes?.items || [],
        assets: [],
        assetsFailed: false,
      })
    )
  } catch (error: unknown) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tải dữ liệu báo cáo hiện trường từ máy chủ')
    yield put(fetchFieldReportDataFailure({ workOrderId, error: errorMsg }))
  }
}

/** Chạy một lời gọi, lỗi thì trả về null để các phần dữ liệu khác của popup vẫn hiện được */
function* callOrNull<T>(fn: () => Promise<T>) {
  try {
    const result: T = yield call(fn)
    return result
  } catch {
    return null
  }
}

/**
 * Tải dữ liệu xem trước của popup Chi tiết sự vụ.
 * Ca khảo sát: cột + ảnh/clip kỹ sư gửi + (nếu có cột sự cố) sự cố trên các tuyến để dò cột đang nằm trong phiếu khác.
 * Ca khác: cột của tuyến + ảnh bằng chứng.
 */
export function* handleFetchCasePreview(action: PayloadAction<CasePreviewRequest>) {
  const { workOrderId, isSurvey, isMaintenance, extraSegmentIds } = action.payload
  try {
    if (isMaintenance) {
      // Phiếu bảo dưỡng không có cột: tải danh sách tủ / node thay cho /poles
      const [assetsRes, evidenceRes]: [WorkOrderAssetItemPagedResult | null, EvidenceItem[] | null] =
        yield all([
          call(callOrNull<WorkOrderAssetItemPagedResult>, () => workScheduleAPI.getWorkOrderAssets(workOrderId)),
          call(callOrNull<EvidenceItem[]>, () => workScheduleAPI.getAllWorkOrderEvidence(workOrderId)),
        ])
      yield put(
        fetchCasePreviewSuccess({
          workOrderId,
          poles: [],
          polePhotos: [],
          evidence: evidenceRes || [],
          conflictFaults: [],
          assets: assetsRes?.items || [],
          assetsFailed: assetsRes === null,
        })
      )
    } else if (isSurvey) {
      const [polesRes, photosRes]: [WorkOrderPolePagedResult, PolePhotoItemPagedResult] = yield all([
        call([workScheduleAPI, workScheduleAPI.getWorkOrderPoles], workOrderId),
        call([workScheduleAPI, workScheduleAPI.getWorkOrderPolePhotos], workOrderId),
      ])
      const poles = polesRes.items || []
      const polePhotos = photosRes.items || []

      let conflictFaults: FaultItem[] = []
      const targets = surveyFaultTargets(poles, polePhotos)
      if (targets.length > 0) {
        const segIds = surveyConflictSegmentIds(poles, extraSegmentIds)
        if (segIds.length > 0) {
          // Một tuyến lỗi thì bỏ cả kết quả dò trùng, giống cách làm trước đây
          try {
            const results: FaultItem[][] = yield all(
              segIds.map((segId) =>
                call(fetchAllPages<FaultItem>, (page) =>
                  faultAPI.getFaults({ ...page, segment_id: segId, status: 'detected,confirmed,in_progress' })
                )
              )
            )
            conflictFaults = results.flat()
          } catch {
            conflictFaults = []
          }
        }
      }
      // Trạng thái phiếu đang giữ cột quyết định có hủy được không; phiếu nào tải lỗi thì popup báo chưa rõ trạng thái
      const conflictOrderIds = new Set(
        buildSurveyConflicts({ faults: conflictFaults, targets, currentWorkOrderId: workOrderId }).flatMap((c) => c.workOrderIds)
      )
      const conflictOrders: (WorkOrderDetail | null)[] = yield all(
        Array.from(conflictOrderIds, (id) =>
          call(callOrNull<WorkOrderDetail>, () => workScheduleAPI.getWorkOrderDetail(id))
        )
      )
      yield put(
        fetchCasePreviewSuccess({
          workOrderId,
          poles,
          polePhotos,
          evidence: [],
          conflictFaults,
          conflictOrders: conflictOrders.filter((order): order is WorkOrderDetail => order !== null),
          assets: [],
          assetsFailed: false,
        })
      )
    } else {
      const [polesRes, evidenceRes]: [WorkOrderPolePagedResult | null, EvidenceItem[] | null] =
        yield all([
          call(callOrNull<WorkOrderPolePagedResult>, () => workScheduleAPI.getWorkOrderPoles(workOrderId)),
          call(callOrNull<EvidenceItem[]>, () => workScheduleAPI.getAllWorkOrderEvidence(workOrderId)),
        ])
      yield put(
        fetchCasePreviewSuccess({
          workOrderId,
          poles: polesRes?.items || [],
          polePhotos: [],
          evidence: evidenceRes || [],
          conflictFaults: [],
          assets: [],
          assetsFailed: false,
        })
      )
    }
  } catch (error: unknown) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tải dữ liệu xem trước của lệnh công tác')
    yield put(fetchCasePreviewFailure({ workOrderId, error: errorMsg }))
  }
}

function* refreshCasePreview() {
  const request: CasePreviewRequest | null = yield select(
    (state: RootState) => state.workSchedule.casePreview.request
  )
  if (request) yield put(fetchCasePreviewRequest(request))
}

/** Hủy phiếu công tác khác đang giữ cột để giải phóng cột cho ca Kiểm tra */
function* handleCancelConflictWorkOrder(
  action: PayloadAction<{ workOrderId: string; poleId: string; note: string }>
) {
  const { workOrderId, poleId, note } = action.payload
  try {
    yield call([workScheduleAPI, workScheduleAPI.cancelWorkOrder], workOrderId, { note })
    toast.success(`Đã hủy phiếu ${workOrderId} và giải phóng cột ${poleId}!`)
    yield put(resolveConflictFinished())
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchDashboardDataRequest())
    yield call(refreshCasePreview)
  } catch (error: unknown) {
    const code = (error as { response?: { data?: { error?: { code?: string } } } })?.response?.data
      ?.error?.code
    if (code === 'INVALID_STATE_TRANSITION') {
      toast.error(`Phiếu ${workOrderId} đã có báo cáo hoàn thành hoặc đã đóng, không thể hủy.`)
      yield put(resolveConflictFinished())
    } else {
      const errorMsg = `Không thể hủy phiếu ${workOrderId}.`
      toast.error(errorMsg)
      yield put(resolveConflictFinished(errorMsg))
    }
  }
}

/**
 * Tải đề xuất phân lịch tự động, kỹ sư của xã và sự cố đang mở (để soạn ghi chú gợi ý).
 * Lỗi tải kỹ sư hoặc sự cố thì bỏ qua (ghi chú dạng tủ / tuyến); chỉ lỗi tải đề xuất mới báo.
 * takeLatest: đổi loại lịch nhanh thì kết quả của lượt cũ bị hủy.
 * `withContext = false` (đổi loại lịch): chỉ tải lại đề xuất, giữ kỹ sư / sự cố đã tải lúc mở popup.
 */
function* handleFetchAutoDispatchPreview(action: PayloadAction<AutoDispatchFetchRequest>) {
  const { communeId, taskKinds, withContext } = action.payload
  try {
    if (!withContext) {
      const preview: AutoDispatchPreview = yield call(
        [workScheduleAPI, workScheduleAPI.getAutoDispatchPreview],
        { ...(communeId ? { commune_id: communeId } : {}), task_kinds: taskKinds }
      )
      yield put(fetchAutoDispatchPreviewSuccess({ preview }))
      return
    }
    const [preview, engineersRes, faults]: [
      AutoDispatchPreview,
      WorkOrderAssigneePagedResult | null,
      FaultItem[] | null,
    ] = yield all([
      call([workScheduleAPI, workScheduleAPI.getAutoDispatchPreview], {
        ...(communeId ? { commune_id: communeId } : {}),
        task_kinds: taskKinds,
      }),
      communeId
        ? call(callOrNull<WorkOrderAssigneePagedResult>, () => workScheduleAPI.getAssignees(communeId))
        : null,
      call(callOrNull<FaultItem[]>, () =>
        fetchFaultsList({
          status: 'detected,confirmed,in_progress',
          data_source: ALL_FAULT_DATA_SOURCES,
          commune_id: communeId,
          page_size: 200,
        })
      ),
    ])
    const faultsById: Record<string, FaultItem> = {}
    ;(faults || []).forEach((f) => {
      if (f.fault_id) faultsById[f.fault_id] = f
    })
    yield put(
      fetchAutoDispatchPreviewSuccess({
        preview,
        faultsById,
        engineers: engineersRes?.items || [],
      })
    )
  } catch (error: unknown) {
    console.error('[AutoDispatch] Fetch preview failed:', error)
    toast.error(
      extractApiErrorMessage(error, 'Không thể lấy đề xuất phân lịch tự động từ hệ thống.')
    )
    yield put(fetchAutoDispatchPreviewFailure())
  }
}

/** Số ca của cả ba loại cho tab popup phân lịch: một lần gọi đề xuất gộp, đếm theo task_kind. Chỉ đọc, lỗi thì bỏ qua. */
function* handleFetchAutoDispatchKindCounts(action: PayloadAction<{ communeId?: string } | undefined>) {
  // Đóng popup (clear) cũng đi qua takeLatest: chỉ để huỷ lượt đếm đang chạy
  if (action.type === clearAutoDispatchKindCounts.type || !action.payload) return
  const { communeId } = action.payload
  try {
    const counts: Record<string, number> = yield call(
      [workScheduleAPI, workScheduleAPI.getAutoDispatchKindCounts],
      { ...(communeId ? { commune_id: communeId } : {}), task_kinds: [...DISPATCH_TASK_KINDS] }
    )
    yield put(fetchAutoDispatchKindCountsSuccess(counts))
  } catch {
    // Tab chưa chọn không hiện số là đủ, không báo lỗi
  }
}

/** Tạo hàng loạt theo lô 50, gửi lần lượt; lô lỗi thì dừng, không tự gửi lại (BE WO-AUTODISPATCH-3) */
function* handleSubmitAutoDispatchBatch(action: PayloadAction<CreateWorkOrderRequest[]>) {
  const items = action.payload
  const progressChannel: Channel<{ done: number; total: number }> = yield call(channel)
  const watcher: Task = yield fork(function* () {
    while (true) {
      const progress: { done: number; total: number } = yield take(progressChannel)
      yield put(setAutoDispatchProgress(progress.total > 1 ? progress : null))
    }
  })
  try {
    const { created, error }: { created: number; error?: unknown } = yield call(
      createInBatches,
      items,
      (batch: CreateWorkOrderRequest[]) => workScheduleAPI.createBatchWorkOrders(batch),
      (done: number, total: number) => progressChannel.put({ done, total })
    )

    if (!error) {
      toast.success(`Đã phê duyệt và khởi tạo thành công ${created} ca công tác!`)
      yield put(autoDispatchFinished({ kind: 'batch', created, failed: false }))
      return
    }

    console.error('[AutoDispatch] Submit batch failed:', error)
    let reason = extractApiErrorMessage(error, 'Có lỗi xảy ra khi tạo hàng loạt ca công tác.')
    // details.index tính trong lô đang gửi; các lô trước đã tạo hết nên vị trí thật = created + index
    const batchError = getApiErrorPayload(error)
    if (batchError?.code === 'INSPECTION_REQUIRED' && typeof batchError.details?.index === 'number') {
      const position = created + batchError.details.index + 1
      reason = `Đề xuất thứ ${position} có sự cố từ báo cáo người dân cần kiểm tra trước. Hãy tải lại đề xuất phân lịch rồi duyệt lại.`
    }
    if (created > 0) {
      // Các lô trước đã tạo thật: báo rõ để Quản lý đối chiếu phần còn lại
      toast.error(`Đã tạo ${created}/${items.length} ca. Phần còn lại chưa tạo: ${reason}`)
    } else {
      toast.error(reason)
    }
    yield put(autoDispatchFinished({ kind: 'batch', created, failed: true }))
  } finally {
    yield cancel(watcher)
    progressChannel.close()
  }
}

/** Duyệt và tạo ngay một ca riêng lẻ trong danh sách đề xuất */
function* handleApproveSingleProposal(
  action: PayloadAction<{ item: CreateWorkOrderRequest; successMessage: string }>
) {
  try {
    yield call([workScheduleAPI, workScheduleAPI.createBatchWorkOrders], [action.payload.item])
    toast.success(action.payload.successMessage)
    yield put(autoDispatchFinished({ kind: 'single', created: 1, failed: false }))
  } catch (error: unknown) {
    console.error('[AutoDispatch] Approve single failed:', error)
    toast.error(extractApiErrorMessage(error, 'Có lỗi xảy ra khi duyệt ca công tác này.'))
    yield put(autoDispatchFinished({ kind: 'single', created: 0, failed: true }))
  }
}

/**
 * Đếm sự cố chờ phân lịch (chưa vào lệnh nào) để hiện huy hiệu nút Phân lịch tự động; lỗi thì bỏ qua (chỉ là phần phụ).
 * Gồm cả confirmed: sự cố khảo sát sinh ra đã confirmed và auto-dispatch đề xuất sửa chữa cho chúng (WSR-4).
 */
function* handleFetchUnassignedFaultsCount(action: PayloadAction<string | undefined>) {
  try {
    const faults: FaultItem[] = yield call(fetchFaultsList, {
      commune_id: action.payload,
      status: 'detected,confirmed',
      page_size: 200,
      data_source: ALL_FAULT_DATA_SOURCES,
    })
    const unassigned = faults.filter(
      (f) => !f.work_order_id && (f.fault_status === 'detected' || f.fault_status === 'confirmed')
    )
    yield put(fetchUnassignedFaultsCountSuccess(unassigned.length))
  } catch (error: unknown) {
    console.warn('[WorkSchedule] Load unassigned faults count failed:', error)
  }
}

/** Tải các cấu hình lịch khảo sát định kỳ đang chạy để hiện trên trang Lịch; lỗi thì bỏ qua (chỉ là phần phụ) */
function* handleFetchRecurringSchedules(action: PayloadAction<string | undefined>) {
  try {
    const res: SurveyRecurringItemPagedResult = yield call(
      [workScheduleAPI, workScheduleAPI.getRecurringSurveySchedules],
      action.payload
    )
    yield put(fetchRecurringSchedulesSuccess(res?.items || []))
  } catch (error: unknown) {
    console.warn('[WorkSchedule] Load recurring schedules failed:', error)
  }
}

/** Tải lịch định kỳ, tuyến của xã và kỹ sư từng xã để dựng lưới tuần */
function* handleFetchRecurringModal(action: PayloadAction<string | undefined>) {
  const scopedCommune = action.payload
  try {
    const [schedules, segments]: [SurveyRecurringItemPagedResult, SegmentListItem[]] = yield all([
      call([workScheduleAPI, workScheduleAPI.getRecurringSurveySchedules], scopedCommune),
      call(fetchSegmentsList, scopedCommune),
    ])
    const items = schedules.items ?? []

    const communes = new Set<string>()
    if (scopedCommune) communes.add(scopedCommune)
    segments.forEach((s) => s.commune_id && communes.add(s.commune_id))
    items.forEach((s) => s.commune_id && communes.add(s.commune_id))
    const lists: (readonly [string, WorkOrderAssignee[]] | null)[] = yield all(
      [...communes].map((c) =>
        call(callOrNull<readonly [string, WorkOrderAssignee[]]>, async () => {
          const res = await workScheduleAPI.getAssignees(c)
          return [c, res.items ?? []] as const
        })
      )
    )
    const engineersByCommune: Record<string, WorkOrderAssignee[]> = {}
    lists.forEach((entry) => {
      if (entry) engineersByCommune[entry[0]] = entry[1]
    })
    yield put(fetchRecurringModalSuccess({ schedules: items, segments, engineersByCommune }))
  } catch (error: unknown) {
    console.error('[RecurringSurvey] Load failed:', error)
    toast.error('Không thể tải lịch khảo sát định kỳ.')
    yield put(fetchRecurringModalFailure())
  }
}

/**
 * Lưu lưới lịch tuần: gửi lần lượt từng lệnh (lỗi một hàng không chặn hàng khác),
 * rồi tải lại lịch từ máy chủ để lưới khớp dữ liệu thật.
 */
function* handleSaveRecurringGrid(action: PayloadAction<{ ops: SaveOp[]; communeId?: string }>) {
  const { ops, communeId } = action.payload
  try {
    const result: SaveResult = yield call(executeSave, ops, {
      create: (body) => workScheduleAPI.createRecurringSurveySchedule(body),
      patch: (id, body) => workScheduleAPI.patchRecurringSurveySchedule(id, body),
      remove: (id) => workScheduleAPI.deleteRecurringSurveySchedule(id),
    })
    const fresh: SurveyRecurringItemPagedResult = yield call(
      [workScheduleAPI, workScheduleAPI.getRecurringSurveySchedules],
      communeId
    )
    yield put(
      saveRecurringGridSuccess({
        succeeded: result.succeeded,
        errors: result.errors,
        failedSegments: Array.from(result.failedSegments),
        schedules: fresh.items ?? [],
      })
    )
    const failed = Object.keys(result.errors).length
    if (failed === 0) toast.success('Đã lưu lịch khảo sát định kỳ.')
    else toast.error(`${failed} ô chưa lưu được — xem các ô viền đỏ trên lưới.`)
  } catch (error: unknown) {
    console.error('[RecurringSurvey] Save failed:', error)
    toast.error('Không thể lưu lịch khảo sát định kỳ.')
    yield put(saveRecurringGridFailure())
  }
}

/** Duyệt yêu cầu xin hủy của kỹ sư: giao kỹ sư mới và/hoặc dời ngày, rồi tải lại lịch và chi tiết lệnh */
export function* handleApproveCancellationReassign(
  action: PayloadAction<{
    workOrderId: string
    newAssigneeId?: string
    scheduledDate: string
    dueDate: string
    note?: string
  }>
) {
  const { workOrderId, ...params } = action.payload
  try {
    yield call([workScheduleAPI, workScheduleAPI.approveCancellationReassign], workOrderId, params)
    toast.success('Đã duyệt yêu cầu xin hủy và cập nhật điều phối lịch thành công!')
    yield put(approveCancellationReassignSuccess())
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchWorkOrderDetailRequest(workOrderId))
  } catch (error: unknown) {
    const segmentNames: Record<string, string> | undefined = yield select(selectSegmentNames)
    const errorMsg = extractApiErrorMessage(error, 'Không thể điều phối lại lịch công tác trên máy chủ', segmentNames)
    toast.error(errorMsg)
    yield put(approveCancellationReassignFailure(errorMsg))
    yield* reloadIfStateChanged(error, workOrderId)
  }
}

/**
 * Quản lý xác nhận / từ chối ảnh hoặc clip khảo sát của một cột đèn.
 */
function* handleDecidePolePhoto(
  action: PayloadAction<{ workOrderId: string; photoId: string; payload: PolePhotoDecisionRequest }>
) {
  const { workOrderId, photoId, payload } = action.payload
  try {
    const updated: PolePhotoItem = yield call(
      [workScheduleAPI, workScheduleAPI.decidePolePhoto],
      workOrderId,
      photoId,
      payload
    )
    yield put(decidePolePhotoSuccess({ workOrderId, photo: updated }))
    toast.success(
      payload.decision === 'confirm'
        ? `Đã xác nhận báo cáo cột ${updated.pole_id || ''}!`
        : `Đã từ chối báo cáo ảnh/video cột ${updated.pole_id || ''}.`
    )
    if (payload.decision === 'confirm') {
      // Xác nhận ảnh là lúc backend ghi trạng thái mới của cột: làm mới thẻ Tình trạng chiếu sáng và màu cột trên GIS
      yield put(fetchDashboardDataRequest())
      yield put(fetchMapLayersRequest())
    }
  } catch (error: unknown) {
    yield put(decidePolePhotoFailure())
    const code = (error as { response?: { data?: { error?: { code?: string } } } })?.response?.data
      ?.error?.code
    if (code === 'POLE_VIDEO_NOT_VIEWED') {
      toast.error('Vui lòng phát xem clip video của cột này trước khi bấm Xác nhận.')
    } else if (code === 'POLE_PHOTO_INCONCLUSIVE') {
      toast.error(
        'Ảnh chưa được Kỹ sư chốt trạng thái đèn (Bình thường / Có sự cố). Vui lòng Yêu cầu làm lại hoặc bấm Từ chối nếu ảnh không dùng.'
      )
    } else {
      toast.error('Không thể cập nhật quyết định cho báo cáo cột đèn này.')
    }
  }
}

export default function* workScheduleSaga() {
  yield all([
    takeLatest(fetchFieldReportDataRequest.type, handleFetchFieldReportData),
    takeLeading(decidePolePhotoRequest.type, handleDecidePolePhoto),
    takeLatest(fetchAutoDispatchPreviewRequest.type, handleFetchAutoDispatchPreview),
    takeLatest(
      [fetchAutoDispatchKindCountsRequest.type, clearAutoDispatchKindCounts.type],
      handleFetchAutoDispatchKindCounts
    ),
    takeLeading(submitAutoDispatchBatchRequest.type, handleSubmitAutoDispatchBatch),
    takeLeading(approveSingleProposalRequest.type, handleApproveSingleProposal),
    takeLatest(fetchUnassignedFaultsCountRequest.type, handleFetchUnassignedFaultsCount),
    takeLatest(fetchRecurringSchedulesRequest.type, handleFetchRecurringSchedules),
    takeLatest(fetchRecurringModalRequest.type, handleFetchRecurringModal),
    takeLeading(saveRecurringGridRequest.type, handleSaveRecurringGrid),
    takeLeading(approveCancellationReassignRequest.type, handleApproveCancellationReassign),
    takeLatest(fetchCasePreviewRequest.type, handleFetchCasePreview),
    takeLeading(cancelConflictWorkOrderRequest.type, handleCancelConflictWorkOrder),
    takeLatest(checkWorkOrderFreshnessRequest.type, handleCheckWorkOrderFreshness),
    takeLatest(fetchWorkOrdersRequest.type, handleFetchWorkOrders),
    takeLatest(fetchWorkOrderDetailRequest.type, handleFetchWorkOrderDetail),
    takeLatest(fetchAssigneesRequest.type, handleFetchAssignees),
    takeLatest(fetchBusyGpsPolesRequest.type, handleFetchBusyGpsPoles),
    takeLatest(fetchNoStatusPolesRequest.type, handleFetchNoStatusPoles),
    takeLatest(fetchSuggestedSegmentsRequest.type, handleFetchSuggestedSegments),
    takeLatest(createWorkOrderRequest.type, handleCreateWorkOrder),
    takeLatest(patchWorkOrderRequest.type, handlePatchWorkOrder),
    takeLatest(followUpWorkOrderRequest.type, handleFollowUpWorkOrder),
    takeLatest(verifyWorkOrderRequest.type, handleVerifyWorkOrder),
    takeLatest(cancelWorkOrderRequest.type, handleCancelWorkOrder),
    takeLatest(returnWorkOrderRequest.type, handleReturnWorkOrder),
    takeLatest(rejectCancellationRequest.type, handleRejectCancellation),
  ])
}
