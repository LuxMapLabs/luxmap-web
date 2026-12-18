import apiClient from '../../config/apiClient'
import type {
  CabinetPropertiesFeatureCollection,
  CabinetTopology,
} from '../../types/map/cabinets'
import type {
  PolePropertiesFeatureCollection,
  PoleMapDetail,
} from '../../types/map/poles'
import type { SegmentPropertiesFeatureCollection } from '../../types/map/segments'
import type { CommunePropertiesFeatureCollection } from '../../types/map/communes'
import type { PoleAssetPhotoItem } from '../../types/assets/poles'

export interface MapPolesQueryParams {
  bbox: string
  status?: string
  segment_id?: string
  commune_id?: string[]
  data_source?: string
}

export interface MapCommonQueryParams {
  bbox: string
  commune_id?: string[]
}

export const mapAPI = {
  /**
   * Ranh giới (Polygon/MultiPolygon) các địa bàn của tài khoản
   * GET /api/v1/map/communes
   */
  getCommuneBoundaries: async (): Promise<CommunePropertiesFeatureCollection> => {
    const response = await apiClient.get<CommunePropertiesFeatureCollection>('/map/communes')
    return response.data
  },

  /**
   * Lấy FeatureCollection các cột điện trong bounding box
   * GET /api/v1/map/poles
   */
  getPoles: async (params: MapPolesQueryParams): Promise<PolePropertiesFeatureCollection> => {
    const response = await apiClient.get<PolePropertiesFeatureCollection>('/map/poles', { params })
    return response.data
  },

  /**
   * Lấy FeatureCollection các tuyến đường trong bounding box
   * GET /api/v1/map/segments
   */
  getSegments: async (params: MapCommonQueryParams): Promise<SegmentPropertiesFeatureCollection> => {
    const response = await apiClient.get<SegmentPropertiesFeatureCollection>('/map/segments', { params })
    return response.data
  },

  /**
   * Lấy FeatureCollection các tủ điện trong bounding box
   * GET /api/v1/map/cabinets
   */
  getCabinets: async (params: MapCommonQueryParams): Promise<CabinetPropertiesFeatureCollection> => {
    const response = await apiClient.get<CabinetPropertiesFeatureCollection>('/map/cabinets', { params })
    return response.data
  },

  /**
   * Lấy sơ đồ topology các cạnh từ tủ qua từng cột
   * GET /api/v1/map/cabinets/{cabinetId}/topology
   */
  getCabinetTopology: async (
    cabinetId: string
  ): Promise<CabinetTopology> => {
    const response = await apiClient.get<CabinetTopology>(
      `/map/cabinets/${encodeURIComponent(cabinetId)}/topology`
    )
    return response.data
  },

  /**
   * Lấy thông tin chi tiết một cột điện trên bản đồ
   * GET /api/v1/map/poles/{pole_id}
   */
  getPoleDetail: async (poleId: string): Promise<PoleMapDetail> => {
    const response = await apiClient.get<PoleMapDetail>(`/map/poles/${encodeURIComponent(poleId)}`)
    return response.data
  },

  /**
   * Tải ảnh tài sản theo thumbnail_url / original_url do API trả về.
   * Đường dẫn là tuyệt đối kèm /api/v1 (apiClient đã có baseURL nên bỏ tiền tố này) và cần Bearer token,
   * nên phải tải dạng blob, không gắn thẳng vào thẻ img.
   */
  fetchPhotoBlob: async (photoUrl: string): Promise<Blob> => {
    const response = await apiClient.get<Blob>(photoUrl.replace(/^\/api\/v1/, ''), {
      responseType: 'blob',
    })
    return response.data
  },

  /**
   * Tải một ảnh tài sản (JPEG, tối đa 16 MB) lên gallery của cột
   * POST /api/v1/assets/poles/{pole_id}/photos
   */
  uploadPolePhoto: async (poleId: string, file: File, clientOpId: string): Promise<PoleAssetPhotoItem> => {
    const form = new FormData()
    form.append('photo', file)
    form.append('client_op_id', clientOpId)
    // apiClient mặc định là application/json nên phải khai báo multipart để giữ nguyên FormData
    const response = await apiClient.post<PoleAssetPhotoItem>(
      `/assets/poles/${encodeURIComponent(poleId)}/photos`,
      form,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    return response.data
  },

  /**
   * Gỡ (ẩn mềm) một ảnh tài sản khỏi gallery của cột; ảnh đã gỡ không còn tính vào giới hạn 10 ảnh
   * DELETE /api/v1/assets/poles/{pole_id}/photos/{photo_id}
   */
  hidePolePhoto: async (poleId: string, photoId: string): Promise<void> => {
    await apiClient.delete(`/assets/poles/${encodeURIComponent(poleId)}/photos/${encodeURIComponent(photoId)}`)
  },

  /**
   * Chọn ảnh chính của cột (mỗi cột một ảnh)
   * PUT /api/v1/assets/poles/{pole_id}/photos/{photo_id}/cover
   */
  setPolePhotoCover: async (poleId: string, photoId: string): Promise<void> => {
    await apiClient.put(`/assets/poles/${encodeURIComponent(poleId)}/photos/${encodeURIComponent(photoId)}/cover`)
  },

  /**
   * Bỏ chọn ảnh chính, cột quay về ảnh mới nhất
   * DELETE /api/v1/assets/poles/{pole_id}/cover
   */
  clearPolePhotoCover: async (poleId: string): Promise<void> => {
    await apiClient.delete(`/assets/poles/${encodeURIComponent(poleId)}/cover`)
  },
}

export default mapAPI
