/** Tên cột dùng nguyên pole_id; bảng mã khảo sát vẫn phục vụ tra cứu. */
export function poleCode(_codes: Record<string, string> | undefined, poleId?: string | null): string {
  return poleId || '-'
}
