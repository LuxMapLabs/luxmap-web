/**
 * Auto-generated Types for: assets/fixtures
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, FixtureType, PowerSource, WarrantyStatus } from '../common/enums'

export interface ActiveFixture {
    manufacturer?: string | null
    lamp_code?: string | null
    lamp_model?: string | null
    rated_lifetime_hours?: number | null
    total_on_hours?: number | null
    remaining_lifetime_hours?: number | null
    runtime_tracked_from?: string | null
    runtime_updated_at?: string | null
    fixture_id: string | null
    fixture_type: FixtureType
    power_source: PowerSource
    lamp_watt: number
    lamp_count: number
    install_date: string | null
    warranty_expiry?: string | null
    note?: string | null
    warranty_status?: WarrantyStatus
    data_source: DataSource
}

export interface CreateFixtureRequest {
    manufacturer?: string | null
    lamp_model?: string | null
    lamp_code?: string | null
    rated_lifetime_hours?: number | null
    pole_id: string | null
    fixture_type: FixtureType
    power_source: PowerSource
    lamp_watt: number
    lamp_count?: number | null
    install_date: string | null
    removed_date?: string | null
    warranty_expiry?: string | null
    data_source: DataSource
    note?: string | null
}

export interface RetireFixtureRequest {
    removed_date: string | null
}

export interface UpdateFixtureRequest {
    manufacturer?: string | null
    lamp_model?: string | null
    lamp_code?: string | null
    rated_lifetime_hours?: number | null
    fixture_type: FixtureType
    power_source: PowerSource
    lamp_watt: number
    lamp_count: number
    install_date: string | null
    warranty_expiry?: string | null
    note?: any
}

