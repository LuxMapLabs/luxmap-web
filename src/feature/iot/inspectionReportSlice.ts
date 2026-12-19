import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { IotInspectionReportItem } from '../../types/iot/inspection-reports'

export interface InspectionReportState {
  /** Mọi báo cáo "IoT đo sai" */
  list: { items: IotInspectionReportItem[]; isLoading: boolean; error: string | null }
  /** Báo cáo đang mở; reportId rỗng là không mở báo cáo nào */
  detail: { reportId: string; report: IotInspectionReportItem | null; error: string | null }
  complete: { reportId: string; isSubmitting: boolean; error: string | null }
}

const initialState: InspectionReportState = {
  list: { items: [], isLoading: false, error: null },
  detail: { reportId: '', report: null, error: null },
  complete: { reportId: '', isSubmitting: false, error: null },
}

const inspectionReportSlice = createSlice({
  name: 'inspectionReports',
  initialState,
  reducers: {
    fetchInspectionReportsRequest(state) {
      state.list.isLoading = true
      state.list.error = null
    },
    fetchInspectionReportsSuccess(state, action: PayloadAction<IotInspectionReportItem[]>) {
      state.list = { items: action.payload, isLoading: false, error: null }
    },
    fetchInspectionReportsFailure(state, action: PayloadAction<string>) {
      state.list.isLoading = false
      state.list.error = action.payload
    },

    fetchInspectionReportRequest(state, action: PayloadAction<string>) {
      const reportId = action.payload
      // Đã có trong danh sách thì hiện ngay, bản mới từ máy chủ về sau sẽ thay
      const known = state.list.items.find((r) => r.report_id === reportId) ?? null
      state.detail = { reportId, report: known, error: null }
    },
    fetchInspectionReportSuccess(state, action: PayloadAction<{ reportId: string; report: IotInspectionReportItem }>) {
      if (state.detail.reportId === action.payload.reportId) state.detail.report = action.payload.report
    },
    fetchInspectionReportFailure(state, action: PayloadAction<{ reportId: string; error: string }>) {
      if (state.detail.reportId === action.payload.reportId) state.detail.error = action.payload.error
    },
    closeInspectionReport(state) {
      state.detail = initialState.detail
    },

    completeInspectionReportRequest(state, action: PayloadAction<{ reportId: string; note: string }>) {
      state.complete = { reportId: action.payload.reportId, isSubmitting: true, error: null }
    },
    completeInspectionReportSuccess(
      state,
      action: PayloadAction<{ reportId: string; report: IotInspectionReportItem }>
    ) {
      const { reportId, report } = action.payload
      if (state.complete.reportId === reportId) state.complete = initialState.complete
      state.list.items = state.list.items.map((r) => (r.report_id === reportId ? report : r))
      if (state.detail.reportId === reportId) state.detail.report = report
    },
    completeInspectionReportFailure(state, action: PayloadAction<{ reportId: string; error: string }>) {
      if (state.complete.reportId !== action.payload.reportId) return
      state.complete.isSubmitting = false
      state.complete.error = action.payload.error
    },
  },
})

export const {
  fetchInspectionReportsRequest,
  fetchInspectionReportsSuccess,
  fetchInspectionReportsFailure,
  fetchInspectionReportRequest,
  fetchInspectionReportSuccess,
  fetchInspectionReportFailure,
  closeInspectionReport,
  completeInspectionReportRequest,
  completeInspectionReportSuccess,
  completeInspectionReportFailure,
} = inspectionReportSlice.actions

export default inspectionReportSlice.reducer
