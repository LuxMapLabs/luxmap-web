import apiClient from '../../config/apiClient'
import type {
  CommitReviewedImport,
  ReviewedImportPreview,
  ReviewedImportResult,
} from '../../types/assets/import'

export const importAPI = {
  /** POST /api/v1/assets/import/workbook/preview — chưa ghi tài sản nào */
  preview: async (file: File): Promise<ReviewedImportPreview> => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('data_source', 'field')
    const response = await apiClient.post<ReviewedImportPreview>(
      '/assets/import/workbook/preview',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    return response.data
  },

  /** POST /api/v1/assets/import/workbook/commit */
  commit: async (body: CommitReviewedImport): Promise<ReviewedImportResult> => {
    const response = await apiClient.post<ReviewedImportResult>(
      '/assets/import/workbook/commit',
      body
    )
    return response.data
  },
}
