const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/**
 * Thoát ký tự HTML. Bắt buộc với mọi dữ liệu người dùng nhập (tên, mã, ghi chú) khi ghép vào chuỗi HTML
 * cho popup / marker bản đồ hoặc biên bản PDF, vì những chỗ đó không đi qua React.
 */
export const escapeHtml = (value: string | number | null | undefined): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c])
