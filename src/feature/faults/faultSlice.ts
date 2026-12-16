import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { FaultItem, FaultAdminReportResult, FaultAdminReportState } from '../../types/faults/faults'
import type { GetFaultsFilter } from './faultAPI'

/**
 * Danh sách sự cố theo từng nơi dùng (key), để các bộ chọn cùng mở trên một form
 * (VD: FaultSelector và PoleSelector trong CreateManualModal) không ghi đè dữ liệu của nhau.
 */
export interface FaultListEntry {
  /** Bộ lọc của lượt tải mới nhất (JSON), dùng để bỏ qua kết quả của lượt tải cũ */
  filterKey: string
  faults: FaultItem[]
  total?: number
  isLoading: boolean
  error: string | null
}

export interface FaultState {
  lists: Record<string, FaultListEntry>
  /** Chi tiết các sự cố theo danh sách mã (popup xem sự cố của một đề xuất phân lịch) */
  details: {
    requestKey: string
    faults: FaultItem[]
    failedIds: string[]
    isLoading: boolean
  }
  /** Từ chối một sự cố (PATCH fault_status = rejected); doneFaultId báo cho modal đóng lại khi xong */
  reject: {
    faultId: string
    isSubmitting: boolean
    error: string | null
    doneFaultId: string
  }
  /** Báo lỗi phần cứng IoT cho Admin; result là phản hồi của lượt báo gần nhất */
  adminReport: {
    faultId: string
    isSubmitting: boolean
    error: string | null
    result: FaultAdminReportResult | null
  }
  /** Admin hoàn thành sự cố đã được báo */
  adminComplete: {
    faultId: string
    isSubmitting: boolean
    error: string | null
  }
}

const initialState: FaultState = {
  lists: {},
  details: {
    requestKey: '',
    faults: [],
    failedIds: [],
    isLoading: false,
  },
  reject: {
    faultId: '',
    isSubmitting: false,
    error: null,
    doneFaultId: '',
  },
  adminReport: {
    faultId: '',
    isSubmitting: false,
    error: null,
    result: null,
  },
  adminComplete: {
    faultId: '',
    isSubmitting: false,
    error: null,
  },
}

export const faultFilterKey = (filter: GetFaultsFilter): string => JSON.stringify(filter)

export const faultSlice = createSlice({
  name: 'faults',
  initialState,
  reducers: {
    fetchFaultListRequest(state, action: PayloadAction<{ key: string; filter: GetFaultsFilter }>) {
      const { key, filter } = action.payload
      state.lists[key] = {
        filterKey: faultFilterKey(filter),
        faults: state.lists[key]?.faults || [],
        total: state.lists[key]?.total,
        isLoading: true,
        error: null,
      }
    },
    fetchFaultListSuccess(
      state,
      action: PayloadAction<{ key: string; filterKey: string; faults: FaultItem[]; total?: number }>
    ) {
      const entry = state.lists[action.payload.key]
      if (!entry || entry.filterKey !== action.payload.filterKey) return
      entry.faults = action.payload.faults
      entry.total = action.payload.total ?? action.payload.faults.length
      entry.isLoading = false
      entry.error = null
    },
    fetchFaultListFailure(
      state,
      action: PayloadAction<{ key: string; filterKey: string; error: string }>
    ) {
      const entry = state.lists[action.payload.key]
      if (!entry || entry.filterKey !== action.payload.filterKey) return
      entry.faults = []
      entry.total = 0
      entry.isLoading = false
      entry.error = action.payload.error
    },
    clearFaultList(state, action: PayloadAction<string>) {
      delete state.lists[action.payload]
    },

    fetchFaultDetailsRequest(state, action: PayloadAction<string[]>) {
      state.details = {
        requestKey: action.payload.join(','),
        faults: [],
        failedIds: [],
        isLoading: true,
      }
    },
    fetchFaultDetailsSuccess(
      state,
      action: PayloadAction<{ requestKey: string; faults: FaultItem[]; failedIds: string[] }>
    ) {
      if (state.details.requestKey !== action.payload.requestKey) return
      state.details.faults = action.payload.faults
      state.details.failedIds = action.payload.failedIds
      state.details.isLoading = false
    },
    clearFaultDetails(state) {
      state.details = initialState.details
    },

    rejectFaultRequest(state, action: PayloadAction<{ faultId: string; note: string }>) {
      state.reject = {
        faultId: action.payload.faultId,
        isSubmitting: true,
        error: null,
        doneFaultId: '',
      }
    },
    rejectFaultSuccess(state, action: PayloadAction<string>) {
      state.reject.isSubmitting = false
      state.reject.error = null
      state.reject.doneFaultId = action.payload
    },
    rejectFaultFailure(state, action: PayloadAction<string>) {
      state.reject.isSubmitting = false
      state.reject.error = action.payload
    },
    resetRejectFault(state) {
      state.reject = initialState.reject
    },

    reportFaultToAdminRequest(state, action: PayloadAction<{ faultId: string; note: string }>) {
      state.adminReport = {
        faultId: action.payload.faultId,
        isSubmitting: true,
        error: null,
        result: null,
      }
    },
    reportFaultToAdminSuccess(state, action: PayloadAction<FaultAdminReportResult>) {
      state.adminReport.isSubmitting = false
      state.adminReport.error = null
      state.adminReport.result = action.payload
    },
    reportFaultToAdminFailure(state, action: PayloadAction<string>) {
      state.adminReport.isSubmitting = false
      state.adminReport.error = action.payload
    },
    resetReportFaultToAdmin(state) {
      state.adminReport = initialState.adminReport
    },

    completeAdminReportRequest(state, action: PayloadAction<{ faultId: string; note: string }>) {
      state.adminComplete = { faultId: action.payload.faultId, isSubmitting: true, error: null }
    },
    completeAdminReportSuccess(
      state,
      action: PayloadAction<{ faultId: string; report: FaultAdminReportState }>
    ) {
      state.adminComplete.isSubmitting = false
      // Cập nhật tại chỗ để modal và danh sách đổi ngay, không phải tải lại
      const { faultId, report } = action.payload
      const allLists = [state.details.faults, ...Object.values(state.lists).map((l) => l.faults)]
      allLists.forEach((faults) =>
        faults.forEach((fault) => {
          if (fault.fault_id !== faultId) return
          fault.admin_report = report
          fault.fault_status = 'resolved'
        })
      )
    },
    completeAdminReportFailure(state, action: PayloadAction<string>) {
      state.adminComplete.isSubmitting = false
      state.adminComplete.error = action.payload
    },
    resetCompleteAdminReport(state) {
      state.adminComplete = initialState.adminComplete
    },
  },
})

export const {
  fetchFaultListRequest,
  fetchFaultListSuccess,
  fetchFaultListFailure,
  clearFaultList,
  fetchFaultDetailsRequest,
  fetchFaultDetailsSuccess,
  clearFaultDetails,
  rejectFaultRequest,
  rejectFaultSuccess,
  rejectFaultFailure,
  resetRejectFault,
  reportFaultToAdminRequest,
  reportFaultToAdminSuccess,
  reportFaultToAdminFailure,
  resetReportFaultToAdmin,
  completeAdminReportRequest,
  completeAdminReportSuccess,
  completeAdminReportFailure,
  resetCompleteAdminReport,
} = faultSlice.actions

export default faultSlice.reducer
