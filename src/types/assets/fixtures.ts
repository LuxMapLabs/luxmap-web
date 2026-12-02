/**
 * Auto-generated Types for: assets/fixtures
 * Sinh tự động từ endpoint Backend
 */
import type { DataSource, FixtureType, PowerSource, WarrantyStatus } from '../common/enums'

export interface ActiveFixture {
    rated_lifetime_hours?: number
    total_on_hours?: number
    remaining_lifetime_hours?: number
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
    rated_lifetime_hours?: number
    pole_id: string | null
    fixture_type: FixtureType
    power_source: PowerSource
    lamp_watt: number
    lamp_count?: number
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
    rated_lifetime_hours?: number
    fixture_type: FixtureType
    power_source: PowerSource
    lamp_watt: number
    lamp_count: number
    install_date: string | null
    warranty_expiry?: string | null
    note?: any
}

