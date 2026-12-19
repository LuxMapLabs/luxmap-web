/**
 * Auto-generated Types for: workorders/orders
 * Sinh tự động từ endpoint Backend
 */
import type { AgendaFlag, CancellationRequestStatus, DataSource, EvidenceKind, FaultStatus, FaultType, FixtureChangeAction, FixtureStatus, FixtureType, InspectionOutcome, MaintenanceStatus, ObservedLampState, SchedulingSuggestionKind, SchedulingSuggestionState, Severity, TaskKind, WorkOrderStatus } from '../common/enums'
import type { AssetLocation } from '../common/base'
import type { IotInspectionReportItem } from '../iot/inspection-reports'

export interface AgendaWorkOrder {
    work_order_id: string | null
    title: string | null
    commune_id: string | null
    task_kind?: TaskKind
    asset_targets?: MaintenanceTarget[]
    segment_id?: string | null
    cluster_id?: string | null
    parent_work_order_id?: string | null
    case_id: string | null
    fault_ids: string[]
    pole_ids: string[]
    wo_status?: WorkOrderStatus
    cancellation_request_status?: CancellationRequestStatus
    cancellation_request_note?: string | null
    cancellation_requested_at?: string | null
    cancellation_reject_note?: string | null
    cancellation_rejected_at?: string | null
    assigned_to?: string | null
    assigned_to_name?: string | null
    created_by: string | null
    created_by_name?: string | null
    verified_by?: string | null
    verified_by_name?: string | null
    priority_score?: number | null
    created_at?: string | null
    updated_at?: string | null
    due_date?: string | null
    scheduled_date?: string | null
    completed_at?: string | null
    closed_at?: string | null
    segment_ids?: string[]
    flags?: AgendaFlag[]
    location?: WorkOrderLocation
}

export interface AssignWorkOrderRequest {
    assigned_to: string | null
    due_date?: any
    scheduled_date?: any
}

export interface AutoDispatchPreview {
    start_date?: string | null
    fault_count?: number
    pole_target_count?: number
    order_count?: number
    proposals?: DispatchProposal[]
    skipped?: DispatchSkipped[]
}

export interface AutoDispatchRequest {
    commune_id?: string | null
    task_kinds?: TaskKind[]
}

export interface BatchCreateWorkOrdersRequest {
    items?: CreateWorkOrderRequest[]
}

export interface BatchCreateWorkOrdersResponse {
    count?: number
    created_items?: WorkOrderDetail[]
}

export interface CompleteWorkOrderRequest {
    fixture_changes?: any
    report_note: string | null
    materials_used?: string | null
    fault_outcomes?: FaultOutcomeRequest[]
    pole_locations?: PoleLocationReport[]
    performed_at?: string | null
}

export interface CreateWorkOrderRequest {
    task_kind: TaskKind
    title: string | null
    fault_ids?: string[]
    segment_id?: string | null
    segment_ids?: string[]
    pole_ids?: string[]
    asset_targets?: MaintenanceTarget[]
    assigned_to?: string | null
    due_date?: string | null
    scheduled_date?: string | null
    note?: string | null
    materials_note?: string | null
    commune_id?: string | null
}

export interface DispatchProposal {
    task_kind?: TaskKind
    title?: string | null
    scheduled_date?: string | null
    due_date?: string | null
    assigned_to?: string | null
    fault_ids?: string[]
    note?: string | null
    commune_id?: string | null
    segment_id?: string | null
    segment_name?: string | null
    assigned_to_name?: string | null
    pole_ids?: string[]
    pole_count?: number
    max_severity?: Severity
    unassigned_reason?: string | null
    cabinet_id?: string | null
}

export interface DispatchSkipped {
    task_kind?: TaskKind
    fault_id?: string | null
    pole_id?: string | null
    reason?: string | null
}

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

export interface FaultOutcomeRequest {
    fault_id?: string | null
    outcome?: InspectionOutcome
    diagnosis?: 'circuit_fault' | 'iot_measurement_fault' | null
    diagnosis_note?: string | null
}

export interface FeederRepairRequest {
    action?: string | null
    feeder_id?: string | null
}

export interface FeederRepairResult {
    id?: number
    work_order_id?: string | null
    feeder_id?: string | null
    status?: string | null
    started_at?: string | null
    ended_at?: string | null
}

export interface FollowUpWorkOrderRequest {
    task_kind: TaskKind
    title?: string | null
    fault_ids?: string[]
    assigned_to?: string | null
    due_date?: string | null
    scheduled_date?: string | null
    note?: string | null
    materials_note?: string | null
}

export interface MaintenanceTarget {
    asset_kind: 'cabinet' | 'iot_node'
    asset_id: string | null
}

export interface PatchWorkOrderRequest {
    title?: string | null
    due_date?: string | null
    scheduled_date?: string | null
    materials_note?: any
}

export interface PoleLocationReport {
    pole_id?: string | null
    lat?: number | null
    lng?: number | null
    accuracy_m?: number | null
    captured_at?: string | null
    observed_lamp_state?: ObservedLampState
}

export interface PolePhotoDecisionRequest {
    decision: 'confirm' | 'reject'
    note?: string | null
}

