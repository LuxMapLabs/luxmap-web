/**
 * Auto-generated Types for: statistics/asset-warranty
 * Sinh tự động từ endpoint Backend
 */
import type { AssetWarrantyStatus, DataSource, WarrantyAssetKind } from '../common/enums'

export interface AssetWarrantyCount {
    asset_kind?: WarrantyAssetKind
    data_source?: DataSource
    active?: number
    expiring?: number
    expired?: number
    unknown?: number
    no_warranty?: number
    total?: number
}

export interface AssetWarrantyItem {
    asset_kind?: WarrantyAssetKind
    asset_id: string | null
    name?: string | null
    pole_id?: string | null
    segment_id?: string | null
    segment_name?: string | null
    cabinet_id?: string | null
    cabinet_name?: string | null
    commune_id: string | null
    data_source?: DataSource
    warranty_expiry?: string | null
    warranty_status?: AssetWarrantyStatus
    days_remaining?: number | null
}

export interface AssetWarrantyList {
    today?: string | null
    expiring_within_days?: number
    page?: number
    page_size?: number
    total?: number
    counts?: AssetWarrantyCount[]
    items?: AssetWarrantyItem[]
}

