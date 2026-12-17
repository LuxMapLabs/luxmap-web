/**
 * Auto-generated Types for: assets/poles
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, TopologySource } from '../common/enums'
import type { AssetLocation } from '../common/base'
import type { ActiveFixture } from './fixtures'
import type { AssetPhotoCover } from './cabinets'

export interface CreatePoleRequest {
    is_owned?: boolean
    material?: 'reinforced_concrete' | 'wood' | 'steel' | 'other' | null
    material_other?: string | null
    height_m?: number | null
    cross_section_size_mm?: number | null
    cross_section_shape?: 'round' | 'square' | 'polygon' | 'other' | null
    cross_section_shape_other?: string | null
    install_date?: string | null
    managing_unit?: string | null
    external_ref?: string | null
    segment_id?: string | null
    feeder_id?: string | null
    commune_id: string | null
    geom_wkt?: string | null
    near_sensitive_poi?: boolean
    data_source: DataSource
    note?: string | null
    feeder_source?: string | null
}

export interface PoleAssetPhotoItem {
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
    pole_id?: string | null
}

export interface PoleAssetPhotoItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: PoleAssetPhotoItem[]
}

export interface PoleDetail {
    asset_photos?: PoleAssetPhotoItem[]
    pole: PoleListItem
    segment_name: string | null
    geom_wkt: string | null
    created_at: string | null
}

export interface PoleListItem {
    is_owned?: boolean
    material?: string | null
    material_other?: string | null
    height_m?: number | null
    cross_section_size_mm?: number | null
    cross_section_shape?: string | null
    cross_section_shape_other?: string | null
    install_date?: string | null
    managing_unit?: string | null
    last_maintained_at?: string | null
    last_maintenance_work_order_id?: string | null
    last_maintenance_source?: 'repair' | 'maintenance' | null
    photo_count?: number
    cover_photo?: AssetPhotoCover
    pole_id: string | null
    external_ref?: string | null
    segment_id: string | null
    feeder_id?: string | null
    feeder_source?: TopologySource
    cabinet_id?: string | null
    cabinet_name?: string | null
    cabinet_source?: TopologySource
    commune_id: string | null
    commune_name: string | null
    data_source: DataSource
    near_sensitive_poi: boolean
    location: AssetLocation
    active_fixture?: ActiveFixture
    active_fixtures?: ActiveFixture[]
    note?: string | null
    updated_at: string | null
    updated_by?: string | null
    updated_by_name?: string | null
}

export interface PoleListItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: PoleListItem[]
}

export interface PoleLocationResponse {
    pole_id?: string | null
    lat?: number
    lng?: number
    moved_m?: number | null
    updated_at?: string | null
    updated_by?: string | null
    updated_by_name?: string | null
}

export interface PoleNoteResponse {
    pole_id?: string | null
    note?: string | null
    updated_at?: string | null
    updated_by?: string | null
    updated_by_name?: string | null
}

export interface SetPoleFeederRequest {
    feeder_id?: string | null
    feeder_source?: string | null
}

export interface SetPoleLocationRequest {
    lat?: number | null
    lng?: number | null
}

export interface SetPoleNoteRequest {
    note?: string | null
}

export interface UpdatePoleRequest {
    is_owned?: boolean
    material?: 'reinforced_concrete' | 'wood' | 'steel' | 'other' | null
    material_other?: string | null
    height_m?: number | null
    cross_section_size_mm?: number | null
    cross_section_shape?: 'round' | 'square' | 'polygon' | 'other' | null
    cross_section_shape_other?: string | null
    install_date?: string | null
    managing_unit?: string | null
    external_ref?: string | null
    segment_id: string | null
    feeder_id?: string | null
    geom_wkt?: string | null
    near_sensitive_poi?: boolean
    data_source: DataSource
    note?: string | null
    feeder_source?: string | null
}

