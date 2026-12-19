/**
 * Auto-generated Types for: iot/inspection-reports
 * Sinh tự động từ endpoint Backend
 */
export interface CompleteIotInspectionReportRequest {
    note: string | null
}

export interface IotInspectionReportItem {
    report_id?: string | null
    work_order_id?: string | null
    fault_id?: string | null
    revision?: number
    commune_id?: string | null
    diagnosis?: string | null
    diagnosis_note?: string | null
    status?: string | null
    reported_by?: string | null
    reported_at?: string | null
    server_id?: string | null
    node_id?: string | null
    feeder_id?: string | null
    cabinet_id?: string | null
    anomaly_code?: string | null
    superseded_at?: string | null
    completed_at?: string | null
    completed_by?: string | null
    completion_note?: string | null
    evidence_url?: string | null
}

export interface IotInspectionReportItemPagedResult {
    page?: number
    page_size?: number
    total?: number
    items?: IotInspectionReportItem[]
}

