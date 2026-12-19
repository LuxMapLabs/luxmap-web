/** Khoảng dọc của một khung không được cắt ngang khi sang trang */
export interface KeepTogetherBlock {
  top: number
  bottom: number
}

/**
 * Vị trí bắt đầu của từng trang khi cắt nội dung cao `total` thành các trang cao `pageHeight`.
 * Khung nằm vắt qua cuối trang thì cả khung sang trang sau; khung cao hơn một trang đành phải cắt.
 */
export function pageStarts(total: number, pageHeight: number, blocks: KeepTogetherBlock[]): number[] {
  const starts = [0]
  let start = 0
  while (total - start > pageHeight) {
    let end = start + pageHeight
    for (const block of [...blocks].sort((a, b) => b.top - a.top)) {
      if (block.top > start && block.top < end && block.bottom > end) end = block.top
    }
    starts.push(end)
    start = end
  }
  return starts
}
