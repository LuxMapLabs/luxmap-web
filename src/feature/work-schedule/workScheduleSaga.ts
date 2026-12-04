import { channel, type Channel, type Task } from 'redux-saga'
import { all, call, cancel, fork, put, select, take, takeLatest, takeLeading } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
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
  PolePhotoItemPagedResult,
  PolePhotoItem,
  PolePhotoDecisionRequest,
  EvidenceItemPagedResult,
  AutoDispatchPreview,
} from '../../types/workorders/orders'
import { fetchFaultsList, fetchSegmentsList } from '../dashboard/dashboardAPI'
import type { SurveyRecurringItemPagedResult } from '../../types/survey-schedules/recurring'

import { executeSave, type SaveOp, type SaveResult } from '../../utils/work-schedule/recurringGrid'
import { createInBatches } from '../../utils/work-schedule/autoDispatch'
import type { FaultItem, FaultItemPagedResult } from '../../types/faults/faults'
import { faultAPI } from '../faults/faultAPI'
import { surveyFaultPoleIds, surveyConflictSegmentIds } from '../../utils/work-schedule/surveyPreview'
import type { RootState } from '../../redux/rootReducer'
import { fetchDashboardDataRequest } from '../dashboard/dashboardSlice'
import type { SegmentListItem, SegmentDetail } from '../../types/assets/segments'
import type { SetPoleLocationRequest, PoleListItem, PoleListItemPagedResult } from '../../types/assets/poles'
import { fetchAssetsRequest } from '../assets/assetSlice'
import assetAPI from '../assets/assetAPI'
import { fetchMapLayersRequest } from '../map/mapSlice'
import {
  isSameLine,
  orderPolesByChain,
  orderedPolesOfSegment,
  VERTEX_MATCH_METERS,
  type OrderedPole,
} from '../../utils/gis-map/segmentPoleOrder'
import {
  calculateDistanceMeters,
  calculateRouteLengthMeters,
  parseLineStringWkt,
  projectPointOnSegment,
} from '../../utils/gis-map/routeUtils'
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
  rejectConflictPhotoRequest,
  cancelConflictWorkOrderRequest,
  resolveConflictFinished,
  fetchAutoDispatchPreviewRequest,
  fetchAutoDispatchPreviewSuccess,
  fetchAutoDispatchPreviewFailure,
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
  approveCancellationReassignFinished,
  type CasePreviewRequest,
  type AutoDispatchFetchRequest,
} from './workScheduleSlice'
import { ALL_FAULT_DATA_SOURCES, WO_STATUS_LABELS_VN } from '../../constants/enums'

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

export function extractApiErrorMessage(err: unknown, fallbackMessage: string): string {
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
      return 'Còn báo cáo cột đèn chưa được Kỹ sư hiện trường chốt trạng thái (Đèn sáng / Đèn tắt). Vui lòng bấm "Yêu cầu làm lại" để Kỹ sư cập nhật kết luận.'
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
      CROSS_COMMUNE_REFERENCE: 'Dữ liệu được chọn không thuộc cùng địa bàn xã/phường.',
      WORK_ORDER_NOT_FOUND: 'Không tìm thấy phiếu công tác hoặc bạn không có quyền truy cập.',
      ASSET_NOT_FOUND: 'Không tìm thấy tuyến đường hoặc cột đèn trong hệ thống.',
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
function* handleCreateWorkOrder(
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
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tạo lệnh công tác trên máy chủ')
    yield put(createWorkOrderFailure(errorMsg))
    toast.error(errorMsg)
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
    yield call(workScheduleAPI.patchWorkOrder, workOrderId, payload)
    if (newAssigneeId) {
      yield call(workScheduleAPI.assignWorkOrder, workOrderId, { assigned_to: newAssigneeId })
    }
    yield put(patchWorkOrderSuccess())
    toast.success('Đã cập nhật lịch làm việc thành công trên máy chủ!')
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchWorkOrderDetailRequest(workOrderId))
  } catch (error: any) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể cập nhật lịch làm việc trên máy chủ')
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
      yield call([workScheduleAPI, workScheduleAPI.confirmAllPendingPolePhotos], parentWorkOrderId)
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

/**
 * Worker saga nghiệm thu và chuyển Superior
 */
