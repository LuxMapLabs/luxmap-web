import type { WarrantyList } from '../../types/statistics/warranty'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../utils/dashboard/warrantyList'

/** Backend cắt page_size ở 200 */
export const WARRANTY_PAGE_SIZE = 200
/** Chốt chặn: tối đa 50 trang (10.000 bóng) để vòng lặp không chạy mãi nếu máy chủ trả `total` sai */
const MAX_PAGES = 50

/**
 * Đọc mọi trang danh sách bảo hành (quá hạn / sắp hết) rồi gộp lại, để thẻ Bảo hành không bị mất bóng
 * khi có hơn một trang. `fetchPage` tự gắn bộ lọc; lỗi tải một trang thì `fetchWarrantyStatistics` trả trang rỗng
 * nên danh sách dừng ở đó.
 */
export async function fetchAllWarranty(
  fetchPage: (page: { page: number; page_size: number }) => Promise<WarrantyList>
): Promise<WarrantyList> {
  const items: WarrantyList['items'] = []
  let last: WarrantyList | null = null
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await fetchPage({ page, page_size: WARRANTY_PAGE_SIZE })
    last = res
    const got = res?.items ?? []
    items.push(...got)
    if (got.length < WARRANTY_PAGE_SIZE || items.length >= (res?.total ?? 0)) break
  }
  return {
    today: last?.today ?? null,
    expiring_within_days: last?.expiring_within_days ?? WARRANTY_EXPIRING_WITHIN_DAYS,
    page: 1,
    page_size: items.length,
    total: items.length,
    items,
  }
}
