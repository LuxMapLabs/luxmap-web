/**
 * client_op_id phải là UUID hợp lệ (backend kiểm bằng Guid.TryParse).
 * crypto.randomUUID chỉ có trên HTTPS / localhost; trang chạy HTTP thường thì tự dựng UUID v4 từ getRandomValues.
 */
export const newClientOpId = (): string => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
