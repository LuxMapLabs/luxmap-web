import type { FixtureChangeAction, WorkOrderStatus } from '../../types/common/enums'
import type { WorkOrderFaultDetail, WorkOrderFixtureChangeItem } from '../../types/workorders/orders'

/**
 * Khai báo bộ đèn trong báo cáo sửa chữa (REPAIR-FIXTURE-CHANGES, RFC-1..15).
 * Kỹ sư khai từng cột có sự cố; backend lưu khi nộp, chỉ thay bộ đèn trong tài sản khi Quản lý duyệt.
 */

export const FIXTURE_ACTION_LABELS: Record<FixtureChangeAction, string> = {
  repaired_in_place: 'Sửa tại chỗ',
  replaced: 'Thay bộ đèn',
  installed_new: 'Lắp mới',
  not_fixed: 'Chưa sửa được',
}

export const fixtureActionLabel = (action?: FixtureChangeAction | null) =>
  (action && FIXTURE_ACTION_LABELS[action]) || 'Chưa rõ'

/** Thay bộ đèn hoặc Lắp mới: có thông tin bộ mới, duyệt xong thì gắn bộ mới vào cột. */
export const isNewFitting = (action?: FixtureChangeAction | null) =>
  action === 'replaced' || action === 'installed_new'

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/

/** Ngày dạng yyyy-mm-dd của backend (DateOnly) sang dd/mm/yyyy, không đổi múi giờ. */
export function formatDateOnly(value?: string | null): string {
  const m = value ? DATE_ONLY.exec(value) : null
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}

