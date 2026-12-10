import type { WarrantyItem } from '../../types/statistics/warranty'

/**
 * Ngưỡng "sắp hết hạn" bảo hành (within_days), dùng chung cho mọi màn hình và khớp mặc định của backend.
 * Nhóm chốt 90 ngày (10/12/2026); đổi ở đây thì mọi thẻ, nhãn và bộ lọc đổi theo.
 */
export const WARRANTY_EXPIRING_WITHIN_DAYS = 90

/** Số hàng mỗi trang của thẻ Bảo hành */
export const WARRANTY_ROWS_PER_PAGE = 10

/** Bỏ dấu tiếng Việt, hạ chữ thường: gõ "tuyen b" vẫn tìm ra "Tuyến B" */
export const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()

/**
 * Lọc danh sách bảo hành theo ô tìm kiếm: mã cột (external_ref), mã nội bộ pole_id, mã bóng hoặc tên / mã tuyến.
 * Ô trống thì giữ nguyên danh sách.
 */
export function filterWarrantyItems(
  items: WarrantyItem[],
  query: string,
  lookups: { poleCode: (poleId?: string | null) => string; segmentName: (segmentId?: string | null) => string }
): WarrantyItem[] {
  const q = normalizeSearchText(query)
  if (!q) return items
  return items.filter((item) =>
    [
      lookups.poleCode(item.pole_id),
      item.pole_id,
      item.fixture_id,
      lookups.segmentName(item.segment_id),
      item.segment_id,
    ].some((field) => field && normalizeSearchText(field).includes(q))
  )
}

export interface PageSlice<T> {
  rows: T[]
  /** Trang đang hiển thị (đã kẹp vào 1..totalPages) */
  page: number
  totalPages: number
  /** Thứ tự (1-based) của hàng đầu / hàng cuối trang; 0 khi rỗng */
  from: number
  to: number
}

export function paginate<T>(items: T[], page: number, pageSize: number = WARRANTY_ROWS_PER_PAGE): PageSlice<T> {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const current = Math.min(Math.max(1, page), totalPages)
  const start = (current - 1) * pageSize
  const rows = items.slice(start, start + pageSize)
  return {
    rows,
    page: current,
    totalPages,
    from: rows.length === 0 ? 0 : start + 1,
    to: start + rows.length,
  }
}
