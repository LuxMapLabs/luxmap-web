/**
 * Tách ảnh của lần nộp trước (RFW-3): ảnh tải lên trước lần Quản lý trả phiếu gần nhất (`last_returned_at`).
 * Backend giữ mọi ảnh qua các lần nộp; phiếu chưa từng bị trả thì mọi ảnh là của lần nộp hiện tại.
 * Ảnh thiếu `uploaded_at` coi như của lần hiện tại để không giấu nhầm.
 */
export function splitPhotosByRound<T extends { uploadedAt?: string | null }>(
  photos: T[],
  lastReturnedAt?: string | null
): { current: T[]; previous: T[] } {
  const returnedAt = lastReturnedAt ? Date.parse(lastReturnedAt) : NaN
  if (Number.isNaN(returnedAt)) return { current: photos, previous: [] }
  const isPrevious = (p: T) => {
    const at = p.uploadedAt ? Date.parse(p.uploadedAt) : NaN
    return !Number.isNaN(at) && at <= returnedAt
  }
  return { current: photos.filter((p) => !isPrevious(p)), previous: photos.filter(isPrevious) }
}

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
  return groupPhotosBy(photos, (p) => p.poleId, poleOrder).map(({ key, id, photos: ofPole }) => ({
    key,
    poleId: id,
    photos: ofPole,
  }))
}

/**
 * Gom ảnh theo một khóa (cột, hoặc tài sản của phiếu bảo dưỡng: `asset_id`, AM-B6b). Cùng quy tắc với
 * `groupPhotosByPole`: theo thứ tự `order`, khóa lạ xếp sau, ảnh không có khóa để nhóm cuối (`id: null`).
 */
export function groupPhotosBy<T>(
  photos: T[],
  keyOf: (photo: T) => string | null | undefined,
  order: Array<string | null | undefined>
): Array<{ key: string; id: string | null; photos: T[] }> {
  const ids = [...order, ...photos.map(keyOf)].filter(
    (id, i, arr): id is string => Boolean(id) && arr.indexOf(id) === i
  )
  const groups: Array<{ key: string; id: string | null; photos: T[] }> = []
  for (const id of ids) {
    const ofKey = photos.filter((p) => keyOf(p) === id)
    if (ofKey.length > 0) groups.push({ key: id, id, photos: ofKey })
  }
  const unassigned = photos.filter((p) => !keyOf(p))
  if (unassigned.length > 0) groups.push({ key: 'unassigned', id: null, photos: unassigned })
  return groups
}