function* handleVerifyWorkOrder(
  action: PayloadAction<{
    workOrderId: string
    note?: string
    materials_note?: string
    editedPoleLocations?: Record<string, SetPoleLocationRequest>
  }>
) {
  const { workOrderId, note, materials_note, editedPoleLocations } = action.payload
  try {
    const state: RootState = yield select()
    const beforePoles: PoleListItem[] = state.assets.poles || []
    const savedEdits: Record<string, SetPoleLocationRequest> =
      editedPoleLocations || state.workSchedule.editedGpsByWorkOrder?.[workOrderId] || {}
    const savedOrderIds: string[] =
      state.workSchedule.orderedGpsPolesByWorkOrder?.[workOrderId] || []
    const editEntries = Object.entries(savedEdits).filter(
      ([poleId, loc]) => Boolean(poleId) && typeof loc?.lat === 'number' && typeof loc?.lng === 'number'
    )

    // 1. Lấy chi tiết lệnh công tác hiện tại
    const currentDetail: WorkOrderDetail =
      state.workSchedule.workOrderDetail?.work_order_id === workOrderId
        ? state.workSchedule.workOrderDetail
        : yield call(workScheduleAPI.getWorkOrderDetail, workOrderId)

    // 1a. Tự động xác nhận ảnh khảo sát cột đèn (chỉ áp dụng cho phiếu survey) để Backend kích hoạt chuyển cột thành 'out' và tạo fault 'confirmed'
    if (!currentDetail?.task_kind || currentDetail.task_kind === 'survey') {
      yield call([workScheduleAPI, workScheduleAPI.confirmAllPendingPolePhotos], workOrderId)
    }

    // 1b. Với phiếu cập nhật vị trí cột (pole_gps_update) hoặc khi Quản lý có chỉnh sửa tọa độ:

    const reportedPoleLocations = currentDetail?.pole_locations || []
    const isPoleGpsOrderInitial =
      currentDetail?.task_kind === 'pole_gps_update' ||
      reportedPoleLocations.length > 0 ||
      editEntries.length > 0

    const stagedRollbackPoles: Array<{ poleMeta: PoleListItem; fallbackLoc?: SetPoleLocationRequest }> = []
    let currentAssetPoles: PoleListItem[] = beforePoles

    if (isPoleGpsOrderInitial && reportedPoleLocations.length > 0) {
      const missingAnyMeta = reportedPoleLocations.some(
        (rp) => rp.pole_id && !currentAssetPoles.some((p) => p.pole_id === rp.pole_id)
      )
      if (currentAssetPoles.length === 0 || missingAnyMeta) {
        currentAssetPoles = yield* fetchAllAssetPoles()
      }

      // Kiểm tra chống dính cột (< 2m) giữa các cột báo cáo với nhau VÀ với các cột cũ đã có GPS trên cùng tuyến đường
      const finalReportedCoords = reportedPoleLocations
        .filter((rp) => rp.pole_id && typeof rp.lat === 'number' && typeof rp.lng === 'number')
        .map((rp) => {
          const pid = rp.pole_id!
          const edited = savedEdits[pid]
          const lat = typeof edited?.lat === 'number' ? edited.lat : rp.lat!
          const lng = typeof edited?.lng === 'number' ? edited.lng : rp.lng!
          return { id: pid, coord: [lng, lat] as [number, number] }
        })
      const reportedIdSet = new Set(finalReportedCoords.map((item) => item.id))
      const checkSegmentId =
        currentDetail?.segment_id || state.workSchedule.workOrderDetail?.segment_id
      const existingSegmentPoles = checkSegmentId
        ? currentAssetPoles
            .filter(
              (p) =>
                p.segment_id === checkSegmentId &&
                p.pole_id &&
                !reportedIdSet.has(p.pole_id) &&
                p.location &&
                typeof p.location.lat === 'number' &&
                typeof p.location.lng === 'number' &&
                Number.isFinite(p.location.lat) &&
                Number.isFinite(p.location.lng)
            )
            .map((p) => ({
              id: p.external_ref || p.pole_id!,
              coord: [p.location!.lng, p.location!.lat] as [number, number],
            }))
        : []

      for (let i = 0; i < finalReportedCoords.length; i++) {
        for (let j = i + 1; j < finalReportedCoords.length; j++) {
          const dist = calculateDistanceMeters(
            finalReportedCoords[i].coord,
            finalReportedCoords[j].coord
          )
          if (dist < 2) {
            const msg = `Cột ${finalReportedCoords[i].id} và ${finalReportedCoords[j].id} đang quá sát hoặc trùng vị trí (${dist.toFixed(1)} m < 2 m). Vui lòng mở "Xem GIS" để kéo tách vị trí từng cột trước khi Duyệt!`
            yield put(verifyWorkOrderFailure(msg))
            toast.error(msg)
            return
          }
        }
        for (const existingPole of existingSegmentPoles) {
          const dist = calculateDistanceMeters(finalReportedCoords[i].coord, existingPole.coord)
          if (dist < 2) {
            const msg = `Cột ${finalReportedCoords[i].id} đang quá sát hoặc trùng vị trí với cột ${existingPole.id} trên tuyến (${dist.toFixed(1)} m < 2 m). Vui lòng mở "Xem GIS" để kéo chỉnh lại vị trí trước khi Duyệt!`
            yield put(verifyWorkOrderFailure(msg))
            toast.error(msg)
            return
          }
        }
      }
    }

    // 2. Nghiệm thu lệnh công tác trên Backend (ưu tiên gọi thẳng verifyWorkOrder để Backend tự ghi pole.Geom,
    //    sinh Audit Relocated gắn work_order_id chuẩn PG-12 và publish trạng thái đèn PG-20 trong cùng 1 transaction;
    //    chỉ khi tuyến cũ cách cột mới > 25m gây lỗi POLE_OFF_SEGMENT thì mới đồng bộ vị trí cột trước rồi gọi lại verify).
    let verifiedDetail: WorkOrderDetail
    try {
      verifiedDetail = yield call(workScheduleAPI.verifyWorkOrder, workOrderId, {
        note,
        materials_note,
      })
    } catch (firstVerifyErr: unknown) {
      const errCode = (
        firstVerifyErr as { response?: { data?: { error?: { code?: string }; code?: string } } }
      )?.response?.data?.error?.code
      if (errCode === 'POLE_OFF_SEGMENT' && isPoleGpsOrderInitial && reportedPoleLocations.length > 0) {
        for (const reportedLoc of reportedPoleLocations) {
          const poleId = reportedLoc.pole_id
          if (
            !poleId ||
            typeof reportedLoc.lat !== 'number' ||
            typeof reportedLoc.lng !== 'number'
          ) {
            continue
          }
          const poleMeta = currentAssetPoles.find((p) => p.pole_id === poleId)
          if (!poleMeta) continue

          yield call(assetAPI.updatePole, poleId, {
            external_ref: poleMeta.external_ref,
            segment_id: poleMeta.segment_id,
            feeder_id: poleMeta.feeder_id,
            feeder_source: poleMeta.feeder_source,
            geom_wkt: `POINT(${reportedLoc.lng} ${reportedLoc.lat})`,
            near_sensitive_poi: poleMeta.near_sensitive_poi,
            data_source: poleMeta.data_source,
            note: poleMeta.note,
          })
          stagedRollbackPoles.push({
            poleMeta,
            fallbackLoc: savedEdits[poleId] || { lat: reportedLoc.lat, lng: reportedLoc.lng },
          })
        }

        try {
          verifiedDetail = yield call(workScheduleAPI.verifyWorkOrder, workOrderId, {
            note,
            materials_note,
          })
        } catch (retryVerifyErr: unknown) {
          for (const item of stagedRollbackPoles) {
            if (item.poleMeta.pole_id) {
              try {
                const origLoc = item.poleMeta.location
                if (origLoc && typeof origLoc.lat === 'number' && typeof origLoc.lng === 'number') {
                  yield call(assetAPI.updatePole, item.poleMeta.pole_id, {
                    external_ref: item.poleMeta.external_ref,
                    segment_id: item.poleMeta.segment_id,
                    feeder_id: item.poleMeta.feeder_id,
                    feeder_source: item.poleMeta.feeder_source,
                    geom_wkt: `POINT(${origLoc.lng} ${origLoc.lat})`,
                    near_sensitive_poi: item.poleMeta.near_sensitive_poi,
                    data_source: item.poleMeta.data_source,
                    note: item.poleMeta.note,
                  })
                } else if (item.fallbackLoc) {
                  yield call(assetAPI.setPoleLocation, item.poleMeta.pole_id, {
                    lat: item.fallbackLoc.lat,
                    lng: item.fallbackLoc.lng,
                  })
                }
              } catch {
                // Bỏ qua lỗi phụ khi rollback
              }
            }
          }
          throw retryVerifyErr
        }
      } else {
        throw firstVerifyErr
      }
    }

    // 3. Nếu Quản lý có kéo thả tinh chỉnh tọa độ trong Xem GIS, cập nhật tạm bằng updatePole trước để tất cả cột nằm đúng trên đường tuyến mới khi gọi updateSegment
    for (const [poleId, loc] of editEntries) {
      const poleMeta = currentAssetPoles.find((p) => p.pole_id === poleId)
      if (poleMeta) {
        try {
          yield call(assetAPI.updatePole, poleId, {
            external_ref: poleMeta.external_ref,
            segment_id: poleMeta.segment_id,
            feeder_id: poleMeta.feeder_id,
            feeder_source: poleMeta.feeder_source,
            geom_wkt: `POINT(${loc.lng} ${loc.lat})`,
            near_sensitive_poi: poleMeta.near_sensitive_poi,
            data_source: poleMeta.data_source,
            note: poleMeta.note,
          })
        } catch {
          // Bỏ qua nếu không cập nhật tạm được
        }
      }
    }

    // 4. Với phiếu cập nhật vị trí cột (pole_gps_update), tự động nối tuần tự từng cột theo thứ tự Quản lý đã chọn và cập nhật lại hình học tuyến đường (geom_wkt)
    const targetSegmentId =
      verifiedDetail?.segment_id || currentDetail?.segment_id || state.workSchedule.workOrderDetail?.segment_id
    const isPoleGpsOrder =
      verifiedDetail?.task_kind === 'pole_gps_update' ||
      currentDetail?.task_kind === 'pole_gps_update' ||
      state.workSchedule.workOrderDetail?.task_kind === 'pole_gps_update'
    if (isPoleGpsOrder && targetSegmentId) {
      try {
        const [segDetail, allAfterPoles]: [SegmentDetail, PoleListItem[]] = yield all([
          call(assetAPI.getSegmentDetail, targetSegmentId),
          call(fetchAllAssetPoles),
        ])
        const previous = orderedPolesOfSegment(beforePoles, targetSegmentId)
        const after = orderedPolesOfSegment(allAfterPoles, targetSegmentId)

        // Xác định danh sách cột báo cáo theo đúng thứ tự tuần tự mà Quản lý đã chọn trong Xem GIS
        const rawReportedIds = reportedPoleLocations
          .map((rp) => rp.pole_id)
          .filter((id): id is string => Boolean(id))
        const orderedReportedIds =
          savedOrderIds.length > 0
            ? [
                ...savedOrderIds.filter((id) => rawReportedIds.includes(id)),
                ...rawReportedIds.filter((id) => !savedOrderIds.includes(id)),
              ]
            : rawReportedIds
        const reportedSet = new Set(orderedReportedIds)

        const baseLine = parseLineStringWkt(segDetail.geom_wkt)
        let newCoords: [number, number][] = []

        interface RouteNode {
          id?: string
          coord: [number, number]
        }

        let nodes: RouteNode[] = []
        if (baseLine.length >= 2) {
          const usedPrevIds = new Set<string>()
          nodes = baseLine.map((vertex) => {
            const matchedPrev = previous.find(
              (p) =>
                !usedPrevIds.has(p.id) &&
                calculateDistanceMeters(p.coord, vertex) <= VERTEX_MATCH_METERS
            )
            if (matchedPrev) {
              usedPrevIds.add(matchedPrev.id)
              return { id: matchedPrev.id, coord: vertex }
            }
            return { coord: vertex }
          })
          nodes = nodes.filter((n) => !n.id || !reportedSet.has(n.id))
        } else {
          const staticAfter = after.filter((p) => !reportedSet.has(p.id))
          if (staticAfter.length >= 2) {
            nodes = orderPolesByChain(staticAfter).map((p) => ({ id: p.id, coord: p.coord }))
          } else if (staticAfter.length === 1) {
            nodes = [{ id: staticAfter[0].id, coord: staticAfter[0].coord }]
          }
        }

        // Lần lượt nối từng cột báo cáo theo đúng thứ tự tuần tự (Bước 1 -> Bước 2 -> ...)
        const polesToInsert: OrderedPole[] =
          orderedReportedIds.length > 0
            ? orderedReportedIds
                .map((pid) => after.find((p) => p.id === pid))
                .filter((p): p is OrderedPole => Boolean(p))
            : after

        let chainDir: -1 | 1 = 1

        polesToInsert.forEach((pole, stepIdx) => {
          const existingIdx = nodes.findIndex((n) => n.id === pole.id)
          if (existingIdx !== -1) {
            nodes = nodes.filter((_, idx) => idx !== existingIdx)
          }
          if (nodes.length === 0) {
            nodes = [{ id: pole.id, coord: pole.coord }]
            return
          }
          if (nodes.length === 1) {
            nodes = [...nodes, { id: pole.id, coord: pole.coord }]
            chainDir = 1
            return
          }

          const prevStepPoleId = stepIdx > 0 ? polesToInsert[stepIdx - 1]?.id : null
          const prevNodeIdx = prevStepPoleId ? nodes.findIndex((n) => n.id === prevStepPoleId) : -1

          if (prevNodeIdx !== -1) {
            if (stepIdx === 1) {
              if (prevNodeIdx === nodes.length - 1) {
                chainDir = 1
              } else if (prevNodeIdx === 0) {
                chainDir = -1
              } else {
                const prevPt = nodes[prevNodeIdx - 1].coord
                const nextPt = nodes[prevNodeIdx + 1].coord
                const costAfter =
                  calculateDistanceMeters(nodes[prevNodeIdx].coord, pole.coord) +
                  calculateDistanceMeters(pole.coord, nextPt) -
                  calculateDistanceMeters(nodes[prevNodeIdx].coord, nextPt)
                const costBefore =
                  calculateDistanceMeters(prevPt, pole.coord) +
                  calculateDistanceMeters(pole.coord, nodes[prevNodeIdx].coord) -
                  calculateDistanceMeters(prevPt, nodes[prevNodeIdx].coord)
                chainDir = costBefore < costAfter ? -1 : 1
              }
            }

            if (chainDir === -1) {
              nodes = [
                ...nodes.slice(0, prevNodeIdx),
                { id: pole.id, coord: pole.coord },
                ...nodes.slice(prevNodeIdx),
              ]
            } else {
              nodes = [
                ...nodes.slice(0, prevNodeIdx + 1),
                { id: pole.id, coord: pole.coord },
                ...nodes.slice(prevNodeIdx + 1),
              ]
            }
            return
          }

          let bestIdx = 0
          let bestT = 0
          let bestDist = Infinity
          for (let i = 0; i < nodes.length - 1; i++) {
            const proj = projectPointOnSegment(pole.coord, nodes[i].coord, nodes[i + 1].coord)
            if (proj.dist < bestDist) {
              bestDist = proj.dist
              bestIdx = i
              bestT = proj.t
            }
          }
          const lastEdgeIdx = nodes.length - 2
          const dStart = calculateDistanceMeters(pole.coord, nodes[0].coord)
          const dEnd = calculateDistanceMeters(pole.coord, nodes[nodes.length - 1].coord)

          if (bestIdx === 0 && bestT <= 0) {
            nodes = [{ id: pole.id, coord: pole.coord }, ...nodes]
            chainDir = -1
          } else if (bestIdx === lastEdgeIdx && bestT >= 1) {
            nodes = [...nodes, { id: pole.id, coord: pole.coord }]
            chainDir = 1
          } else if (bestDist > 25 && (dStart <= dEnd ? bestIdx === 0 : bestIdx === lastEdgeIdx)) {
            if (dStart < dEnd) {
              nodes = [{ id: pole.id, coord: pole.coord }, ...nodes]
              chainDir = -1
            } else {
              nodes = [...nodes, { id: pole.id, coord: pole.coord }]
              chainDir = 1
            }
          } else {
            nodes = [
              ...nodes.slice(0, bestIdx + 1),
              { id: pole.id, coord: pole.coord },
              ...nodes.slice(bestIdx + 1),
            ]
            chainDir = 1
          }
        })

        // Khử các đỉnh trùng nhau liên tiếp (< 0.05m) để LineString WKT luôn hợp lệ trong PostGIS / NetTopologySuite
        const rawCoords = nodes.map((n) => n.coord)
        newCoords = rawCoords.filter(
          (pt, idx) => idx === 0 || calculateDistanceMeters(rawCoords[idx - 1], pt) >= 0.05
        )

        if (newCoords.length >= 2) {
          const newWkt = `LINESTRING(${newCoords.map((c) => `${c[0]} ${c[1]}`).join(', ')})`
          const newLengthM = Math.max(1, Math.round(calculateRouteLengthMeters(newCoords)))
          if (!isSameLine(newWkt, segDetail.geom_wkt)) {
            const seg = segDetail.segment
            yield call(assetAPI.updateSegment, targetSegmentId, {
              external_ref: seg.external_ref,
              segment_name: seg.segment_name,
              road_class: seg.road_class,
              length_m: newLengthM,
              geom_wkt: newWkt,
              data_source: seg.data_source,
            })
          }
        }
      } catch {
        // Nếu không cập nhật được hình tuyến phụ thì vẫn giữ kết quả duyệt cột thành công
      }
    }

    // 5. Ghi chính thức tọa độ Quản lý đã tinh chỉnh lên từng cột đèn qua PUT /poles/{id}/location kèm bản ghi Audit (lúc này đường tuyến đã nối qua cột nên luôn thỏa mãn <= 25m)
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

    if (editEntries.length > 0 || savedOrderIds.length > 0) {
      yield put(clearEditedGpsLocations(workOrderId))
    }

    yield put(verifyWorkOrderSuccess())
    if (failedAdjustments.length > 0) {
      toast.warning(
        `Đã duyệt báo cáo nhưng không thể lưu tọa độ tinh chỉnh cho ${failedAdjustments.length} cột — ${failedAdjustments.join('; ')}`
      )
    } else if (
      currentDetail?.task_kind === 'repair' ||
      verifiedDetail?.task_kind === 'repair' ||
      materials_note
    ) {
      yield put(closeCaseDetail())
      toast.success('🎉 Đã duyệt nghiệm thu sửa chữa và gửi báo cáo lên Cấp trên thành công!')
    } else if (adjustedCount > 0) {
      toast.success(
        `🎉 Đã duyệt báo cáo GPS và cập nhật tọa độ tinh chỉnh của ${adjustedCount} cột lên bản đồ GIS!`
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
    const errorMsg = extractApiErrorMessage(error, 'Không thể duyệt nghiệm thu trên máy chủ')
    yield put(verifyWorkOrderFailure(errorMsg))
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
          `Đã gửi yêu cầu làm lại nhưng chưa đổi được hạn chót: ${extractApiErrorMessage(patchError, 'lỗi không xác định')}. Hãy dùng Sửa lịch để đổi hạn.`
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
function* handleFetchFieldReportData(
  action: PayloadAction<{ workOrderId: string; isSurvey: boolean }>
) {
  const { workOrderId, isSurvey } = action.payload
  try {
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
function* handleFetchCasePreview(action: PayloadAction<CasePreviewRequest>) {
  const { workOrderId, isSurvey, extraSegmentIds } = action.payload
  try {
    if (isSurvey) {
      const [polesRes, photosRes]: [WorkOrderPolePagedResult, PolePhotoItemPagedResult] = yield all([
        call([workScheduleAPI, workScheduleAPI.getWorkOrderPoles], workOrderId),
        call([workScheduleAPI, workScheduleAPI.getWorkOrderPolePhotos], workOrderId),
      ])
      const poles = polesRes.items || []
      const polePhotos = photosRes.items || []

      let conflictFaults: FaultItem[] = []
      if (surveyFaultPoleIds(poles, polePhotos).length > 0) {
        const segIds = surveyConflictSegmentIds(poles, extraSegmentIds)
        if (segIds.length > 0) {
          const results: (FaultItemPagedResult | null)[] = yield all(
            segIds.map((segId) =>
              call(callOrNull<FaultItemPagedResult>, () =>
                faultAPI.getFaults({ segment_id: segId, page_size: 200 })
              )
            )
          )
          // Một tuyến lỗi thì bỏ cả kết quả dò trùng, giống cách làm trước đây
          conflictFaults = results.some((r) => r === null)
            ? []
            : results.flatMap((r) => r?.items || [])
        }
      }
      yield put(fetchCasePreviewSuccess({ workOrderId, poles, polePhotos, evidence: [], conflictFaults }))
    } else {
      const [polesRes, evidenceRes]: [WorkOrderPolePagedResult | null, EvidenceItemPagedResult | null] =
        yield all([
          call(callOrNull<WorkOrderPolePagedResult>, () => workScheduleAPI.getWorkOrderPoles(workOrderId)),
          call(callOrNull<EvidenceItemPagedResult>, () =>
            workScheduleAPI.getWorkOrderEvidence(workOrderId)
          ),
        ])
      yield put(
        fetchCasePreviewSuccess({
          workOrderId,
          poles: polesRes?.items || [],
          polePhotos: [],
          evidence: evidenceRes?.items || [],
          conflictFaults: [],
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

/** Loại cột khỏi báo cáo khảo sát (từ chối ảnh/video) vì cột đang nằm trong phiếu khác */
function* handleRejectConflictPhoto(
  action: PayloadAction<{
    workOrderId: string
    photoId: string
    poleId: string
    conflictWorkOrderId: string
  }>
) {
  const { workOrderId, photoId, poleId, conflictWorkOrderId } = action.payload
  try {
    yield call([workScheduleAPI, workScheduleAPI.decidePolePhoto], workOrderId, photoId, {
      decision: 'reject',
      note: `Từ chối vì cột ${poleId} đang nằm trong phiếu công tác ${conflictWorkOrderId}.`,
    })
    toast.success(`Đã loại cột ${poleId} khỏi báo cáo khảo sát.`)
    yield put(resolveConflictFinished())
    yield call(refreshCasePreview)
  } catch {
    toast.error(`Không thể từ chối báo cáo của cột ${poleId}.`)
    yield put(resolveConflictFinished())
  }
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
    } else {
      toast.error(`Không thể hủy phiếu ${workOrderId}.`)
    }
    yield put(resolveConflictFinished())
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
function* handleApproveCancellationReassign(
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
    yield put(approveCancellationReassignFinished())
    yield put(fetchWorkOrdersRequest(undefined))
    yield put(fetchWorkOrderDetailRequest(workOrderId))
  } catch (error: unknown) {
    const message = (error as { message?: string })?.message
    toast.error('Không thể điều phối lại lịch công tác: ' + (message || 'Lỗi hệ thống'))
    yield put(approveCancellationReassignFinished())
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
        'Ảnh chưa được Kỹ sư chốt trạng thái (Sáng/Tắt). Vui lòng Yêu cầu làm lại hoặc bấm Từ chối nếu ảnh không dùng.'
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
    takeLeading(submitAutoDispatchBatchRequest.type, handleSubmitAutoDispatchBatch),
    takeLeading(approveSingleProposalRequest.type, handleApproveSingleProposal),
    takeLatest(fetchUnassignedFaultsCountRequest.type, handleFetchUnassignedFaultsCount),
    takeLatest(fetchRecurringSchedulesRequest.type, handleFetchRecurringSchedules),
    takeLatest(fetchRecurringModalRequest.type, handleFetchRecurringModal),
    takeLeading(saveRecurringGridRequest.type, handleSaveRecurringGrid),
    takeLeading(approveCancellationReassignRequest.type, handleApproveCancellationReassign),
    takeLatest(fetchCasePreviewRequest.type, handleFetchCasePreview),
    takeLeading(rejectConflictPhotoRequest.type, handleRejectConflictPhoto),
    takeLeading(cancelConflictWorkOrderRequest.type, handleCancelConflictWorkOrder),
    takeLatest(checkWorkOrderFreshnessRequest.type, handleCheckWorkOrderFreshness),
    takeLatest(fetchWorkOrdersRequest.type, handleFetchWorkOrders),
    takeLatest(fetchWorkOrderDetailRequest.type, handleFetchWorkOrderDetail),
    takeLatest(fetchAssigneesRequest.type, handleFetchAssignees),
    takeLatest(fetchBusyGpsPolesRequest.type, handleFetchBusyGpsPoles),
    takeLatest(createWorkOrderRequest.type, handleCreateWorkOrder),
    takeLatest(patchWorkOrderRequest.type, handlePatchWorkOrder),
    takeLatest(followUpWorkOrderRequest.type, handleFollowUpWorkOrder),
    takeLatest(verifyWorkOrderRequest.type, handleVerifyWorkOrder),
    takeLatest(cancelWorkOrderRequest.type, handleCancelWorkOrder),
    takeLatest(returnWorkOrderRequest.type, handleReturnWorkOrder),
    takeLatest(rejectCancellationRequest.type, handleRejectCancellation),
  ])
}
