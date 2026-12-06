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
    file_name: string | null
    sent_count: number
    failed_count: number
    recipients: ReportEmailRecipient[]
}

