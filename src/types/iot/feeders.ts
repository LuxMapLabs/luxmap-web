/**
 * Auto-generated Types for: iot/feeders
 * Sinh tự động từ endpoint Backend
 */
import type { FeederPowerState, IotCommandHistoryStatus } from '../common/enums'
import type { ElectricalWindowAssessment, IotAnomaly, IotAutoSchedule, IotMeasurement, IotSensorHealth } from './nodes'

export interface IotCommandHistoryItem {
    command_id?: string | null
    node_id?: string | null
    feeder_id?: string | null
    server_id?: string | null
    device_id?: string | null
    mode?: string | null
    command?: string | null
    auto_schedule?: IotAutoSchedule
    requested_by?: string | null
    requested_at?: string | null
    bridge_accepted_at?: string | null
    status?: IotCommandHistoryStatus
    auto_type?: string | null
    executed_at?: string | null
    acknowledged_at?: string | null
    late_ack?: boolean
    expires_at?: string | null
}

export interface IotCommandHistoryItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: IotCommandHistoryItem[]
}

export interface IotDiagnosticHistoryItem {
    history_id?: number
    feeder_id?: string | null
    node_id?: string | null
    code?: string | null
    status?: string | null
    started_at?: string | null
    ended_at?: string | null
    closed_at?: string | null
    anomaly?: IotAnomaly
    fault_id?: string | null
    fault_status?: 'detected' | 'confirmed' | 'rejected' | 'in_progress' | 'resolved' | 'verified' | null
}

export interface IotDiagnosticHistoryItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: IotDiagnosticHistoryItem[]
}

export interface IotDiagnosticResult {
    node_id?: string | null
    feeder_id?: string | null
    status?: 'normal' | 'anomaly' | 'stale' | 'no_data' | 'insufficient_samples' | 'repairing'
    measurement?: IotMeasurement
    anomalies?: IotAnomaly[]
    connection_status?: 'online' | 'offline' | 'no_data'
    electrical_status?: 'fresh' | 'stale' | 'no_data' | 'repairing'
    last_seen_at?: string | null
    last_command_ack_at?: string | null
    electrical_window?: ElectricalWindowAssessment
    measured_at?: string | null
    measurement_key?: string | null
    sensor_health_key?: string | null
    firmware_version?: string | null
    calibration_version?: string | null
    measurement_sequence?: number | null
    sensor_health?: IotSensorHealth
}

export interface IotFeederElectricalResult {
    feeder_id?: string | null
    node_id?: string | null
    server_id?: string | null
    status?: 'online' | 'offline' | 'no_data' | 'unconfigured' | 'repairing'
    measurement?: IotMeasurement
    power_state?: FeederPowerState
}

export interface IotFeederHistoryResult {
    feeder_id?: string | null
    sort_by?: 'measured_at' | 'received_at'
    page?: number
    page_size?: number
    total?: number
    items?: IotFeederHistorySample[]
    repair_periods?: IotFeederRepairPeriod[]
}

export interface IotFeederHistorySample {
    node_id?: string | null
    measured_at?: string | null
    received_at?: string | null
    reception_type?: 'live' | 'backfill' | null
    voltage?: number
    current_ma?: number
    power_mw?: number
    lamp_command?: string | null
}

export interface IotFeederRepairPeriod {
    work_order_id?: string | null
    started_at?: string | null
    ended_at?: string | null
}

