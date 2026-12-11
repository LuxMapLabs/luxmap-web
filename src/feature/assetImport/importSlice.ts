import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type {
  CommitReviewedImport,
  ReviewedImportPreview,
  ReviewedImportResult,
} from '../../types/assets/import'
import type { PoleListItem } from '../../types/assets/poles'
import type { CabinetListItem } from '../../types/assets/cabinets'
import type { FeederListItem } from '../../types/assets/feeders'
import type { SegmentListItem } from '../../types/assets/segments'
import type { FileData, LngLat } from '../../utils/assets/importPositions'

export interface ImportPreviewData {
  preview: ReviewedImportPreview
  existingPoles: PoleListItem[]
  existingCabinets: CabinetListItem[]
  existingFeeders: FeederListItem[]
  existingSegments: { code: string; line: LngLat[] }[]
  segmentList: SegmentListItem[]
  file: FileData
  /** Không tải được dữ liệu cho bản đồ (danh sách thay đổi vẫn dùng được). */
  mapError: string | null
}

interface ImportState {
  isPreviewing: boolean
  isCommitting: boolean
  data: ImportPreviewData | null
  result: ReviewedImportResult | null
  error: string | null
}

const initialState: ImportState = {
  isPreviewing: false,
  isCommitting: false,
  data: null,
  result: null,
  error: null,
}

const importSlice = createSlice({
  name: 'assetImport',
  initialState,
  reducers: {
    previewRequest: (_state, action: PayloadAction<{ file: File }>) => {
      void action
      return { ...initialState, isPreviewing: true }
    },
    previewSuccess: (state, action: PayloadAction<ImportPreviewData>) => {
      state.isPreviewing = false
      state.data = action.payload
    },
    previewFailure: (state, action: PayloadAction<string>) => {
      state.isPreviewing = false
      state.error = action.payload
    },
    commitRequest: (state, action: PayloadAction<CommitReviewedImport>) => {
      void action
      state.isCommitting = true
      state.error = null
    },
    // Bỏ một tuyến trống khỏi tệp (xoá trên hệ thống trước nếu đã có), rồi xem trước lại
    removeRouteRequest: (
      state,
      action: PayloadAction<{ code: string; segmentId: string | null }>
    ) => {
      void action
      state.isCommitting = true
      state.error = null
    },
    commitSuccess: (state, action: PayloadAction<ReviewedImportResult>) => {
      state.isCommitting = false
      state.result = action.payload
    },
    commitFailure: (state, action: PayloadAction<{ message: string; stale: boolean }>) => {
      state.isCommitting = false
      state.error = action.payload.message
      // Phiên hết hạn hoặc dữ liệu đã đổi: bỏ kết quả cũ, bắt xem trước lại
      if (action.payload.stale) state.data = null
    },
    resetImport: () => initialState,
  },
})

export const {
  previewRequest,
  previewSuccess,
  previewFailure,
  commitRequest,
  commitSuccess,
  commitFailure,
  removeRouteRequest,
  resetImport,
} = importSlice.actions

export default importSlice.reducer
