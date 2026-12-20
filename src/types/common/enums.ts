/**
 * Domain Enums (Dùng chung toàn hệ thống)
 * Tự động sinh từ Backend Swagger
 */

export type AgendaFlag = 'in_progress' | 'scheduled_tonight' | 'carried_over' | 'unscheduled' | 'overdue'

export type AssetWarrantyStatus = 'active' | 'expiring' | 'expired' | 'unknown' | 'no_warranty'

export type CancellationRequestStatus = 'none' | 'pending' | 'rejected'

export type CitizenClaim = 'lamp_out' | 'lamp_dim' | 'other'

export type CitizenPhotoHint = 'lamp_on' | 'lamp_off' | 'inconclusive'

export type CitizenPoleState = 'awaiting_review' | 'no_work_order' | 'has_work_order' | 'in_repair' | 'repaired' | 'no_fault'

export type CitizenReportKind = 'lamp_out' | 'lamp_dim' | 'pole_damaged' | 'other'

export type CitizenReportStatus = 'pending' | 'accepted' | 'merged' | 'rejected'

export type DataSource = 'field' | 'public_imagery' | 'calibration_rig' | 'simulated'

export type DayNightClassification = 'day' | 'night' | 'unknown'

export type EvidenceKind = 'before' | 'after' | 'observation' | 'fixture_label'

export type FaultStatus = 'detected' | 'confirmed' | 'rejected' | 'in_progress' | 'resolved' | 'verified'

export type FaultType = 'lamp_out' | 'lamp_dim' | 'segment_outage' | 'node_offline' | 'runtime_decline' | 'voltage_anomaly' | 'current_anomaly' | 'iot_hardware_fault'

export type FeederControlMode = 'on' | 'off' | 'auto'

export type FeederHealthState = 'unknown' | 'normal' | 'warning' | 'incident' | 'offline' | 'repairing'

export type FeederPowerState = 'unknown' | 'on' | 'off'

export type FixtureChangeAction = 'repaired_in_place' | 'replaced' | 'installed_new' | 'not_fixed'

export type FixtureStatus = 'normal' | 'dim' | 'out' | 'unknown'

export type FixtureType = 'led_road_lamp'

export type InspectionOutcome = 'fault_present' | 'fault_absent' | 'inconclusive'

export type IotCommandHistoryStatus = 'success' | 'pending' | 'expired'

export type JobState = 'ok' | 'failing' | 'stalled' | 'running'

export type LightingAckResult = 'applied' | 'failed'

export type LightingCommandStatus = 'pending' | 'delivered' | 'applied' | 'failed' | 'expired' | 'superseded'

export type MaintenanceAssetKind = 'cabinet' | 'iot_node' | 'pole'

export type MaintenanceStatus = 'unknown' | 'upcoming' | 'due' | 'overdue'

export type NodeRole = 'segment_controller'

export type NodeStatus = 'online' | 'offline' | 'never_reported'

export type NotificationEntityType = 'work_order' | 'survey_sweep' | 'fault' | 'citizen_report'

export type NotificationType = 'work_order_cancellation_requested' | 'work_order_cancellation_rejected' | 'work_order_assigned' | 'work_order_unassigned' | 'work_order_rescheduled' | 'work_order_returned' | 'work_order_cancelled' | 'work_order_completed' | 'work_order_verified' | 'survey_returned' | 'survey_ready_for_review' | 'survey_processing_failed' | 'fault_reported' | 'citizen_report_received' | 'work_order_overdue'

export type ObservedLampState = 'on' | 'off'

export type PhotosDroppedReason = 'over_quota' | 'over_budget'

export type PoleMaintenanceSource = 'repair' | 'maintenance'

export type PowerSource = 'grid'

export type ReportEmailStatus = 'pending' | 'sent' | 'failed'

export type RoadClass = 'inter_commune' | 'inter_village'

export type SchedulingSuggestionKind = 'fault_inspection' | 'fault_repair' | 'missing_gps' | 'survey_needed' | 'overdue'

export type SchedulingSuggestionState = 'ready' | 'in_work_order' | 'blocked'

export type Severity = 'low' | 'medium' | 'high' | 'critical'

export type SourceChannel = 'cv' | 'iot' | 'field_report'

export type StorageBucket = 'survey' | 'evidence' | 'video' | 'citizen' | 'avatar'

export type SurveyRawKind = 'gps_track' | 'lux_log' | 'capture_config'

export type SweepProcessingStatus = 'not_started' | 'queued' | 'processing' | 'succeeded' | 'failed'

export type SweepStatus = 'uploading' | 'queued' | 'processing' | 'awaiting_review' | 'accepted' | 'returned' | 'failed'

export type TaskKind = 'inspection' | 'repair' | 'survey' | 'pole_gps_update' | 'maintenance'

export type TopologySource = 'verified' | 'inferred'

export type UserRole = 'superior' | 'manager' | 'field_engineer' | 'system_admin'

export type WarrantyAssetKind = 'fixture' | 'cabinet' | 'iot_node'

export type WarrantyStatus = 'active' | 'expiring' | 'expired' | 'unknown'

export type WorkOrderStatus = 'open' | 'assigned' | 'in_progress' | 'done' | 'verified' | 'cancelled'