/** Cộng tháng như DateOnly.AddMonths của backend: ngày cuối tháng bị kẹp về ngày cuối của tháng đích. */
export function addMonthsDateOnly(value: string, months: number): string | null {
  const m = DATE_ONLY.exec(value)
  if (!m) return null
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + months
  const year = Math.floor(total / 12)
  const month = total - year * 12 + 1
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const day = Math.min(Number(m[3]), lastDay)
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Trống là chưa rõ, 0 là không bảo hành (RFC-13), còn lại hiện số tháng và ngày hết hạn. */
export function formatFixtureWarranty(item: Pick<WorkOrderFixtureChangeItem, 'warranty_months' | 'replaced_on'>): string {
  const months = item.warranty_months
  if (months == null) return 'Chưa rõ'
  if (months === 0) return 'Không bảo hành'
  const expiry = item.replaced_on ? addMonthsDateOnly(item.replaced_on, months) : null
  return expiry ? `${months} tháng, đến ${formatDateOnly(expiry)}` : `${months} tháng`
}

/** Hãng · Model · Mã đèn · số bóng × công suất của bộ mới; trường trống thì bỏ qua. */
export function summarizeNewFixture(
  item: Pick<WorkOrderFixtureChangeItem, 'manufacturer' | 'lamp_model' | 'lamp_code' | 'lamp_watt' | 'lamp_count'>
): string {
  const power =
    typeof item.lamp_watt === 'number'
      ? `${typeof item.lamp_count === 'number' && item.lamp_count > 1 ? `${item.lamp_count} × ` : ''}${item.lamp_watt}W`
      : null
  const parts = [item.manufacturer, item.lamp_model, item.lamp_code ? `Mã ${item.lamp_code}` : null, power]
    .map((p) => (typeof p === 'string' ? p.trim() : p))
    .filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : '—'
}

/**
 * Bộ cũ của cột theo hồ sơ đang lưu (RFW-2): backend đọc lại theo `old_fixture_id`, kể cả sau khi tháo.
 * Null khi cột chưa từng có bộ đèn trong hệ thống.
 */
export function summarizeOldFixture(item: WorkOrderFixtureChangeItem): string | null {
  if (!item.old_fixture_id) return null
  const base = summarizeNewFixture({
    manufacturer: item.old_manufacturer,
    lamp_model: item.old_lamp_model,
    lamp_code: item.old_lamp_code,
    lamp_watt: item.old_lamp_watt,
    lamp_count: item.old_lamp_count,
  })
  const parts = [
    base === '—' ? item.old_fixture_id : `${item.old_fixture_id} · ${base}`,
    item.old_install_date ? `lắp ${formatDateOnly(item.old_install_date)}` : null,
    item.old_warranty_expiry
      ? item.old_warranty_expiry === item.old_install_date
        ? 'không bảo hành'
        : `bảo hành đến ${formatDateOnly(item.old_warranty_expiry)}`
      : null,
  ]
  return parts.filter(Boolean).join(' · ')
}

export interface FixtureChangeSummary {
  replaced: number
  installedNew: number
  repairedInPlace: number
  notFixed: WorkOrderFixtureChangeItem[]
}

export function summarizeFixtureChanges(items?: WorkOrderFixtureChangeItem[] | null): FixtureChangeSummary {
  const list = items ?? []
  return {
    replaced: list.filter((i) => i.action === 'replaced').length,
    installedNew: list.filter((i) => i.action === 'installed_new').length,
    repairedInPlace: list.filter((i) => i.action === 'repaired_in_place').length,
    notFixed: list.filter((i) => i.action === 'not_fixed'),
  }
}

/** Kết quả sửa một sự cố. Cột kỹ sư khai "Chưa sửa được" thì sự cố vẫn mở, kể cả khi phiếu đã duyệt. */
export function repairFaultResult(
  fault: Pick<WorkOrderFaultDetail, 'pole_id' | 'fault_status'>,
  changes: WorkOrderFixtureChangeItem[],
  isVerified: boolean
): { label: string; cls: string } {
  if (fault.pole_id && changes.some((c) => c.pole_id === fault.pole_id && c.action === 'not_fixed')) {
    return { label: 'Chưa sửa được', cls: 'bg-rose-100 text-rose-800 border-rose-200' }
  }
  return isVerified || fault.fault_status === 'resolved' || fault.fault_status === 'verified'
    ? { label: 'Đã khắc phục', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
    : { label: 'Đã sửa, chờ duyệt', cls: 'bg-blue-100 text-blue-800 border-blue-200' }
}

/**
 * Khai báo đang ở giai đoạn nào so với tài sản:
 * - pending: đã nộp, chờ duyệt, tài sản vẫn là bộ cũ
 * - returned: Quản lý đã trả lại, đây là khai báo của lần nộp trước
 * - applied: đã duyệt, bộ mới đã vào tài sản
 * - discarded: phiếu đã hủy, khai báo không được áp dụng
 */
export type FixtureDeclarationStage = 'pending' | 'returned' | 'applied' | 'discarded'

export function fixtureDeclarationStage(status?: WorkOrderStatus | null): FixtureDeclarationStage {
  if (status === 'verified') return 'applied'
  if (status === 'cancelled') return 'discarded'
  if (status === 'done') return 'pending'
  return 'returned'
}

/** Mã lỗi theo cột của khai báo bộ đèn; details.pole_ids luôn đi kèm. */
const FIXTURE_ISSUES: Record<string, { reason: string; fix: string }> = {
  FIXTURE_STATE_CHANGED: {
    reason: 'bộ đèn trên cột đã thay đổi kể từ lúc kỹ sư khai báo',
    fix: 'bộ đèn trên cột đã thay đổi sau khi khai báo, kiểm tra lại và khai báo lại.',
  },
  FIXTURE_NOT_IN_SERVICE: {
    reason: 'khai "Thay bộ đèn" nhưng cột không có bộ đèn đang lắp',
    fix: 'cột chưa có bộ đèn trong hệ thống, chọn "Lắp mới" thay vì "Thay bộ đèn".',
  },
  FIXTURE_ALREADY_IN_SERVICE: {
    reason: 'khai "Lắp mới" nhưng cột đang có bộ đèn',
    fix: 'cột đang có bộ đèn, chọn "Thay bộ đèn" thay vì "Lắp mới".',
  },
  FIXTURE_LABEL_REQUIRED: {
    reason: 'thiếu ảnh tem nhãn bộ đèn mới và không ghi lý do',
    fix: 'bổ sung ảnh tem nhãn bộ đèn mới hoặc ghi lý do không chụp được.',
  },
  LAMP_CODE_TAKEN: {
    reason: 'mã đèn đã được dùng ở cột khác trong xã',
    fix: 'mã đèn đã được dùng ở cột khác, kiểm tra lại mã trên tem.',
  },
  FIXTURE_CHANGES_REQUIRED: {
    reason: 'chưa khai báo cách xử lý bộ đèn',
    fix: 'khai báo cách xử lý bộ đèn (sửa tại chỗ, thay bộ đèn, lắp mới hoặc chưa sửa được).',
  },
  AFTER_EVIDENCE_REQUIRED: {
    reason: 'thiếu ảnh sau sửa chữa của cột',
    fix: 'chụp bổ sung ảnh sau sửa chữa của cột.',
  },
}

const FIELD_ISSUES: Record<string, { reason: string; fix: string }> = {
  replaced_on: {
    reason: 'ngày thay không hợp lệ (sau hôm nay, trước ngày giao phiếu hoặc trước ngày lắp bộ cũ)',
    fix: 'kiểm tra lại ngày thay bộ đèn.',
  },
  note: {
    reason: 'cột "Chưa sửa được" chưa ghi lý do',
    fix: 'ghi lý do chưa sửa được.',
  },
}

export interface FixtureVerifyIssue {
  code: string
  poleIds: string[]
  /** Câu hiện cho Quản lý. */
  message: string
  /** Ghi chú điền sẵn khi Quản lý trả lại phiếu cho kỹ sư. */
  returnNote: string
}

/**
 * Lỗi duyệt/nộp liên quan đến khai báo bộ đèn của từng cột. Không phải lỗi theo cột thì trả null
 * để nơi gọi dùng thông báo lỗi chung.
 */
export function fixtureVerifyIssue(
  apiError: { code?: string | null; details?: Record<string, unknown> | null } | null | undefined,
  poleCode: (poleId: string) => string = (id) => id
): FixtureVerifyIssue | null {
  const code = apiError?.code
  const details = apiError?.details
  if (!code || !details || !Array.isArray(details.pole_ids)) return null
  const poleIds = (details.pole_ids as unknown[]).filter((id): id is string => typeof id === 'string' && id !== '')
  if (poleIds.length === 0) return null

  const issue =
    FIXTURE_ISSUES[code] ??
    (code === 'VALIDATION_FAILED'
      ? FIELD_ISSUES[typeof details.field === 'string' ? details.field : ''] ?? {
          reason: 'khai báo bộ đèn không hợp lệ',
          fix: 'kiểm tra lại khai báo bộ đèn.',
        }
      : null)
  if (!issue) return null

  const poles = `Cột ${poleIds.map(poleCode).join(', ')}`
  return {
    code,
    poleIds,
    message: `${poles}: ${issue.reason}. Hãy trả lại phiếu để kỹ sư khai lại.`,
    returnNote: `${poles}: ${issue.fix}`,
  }
}
