/**
 * Mã cột hiển thị cho người dùng là `external_ref` (mã nhóm quản lý đặt, vĩnh viễn); `pole_id` chỉ là khóa nội bộ.
 * `codes` là bảng pole_id → external_ref. Cột chưa có mã (hoặc bảng chưa tải xong) thì hiện pole_id, không bịa mã;
 * không có pole_id thì hiện '-'.
 */
export function poleCode(codes: Record<string, string> | undefined, poleId?: string | null): string {
  if (!poleId) return '-'
  return codes?.[poleId] || poleId
}
