export interface PolePhotoGroup<T> {
  key: string
  /** Mã cột; null là nhóm ảnh không gắn cột */
  poleId: string | null
  photos: T[]
}

/**
 * Gom ảnh bằng chứng của phiếu sửa chữa / kiểm tra theo cột (mobile gắn `pole_id` cho từng ảnh).
 * Thứ tự nhóm theo `poleOrder` (khai báo bộ đèn, sự cố, cột của phiếu); cột có ảnh mà không nằm trong danh sách
 * thì xếp sau, theo thứ tự ảnh. Ảnh không gắn cột (ảnh cũ, ảnh chụp chung cho cả phiếu) để nhóm cuối.
 * Cột không có ảnh thì bỏ qua.
 */
export function groupPhotosByPole<T extends { poleId?: string | null }>(
  photos: T[],
  poleOrder: Array<string | null | undefined>
): PolePhotoGroup<T>[] {
  const order = [...poleOrder, ...photos.map((p) => p.poleId)].filter(
    (id, i, arr): id is string => Boolean(id) && arr.indexOf(id) === i
  )
  const groups: PolePhotoGroup<T>[] = []
  for (const poleId of order) {
    const ofPole = photos.filter((p) => p.poleId === poleId)
    if (ofPole.length > 0) groups.push({ key: poleId, poleId, photos: ofPole })
  }
  const unassigned = photos.filter((p) => !p.poleId)
  if (unassigned.length > 0) groups.push({ key: 'unassigned', poleId: null, photos: unassigned })
  return groups
}
