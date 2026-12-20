/**
 * Auto-generated Types for: assets/import
 * Sinh tự động từ endpoint Backend
 */
export interface CommitReviewedImport {
    import_session_id?: string | null
    decisions?: ImportDecision[]
}

export interface ImportDecision {
    conflict_id?: string | null
    action?: string | null
}

export interface ImportResult {
    inserted?: number
    updated?: number
    unchanged?: number
    failed?: number
    total_errors?: number
    truncated?: boolean
    rows?: ImportRowError[]
    total_warnings?: number
    warnings?: ImportRowError[]
}

export interface ImportRowError {
    row?: number
    column?: string | null
    message?: string | null
}

export interface ReviewedImportCommitItem {
    sheet?: string | null
    row?: number
    asset_code?: string | null
    status?: string | null
    fixture_id?: string | null
    retired_fixture_id?: string | null
    lamp_code?: string | null
    retired_lamp_code?: string | null
}

export interface ReviewedImportCommitSummary {
    inserted?: number
    updated?: number
    unchanged?: number
    skipped?: number
    retired_fixtures?: number
}

export interface ReviewedImportConflict {
    conflict_id?: string | null
    conflict_type?: string | null
    asset_type?: string | null
    asset_code?: string | null
    existing_data?: Record<string, string | null>
    incoming_data?: Record<string, string | null>
    changed_fields?: ReviewedImportField[]
    related_assets?: ReviewedImportRelated[]
    available_actions?: string[]
    recommended_action?: string | null
    dependencies?: string[]
}

export interface ReviewedImportField {
    field?: string | null
    existing?: string | null
    incoming?: string | null
}

export interface ReviewedImportIssue {
    sheet?: string | null
    row?: number
    asset_code?: string | null
    field?: string | null
    message?: string | null
    code?: string | null
    cell?: string | null
    value?: string | null
}

export interface ReviewedImportItem {
    sheet?: string | null
    row?: number
    asset_type?: string | null
    asset_code?: string | null
    status?: string | null
    conflict_id?: string | null
}

export interface ReviewedImportPreview {
    import_session_id?: string | null
    status?: string | null
    summary?: ReviewedImportSummary
    items?: ReviewedImportItem[]
    conflicts?: ReviewedImportConflict[]
    errors?: ReviewedImportIssue[]
}

export interface ReviewedImportRelated {
    asset_type?: string | null
    asset_code?: string | null
}

export interface ReviewedImportResult {
    import_session_id?: string | null
    status?: string | null
    summary?: ReviewedImportCommitSummary
    items?: ReviewedImportCommitItem[]
}

export interface ReviewedImportSummary {
    total?: number
    new?: number
    unchanged?: number
    modified?: number
    conflicts?: number
    errors?: number
}

export interface WorkbookImportResult {
    committed?: boolean
    dry_run?: boolean
    segments?: WorkbookKindCounts
    cabinets?: WorkbookKindCounts
    feeders?: WorkbookKindCounts
    poles?: WorkbookKindCounts
    fixtures?: WorkbookKindCounts
    failed?: number
    total_errors?: number
    truncated?: boolean
    rows?: WorkbookRowError[]
    total_warnings?: number
    warnings?: WorkbookRowError[]
}

export interface WorkbookKindCounts {
    inserted?: number
    updated?: number
    unchanged?: number
    deleted?: number
}

export interface WorkbookRowError {
    sheet?: string | null
    row?: number
    column?: string | null
    message?: string | null
}

