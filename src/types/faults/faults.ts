/**
 * Auto-generated Types for: faults/faults
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, EvidenceKind, FaultStatus, FaultType, Severity, SourceChannel } from '../common/enums'

export interface EvidenceItem {
    evidence_id: string | null
    work_order_id?: string | null
    fault_id?: string | null
    pole_id?: string | null
    asset_kind?: 'cabinet' | 'iot_node' | null
    asset_id?: string | null
    kind?: EvidenceKind
    captured_at?: string | null
    lat?: number
    lng?: number
    uploaded_by: string | null
    uploaded_at?: string | null
    thumbnail_url: string | null
    original_url: string | null
}

export interface EvidenceItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: EvidenceItem[]
}

export interface FaultAdminReportRequest {
    note?: string | null
}

export interface FaultAdminReportResult {
    fault_id?: string | null
    reported_to_admin_at?: string | null
    notification_count?: number
    email_status?: string | null
}

export interface FaultAdminReportState {
    status?: string | null
    reported_at?: string | null
    completed_at?: string | null
    completed_by?: string | null
    completion_note?: string | null
}

export interface FaultItem {
    fault_id: string | null
    pole_id?: string | null
    fixture_id?: string | null
    segment_id?: string | null
    location: FaultLocation
    fault_type?: FaultType
    fault_status?: FaultStatus
    severity?: Severity
    source_channel?: SourceChannel
    data_source?: DataSource
    priority_score?: number | null
    status_confidence?: number | null
    cluster_id?: string | null
    detected_at?: string | null
    confirmed_at?: string | null
    updated_at?: string | null
    work_order_id?: string | null
    note?: string | null
    reported_by?: string | null
    review_note?: string | null
    allowed_actions: string[]
    needs_inspection: boolean
    origin_node_id?: string | null
    feeder_id?: string | null
    cabinet_id?: string | null
    iot_anomaly_code?: string | null
    recovered_at?: string | null
    admin_report?: FaultAdminReportState
    inspection_reports?: InspectionReportReference[]
    lamp_code?: string | null
}

export interface FaultItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: FaultItem[]
}

export interface FaultLocation {
    lat?: number
    lng?: number
}

export interface InspectionReportReference {
    report_id?: string | null
    work_order_id?: string | null
    diagnosis?: string | null
    status?: string | null
    reported_at?: string | null
}

export interface PatchFaultRequest {
    fault_status?: any
    override_fault_type?: any
    severity?: any
    note?: any
}

export interface ReportFaultRequest {
    client_op_id?: string | null
    pole_id?: string | null
    fixture_id?: string | null
    location?: ReportLocation
    commune_id?: string | null
    fault_type?: FaultType
    severity?: Severity
    note?: string | null
    detected_at?: string | null
    photo_frame_id?: string | null
}

export interface ReportLocation {
    lat?: number | null
    lng?: number | null
}

export interface ReportedFault {
    fault_id: string | null
    pole_id?: string | null
    fixture_id?: string | null
    segment_id?: string | null
    location: FaultLocation
    fault_type?: FaultType
    fault_status?: FaultStatus
    severity?: Severity
    source_channel?: SourceChannel
    data_source?: DataSource
    priority_score?: number | null
    status_confidence?: number | null
    cluster_id?: string | null
    detected_at?: string | null
    confirmed_at?: string | null
    updated_at?: string | null
    work_order_id?: string | null
    note?: string | null
    reported_by?: string | null
    review_note?: string | null
    allowed_actions: string[]
    needs_inspection: boolean
    origin_node_id?: string | null
    feeder_id?: string | null
    cabinet_id?: string | null
    iot_anomaly_code?: string | null
    recovered_at?: string | null
    admin_report?: FaultAdminReportState
    inspection_reports?: InspectionReportReference[]
    lamp_code?: string | null
    client_op_id: string | null
}