export interface PolePhotoItem {
    photo_id?: string | null
    work_order_id?: string | null
    pole_id?: string | null
    data_source?: DataSource
    captured_at?: string | null
    lat?: number
    lng?: number
    uploaded_by?: string | null
    uploaded_at?: string | null
    ai_status?: 'available' | 'unavailable'
    cv_state?: 'on' | 'off' | 'inconclusive'
    confidence?: number | null
    model_version?: string | null
    artifact_version?: string | null
    analyzed_at?: string | null
    final_cv_state?: 'on' | 'off'
    review_note?: string | null
    reviewed_by?: string | null
    reviewed_at?: string | null
    decision?: 'confirm' | 'reject'
    decided_by?: string | null
    decided_at?: string | null
    decision_note?: string | null
    status_applied?: boolean
    status_reason?: 'applied' | 'classification_preserved' | 'not_newer' | 'rejected'
    thumbnail_url?: string | null
    original_url?: string | null
    video?: PolePhotoVideoItem
    lux_id?: string | null
    lux_value?: number | null
    lux_measured_at?: string | null
    lux_classified_as?: string | null
    lux_baseline_ratio?: number | null
    lux_reason_codes?: string[]
}

export interface PolePhotoItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: PolePhotoItem[]
}

export interface PolePhotoReviewRequest {
    final_cv_state: 'on' | 'off'
    review_note?: string | null
}

export interface PolePhotoVideoItem {
    duration_ms?: number
    byte_count?: number
    sha256?: string | null
    sampled_frames?: number
    on_frames?: number
    off_frames?: number
    daylight_frames?: number
    confidence_min?: number | null
    confidence_median?: number | null
    confidence_max?: number | null
    median_luma?: number
    hdr?: boolean
    reason_code?: string | null
    viewed_by?: string | null
    viewed_at?: string | null
    video_url?: string | null
}

export interface ProblemDetails {
    type?: string | null
    title?: string | null
    status?: number | null
    detail?: string | null
    instance?: string | null
}

export interface RejectCancellationRequest {
    reject_reason?: string | null
}

export interface RequestCancellationRequest {
    reason?: string | null
}

export interface ReviewWorkOrderRequest {
    note?: string | null
}

export interface SchedulingSuggestionGroup {
    kind?: SchedulingSuggestionKind
    total?: number
    ready_count?: number
    in_work_order_count?: number
    blocked_count?: number
    pole_count?: number
    segment_count?: number
}

export interface SchedulingSuggestionItem {
    id: string | null
    kind?: SchedulingSuggestionKind
    state?: SchedulingSuggestionState
    commune_id: string | null
    segment_id?: string | null
    segment_name?: string | null
    segment_has_geometry?: boolean
    pole_id?: string | null
    external_ref?: string | null
    note?: string | null
    fault_id?: string | null
    fault_type?: FaultType
    fault_status?: FaultStatus
    severity?: Severity
    data_source?: DataSource
    work_order_id?: string | null
    work_order_title?: string | null
    assigned_to?: string | null
    wo_status?: WorkOrderStatus
    recommended_task_kind?: TaskKind
    blocking_reason?: string | null
    observed_at?: string | null
    scheduled_date?: string | null
    due_date?: string | null
}

export interface SchedulingSuggestionItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: SchedulingSuggestionItem[]
}

export interface SchedulingSuggestionSummary {
    generated_at?: string | null
    night_of?: string | null
    groups?: SchedulingSuggestionGroup[]
}

export interface StartWorkOrderRequest {
    performed_at?: string | null
}

export interface WorkOrderAgenda {
    night_of?: string | null
    assigned_to: string | null
    upcoming_count?: number
    groups: WorkOrderAgendaGroup[]
}

export interface WorkOrderAgendaGroup {
    segment_id?: string | null
    segment_name?: string | null
    commune_id: string | null
    location?: WorkOrderLocation
    distance_m?: number | null
    work_orders: AgendaWorkOrder[]
}

export interface WorkOrderAssetItem {
    asset_kind?: 'cabinet' | 'iot_node'
    asset_id: string | null
    commune_id: string | null
    data_source?: DataSource | null
    cabinet_id?: string | null
    cabinet_name?: string | null
    location?: AssetLocation | null
    install_date?: string | null
    maintenance_interval_months?: number | null
    last_maintained_at?: string | null
    next_maintenance_due?: string | null
    maintenance_status?: MaintenanceStatus
    deleted_at?: string | null
    work_order_id?: string | null
    position?: number
}

export interface WorkOrderAssetItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: WorkOrderAssetItem[]
}

export interface WorkOrderAssignee {
    user_id?: string | null
    full_name?: string | null
}

export interface WorkOrderAssigneePagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: WorkOrderAssignee[]
}

export interface WorkOrderAttachmentItem {
    attachment_id?: string | null
    file_name?: string | null
    byte_count?: number
    uploaded_at?: string | null
    download_url?: string | null
}

