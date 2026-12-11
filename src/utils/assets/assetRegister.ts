import type { MaintenanceStatus } from '../../types/common/enums'

/** Các trường sổ tài sản (Run C) mà form tủ / node / cột cho nhập */
export type AssetRegisterField = 'install_date' | 'managing_unit' | 'rated_capacity_kva' | 'maintenance_interval_months'

/** Giá trị đang gõ trên form, luôn là chuỗi; '' = chưa biết */
export interface AssetRegisterDraft {
  install_date: string
  managing_unit: string
  rated_capacity_kva: string
  maintenance_interval_months: string
}

/** Giá trị đã kiểm tra, sẵn sàng gửi BE; null = chưa biết (PUT gửi null là xoá) */
export interface AssetRegisterValues {
  install_date: string | null
  managing_unit: string | null
  rated_capacity_kva: number | null
  maintenance_interval_months: number | null
}

export const MANAGING_UNIT_MAX_LENGTH = 256
export const MAINTENANCE_INTERVAL_MIN = 1
export const MAINTENANCE_INTERVAL_MAX = 120

interface AssetRegisterSource {
  install_date?: string | null
  managing_unit?: string | null
  rated_capacity_kva?: number | null
  maintenance_interval_months?: number | null
}

/** Dữ liệu tài sản từ BE → chuỗi cho form */
export function toAssetRegisterDraft(source?: AssetRegisterSource | null): AssetRegisterDraft {
  return {
    install_date: source?.install_date ? source.install_date.substring(0, 10) : '',
    managing_unit: source?.managing_unit || '',
    rated_capacity_kva: source?.rated_capacity_kva != null ? String(source.rated_capacity_kva) : '',
    maintenance_interval_months:
      source?.maintenance_interval_months != null ? String(source.maintenance_interval_months) : '',
  }
}

const isValidYmd = (text: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [y, m, d] = text.split('-').map((part) => parseInt(part, 10))
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

/**
 * Kiểm tra các trường sổ tài sản theo luật BE: ngày YYYY-MM-DD, đơn vị ≤ 256 ký tự,
 * công suất là số dương, chu kỳ là số nguyên 1..120 tháng. Ô trống → null.
 */
export function parseAssetRegister(
  draft: AssetRegisterDraft
): { values: AssetRegisterValues; error: null } | { values: null; error: string } {
  const installDate = draft.install_date.trim()
  if (installDate && !isValidYmd(installDate)) {
    return { values: null, error: 'Ngày lắp đặt không hợp lệ.' }
  }

  const managingUnit = draft.managing_unit.trim()
  if (managingUnit.length > MANAGING_UNIT_MAX_LENGTH) {
    return { values: null, error: `Đơn vị quản lý tối đa ${MANAGING_UNIT_MAX_LENGTH} ký tự.` }
  }

  const capacityText = draft.rated_capacity_kva.trim().replace(',', '.')
  let capacity: number | null = null
  if (capacityText) {
    capacity = Number(capacityText)
    if (!Number.isFinite(capacity) || capacity <= 0) {
      return { values: null, error: 'Công suất định mức phải là số lớn hơn 0.' }
    }
  }

  const intervalText = draft.maintenance_interval_months.trim()
  let interval: number | null = null
  if (intervalText) {
    interval = Number(intervalText)
    if (!Number.isInteger(interval) || interval < MAINTENANCE_INTERVAL_MIN || interval > MAINTENANCE_INTERVAL_MAX) {
      return {
        values: null,
        error: `Chu kỳ bảo dưỡng phải là số nguyên từ ${MAINTENANCE_INTERVAL_MIN} đến ${MAINTENANCE_INTERVAL_MAX} tháng.`,
      }
    }
  }

  return {
    values: {
      install_date: installDate || null,
      managing_unit: managingUnit || null,
      rated_capacity_kva: capacity,
      maintenance_interval_months: interval,
    },
    error: null,
  }
}

/** Ngày YYYY-MM-DD → dd/mm/yyyy, không qua Date để khỏi lệch múi giờ */
export function formatYmdVn(ymd?: string | null): string {
  if (!ymd) return '-'
  const [y, m, d] = ymd.substring(0, 10).split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
}

export const MAINTENANCE_STATUS_META: Record<MaintenanceStatus, { label: string; className: string; hint: string }> = {
  unknown: {
    label: 'Chưa rõ',
    className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    hint: 'Thiếu chu kỳ bảo dưỡng, hoặc chưa có cả ngày lắp đặt lẫn lần bảo dưỡng nào.',
  },
  upcoming: {
    label: 'Sắp tới',
    className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900',
    hint: 'Chưa tới hạn bảo dưỡng.',
  },
  due: {
    label: 'Đến hạn',
    className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    hint: 'Hôm nay là hạn bảo dưỡng.',
  },
  overdue: {
    label: 'Quá hạn',
    className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
    hint: 'Đã quá hạn bảo dưỡng.',
  },
}

/** Nguồn mốc bảo dưỡng gần nhất của cột */
export const POLE_MAINTENANCE_SOURCE_LABEL: Record<'repair' | 'maintenance', string> = {
  repair: 'Sửa chữa',
  maintenance: 'Ghi nhận thủ công',
}
