import type { CreateWorkOrderRequest, DispatchProposal, DispatchSkipped } from '../../types/workorders/orders'
import type { TaskKind } from '../../types/common/enums'

/** Các loại lịch phân tự động được (WO-AUTODISPATCH-3). `survey` không được — backend trả 400. */
export type DispatchTaskKind = Extract<TaskKind, 'inspection' | 'repair' | 'pole_gps_update'>

export const DISPATCH_TASK_KINDS: DispatchTaskKind[] = ['inspection', 'repair', 'pole_gps_update']

/** Mặc định khi mở popup: chỉ Kiểm tra — trùng mặc định của backend, tránh tạo hàng loạt phiếu sửa ngoài ý muốn */
export const DEFAULT_DISPATCH_TASK_KIND: DispatchTaskKind = 'inspection'

export const DISPATCH_DAILY_QUOTA = 2

/** `POST /work-orders/batch` nhận tối đa 50 phiếu mỗi lần */
export const BATCH_MAX_ITEMS = 50

export const DISPATCH_KIND_META: Record<
  DispatchTaskKind,
  { label: string; badgeClass: string }
> = {
  inspection: { label: 'Kiểm tra', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  repair: { label: 'Sửa chữa', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  pole_gps_update: { label: 'Cập nhật vị trí và trạng thái đèn', badgeClass: 'bg-violet-50 text-violet-700 border-violet-200' },
}

export const dispatchKindLabel = (kind?: string | null): string =>
  (kind && DISPATCH_KIND_META[kind as DispatchTaskKind]?.label) || kind || '-'

/** Lý do một sự cố / cột không vào được đề xuất (`skipped[].reason`) */
export const DISPATCH_SKIP_REASON_LABELS: Record<string, string> = {
  POLE_SEGMENT_REQUIRED: 'Cột chưa gắn tuyến đường',
  SEGMENT_NOT_ACCESSIBLE: 'Tuyến đường thuộc xã khác',
  CROSS_COMMUNE_REFERENCE: 'Cột và tuyến đường khác xã',
  NO_SEGMENT: 'Sự cố không có tuyến đường hoặc tủ điện',
  LIMIT_EXCEEDED: 'Vượt giới hạn 2.000 mục mỗi lần đề xuất',
}

export const dispatchSkipReasonLabel = (reason?: string | null): string =>
  (reason && DISPATCH_SKIP_REASON_LABELS[reason]) || reason || 'Không rõ lý do'

/** Lý do hệ thống không chọn được kỹ sư cho một ca (`proposals[].unassigned_reason`) */
const DISPATCH_UNASSIGNED_REASON_LABELS: Record<string, string> = {
  NO_ELIGIBLE_ENGINEER: 'Xã này chưa có kỹ sư phù hợp',
  SEARCH_LIMIT_EXCEEDED: 'Kỹ sư trong xã đã kín lịch',
}

export const dispatchUnassignedReasonLabel = (reason?: string | null): string =>
  (reason && DISPATCH_UNASSIGNED_REASON_LABELS[reason]) || 'Hệ thống chưa chọn được kỹ sư cho ca này'

/** Mã hiển thị của một mục bị bỏ qua: cột (ca GPS) hoặc sự cố */
export const skippedTargetId = (s: DispatchSkipped): string => s.pole_id || s.fault_id || '-'

/**
 * Dữ liệu gửi `POST /work-orders/batch` cho một đề xuất, chọn trường đúng theo loại (BE WO-AUTODISPATCH-3).
 * Không gửi nguyên proposal: trường thừa (pole_ids / segment_id ở phiếu sự cố, commune_id) → 400.
 * - Chung: task_kind, title, scheduled_date, due_date, assigned_to, note
 * - inspection / repair: CHỈ thêm fault_ids
 * - pole_gps_update: thêm segment_id + pole_ids
 */
export function toBatchItem(p: DispatchProposal): CreateWorkOrderRequest {
  const base: CreateWorkOrderRequest = {
    task_kind: p.task_kind || 'inspection',
    title: p.title ?? null,
    scheduled_date: p.scheduled_date ?? null,
    due_date: p.due_date || p.scheduled_date || null,
    assigned_to: p.assigned_to || null,
    note: p.note ?? null,
  }
  if (p.task_kind === 'pole_gps_update') {
    return { ...base, segment_id: p.segment_id ?? null, pole_ids: p.pole_ids || [] }
  }
  return { ...base, fault_ids: p.fault_ids || [] }
}

/**
 * Khóa ổn định của một đề xuất qua các lần tải lại (đổi loại lịch): cùng loại + cùng tập sự cố / cột / tuyến / tủ.
 * Dùng để giữ ngày, kỹ sư, ghi chú Quản lý đã sửa và lựa chọn duyệt khi đề xuất được tính lại.
 */
export function proposalKey(p: DispatchProposal): string {
  const sorted = (ids?: string[] | null) => [...(ids || [])].sort().join(',')
  return [p.task_kind || '', p.segment_id || '', p.cabinet_id || '', sorted(p.fault_ids), sorted(p.pole_ids)].join('|')
}

/** Chia danh sách thành các lô liên tiếp, mỗi lô tối đa `size` phần tử */
export function chunk<T>(items: T[], size: number = BATCH_MAX_ITEMS): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/**
 * Tạo hàng loạt theo lô 50, gửi LẦN LƯỢT. Mỗi lô tạo hết hoặc không tạo gì; lô sau lỗi không huỷ lô trước.
 * Dừng ở lô lỗi đầu tiên và trả số phiếu đã tạo để Quản lý đối chiếu — không tự gửi lại.
 */
export async function createInBatches(
  items: CreateWorkOrderRequest[],
  send: (batch: CreateWorkOrderRequest[]) => Promise<{ count?: number }>,
  onProgress?: (done: number, total: number) => void
): Promise<{ created: number; error?: unknown }> {
  const batches = chunk(items)
  let created = 0
  for (let i = 0; i < batches.length; i++) {
    onProgress?.(i + 1, batches.length)
    try {
      const res = await send(batches[i])
      created += res?.count ?? batches[i].length
    } catch (error) {
      return { created, error }
    }
  }
  return { created }
}
