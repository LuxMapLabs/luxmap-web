/**
 * Auto-generated Types for: assets/maintenance
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, MaintenanceAssetKind } from '../common/enums'

export interface AssetMaintenanceItem {
    maintenance_id: string | null
    asset_kind?: MaintenanceAssetKind
    asset_id: string | null
    commune_id: string | null
    performed_at?: string | null
    performed_by: string | null
    performed_by_name: string | null
    note: string | null
    work_order_id?: string | null
    data_source?: DataSource
    created_at?: string | null
}

export interface AssetMaintenanceItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: AssetMaintenanceItem[]
}

export interface CreateAssetMaintenanceRequest {
    asset_kind: MaintenanceAssetKind
    asset_id: string | null
    performed_at: string | null
    performed_by: string | null
    note: string | null
    client_op_id: string | null
}

