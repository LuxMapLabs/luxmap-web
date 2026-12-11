/**
 * Auto-generated Types for: assets/maintenance-due
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, MaintenanceStatus } from '../common/enums'
import type { AssetLocation } from '../common/base'

export interface MaintenanceDueItem {
    asset_kind?: 'cabinet' | 'iot_node'
    asset_id: string | null
    cabinet_id?: string | null
    commune_id: string | null
    data_source?: DataSource
    location?: AssetLocation | null
    install_date?: string | null
    maintenance_interval_months?: number | null
    last_maintained_at?: string | null
    next_maintenance_due?: string | null
    maintenance_status?: MaintenanceStatus
    active_maintenance_work_order_id?: string | null
}

export interface MaintenanceDueItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: MaintenanceDueItem[]
}

