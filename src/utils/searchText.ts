/** Bỏ dấu tiếng Việt, hạ chữ thường: gõ "tuyen b" vẫn tìm ra "Tuyến B" */
export const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()

export const matchesSearchText = (normalizedQuery: string, fields: readonly (string | null | undefined)[]): boolean =>
  !normalizedQuery || fields.some((field) => field && normalizeSearchText(field).includes(normalizedQuery))
