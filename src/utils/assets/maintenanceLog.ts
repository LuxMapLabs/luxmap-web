import type { MaintenanceAssetKind } from '../../types/common/enums'

export const MAINTENANCE_NOTE_MAX_LENGTH = 2000

export const MAINTENANCE_ASSET_KIND_LABEL: Record<MaintenanceAssetKind, string> = {
  cabinet: 'Tủ điện',
  iot_node: 'IoT node',
  pole: 'Cột điện',
}

/** Giá trị đang gõ trên form ghi nhận; performedAt là giờ địa phương YYYY-MM-DDTHH:mm */
export interface MaintenanceLogDraft {
  performedAt: string
  performedBy: string
  note: string
}

export interface MaintenanceLogValues {
  performed_at: string
  performed_by: string
  note: string
}

/** Date → YYYY-MM-DDTHH:mm theo giờ máy, dùng cho ô datetime-local */
export function toLocalDateTimeInput(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Kiểm tra form theo luật BE: giờ không ở tương lai, có người làm, nội dung 1..2000 ký tự */
export function parseMaintenanceLog(
  draft: MaintenanceLogDraft,
  now: Date = new Date()
): { values: MaintenanceLogValues; error: null } | { values: null; error: string } {
  const performed = new Date(draft.performedAt)
  if (!draft.performedAt || isNaN(performed.getTime())) return { values: null, error: 'Vui lòng chọn ngày giờ thực hiện.' }
  if (performed.getTime() > now.getTime()) return { values: null, error: 'Ngày giờ thực hiện không được ở tương lai.' }
  if (!draft.performedBy) return { values: null, error: 'Vui lòng chọn người thực hiện.' }
  const note = draft.note.trim()
  if (!note) return { values: null, error: 'Vui lòng nhập nội dung bảo dưỡng.' }
  if (note.length > MAINTENANCE_NOTE_MAX_LENGTH) {
    return { values: null, error: `Nội dung tối đa ${MAINTENANCE_NOTE_MAX_LENGTH} ký tự.` }
  }
  return { values: { performed_at: performed.toISOString(), performed_by: draft.performedBy, note }, error: null }
}

const FIELD_MESSAGE: Record<string, string> = {
  performed_at: 'Ngày giờ thực hiện không hợp lệ hoặc đang ở tương lai.',
  performed_by: 'Người thực hiện không thuộc xã của tài sản này.',
  note: 'Nội dung bảo dưỡng không hợp lệ.',
  data_source: 'Chỉ ghi nhận được cho node testbed hoặc mô phỏng.',
}

/** Lỗi POST /assets/maintenance → câu tiếng Việt cho form */
export function maintenanceLogErrorMessage(error: unknown): string {
  const err = error as {
    response?: { data?: { error?: { code?: string; details?: { field?: string } | null } } }
  }
  // Không có phản hồi: không biết máy chủ đã lưu chưa. Form giữ nguyên client_op_id nên lưu lại không tạo bản ghi trùng
  if (!err?.response) return 'Mất kết nối tới máy chủ. Bấm Lưu lại, hệ thống sẽ không ghi trùng.'
  const body = err.response.data?.error
  if (body?.code === 'IDEMPOTENCY_CONFLICT') {
    return 'Lần ghi trước đã được lưu. Hãy đóng form và xem lại lịch sử bảo dưỡng.'
  }
  if (body?.code === 'ASSET_NOT_FOUND') return 'Tài sản không còn tồn tại hoặc ngoài địa bàn của bạn.'
  const field = body?.details?.field
  return (field && FIELD_MESSAGE[field]) || 'Không lưu được lần bảo dưỡng này. Vui lòng thử lại.'
}
