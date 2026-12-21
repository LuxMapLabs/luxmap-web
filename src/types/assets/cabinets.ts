/**
 * Auto-generated Types for: assets/cabinets
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, MaintenanceStatus, WarrantyStatus } from '../common/enums'
import type { AssetLocation } from '../common/base'

export interface AssetPhotoCover {
    photo_id?: string | null
    thumbnail_url?: string | null
}

export interface CabinetAssetPhotoItem {
    photo_id?: string | null
    created_at?: string | null
    uploaded_by?: string | null
    client_op_id?: string | null
    width?: number
    height?: number
    byte_count?: number
    thumbnail_bytes?: number
    original_url?: string | null
    thumbnail_url?: string | null
    is_cover?: boolean
    cabinet_id?: string | null
}

export interface CabinetAssetPhotoItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: CabinetAssetPhotoItem[]
}

export interface CabinetDetail {
    asset_photos?: CabinetAssetPhotoItem[]
    cabinet: CabinetListItem
    geom_wkt: string | null
    created_at: string | null
}

export interface CabinetListItem {
    retired_at?: string | null
    install_date?: string | null
    managing_unit?: string | null
    rated_capacity_kva?: number | null
    maintenance_interval_months?: number | null
    last_maintained_at?: string | null
    next_maintenance_due?: string | null
    maintenance_status?: MaintenanceStatus
    active_maintenance_work_order_id?: string | null
    warranty_expiry?: string | null
    warranty_status?: WarrantyStatus
    feeder_count?: number
    photo_count?: number
    cover_photo?: AssetPhotoCover
    cabinet_id: string | null
    external_ref?: string | null
    cabinet_name: string | null
    commune_id: string | null
    segment_id?: string | null
    segment_name?: string | null
    commune_name: string | null
    data_source: DataSource
    location: AssetLocation
    feeder_ids: string[]
    iot_node_ids: string[]
    iot_node_id?: string | null
    updated_at: string | null
    updated_by?: string | null
    updated_by_name?: string | null
}

export interface CabinetListItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: CabinetListItem[]
}

export interface CreateCabinetRequest {
    install_date?: string | null
    managing_unit?: string | null
    rated_capacity_kva?: number | null
    maintenance_interval_months?: number | null
    warranty_expiry?: string | null
    external_ref?: string | null
    cabinet_name: string | null
    commune_id: string | null
    segment_id?: string | null
    geom_wkt: string | null
    data_source: DataSource
}

export interface UpdateCabinetRequest {
    install_date?: string | null
    managing_unit?: string | null
    rated_capacity_kva?: number | null
    maintenance_interval_months?: number | null
    warranty_expiry?: string | null
    external_ref?: string | null
    cabinet_name: string | null
    segment_id?: string | null
    geom_wkt: string | null
    data_source: DataSource
}

