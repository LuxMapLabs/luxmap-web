import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { WorkOrderItem, WorkOrderDetail, WorkOrderAssignee, WorkOrderItemPagedResult, CreateWorkOrderRequest, PatchWorkOrderRequest, FollowUpWorkOrderRequest, WorkOrderAttachmentItem, WorkOrderPoleLocation, WorkOrderPoleLampReport, EvidenceItem, WorkOrderPole, PolePhotoItem, PolePhotoDecisionRequest, AutoDispatchPreview, AutoDispatchRequest, MaintenanceTarget, WorkOrderAssetItem } from '../../types/workorders/orders'
import type { SetPoleLocationRequest } from '../../types/assets/poles'
import type { FaultItem } from '../../types/faults/faults'
import type { SurveyRecurringItem } from '../../types/survey-schedules/recurring'
import type { SegmentListItem } from '../../types/assets/segments'
import type { SaveOp, ScheduleError } from '../../utils/work-schedule/recurringGrid'
import type { GpsDraftBase, GpsRouteNode } from '../../utils/work-schedule/gpsReportRoute'
import type { SchedulingSuggestionKind, TaskKind } from '../../types/common/enums'
import type { GetWorkOrdersFilter } from './workScheduleAPI'
import {
  mapWorkOrdersToScheduleCases,
  formatSegmentDisplay,
  segmentLabelFromIds,
  type SegmentNameMap,
} from '../../utils/work-schedule/workScheduleUtils'

// ==========================================
// CẤU TRÚC HỒ SƠ SỰ VỤ & THANH TIẾN TRÌNH (UI STATE)
// Backend trả về từng WorkOrderItem độc lập có case_id,
// Frontend gom nhóm và hiển thị dưới dạng Stepper các giai đoạn.
// ==========================================

export interface SchedulePhase {
  phaseType: TaskKind
  name: string
  date: string
  dueDate?: string
  createdAt?: string
  rawStatus?: string
  assigneeId: string
  assigneeName: string
  status: 'pending' | 'reported' | 'ended'
  notes?: string
  returnReason?: string
  workOrderId?: string
  segmentId?: string
  poleIds?: string[] // Danh sách các cột đèn cụ thể cần kiểm tra / sửa chữa / cập nhật GPS
  lampStatePoleIds?: string[] // Danh sách cột được ghi trạng thái đèn (từ PG-23: mọi cột của phiếu)
  qrPdfFiles?: WorkOrderAttachmentItem[] // File PDF chứa mã QR quản lý gửi xuống cho kỹ sư
  assetTargets?: MaintenanceTarget[] // Tủ điện / IoT node của phiếu bảo dưỡng, giữ đúng thứ tự backend trả
  cancellationRequest?: {
    status: 'none' | 'pending' | 'rejected'
    reason: string
    requestedAt?: string
    requestedBy?: string
    rejectReason?: string
    rejectedAt?: string
  }
  report?: {
    submittedAt: string
    summary: string
    videoUrl?: string
    photoEvidence?: string[]
    luxMeasured?: string
    suggestedMaterialsNote?: string // Kỹ sư tự do nhập ghi chú đề xuất
    usedMaterialsNote?: string      // Kỹ sư nhập / Quản lý tự do chỉnh sửa
    poleGpsLocations?: WorkOrderPoleLocation[] // Tọa độ GPS các cột kỹ sư gửi lên
    poleLampReports?: WorkOrderPoleLampReport[] // Cột đã có GPS chỉ báo trạng thái đèn, giữ vị trí cũ (PG-24)
    aiDetections?: Array<{
      poleId: string
      issue: string
      confidence: number
    }>
  }
}

export interface ScheduleCase {
  code: string                  // Ví dụ: SCH-001 (giữ nguyên xuyên suốt)
  title: string
  segment: string
  createdAt?: string            // Ngày giờ tạo của vụ việc
  currentPhaseIndex: number     // 0: Khảo sát, 1: Kiểm tra, 2: Sửa chữa, 3: Cấp trên
  isTerminated: boolean         // True nếu bị từ chối duyệt hoặc đóng sớm
  endReason?: string
  poleIds?: string[]            // Cột đèn liên quan của sự vụ
  hasPendingCancellationRequest?: boolean // Có yêu cầu xin hủy lịch từ kỹ sư hiện trường đang chờ duyệt
  phases: SchedulePhase[]       // Lịch sử các giai đoạn
}

export interface WorkScheduleState {
  // 1. Thực thể API Backend 
  workOrders: WorkOrderItem[]
  totalWorkOrders: number
  selectedWorkOrderId: string | null
  workOrderDetail: WorkOrderDetail | null
  assignees: WorkOrderAssignee[]
  /** segment_id -> tên tuyến (từ API tuyến đường) để hiển thị lịch và chi tiết lệnh */
  segmentNames: SegmentNameMap
  /** segment_id -> external_ref (mã tuyến do nhóm quản lý). Chỉ để hiển thị "Tên (mã)", không dùng để dò tuyến */
  segmentRefs: SegmentNameMap

  // 2. Loading & Error flags
  isLoadingWorkOrders: boolean
  workOrdersError: string | null
  isLoadingDetail: boolean
  detailError: string | null
  isLoadingAssignees: boolean
  assigneesError: string | null
  busyGpsPoleIds: string[]
  isLoadingBusyGpsPoles: boolean
  busyGpsPolesError: string | null
  /** Cột đã có GPS nhưng chưa có trạng thái đèn trên tuyến đang chọn; null = chưa biết (chưa tải hoặc tải lỗi) */
  noStatusPoleIds: string[] | null
  /** Tuyến của từng cột đang chờ lên lịch theo một loại gợi ý (mỗi cột một phần tử); segmentIds null = đang tải hoặc tải lỗi */
  suggestedSegments: { kind: SchedulingSuggestionKind; segmentIds: string[] | null } | null
  isSubmitting: boolean
  actionError: string | null
  /** Sự cố QR chưa kiểm tra khiến tạo phiếu sửa bị 409 INSPECTION_REQUIRED (WSR-2); trang Lịch gợi ý tạo phiếu kiểm tra */
  inspectionRequiredFaultIds: string[]
  /** Duyệt phiếu sửa chữa bị từ chối vì khai báo bộ đèn của một số cột (REPAIR-FIXTURE-CHANGES) */
  verifyFixtureIssue: { workOrderId: string; message: string; returnNote: string } | null

