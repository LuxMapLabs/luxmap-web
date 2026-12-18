import type { CreatePoleRequest, PoleListItem } from '../../types/assets/poles'

export const POLE_TEXT_MAX_LENGTH = 128

export interface PolePhysicalDraft {
  is_owned: boolean
  material: string
  height_m: string
  cross_section_size_mm: string
  cross_section_shape: string
}

/** Gợi ý chọn nhanh; chất liệu và hình dạng là chữ tự do, người dùng vẫn gõ giá trị khác được. */
export const POLE_MATERIAL_SUGGESTIONS = ['Bê tông cốt thép', 'Thép', 'Gỗ']
export const POLE_SHAPE_SUGGESTIONS = ['Tròn', 'Vuông', 'Đa giác']

export const POLE_MEASUREMENT_HINT = 'Kích thước ngang đo tại chân thân trụ, không tính đế móng. Cách đo (đường kính, cạnh...) có thể ghi kèm ở hình dạng.'

/** Dữ liệu trụ từ BE → giá trị form (boolean + chuỗi; rỗng = chưa rõ). */
export function toPolePhysicalDraft(source?: PoleListItem | null): PolePhysicalDraft {
  return {
    is_owned: Boolean(source?.is_owned),
    material: source?.material ?? '',
    height_m: source?.height_m != null ? String(source.height_m) : '',
    cross_section_size_mm:
      source?.cross_section_size_mm != null ? String(source.cross_section_size_mm) : '',
    cross_section_shape: source?.cross_section_shape ?? '',
  }
}

export function updatePolePhysicalDraft<K extends keyof PolePhysicalDraft>(
  prev: PolePhysicalDraft,
  field: K,
  value: PolePhysicalDraft[K]
): PolePhysicalDraft {
  return { ...prev, [field]: value }
}

function parsePositiveNumber(
  raw: string,
  errorMessage: string
): { value: number | null; error: null } | { value: null; error: string } {
  const normalized = raw.trim().replace(',', '.')
  if (!normalized) return { value: null, error: null }
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { value: null, error: errorMessage }
  }
  return { value: parsed, error: null }
}

/**
 * Kiểm tra thông số sở hữu & kích thước trụ:
 * - material, cross_section_shape: chữ tự do, cắt khoảng trắng, tối đa 128 ký tự, trống → null.
 * - height_m, cross_section_size_mm: trống → null; có giá trị phải là số hữu hạn > 0.
 */
export function parsePolePhysical(draft: PolePhysicalDraft):
  | {
      values: Required<
        Pick<
          CreatePoleRequest,
          'is_owned' | 'material' | 'height_m' | 'cross_section_size_mm' | 'cross_section_shape'
        >
      >
      error: null
    }
  | { values: null; error: string } {
  const material = draft.material.trim()
  if (material.length > POLE_TEXT_MAX_LENGTH) {
    return { values: null, error: `Chất liệu trụ tối đa ${POLE_TEXT_MAX_LENGTH} ký tự.` }
  }

  const shape = draft.cross_section_shape.trim()
  if (shape.length > POLE_TEXT_MAX_LENGTH) {
    return { values: null, error: `Hình dạng tiết diện tối đa ${POLE_TEXT_MAX_LENGTH} ký tự.` }
  }

  const height = parsePositiveNumber(draft.height_m, 'Chiều cao trụ phải là số lớn hơn 0.')
  if (height.error) return { values: null, error: height.error }

  const size = parsePositiveNumber(
    draft.cross_section_size_mm,
    'Kích thước ngang trụ phải là số lớn hơn 0.'
  )
  if (size.error) return { values: null, error: size.error }

  return {
    values: {
      is_owned: Boolean(draft.is_owned),
      material: material || null,
      height_m: height.value,
      cross_section_size_mm: size.value,
      cross_section_shape: shape || null,
    },
    error: null,
  }
}

export function formatPoleOwnership(isOwned?: PoleListItem['is_owned'] | null): string {
  if (isOwned === true) return 'Tự sở hữu'
  return '-'
}

export function formatPoleMaterial(value?: PoleListItem['material']): string {
  return value?.trim() || '-'
}

export function formatPoleShape(value?: PoleListItem['cross_section_shape']): string {
  return value?.trim() || '-'
}

export function formatPoleHeight(heightM?: PoleListItem['height_m']): string {
  return heightM != null ? `${heightM} m` : '-'
}

export function formatPoleCrossSection(
  shape?: PoleListItem['cross_section_shape'],
  sizeMm?: PoleListItem['cross_section_size_mm']
): string {
  const shapeText = shape?.trim() || ''
  const sizeText = sizeMm != null ? `${sizeMm} mm` : ''
  if (shapeText && sizeText) return `${shapeText} · ${sizeText}`
  return shapeText || sizeText || '-'
}

/** Tóm tắt ngắn 1 dòng cho header thu gọn ở form thêm nhiều cột. */
export function summarizePolePhysical(draft: PolePhysicalDraft): string {
  const parts: string[] = draft.is_owned ? [formatPoleOwnership(true)] : []
  if (draft.material.trim()) parts.push(draft.material.trim())
  if (draft.height_m.trim()) parts.push(`${draft.height_m.trim()} m`)
  const section = formatPoleCrossSection(
    draft.cross_section_shape,
    draft.cross_section_size_mm.trim()
      ? Number(draft.cross_section_size_mm.trim().replace(',', '.')) || null
      : null
  )
  if (section !== '-') parts.push(section)
  return parts.join(' · ')
}
