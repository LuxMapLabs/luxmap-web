import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { FaultItem, FaultAdminReportResult } from '../../types/faults/faults'
import type { GetFaultsFilter } from './faultAPI'

/**
 * Danh sách sự cố theo từng nơi dùng (key), để các bộ chọn cùng mở trên một form
 * (VD: FaultSelector và PoleSelector trong CreateManualModal) không ghi đè dữ liệu của nhau.
 */
export interface FaultListEntry {
  /** Bộ lọc của lượt tải mới nhất (JSON), dùng để bỏ qua kết quả của lượt tải cũ */
  filterKey: string
  faults: FaultItem[]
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
        isLoading: true,
        error: null,
      }
    },
    fetchFaultListSuccess(
      state,
      action: PayloadAction<{ key: string; filterKey: string; faults: FaultItem[] }>
    ) {
      const entry = state.lists[action.payload.key]
      if (!entry || entry.filterKey !== action.payload.filterKey) return
      entry.faults = action.payload.faults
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
} = faultSlice.actions

export default faultSlice.reducer
