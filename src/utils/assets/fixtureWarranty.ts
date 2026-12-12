/**
 * Bộ đèn không có bảo hành: kỹ sư khai 0 tháng khi thay / lắp mới, backend lưu hạn bảo hành bằng đúng ngày lắp
 * (RFC-6, RFC-13). Backend vẫn xếp các bộ này là `expired`, web hiện "Không bảo hành" thay cho "Hết hạn".
 */
export function isNoWarranty(fixture?: { install_date?: string | null; warranty_expiry?: string | null } | null): boolean {
  const install = fixture?.install_date?.slice(0, 10)
  const expiry = fixture?.warranty_expiry?.slice(0, 10)
  return Boolean(install && expiry && install === expiry)
}