  // Tương thích ngược cho các selector chung
  isLoading: boolean
  error: string | null

  // 3. UI State cho Calendar & Stepper
  cases: ScheduleCase[]
  selectedCaseCode: string | null
  viewingPhaseIndex: number
  currentMonth: number // 0-indexed
  currentYear: number
  filterPhase:
    | 'all'
    | TaskKind
    | 'ended'
    | 'has_report'
    | 'has_cancel'
    | 'overdue'
  /** Tọa độ GPS tạm do Quản lý kéo thả tinh chỉnh trong popup Xem GIS (chỉ lưu thật khi bấm Duyệt báo cáo) */
  editedGpsByWorkOrder: Record<string, Record<string, SetPoleLocationRequest>>
  /** Hình tuyến tạm Quản lý chỉnh trong popup Xem GIS (lưu lên tuyến trước khi nghiệm thu, lúc bấm Duyệt) */
  editedRouteByWorkOrder: Record<string, GpsRouteNode[]>
  /** Hình tuyến và GPS kỹ sư gửi lúc lưu bản tạm, để biết bản tạm đã cũ */
  editedGpsBaseByWorkOrder: Record<string, GpsDraftBase>
  /**
   * Phiếu đang mở vừa bị thay đổi ở nơi khác (kỹ sư trên mobile, phiên Quản lý khác).
   * Chỉ báo cho Quản lý bấm Tải lại, không tự ghi đè dữ liệu đang xem để không xoá form đang nhập dở.
   */
  remoteWorkOrderChange: { workOrderId: string; woStatus?: WorkOrderDetail['wo_status'] } | null

  // 4. Dữ liệu popup Báo cáo hiện trường (ảnh nghiệm thu, cột đèn, ảnh/clip khảo sát của một lệnh)
  fieldReport: {
    workOrderId: string | null
    evidence: EvidenceItem[]
    poles: WorkOrderPole[]
    polePhotos: PolePhotoItem[]
    /** Tủ điện / IoT node của phiếu bảo dưỡng (GET /work-orders/{id}/assets), theo position */
    assets: WorkOrderAssetItem[]
    /** true khi tải danh sách tài sản lỗi: popup quay về hiện mã tài sản từ asset_targets */
    assetsFailed: boolean
    isLoading: boolean
    error: string | null
    decidingPhotoId: string | null
  }

  // 5. Dữ liệu xem trước trong popup Chi tiết sự vụ (cột, ảnh khảo sát, ảnh nghiệm thu, sự cố để dò trùng phiếu)
  casePreview: {
    request: CasePreviewRequest | null
    workOrderId: string | null
    poles: WorkOrderPole[]
    polePhotos: PolePhotoItem[]
    evidence: EvidenceItem[]
    /** Sự cố trên các tuyến liên quan, dùng để dò cột đang nằm trong phiếu khác */
    conflictFaults: FaultItem[]
    /** Các phiếu đang giữ cột khảo sát, để biết trạng thái cả khi phiếu nằm ngoài tháng đang xem */
    conflictOrders: WorkOrderDetail[]
    /** Tủ điện / IoT node của phiếu bảo dưỡng (GET /work-orders/{id}/assets), theo position */
    assets: WorkOrderAssetItem[]
    assetsFailed: boolean
    isLoading: boolean
    error: string | null
    isResolvingConflict: boolean
  }

  // 6. Popup Phân lịch tự động
  autoDispatch: AutoDispatchState

  // 7. Lịch khảo sát định kỳ: các cấu hình đang chạy hiện trên trang Lịch, và dữ liệu của popup lưới tuần
  recurringSchedules: SurveyRecurringItem[]
  recurringModal: RecurringModalState

  /** Số sự cố mới phát hiện chưa vào lệnh nào, hiện trên nút Phân lịch tự động */
  unassignedFaultsCount: number

  /** Đang duyệt xin hủy kèm giao lại kỹ sư / dời ngày (popup giữ spinner đến khi xong) */
  isReassigning: boolean
}

export interface RecurringModalState {
  schedules: SurveyRecurringItem[]
  segments: SegmentListItem[]
  engineersByCommune: Record<string, WorkOrderAssignee[]>
  isLoading: boolean
  isSaving: boolean
  /** Tăng mỗi lần tải xong, để popup dựng lại lưới từ dữ liệu máy chủ */
  loadId: number
  /** Kết quả lần lưu gần nhất (id tăng dần): lịch tải lại từ máy chủ + lỗi theo ô */
  saveResult: {
    id: number
    succeeded: number
    errors: Record<string, ScheduleError>
    failedSegments: string[]
    schedules: SurveyRecurringItem[]
  } | null
}

export interface AutoDispatchState {
  preview: AutoDispatchPreview | null
  /** Sự cố đang mở của xã, để soạn ghi chú gợi ý và cảnh báo sự cố IoT đã tự phục hồi */
  faultsById: Record<string, FaultItem>
  /** Kỹ sư của xã tải từ máy chủ; rỗng thì popup dùng danh sách kỹ sư truyền vào */
  engineers: WorkOrderAssignee[]
  isLoading: boolean
  /** Lần tải đề xuất gần nhất thất bại (popup hiện lỗi kèm nút tải lại thay vì quay mãi) */
  loadError: boolean
  isSubmitting: boolean
  batchProgress: { done: number; total: number } | null
  /** Tăng mỗi lần tải đề xuất thành công, để popup dựng lại danh sách ca đang chỉnh sửa */
  loadId: number
  /** Kết quả lần tạo ca gần nhất (id tăng dần) để popup biết lúc đóng / tải lại */
  result: { id: number; kind: 'batch' | 'single'; created: number; failed: boolean } | null
  /** Số ca đề xuất của từng loại lịch để hiện sẵn trên tab; null = chưa có (đang tải hoặc tải lỗi) */
  kindCounts: Record<string, number> | null
}

