/**
 * Auto-generated Types for: map/poles
 * Sinh tự động từ endpoint Backend
 */
import type { FaultStatus, FaultType, FeederPowerState, FixtureStatus, FixtureType, NodeStatus, PowerSource, Severity, WarrantyStatus } from '../common/enums'
import type { PoleAssetPhotoItem } from '../assets/poles'
import type { Geometry } from '../common/base'

export interface PoleMapBaseline {
    baseline_value?: number
    baseline_window_nights?: number
    dim_threshold_ratio?: number
    out_threshold_ratio?: number | null
    computed_at?: string | null
    direction: string | null
}

export interface PoleMapDetail {
    is_owned?: boolean
    material?: string | null
    material_other?: string | null
    height_m?: number | null
    cross_section_size_mm?: number | null
    cross_section_shape?: string | null
    cross_section_shape_other?: string | null
    last_maintained_at?: string | null
    last_maintenance_work_order_id?: string | null
    last_maintenance_source?: 'repair' | 'maintenance' | null
    power_state?: FeederPowerState
    asset_photos?: PoleAssetPhotoItem[]
    pole_id: string | null
    segment_id: string | null
    segment_name: string | null
    commune_id: string | null
    location: PoleMapLocation
    fixture?: PoleMapFixture
    fixtures?: PoleMapFixture[]
    current_status: PoleMapStatus
    iot_node?: PoleMapIotNode
    luminance_baseline?: PoleMapBaseline
    luminance_baselines: PoleMapBaseline[]
    luminance_history: PoleMapHistoryPoint[]
    stationary_luminance_baseline?: PoleMapStationaryBaseline
    stationary_luminance_history?: PoleMapStationaryPoint[]
    runtime_history: PoleMapRuntimePoint[]
    open_faults: PoleMapOpenFault[]
    repair_photos?: PoleMapRepairPhoto[]
    recent_frames: PoleMapFrame[]
    note?: string | null
}

export interface PoleMapFixture {
    rated_lifetime_hours?: number | null
    total_on_hours?: number | null
    remaining_lifetime_hours?: number | null
    runtime_tracked_from?: string | null
    runtime_updated_at?: string | null
    power_state?: FeederPowerState
    fixture_id: string | null
    fixture_type?: FixtureType
    power_source?: PowerSource
    manufacturer?: string | null
    lamp_model?: string | null
    lamp_code?: string | null
    lamp_watt?: number
    lamp_count?: number
    install_date?: string | null
    warranty_expiry?: string | null
    warranty_status?: WarrantyStatus
    note?: string | null
}

export interface PoleMapFrame {
    frame_id: string | null
    sweep_id: string | null
    captured_at?: string | null
    thumbnail_url: string | null
    distance_m?: number | null
    heading_deg?: number | null
}

export interface PoleMapHistoryPoint {
    observed_at?: string | null
    sweep_id: string | null
    normalized_luminance?: number | null
    baseline_ratio?: number | null
    classified_as?: FixtureStatus
    dim_threshold_ratio?: number | null
    peak_lux?: number | null
    reason_codes: string[]
}

export interface PoleMapIotNode {
    node_id: string | null
    node_status?: NodeStatus
    last_report_at?: string | null
}

export interface PoleMapLocation {
    lat?: number
    lng?: number
}

export interface PoleMapOpenFault {
    fault_id: string | null
    fault_type?: FaultType
    severity?: Severity
    fault_status?: FaultStatus
    priority_score?: number | null
}

export interface PoleMapRepairPhoto {
    fault_id?: string | null
    work_order_id?: string | null
    evidence_id?: string | null
    captured_at?: string | null
    thumbnail_url?: string | null
    original_url?: string | null
}

export interface PoleMapRuntimePoint {
    night_of?: string | null
    runtime_hours?: number
    on_at?: string | null
    off_at?: string | null
    source: string | null
}

export interface PoleMapStationaryBaseline {
    value?: number
    member_count?: number
    member_cv?: number
    stable?: boolean
    computed_at?: string | null
}

export interface PoleMapStationaryPoint {
    lux_id: string | null
    photo_id: string | null
    measured_at?: string | null
    lux_value?: number
    baseline_ratio?: number | null
    classified_as?: FixtureStatus
    dim_threshold_ratio?: number
    expected_ratio?: number | null
    reason_codes: string[]
}

export interface PoleMapStatus {
    fixture_status?: FixtureStatus
    status_confidence?: number | null
    determined_at?: string | null
    source_channel?: 'cv' | 'iot' | 'field_report' | 'repair' | null
    work_order_id?: string | null
}

export interface PoleProperties {
    power_state?: FeederPowerState
    pole_id: string | null
    segment_id: string | null
    fixture_status: FixtureStatus
    status_confidence?: number | null
    power_source?: PowerSource
    fixture_type?: FixtureType
    lamp_watt?: number | null
    lamp_count?: number | null
    fixture_count?: number
    install_date?: string | null
    warranty_expiry?: string | null
    warranty_status: WarrantyStatus
    commune_id: string | null
    last_seen_at?: string | null
    last_sweep_id?: string | null
    open_fault_count: number
    has_iot_node: boolean
    near_sensitive_poi: boolean
}

export interface PolePropertiesFeature {
    type?: string | null
    geometry: Geometry
    properties: PoleProperties
}

export interface PolePropertiesFeatureCollection {
    type?: string | null
    crs_note?: string | null
    features: PolePropertiesFeature[]
}

