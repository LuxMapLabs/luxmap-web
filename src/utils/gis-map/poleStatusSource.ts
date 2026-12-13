import type { PoleMapStatus } from '../../types/map/poles'

/** Nguồn đã xác lập trạng thái hiện tại của cột (PSS-1), nhãn trùng app mobile; khác `SourceChannel` của sự cố vì có thêm `repair`. */
export type PoleStatusSource = NonNullable<PoleMapStatus['source_channel']>

const POLE_STATUS_SOURCE_LABELS: Record<PoleStatusSource, string> = {
  cv: 'AI/CV',
  field_report: 'Báo cáo hiện trường',
  repair: 'Nghiệm thu sửa chữa',
  iot: 'Cảm biến IoT',
}

/** Nhãn nguồn trạng thái; null (cột import, dữ liệu cũ, chưa phân loại) là "—", không mặc định là CV. */
export function poleStatusSourceLabel(source?: PoleMapStatus['source_channel']): string {
  return (source && POLE_STATUS_SOURCE_LABELS[source]) || '—'
}

/** Độ tin cậy dạng phần trăm; null khi backend không trả (không tự điền giá trị). */
export function poleStatusConfidenceText(confidence?: number | null): string | null {
  if (typeof confidence !== 'number' || Number.isNaN(confidence)) return null
  return `${Math.round(confidence * 100)}%`
}