export interface AutoDispatchFetchRequest {
  communeId?: string
  taskKinds: AutoDispatchRequest['task_kinds']
  /** true: tải kèm kỹ sư và sự cố của xã (lần mở popup); false: chỉ tải lại đề xuất (đổi loại lịch) */
  withContext: boolean
}

export interface FieldReportDataRequest {
  workOrderId: string
  isSurvey: boolean
  /** Phiếu bảo dưỡng: tải danh sách tủ / node thay cho danh sách cột */
  isMaintenance?: boolean
}

export interface CasePreviewRequest {
  workOrderId: string
  isSurvey: boolean
  /** Phiếu bảo dưỡng: tải danh sách tủ / node thay cho danh sách cột */
  isMaintenance?: boolean
  /** Mã tuyến lấy từ chi tiết lệnh, bổ sung vào tuyến của các cột khi dò trùng phiếu */
  extraSegmentIds: string[]
}

const now = new Date()

const initialState: WorkScheduleState = {
  workOrders: [],
  totalWorkOrders: 0,
  selectedWorkOrderId: null,
  workOrderDetail: null,
  assignees: [],
  segmentNames: {},
  segmentRefs: {},

  isLoadingWorkOrders: false,
  workOrdersError: null,
  isLoadingDetail: false,
  detailError: null,
  isLoadingAssignees: false,
  assigneesError: null,
  busyGpsPoleIds: [],
  isLoadingBusyGpsPoles: false,
  busyGpsPolesError: null,
  noStatusPoleIds: null,
  suggestedSegments: null,
  isSubmitting: false,
  actionError: null,
  inspectionRequiredFaultIds: [],
  verifyFixtureIssue: null,

  isLoading: false,
  error: null,

  cases: [],
  selectedCaseCode: null,
  viewingPhaseIndex: 0,
  currentMonth: now.getMonth(),
  currentYear: now.getFullYear(),
  filterPhase: 'all',
  editedGpsByWorkOrder: {},
  editedRouteByWorkOrder: {},
  editedGpsBaseByWorkOrder: {},
  remoteWorkOrderChange: null,
  fieldReport: {
    workOrderId: null,
    evidence: [],
    poles: [],
    polePhotos: [],
    assets: [],
    assetsFailed: false,
    isLoading: false,
    error: null,
    decidingPhotoId: null,
  },
  casePreview: {
    request: null,
    workOrderId: null,
    poles: [],
    polePhotos: [],
    evidence: [],
    conflictFaults: [],
    conflictOrders: [],
    assets: [],
    assetsFailed: false,
    isLoading: false,
    error: null,
    isResolvingConflict: false,
  },
  autoDispatch: {
    preview: null,
    faultsById: {},
    engineers: [],
    // Popup mở lần đầu hiện "đang tải" ngay, trước khi kịp gửi yêu cầu
    isLoading: true,
    loadError: false,
    isSubmitting: false,
    batchProgress: null,
    loadId: 0,
    result: null,
    kindCounts: null,
  },
  unassignedFaultsCount: 0,
  isReassigning: false,
  recurringSchedules: [],
  recurringModal: {
    schedules: [],
    segments: [],
    engineersByCommune: {},
    // Popup mở lần đầu hiện "đang tải" ngay, trước khi kịp gửi yêu cầu
    isLoading: true,
    isSaving: false,
    loadId: 0,
    saveResult: null,
  },
}

/**
 * Điền dữ liệu chỉ có ở chi tiết phiếu (ghi chú, cột, file đính kèm, báo cáo...) vào giai đoạn tương ứng.
 * GET /work-orders (danh sách) KHÔNG trả note, nên gọi lại hàm này sau mỗi lần dựng lại lịch từ danh sách;
 * nếu không, ghi chú bị thay bằng tiêu đề.
 */
function mergeDetailIntoCases(state: WorkScheduleState, detail: WorkOrderDetail) {
    // Tự động gán poleIds, cập nhật báo cáo và segment từ chi tiết vào phase và case tương ứng
        const faultPoleIds = (detail.faults || []).map((f) => f.pole_id).filter(Boolean) as string[]
    const targetPoleIds = (detail.pole_ids || []).filter(Boolean) as string[]
    const poleIds = Array.from(new Set([...targetPoleIds, ...faultPoleIds]))
    const segmentLabel = segmentLabelFromIds(
      [
        detail.segment_id,
        ...(detail.segment_ids ?? []),
        // Phiếu sửa chữa / kiểm tra có thể gồm sự cố ở nhiều tuyến: hiện đủ các tuyến, tuyến chính trước
        ...(detail.faults ?? []).map((f) => f.segment_id),
      ],
      state.segmentNames
    )

    state.cases.forEach((c) => {
      c.phases.forEach((p) => {
        if (p.workOrderId === detail.work_order_id) {
          if (poleIds.length > 0) {
            p.poleIds = poleIds
          }
          if (detail.lamp_state_pole_ids) {
            p.lampStatePoleIds = detail.lamp_state_pole_ids
          }
          if (detail.note) {
            p.notes = detail.note
          }
          if (detail.attachments && detail.attachments.length > 0) {
            p.qrPdfFiles = detail.attachments
          }
          if (detail.scheduled_date) {
            p.date = detail.scheduled_date.substring(0, 10)
          }
          if (detail.due_date) {
            p.dueDate = detail.due_date.substring(0, 10)
          }
          if (detail.assigned_to !== undefined) {
            p.assigneeId = detail.assigned_to || ''
            const matchedAssignee = state.assignees.find((a) => a.user_id === detail.assigned_to)
            if (matchedAssignee?.full_name) {
              p.assigneeName = matchedAssignee.full_name
            } else if (!detail.assigned_to) {
              p.assigneeName = 'Chưa phân công'
            }
          }
          if (detail.wo_status) {
            p.rawStatus = detail.wo_status
            if (detail.wo_status === 'done') p.status = 'reported'
            else if (detail.wo_status === 'verified') p.status = 'ended'
          }
          p.returnReason =
            detail.wo_status !== 'done' && detail.wo_status !== 'verified' && detail.review_note
              ? detail.review_note
              : undefined
          if (
            detail.report_note ||
            detail.wo_status === 'done' ||
            detail.wo_status === 'verified' ||
            Boolean(detail.pole_locations && detail.pole_locations.length > 0) ||
            Boolean(detail.pole_lamp_reports && detail.pole_lamp_reports.length > 0)
          ) {
            p.report = {
              ...(p.report || {
                submittedAt: `${p.date} 17:00`,
                summary: 'Báo cáo kỹ thuật hiện trường',
              }),
              summary: detail.report_note || p.report?.summary || 'Báo cáo kỹ thuật hiện trường',
              submittedAt: detail.completed_at
                ? new Date(detail.completed_at).toLocaleString('vi-VN')
                : p.report?.submittedAt || `${p.date} 17:00`,
              usedMaterialsNote: detail.materials_used || p.report?.usedMaterialsNote,
              suggestedMaterialsNote: detail.materials_note || p.report?.suggestedMaterialsNote,
              poleGpsLocations:
                detail.pole_locations && detail.pole_locations.length > 0
                  ? detail.pole_locations
                  : p.report?.poleGpsLocations,
              // Lần nộp sau thay toàn bộ báo cáo (PG-19): mảng rỗng là "không còn", không giữ bản cũ,
              // nếu không một cột vừa đổi sang gửi tọa độ sẽ hiện hai lần. Chỉ giữ khi backend chưa có khoá này.
              poleLampReports: detail.pole_lamp_reports ?? p.report?.poleLampReports,
            }
          }
        }
      })
      if (c.code === (detail.case_id || detail.work_order_id)) {
        if (poleIds.length > 0) {
          c.poleIds = poleIds
        }
        if (segmentLabel) {
          c.segment = formatSegmentDisplay(segmentLabel, detail.title, state.segmentNames)
        } else if (!c.segment || c.segment === '-') {
          const fallbackSeg = formatSegmentDisplay(undefined, detail.title, state.segmentNames)
          if (fallbackSeg !== '-') {
            c.segment = fallbackSeg
          }
        }
      }
    })
}

