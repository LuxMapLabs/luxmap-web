/**
 * Tuổi thọ bộ đèn: so giờ mạch được cấp điện (`total_on_hours`, BE tính từ telemetry IoT)
 * với tuổi thọ định mức (`rated_lifetime_hours`, người dùng nhập).
 * Type sinh ra ghi `?: number` nhưng BE trả `null` khi thiếu, nên chỉ nhận số hữu hạn.
 */

/** Còn dưới tỉ lệ này của tuổi thọ định mức thì cảnh báo. */
export const LIFETIME_LOW_RATIO = 0.1

/** Giới hạn BE cho `rated_lifetime_hours`: > 0 và ≤ 10.000.000. */
export const RATED_LIFETIME_MAX_HOURS = 10_000_000

export type LifetimeState = 'no_rated' | 'no_runtime' | 'over' | 'low' | 'ok'

export interface FixtureLifetimeView {
  state: LifetimeState
  rated: number | null
  used: number | null
  remaining: number | null
  /** Giờ đã chạy / định mức, chặn ở 0..1; null khi thiếu một trong hai. */
  usedRatio: number | null
}

const toNumber = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

export function getFixtureLifetime(
  ratedHours: number | null | undefined,
  onHours: number | null | undefined,
  remainingHours: number | null | undefined,
): FixtureLifetimeView {
  const ratedValue = toNumber(ratedHours)
  const rated = ratedValue !== null && ratedValue > 0 ? ratedValue : null
  const used = toNumber(onHours)
  const remaining = rated === null || used === null ? null : toNumber(remainingHours)
  const usedRatio = rated === null || used === null ? null : Math.min(Math.max(used / rated, 0), 1)

  let state: LifetimeState
  if (rated === null) state = 'no_rated'
  else if (used === null || remaining === null) state = 'no_runtime'
  else if (remaining < 0) state = 'over'
  else if (remaining / rated < LIFETIME_LOW_RATIO) state = 'low'
  else state = 'ok'

  return { state, rated, used, remaining, usedRatio }
}

/** Sắp hết hoặc đã quá tuổi thọ. */
export const isLifetimeAlert = (state: LifetimeState): boolean => state === 'over' || state === 'low'

/** 48750.4 → "48.750" */
export const formatHours = (hours: number): string => Math.round(hours).toLocaleString('vi-VN')

/**
 * Đọc ô nhập tuổi thọ định mức. Trống → undefined (không gửi), sai → 'invalid'.
 */
export function parseRatedLifetime(text: string): number | undefined | 'invalid' {
  const trimmed = text.trim()
  if (!trimmed) return undefined
  const value = Number(trimmed)
  return Number.isFinite(value) && value > 0 && value <= RATED_LIFETIME_MAX_HOURS ? value : 'invalid'
}
