import apiClient from '../../config/apiClient'
import type {
  CommuneItemPagedResult,
  CommuneItem,
  CreateCommuneRequest,
  UpdateCommuneRequest,
  UpdateCommuneStatusRequest,
} from '../../types/admin/communes'
import type { Geometry } from '../../types/common/base'
import type { CommunePropertiesFeatureCollection } from '../../types/map/communes'

export interface CommuneQueryParams {
  page?: number
  page_size?: number
}

export const communeAPI = {
  updateCommuneStatus: async (id: string, payload: UpdateCommuneStatusRequest): Promise<CommuneItem> => {
    const response = await apiClient.put<CommuneItem>(`/admin/communes/${id}/status`, payload)
    return response.data
  },

  /**
   * Lấy danh sách địa bàn xã/thị trấn
   * GET /api/v1/admin/communes
   */
  getCommunes: async (params?: CommuneQueryParams): Promise<CommuneItemPagedResult> => {
    const response = await apiClient.get<CommuneItemPagedResult>('/admin/communes', { params })
    return response.data
  },

  /**
   * Xem chi tiết thông tin và khung BBox của một địa bàn
   * GET /api/v1/admin/communes/{id}
   */
  getCommuneDetail: async (id: string): Promise<CommuneItem> => {
    const response = await apiClient.get<CommuneItem>(`/admin/communes/${id}`)
    return response.data
  },

  /**
   * Tạo địa bàn mới cùng khung bản đồ và ranh giới
   * POST /api/v1/admin/communes
   */
  createCommune: async (
    payload: CreateCommuneRequest,
    boundary?: Geometry | null
  ): Promise<CommuneItem> => {
    const response = await apiClient.post<CommuneItem>('/admin/communes', { ...payload, boundary })
    return response.data
  },

  /**
   * Cập nhật thông tin, khung bản đồ và ranh giới của địa bàn
   * PUT /api/v1/admin/communes/{id}
   */
  updateCommune: async (
    id: string,
    payload: UpdateCommuneRequest,
    boundary?: Geometry | null
  ): Promise<CommuneItem> => {
    const response = await apiClient.put<CommuneItem>(`/admin/communes/${id}`, { ...payload, boundary })
    return response.data
  },
}

/**
 * Ranh giới (GeoJSON Polygon/MultiPolygon) của một địa bàn
 * GET /api/v1/map/communes?commune_id={id}
 */
export const getCommuneBoundary = async (id: string): Promise<Geometry | null> => {
  const response = await apiClient.get<CommunePropertiesFeatureCollection>('/map/communes', {
    params: { commune_id: id },
  })
  return response.data.features?.[0]?.geometry ?? null
}

export const adminCommuneAPI = communeAPI