/**
 * Dựng lại lịch từ danh sách rồi điền lại dữ liệu của chi tiết phiếu đang mở (danh sách không có ghi chú).
 * Bỏ qua bước điền lại khi danh sách đã mới hơn chi tiết: chi tiết cũ sẽ kéo trạng thái / ngày về giá trị cũ,
 * và lần tải chi tiết kế tiếp sẽ điền lại.
 */
function rebuildCases(state: WorkScheduleState) {
  state.cases = mapWorkOrdersToScheduleCases(state.workOrders, state.assignees, state.segmentNames)
  const detail = state.workOrderDetail
  if (!detail?.work_order_id) return
  const listed = state.workOrders.find((w) => w.work_order_id === detail.work_order_id)
  const listedAt = listed?.updated_at ? Date.parse(listed.updated_at) : NaN
  const detailAt = detail.updated_at ? Date.parse(detail.updated_at) : NaN
  if (!(listedAt > detailAt)) mergeDetailIntoCases(state, detail)
}

/** Phiếu chưa xếp ngày đang mở trong popup chi tiết (xem `showUnscheduledWorkOrder`) */
function openedUnscheduledOrder(state: WorkScheduleState): WorkOrderDetail | null {
  const detail = state.workOrderDetail
  if (!detail?.work_order_id || detail.scheduled_date || detail.wo_status === 'cancelled') return null
  const opened = state.cases.find((c) => c.code === state.selectedCaseCode)
  return opened?.phases.some((p) => p.workOrderId === detail.work_order_id) ? detail : null
}