export interface WorkOrderDetail {
    work_order_id: string | null
    title: string | null
    commune_id: string | null
    task_kind?: TaskKind
    asset_targets?: MaintenanceTarget[]
    segment_id?: string | null
    cluster_id?: string | null
    parent_work_order_id?: string | null
    case_id: string | null
    fault_ids: string[]
    pole_ids: string[]
    wo_status?: WorkOrderStatus
    cancellation_request_status?: CancellationRequestStatus
    cancellation_request_note?: string | null
    cancellation_requested_at?: string | null
    cancellation_reject_note?: string | null
    cancellation_rejected_at?: string | null
    assigned_to?: string | null
    assigned_to_name?: string | null
    created_by: string | null
    created_by_name?: string | null
    verified_by?: string | null
    verified_by_name?: string | null
    priority_score?: number | null
    created_at?: string | null
    updated_at?: string | null
    due_date?: string | null
    scheduled_date?: string | null
    completed_at?: string | null
    closed_at?: string | null
    inspection_reports?: IotInspectionReportItem[]
    fixture_changes?: WorkOrderFixtureChangeItem[]
    segment_ids?: string[]
    maintenance_ids?: string[]
    note?: string | null
    review_note?: string | null
    last_returned_at?: string | null
    report_note?: string | null
    materials_note?: string | null
    materials_used?: string | null
    assigned_at?: string | null
    started_at?: string | null
    assignee_eligible?: boolean
    allowed_actions: string[]
    faults: WorkOrderFaultDetail[]
    pole_locations?: WorkOrderPoleLocation[]
    lamp_state_pole_ids?: string[]
    gps_optional_pole_ids?: string[]
    pole_lamp_reports?: WorkOrderPoleLampReport[]
    attachments?: WorkOrderAttachmentItem[]
}

export interface WorkOrderFaultDetail {
    fault_id?: string | null
    pole_id?: string | null
    segment_id?: string | null
    location?: WorkOrderLocation
    fault_type?: FaultType
    fault_status?: FaultStatus
    severity?: Severity
    inspection_outcome?: InspectionOutcome
    origin_node_id?: string | null
    feeder_id?: string | null
    cabinet_id?: string | null
    iot_anomaly_code?: string | null
    recovered_at?: string | null
}

export interface WorkOrderFixtureChangeItem {
    pole_id?: string | null
    action?: FixtureChangeAction
    replaced_on?: string | null
    manufacturer?: string | null
    lamp_model?: string | null
    lamp_code?: string | null
    lamp_watt?: number | null
    lamp_count?: number | null
    warranty_months?: number | null
    label_photo_missing_reason?: string | null
    note?: string | null
    old_fixture_id?: string | null
    new_fixture_id?: string | null
    fixture_missing?: boolean
    old_manufacturer?: string | null
    old_lamp_model?: string | null
    old_lamp_code?: string | null
    old_lamp_watt?: number | null
    old_lamp_count?: number | null
    old_install_date?: string | null
    old_warranty_expiry?: string | null
}

export interface WorkOrderItem {
    work_order_id: string | null
    title: string | null
    commune_id: string | null
    task_kind?: TaskKind
    asset_targets?: MaintenanceTarget[]
    segment_id?: string | null
    cluster_id?: string | null
    parent_work_order_id?: string | null
    case_id: string | null
    fault_ids: string[]
    pole_ids: string[]
    wo_status?: WorkOrderStatus
    cancellation_request_status?: CancellationRequestStatus
    cancellation_request_note?: string | null
    cancellation_requested_at?: string | null
    cancellation_reject_note?: string | null
    cancellation_rejected_at?: string | null
    assigned_to?: string | null
    assigned_to_name?: string | null
    created_by: string | null
    created_by_name?: string | null
    verified_by?: string | null
    verified_by_name?: string | null
    priority_score?: number | null
    created_at?: string | null
    updated_at?: string | null
    due_date?: string | null
    scheduled_date?: string | null
    completed_at?: string | null
    closed_at?: string | null
}

export interface WorkOrderItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: WorkOrderItem[]
}

export interface WorkOrderLocation {
    lat?: number
    lng?: number
}

export interface WorkOrderPole {
    pole_id: string | null
    external_ref: string | null
    segment_id: string | null
    segment_external_ref: string | null
    segment_name: string | null
    position?: number | null
    location: WorkOrderLocation
    fixture_status?: FixtureStatus
    status_confidence?: number | null
    last_seen_at?: string | null
    open_fault_count?: number
    near_sensitive_poi?: boolean
    fixture_type?: FixtureType
    lamp_watt?: number | null
    lamp_count?: number | null
    fixture_id?: string | null
    lamp_code?: string | null
    warranty_expiry?: string | null
    manufacturer?: string | null
    lamp_model?: string | null
    fixture_count?: number
    work_order_fault_ids: string[]
    note?: string | null
}

export interface WorkOrderPoleLampReport {
    pole_id?: string | null
    captured_at?: string | null
    observed_lamp_state?: ObservedLampState
}

export interface WorkOrderPoleLocation {
    pole_id?: string | null
    lat?: number
    lng?: number
    accuracy_m?: number | null
    captured_at?: string | null
    observed_lamp_state?: ObservedLampState
}

export interface WorkOrderPolePagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: WorkOrderPole[]
}

