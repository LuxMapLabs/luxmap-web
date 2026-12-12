/**
 * Auto-generated Types for: iot/nodes
 * Sinh tự động từ endpoint Backend
 */
import type { FeederPowerState } from '../common/enums'
import type { IotLocation } from './servers'

export interface ElectricalWindowAssessment {
    status?: string | null
    samples?: number
    required_samples?: number
    voltage_avg?: number | null
    current_ma_avg?: number | null
    power_mw_avg?: number | null
    current_evaluation_available?: boolean
}

export interface IotAnomaly {
    code?: string | null
    observed?: number | null
    reference?: number | null
    deviation_percent?: number | null
    limit?: number | null
    type?: string | null
    metric?: string | null
    unit?: string | null
}

export interface IotAutoSchedule {
    day_start?: string | null
    night_start?: string | null
}

export interface IotCommandRequest {
    mode?: string | null
    command?: string | null
    auto_schedule?: IotAutoSchedule
    auto_type?: string | null
}

export interface IotCommandStatus {
    node_id?: string | null
    command_id?: string | null
    mode?: string | null
    command?: string | null
    command_acknowledged?: boolean
    auto_schedule?: IotAutoSchedule
    expires_at?: string | null
    power_state?: FeederPowerState
    auto_type?: string | null
    status?: string | null
    executed_at?: string | null
    acknowledged_at?: string | null
    late_ack?: boolean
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

export interface IotElectricalResult {
    node_id?: string | null
    server_id?: string | null
    status?: 'online' | 'offline' | 'no_data'
    measurement?: IotMeasurement
    power_state?: FeederPowerState
    electrical_status?: 'fresh' | 'stale' | 'no_data'
    last_seen_at?: string | null
    last_command_ack_at?: string | null
}

export interface IotMeasurement {
    received_at?: string | null
    lamp_command?: string | null
    voltage?: number
    current_ma?: number
    power_mw?: number
}

export interface IotNodeImportError {
    code?: string | null
    message?: string | null
    field?: string | null
}

export interface IotNodeImportItem {
    row?: number
    server_id?: string | null
    feeder_id?: string | null
    device_id?: string | null
    status?: string | null
    node_id?: string | null
    error?: IotNodeImportError
}

export interface IotNodeImportResult {
    sheet?: string | null
    total?: number
    created?: number
    existing?: number
    failed?: number
    items?: IotNodeImportItem[]
}

export interface IotNodeSourceDetails {
    node_id?: string | null
    server_id?: string | null
    device_id?: string | null
    feeder_id?: string | null
    nominal_voltage?: number
    nominal_current_ma?: number
    nominal_power_mw?: number
    radius_km?: number
    cabinet_id?: string | null
}

export interface IotNodeStatus {
    node_id?: string | null
    server_id?: string | null
    status?: 'online' | 'offline' | 'no_data' | 'unconfigured' | 'source_unavailable'
    last_received_at?: string | null
    feeder_id?: string | null
    electrical_status?: 'fresh' | 'stale' | 'no_data' | 'unconfigured' | 'source_unavailable'
    last_seen_at?: string | null
    last_command_ack_at?: string | null
    cabinet_id?: string | null
    commune_id?: string | null
    location?: IotLocation
    radius_km?: number
}

export interface IotNodeStatusPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: IotNodeStatus[]
}

export interface IotSensorHealth {
    status?: string | null
    received_at?: string | null
}

export interface RegisterNodeRequest {
    warranty_expiry?: string | null
    server_id: string | null
    feeder_id: string | null
    device_id: string | null
    nominal_voltage: number
    nominal_current_ma: number
    nominal_power_mw: number
    radius_km?: number
}

export interface RegisteredNode {
    node_id?: string | null
    server_id?: string | null
    device_id?: string | null
    feeder_id?: string | null
}

export interface UpdateNodeRequest {
    server_id: string | null
    device_id: string | null
    feeder_id: string | null
    nominal_voltage: number
    nominal_current_ma: number
    nominal_power_mw: number
    radius_km?: number
}