export const workScheduleSlice = createSlice({
  name: 'workSchedule',
  initialState,
  reducers: {
    // -------------------------------------------------------------
    // 1. TẢI DANH SÁCH LỆNH CÔNG TÁC (Tương đương fetchMapLayers bên mapSlice)
    // -------------------------------------------------------------
    fetchWorkOrdersRequest(state, _action: PayloadAction<GetWorkOrdersFilter | undefined>) {
      state.isLoadingWorkOrders = true
      state.isLoading = true
      state.workOrdersError = null
      state.error = null
    },
    fetchWorkOrdersSuccess(state, action: PayloadAction<WorkOrderItemPagedResult>) {
      state.isLoadingWorkOrders = false
      state.isLoading = false
      state.workOrdersError = null
      state.error = null
      const opened = openedUnscheduledOrder(state)
      state.workOrders = action.payload.items || []
      state.totalWorkOrders = action.payload.total || 0
      // Phiếu chưa xếp ngày không thuộc tháng nào: đang mở thì giữ lại, nếu không popup tự đóng
      if (opened && !state.workOrders.some((w) => w.work_order_id === opened.work_order_id)) {
        state.workOrders.push(opened)
      }

      // Ánh xạ an toàn sang cấu trúc Stepper cho giao diện Lịch
      rebuildCases(state)

      if (state.selectedCaseCode) {
        const found = state.cases.find((c) => c.code === state.selectedCaseCode)
        if (found) {
          state.viewingPhaseIndex = Math.min(state.viewingPhaseIndex, found.phases.length - 1)
        } else {
          state.selectedCaseCode = null
          state.viewingPhaseIndex = 0
        }
      }
    },
    fetchSegmentNamesSuccess(state, action: PayloadAction<SegmentNameMap>) {
      state.segmentNames = action.payload
    },
    fetchSegmentRefsSuccess(state, action: PayloadAction<SegmentNameMap>) {
      state.segmentRefs = action.payload
    },
    fetchWorkOrdersFailure(state, action: PayloadAction<string>) {
      state.isLoadingWorkOrders = false
      state.isLoading = false
      state.workOrdersError = action.payload
      state.error = action.payload
    },

    // -------------------------------------------------------------
    // 2. CHI TIẾT LỆNH CÔNG TÁC (Tương đương fetchPoleDetail bên mapSlice)
    // -------------------------------------------------------------
    fetchWorkOrderDetailRequest(state, action: PayloadAction<string>) {
      state.selectedWorkOrderId = action.payload
      state.isLoadingDetail = true
      state.detailError = null
    },
    fetchWorkOrderDetailSuccess(state, action: PayloadAction<WorkOrderDetail>) {
      state.isLoadingDetail = false
      state.workOrderDetail = action.payload
      state.detailError = null
      if (state.remoteWorkOrderChange?.workOrderId === action.payload.work_order_id) {
        state.remoteWorkOrderChange = null
      }

      mergeDetailIntoCases(state, action.payload)
    },
    /**
     * Phiếu chưa xếp ngày không có trong danh sách theo tháng của backend: thêm phiếu vừa tải chi tiết
     * vào lịch để mở được. Đóng phiếu rồi thì lần tải danh sách kế tiếp sẽ bỏ nó ra.
     */
    showUnscheduledWorkOrder(state, action: PayloadAction<WorkOrderDetail>) {
      state.workOrders = [
        ...state.workOrders.filter((w) => w.work_order_id !== action.payload.work_order_id),
        action.payload,
      ]
      rebuildCases(state)
    },
    fetchWorkOrderDetailFailure(state, action: PayloadAction<string>) {
      state.isLoadingDetail = false
      state.detailError = action.payload
    },
    clearWorkOrderDetail(state) {
      state.selectedWorkOrderId = null
      state.workOrderDetail = null
      state.isLoadingDetail = false
      state.detailError = null
    },

    // -------------------------------------------------------------
    // 3. TẢI DANH SÁCH KỸ SƯ HIỆN TRƯỜNG
    // -------------------------------------------------------------
    fetchAssigneesRequest(state, _action: PayloadAction<string | undefined>) {
      state.isLoadingAssignees = true
      state.assigneesError = null
    },
    fetchAssigneesSuccess(state, action: PayloadAction<WorkOrderAssignee[]>) {
      state.isLoadingAssignees = false
      state.assigneesError = null
      state.assignees = action.payload || []
      if (state.workOrders.length > 0) {
        rebuildCases(state)
      }
    },
    fetchAssigneesFailure(state, action: PayloadAction<string>) {
      state.isLoadingAssignees = false
      state.assigneesError = action.payload
    },

    // -------------------------------------------------------------
    // 4. CÁC TÁC VỤ MUTATION (Nhận trực tiếp 100% Request DTOs từ Backend)
    // -------------------------------------------------------------
    createWorkOrderRequest(
      state,
      _action: PayloadAction<{ request: CreateWorkOrderRequest; attachmentFiles?: File[] }>
    ) {
      state.isSubmitting = true
      state.actionError = null
    },
    createWorkOrderSuccess(state) {
      state.isSubmitting = false
      state.actionError = null
    },
    createWorkOrderFailure(state, action: PayloadAction<string>) {
      state.isSubmitting = false
      state.actionError = action.payload
    },

    patchWorkOrderRequest(
      state,
      _action: PayloadAction<{
        workOrderId: string
        payload: PatchWorkOrderRequest
        newAssigneeId?: string
      }>
    ) {
      state.isSubmitting = true
      state.actionError = null
    },
    patchWorkOrderSuccess(state) {
      state.isSubmitting = false
      state.actionError = null
    },
    patchWorkOrderFailure(state, action: PayloadAction<string>) {
      state.isSubmitting = false
      state.actionError = action.payload
    },

    followUpWorkOrderRequest(
      state,
      _action: PayloadAction<{
        parentWorkOrderId: string
        payload: FollowUpWorkOrderRequest
        nextPhaseLabel?: string
      }>
    ) {
      state.isSubmitting = true
      state.actionError = null
    },
    followUpWorkOrderSuccess(state) {
      state.isSubmitting = false
      state.actionError = null
    },
    followUpWorkOrderFailure(state, action: PayloadAction<string>) {
      state.isSubmitting = false
      state.actionError = action.payload
    },

    verifyWorkOrderRequest(
      state,
      _action: PayloadAction<{
        workOrderId: string
        note?: string
        editedPoleLocations?: Record<string, SetPoleLocationRequest>
      }>
    ) {
      state.isSubmitting = true
      state.actionError = null
      state.verifyFixtureIssue = null
    },
    verifyWorkOrderSuccess(state) {
      state.isSubmitting = false
      state.actionError = null
    },
    verifyWorkOrderFailure(state, action: PayloadAction<string>) {
      state.isSubmitting = false
      state.actionError = action.payload
    },
    setVerifyFixtureIssue(state, action: PayloadAction<WorkScheduleState['verifyFixtureIssue']>) {
      state.verifyFixtureIssue = action.payload
    },

    cancelWorkOrderRequest(
      state,
      _action: PayloadAction<{
        workOrderId: string
        note?: string
        successMessage?: string
      }>
    ) {
      state.isSubmitting = true
      state.actionError = null
    },
    cancelWorkOrderSuccess(state) {
      state.isSubmitting = false
      state.actionError = null
    },
    cancelWorkOrderFailure(state, action: PayloadAction<string>) {
      state.isSubmitting = false
      state.actionError = action.payload
    },

    returnWorkOrderRequest(
      state,
      _action: PayloadAction<{
        workOrderId: string
        note: string
        /** Hạn hoàn thành mới (YYYY-MM-DD); có thì đổi hạn của chính phiếu này sau khi trả về */
        dueDate?: string
      }>
    ) {
      state.isSubmitting = true
      state.actionError = null
    },
    returnWorkOrderSuccess(state) {
      state.isSubmitting = false
      state.actionError = null
      state.verifyFixtureIssue = null
    },
    returnWorkOrderFailure(state, action: PayloadAction<string>) {
      state.isSubmitting = false
      state.actionError = action.payload
    },

    rejectCancellationRequest(
      state,
      _action: PayloadAction<{
        workOrderId: string
        rejectReason: string
      }>
    ) {
      state.isSubmitting = true
      state.actionError = null
    },
    rejectCancellationSuccess(state, action: PayloadAction<WorkOrderDetail>) {
      state.isSubmitting = false
      state.actionError = null
      if (state.workOrderDetail && state.workOrderDetail.work_order_id === action.payload.work_order_id) {
        state.workOrderDetail = action.payload
      }
    },
    rejectCancellationFailure(state, action: PayloadAction<string>) {
      state.isSubmitting = false
      state.actionError = action.payload
    },

    // -------------------------------------------------------------
    // 5. UI STATE REDUCERS (Lịch, Bộ lọc, Stepper modal)
    // -------------------------------------------------------------
    setCurrentMonth(state, action: PayloadAction<{ month: number; year: number }>) {
      state.currentMonth = action.payload.month
      state.currentYear = action.payload.year
    },
    changeMonth(state, action: PayloadAction<number>) {
      let newMonth = state.currentMonth + action.payload
      let newYear = state.currentYear
      if (newMonth < 0) {
        newMonth = 11
        newYear -= 1
      } else if (newMonth > 11) {
        newMonth = 0
        newYear += 1
      }
      state.currentMonth = newMonth
      state.currentYear = newYear
    },
    setFilterPhase(state, action: PayloadAction<WorkScheduleState['filterPhase']>) {
      state.filterPhase = action.payload
    },
    openCaseDetail(state, action: PayloadAction<{ code: string; phaseIndex?: number }>) {
      state.selectedCaseCode = action.payload.code
      const found = state.cases.find((c) => c.code === action.payload.code)
      if (found) {
        state.viewingPhaseIndex =
          action.payload.phaseIndex !== undefined
            ? action.payload.phaseIndex
            : found.currentPhaseIndex
      }
    },
    closeCaseDetail(state) {
      state.selectedCaseCode = null
      state.remoteWorkOrderChange = null
    },
    /** Hỏi lại máy chủ xem phiếu đang mở có bị đổi ở nơi khác không (saga so updated_at / trạng thái) */
    checkWorkOrderFreshnessRequest(_state, _action: PayloadAction<string>) {},
    setRemoteWorkOrderChange(
      state,
      action: PayloadAction<WorkScheduleState['remoteWorkOrderChange']>
    ) {
      state.remoteWorkOrderChange = action.payload
    },
    setViewingPhaseIndex(state, action: PayloadAction<number>) {
      state.viewingPhaseIndex = action.payload
    },
    resetScheduleToDefault(state) {
      state.cases = []
      state.workOrders = []
      state.totalWorkOrders = 0
    },

    fetchBusyGpsPolesRequest(state, _action: PayloadAction<string>) {
      state.isLoadingBusyGpsPoles = true
      state.busyGpsPolesError = null
      state.busyGpsPoleIds = []
    },
    fetchBusyGpsPolesSuccess(state, action: PayloadAction<string[]>) {
      state.isLoadingBusyGpsPoles = false
      state.busyGpsPoleIds = action.payload
    },
    fetchBusyGpsPolesFailure(state, action: PayloadAction<string>) {
      state.isLoadingBusyGpsPoles = false
      state.busyGpsPolesError = action.payload
      state.busyGpsPoleIds = []
    },
    clearBusyGpsPoles(state) {
      state.isLoadingBusyGpsPoles = false
      state.busyGpsPolesError = null
      state.busyGpsPoleIds = []
    },
    fetchNoStatusPolesRequest(state, _action: PayloadAction<{ segmentId: string; bbox: string }>) {
      state.noStatusPoleIds = null
    },
    fetchNoStatusPolesSuccess(state, action: PayloadAction<string[]>) {
      state.noStatusPoleIds = action.payload
    },
    fetchSuggestedSegmentsRequest(state, action: PayloadAction<SchedulingSuggestionKind>) {
      state.suggestedSegments = { kind: action.payload, segmentIds: null }
    },
    fetchSuggestedSegmentsSuccess(state, action: PayloadAction<{ kind: SchedulingSuggestionKind; segmentIds: string[] }>) {
      // Đã đổi loại phiếu hoặc đóng form thì bỏ kết quả về muộn
      if (state.suggestedSegments?.kind === action.payload.kind) state.suggestedSegments = action.payload
    },
    clearSuggestedSegments(state) {
      state.suggestedSegments = null
    },
    saveEditedGpsLocations(
      state,
      action: PayloadAction<{
        workOrderId: string
        locations: Record<string, SetPoleLocationRequest>
        /** Không truyền thì giữ hình tuyến tạm đang có; mảng rỗng thì xoá */
        route?: GpsRouteNode[]
        /** Không truyền thì giữ dữ liệu gốc đang có */
        base?: GpsDraftBase
      }>
    ) {
      const { workOrderId, locations, route, base } = action.payload
      if (Object.keys(locations).length === 0) {
        delete state.editedGpsByWorkOrder[workOrderId]
      } else {
        state.editedGpsByWorkOrder[workOrderId] = locations
      }
      if (route) {
        if (route.length < 2) {
          delete state.editedRouteByWorkOrder[workOrderId]
        } else {
          state.editedRouteByWorkOrder[workOrderId] = route
        }
      }
      if (!state.editedGpsByWorkOrder[workOrderId] && !state.editedRouteByWorkOrder[workOrderId]) {
        delete state.editedGpsBaseByWorkOrder[workOrderId]
      } else if (base) {
        state.editedGpsBaseByWorkOrder[workOrderId] = base
      }
    },
    clearEditedGpsLocations(state, action: PayloadAction<string>) {
      delete state.editedGpsByWorkOrder[action.payload]
      delete state.editedRouteByWorkOrder[action.payload]
      delete state.editedGpsBaseByWorkOrder[action.payload]
    },

    // -------------------------------------------------------------
    // 5. POPUP BÁO CÁO HIỆN TRƯỜNG CỦA KỸ SƯ
    // -------------------------------------------------------------
    fetchFieldReportDataRequest(
      state,
      action: PayloadAction<FieldReportDataRequest>
    ) {
      state.fieldReport = {
        workOrderId: action.payload.workOrderId,
        evidence: [],
        poles: [],
        polePhotos: [],
        assets: [],
        assetsFailed: false,
        isLoading: true,
        error: null,
        decidingPhotoId: null,
      }
    },
    fetchFieldReportDataSuccess(
      state,
      action: PayloadAction<{
        workOrderId: string
        evidence: EvidenceItem[]
        poles: WorkOrderPole[]
        polePhotos: PolePhotoItem[]
        assets: WorkOrderAssetItem[]
        assetsFailed: boolean
      }>
    ) {
      if (state.fieldReport.workOrderId !== action.payload.workOrderId) return
      state.fieldReport.evidence = action.payload.evidence
      state.fieldReport.poles = action.payload.poles
      state.fieldReport.polePhotos = action.payload.polePhotos
      state.fieldReport.assets = action.payload.assets
      state.fieldReport.assetsFailed = action.payload.assetsFailed
      state.fieldReport.isLoading = false
      state.fieldReport.error = null
    },
    fetchFieldReportDataFailure(state, action: PayloadAction<{ workOrderId: string; error: string }>) {
      if (state.fieldReport.workOrderId !== action.payload.workOrderId) return
      state.fieldReport.isLoading = false
      state.fieldReport.error = action.payload.error
    },
    decidePolePhotoRequest(
      state,
      action: PayloadAction<{ workOrderId: string; photoId: string; payload: PolePhotoDecisionRequest }>
    ) {
      state.fieldReport.decidingPhotoId = action.payload.photoId
    },
    decidePolePhotoSuccess(state, action: PayloadAction<{ workOrderId: string; photo: PolePhotoItem }>) {
      state.fieldReport.decidingPhotoId = null
      if (state.fieldReport.workOrderId !== action.payload.workOrderId) return
      const updated = action.payload.photo
      state.fieldReport.polePhotos = state.fieldReport.polePhotos.map((item) =>
        item.photo_id === updated.photo_id ? updated : item
      )
    },
    decidePolePhotoFailure(state) {
      state.fieldReport.decidingPhotoId = null
    },
    // -------------------------------------------------------------
    // 6. XEM TRƯỚC TRONG POPUP CHI TIẾT SỰ VỤ
    // -------------------------------------------------------------
    fetchCasePreviewRequest(state, action: PayloadAction<CasePreviewRequest>) {
      const sameOrder = state.casePreview.workOrderId === action.payload.workOrderId
      state.casePreview = {
        ...state.casePreview,
        request: action.payload,
        workOrderId: action.payload.workOrderId,
        // Cùng lệnh (tải lại sau khi xử lý trùng phiếu): giữ dữ liệu cũ để danh sách không nhấp nháy
        poles: sameOrder ? state.casePreview.poles : [],
        polePhotos: sameOrder ? state.casePreview.polePhotos : [],
        evidence: sameOrder ? state.casePreview.evidence : [],
        conflictFaults: sameOrder ? state.casePreview.conflictFaults : [],
        conflictOrders: sameOrder ? state.casePreview.conflictOrders : [],
        assets: sameOrder ? state.casePreview.assets : [],
        assetsFailed: false,
        isLoading: true,
        error: null,
      }
    },
    fetchCasePreviewSuccess(
      state,
      action: PayloadAction<{
        workOrderId: string
        poles: WorkOrderPole[]
        polePhotos: PolePhotoItem[]
        evidence: EvidenceItem[]
        conflictFaults: FaultItem[]
        conflictOrders?: WorkOrderDetail[]
        assets: WorkOrderAssetItem[]
        assetsFailed: boolean
      }>
    ) {
      if (state.casePreview.workOrderId !== action.payload.workOrderId) return
      state.casePreview.poles = action.payload.poles
      state.casePreview.polePhotos = action.payload.polePhotos
      state.casePreview.evidence = action.payload.evidence
      state.casePreview.conflictFaults = action.payload.conflictFaults
      state.casePreview.conflictOrders = action.payload.conflictOrders ?? []
      state.casePreview.assets = action.payload.assets
      state.casePreview.assetsFailed = action.payload.assetsFailed
      state.casePreview.isLoading = false
      state.casePreview.error = null
    },
    fetchCasePreviewFailure(state, action: PayloadAction<{ workOrderId: string; error: string }>) {
      if (state.casePreview.workOrderId !== action.payload.workOrderId) return
      state.casePreview.poles = []
      state.casePreview.polePhotos = []
      state.casePreview.evidence = []
      state.casePreview.conflictFaults = []
      state.casePreview.conflictOrders = []
      state.casePreview.assets = []
      state.casePreview.isLoading = false
      state.casePreview.error = action.payload.error
    },
    clearCasePreview(state) {
      state.casePreview = initialState.casePreview
    },
    cancelConflictWorkOrderRequest(
      state,
      _action: PayloadAction<{ workOrderId: string; poleId: string; note: string }>
    ) {
      state.casePreview.isResolvingConflict = true
      state.actionError = null
    },
    /** Kèm thông báo lỗi khi còn gửi lại được: popup hủy phiếu trùng giữ nguyên */
    resolveConflictFinished(state, action: PayloadAction<string | undefined>) {
      state.casePreview.isResolvingConflict = false
      state.actionError = action.payload ?? null
    },

    // -------------------------------------------------------------
    // 7. POPUP PHÂN LỊCH TỰ ĐỘNG
    // -------------------------------------------------------------
    fetchAutoDispatchPreviewRequest(state, _action: PayloadAction<AutoDispatchFetchRequest>) {
      state.autoDispatch.isLoading = true
      state.autoDispatch.loadError = false
    },
    fetchAutoDispatchPreviewSuccess(
      state,
      action: PayloadAction<{
        preview: AutoDispatchPreview
        /** Không có khi chỉ tải lại đề xuất: giữ sự cố / kỹ sư đã tải */
        faultsById?: Record<string, FaultItem>
        engineers?: WorkOrderAssignee[]
      }>
    ) {
      state.autoDispatch.preview = action.payload.preview
      if (action.payload.faultsById) state.autoDispatch.faultsById = action.payload.faultsById
      if (action.payload.engineers && action.payload.engineers.length > 0) {
        state.autoDispatch.engineers = action.payload.engineers
      }
      state.autoDispatch.isLoading = false
      state.autoDispatch.loadError = false
      state.autoDispatch.loadId += 1
    },
    fetchAutoDispatchPreviewFailure(state) {
      // Giữ nguyên đề xuất đang hiện để Quản lý không mất các chỉnh sửa
      state.autoDispatch.isLoading = false
      state.autoDispatch.loadError = true
    },
    // Tải lại thì giữ số cũ đến khi có số mới; lỗi thì bỏ qua (tab loại chưa chọn không có số)
    fetchAutoDispatchKindCountsRequest(_state, _action: PayloadAction<{ communeId?: string }>) {},
    fetchAutoDispatchKindCountsSuccess(state, action: PayloadAction<Record<string, number>>) {
      state.autoDispatch.kindCounts = action.payload
    },
    clearAutoDispatchKindCounts(state) {
      state.autoDispatch.kindCounts = null
    },
    submitAutoDispatchBatchRequest(state, _action: PayloadAction<CreateWorkOrderRequest[]>) {
      state.autoDispatch.isSubmitting = true
      state.autoDispatch.batchProgress = null
    },
    approveSingleProposalRequest(
      state,
      _action: PayloadAction<{ item: CreateWorkOrderRequest; successMessage: string }>
    ) {
      state.autoDispatch.isSubmitting = true
    },
    setAutoDispatchProgress(state, action: PayloadAction<{ done: number; total: number } | null>) {
      state.autoDispatch.batchProgress = action.payload
    },
    autoDispatchFinished(
      state,
      action: PayloadAction<{ kind: 'batch' | 'single'; created: number; failed: boolean }>
    ) {
      state.autoDispatch.isSubmitting = false
      state.autoDispatch.batchProgress = null
      state.autoDispatch.result = {
        id: (state.autoDispatch.result?.id ?? 0) + 1,
        ...action.payload,
      }
    },
    // -------------------------------------------------------------
    // 8. LỊCH KHẢO SÁT ĐỊNH KỲ
    // -------------------------------------------------------------
    fetchRecurringSchedulesRequest(state, _action: PayloadAction<string | undefined>) {
      void state
    },
    fetchUnassignedFaultsCountRequest(state, _action: PayloadAction<string | undefined>) {
      void state
    },
    setInspectionRequiredFaultIds(state, action: PayloadAction<string[]>) {
      state.inspectionRequiredFaultIds = action.payload
    },
    fetchUnassignedFaultsCountSuccess(state, action: PayloadAction<number>) {
      state.unassignedFaultsCount = action.payload
    },
    fetchRecurringSchedulesSuccess(state, action: PayloadAction<SurveyRecurringItem[]>) {
      state.recurringSchedules = action.payload.filter((s) => s.is_active)
    },
    fetchRecurringModalRequest(state, _action: PayloadAction<string | undefined>) {
      state.recurringModal.isLoading = true
    },
    fetchRecurringModalSuccess(
      state,
      action: PayloadAction<{
        schedules: SurveyRecurringItem[]
        segments: SegmentListItem[]
        engineersByCommune: Record<string, WorkOrderAssignee[]>
      }>
    ) {
      state.recurringModal.schedules = action.payload.schedules
      state.recurringModal.segments = action.payload.segments
      state.recurringModal.engineersByCommune = action.payload.engineersByCommune
      state.recurringModal.isLoading = false
      state.recurringModal.loadId += 1
    },
    fetchRecurringModalFailure(state) {
      state.recurringModal.isLoading = false
    },
    saveRecurringGridRequest(
      state,
      _action: PayloadAction<{ ops: SaveOp[]; communeId?: string }>
    ) {
      state.recurringModal.isSaving = true
    },
    saveRecurringGridSuccess(
      state,
      action: PayloadAction<{
        succeeded: number
        errors: Record<string, ScheduleError>
        failedSegments: string[]
        schedules: SurveyRecurringItem[]
      }>
    ) {
      state.recurringModal.isSaving = false
      state.recurringModal.schedules = action.payload.schedules
      state.recurringModal.saveResult = {
        id: (state.recurringModal.saveResult?.id ?? 0) + 1,
        ...action.payload,
      }
    },
    saveRecurringGridFailure(state) {
      state.recurringModal.isSaving = false
    },
    approveCancellationReassignRequest(
      state,
      _action: PayloadAction<{
        workOrderId: string
        newAssigneeId?: string
        scheduledDate: string
        dueDate: string
        note?: string
      }>
    ) {
      state.isReassigning = true
      state.actionError = null
    },
    approveCancellationReassignSuccess(state) {
      state.isReassigning = false
      state.actionError = null
    },
    approveCancellationReassignFailure(state, action: PayloadAction<string>) {
      state.isReassigning = false
      state.actionError = action.payload
    },

    /** Đánh dấu tạm clip đã được Quản lý xem (BE ghi nhận khi tải video) để mở nút Xác nhận ngay */
    markPoleVideoViewed(state, action: PayloadAction<{ photoId: string; managerId: string | null | undefined }>) {
      const item = state.fieldReport.polePhotos.find((p) => p.photo_id === action.payload.photoId)
      if (item?.video) {
        item.video.viewed_by = action.payload.managerId || 'current_manager'
        item.video.viewed_at = new Date().toISOString()
      }
    },
  },
})

