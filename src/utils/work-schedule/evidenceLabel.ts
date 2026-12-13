import type { EvidenceItem } from '../../types/workorders/orders'

/** Nhãn ngắn theo loại ảnh bằng chứng; "Hiện trường" chỉ dành cho ảnh observation. */
export function evidenceKindShortLabel(kind?: EvidenceItem['kind']): string {
  switch (kind) {
    case 'before':
      return 'Trước sửa'
    case 'after':
      return 'Sau sửa'
    case 'fixture_label':
      return 'Tem nhãn'
    default:
      return 'Hiện trường'
  }
}

/**
 * Chú thích ảnh: "<đối tượng> · <loại ảnh>". Đối tượng là cột (`pole_id`) hoặc tài sản của phiếu bảo dưỡng
 * (`asset_kind`/`asset_id`, AM-B6b); ảnh không gắn đối tượng chỉ ghi loại ảnh.
 */
export function evidenceCaption(
  ev: Pick<EvidenceItem, 'kind' | 'pole_id' | 'asset_kind' | 'asset_id'>,
  poleCode: (poleId: string) => string,
  cabinetCode: (cabinetId?: string | null) => string
): string {
  const label = evidenceKindShortLabel(ev.kind)
  const target = ev.pole_id
    ? poleCode(ev.pole_id)
    : ev.asset_id
    ? ev.asset_kind === 'cabinet'
      ? cabinetCode(ev.asset_id) || ev.asset_id
      : ev.asset_id
    : ''
  return target ? `${target} · ${label}` : label
}
