/**
 * Auto-generated Types for: statistics/report-email
 * Sinh tự động từ endpoint Backend
 */
import type { ReportEmailStatus } from '../common/enums'

export interface ReportEmailRecipient {
    display_name: string | null
    status: ReportEmailStatus
}

export interface ReportEmailResult {
    dispatch_id: string
    file_name: string | null
    sent_count: number
    failed_count: number
    pending_count: number
    recipients: ReportEmailRecipient[]
}


export type ReportDispatchKind = 'manual' | 'weekly' | 'monthly'

export interface ReportDispatchSummary {
    dispatch_id: string
    kind: ReportDispatchKind
    from: string
    to: string
    created_at: string
    sent_count: number
    failed_count: number
    pending_count: number
}

export interface ReportSchedule {
    weekly_enabled: boolean
    monthly_enabled: boolean
    next_weekly_at: string | null
    next_monthly_at: string | null
    recipients: string[]
    history: ReportDispatchSummary[]
}

export interface ReportScheduleRequest {
    weekly_enabled: boolean
    monthly_enabled: boolean
}