export const {
  fetchWorkOrdersRequest,
  fetchWorkOrdersSuccess,
  fetchSegmentNamesSuccess,
  fetchSegmentRefsSuccess,
  fetchWorkOrdersFailure,
  fetchWorkOrderDetailRequest,
  fetchWorkOrderDetailSuccess,
  showUnscheduledWorkOrder,
  fetchWorkOrderDetailFailure,
  clearWorkOrderDetail,
  fetchAssigneesRequest,
  fetchAssigneesSuccess,
  fetchAssigneesFailure,
  fetchBusyGpsPolesRequest,
  fetchBusyGpsPolesSuccess,
  fetchBusyGpsPolesFailure,
  clearBusyGpsPoles,
  fetchNoStatusPolesRequest,
  fetchNoStatusPolesSuccess,
  fetchSuggestedSegmentsRequest,
  fetchSuggestedSegmentsSuccess,
  clearSuggestedSegments,
  saveEditedGpsLocations,
  clearEditedGpsLocations,
  fetchFieldReportDataRequest,
  fetchFieldReportDataSuccess,
  fetchFieldReportDataFailure,
  decidePolePhotoRequest,
  decidePolePhotoSuccess,
  decidePolePhotoFailure,
  markPoleVideoViewed,
  fetchCasePreviewRequest,
  fetchCasePreviewSuccess,
  fetchCasePreviewFailure,
  clearCasePreview,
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
  setCurrentMonth,
  changeMonth,
  setFilterPhase,
  openCaseDetail,
  closeCaseDetail,
  checkWorkOrderFreshnessRequest,
  setRemoteWorkOrderChange,
  setViewingPhaseIndex,
  resetScheduleToDefault,
} = workScheduleSlice.actions

export default workScheduleSlice.reducer
