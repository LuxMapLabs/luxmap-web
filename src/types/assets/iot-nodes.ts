/**
 * Auto-generated Types for: assets/iot-nodes
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, FeederControlMode, MaintenanceStatus, NodeRole, WarrantyStatus } from '../common/enums'

export interface CreateIotNodeRequest {
    install_date?: string | null
    maintenance_interval_months?: number | null
    warranty_expiry?: string | null
    cabinet_id: string | null
    data_source: DataSource
    supports_remote_control?: boolean
}

export interface IotNodeCredential {
    node_id?: string | null
    secret?: string | null
    credential_set_at?: string | null
}

export interface IotNodeItem {
    install_date?: string | null
    maintenance_interval_months?: number | null
    last_maintained_at?: string | null
    next_maintenance_due?: string | null
    maintenance_status?: MaintenanceStatus
    active_maintenance_work_order_id?: string | null
    warranty_expiry?: string | null
    warranty_status?: WarrantyStatus
    node_id: string | null
    cabinet_id: string | null
    commune_id: string | null
    node_role: NodeRole
    data_source: DataSource
    supports_remote_control: boolean
    has_credential: boolean
    credential_set_at?: string | null
    last_report_at?: string | null
    relays: IotNodeRelay[]
    updated_at: string | null
}

export interface IotNodeItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: IotNodeItem[]
}

export interface IotNodeRelay {
    relay_no: number
    feeder_id: string | null
    control_mode?: FeederControlMode
    mode_reported_at?: string | null
}

export interface SetRelayRequest {
    feeder_id?: string | null
}

export interface UpdateIotNodeRequest {
    install_date?: string | null
    maintenance_interval_months?: number | null
    warranty_expiry?: string | null
    data_source: DataSource
    supports_remote_control?: boolean
}

