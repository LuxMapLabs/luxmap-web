import type { CreatePoleRequest, PoleListItem } from '../../types/assets/poles'

export const POLE_OTHER_MAX_LENGTH = 128

export interface PolePhysicalDraft {
  is_owned: boolean
  material: NonNullable<CreatePoleRequest['material']> | ''
  material_other: string
  height_m: string
  cross_section_size_mm: string
  cross_section_shape: NonNullable<CreatePoleRequest['cross_section_shape']> | ''
  cross_section_shape_other: string
}

export const POLE_MATERIAL_OPTIONS: {
  value: NonNullable<CreatePoleRequest['material']>
  label: string
}[] = [
  { value: 'reinforced_concrete', label: 'Bê tông cốt thép' },
  { value: 'wood', label: 'Gỗ' },
  { value: 'steel', label: 'Thép' },
  { value: 'other', label: 'Khác' },
]

export const POLE_SHAPE_OPTIONS: {
  value: NonNullable<CreatePoleRequest['cross_section_shape']>
  label: string
}[] = [
  { value: 'round', label: 'Tròn' },
  { value: 'square', label: 'Vuông' },
  { value: 'polygon', label: 'Đa giác' },
  { value: 'other', label: 'Khác' },
]

export const POLE_MATERIAL_LABEL: Record<NonNullable<CreatePoleRequest['material']>, string> = {
  reinforced_concrete: 'Bê tông cốt thép',
  wood: 'Gỗ',
  steel: 'Thép',
  other: 'Khác',
}

export const POLE_SHAPE_LABEL: Record<NonNullable<CreatePoleRequest['cross_section_shape']>, string> = {
  round: 'Tròn',
  square: 'Vuông',
  polygon: 'Đa giác',
  other: 'Khác',
}

export const POLE_SHAPE_MEASUREMENT_LABEL: Partial<
  Record<NonNullable<CreatePoleRequest['cross_section_shape']>, string>
> = {
  round: 'đường kính ngoài',
  square: 'cạnh',
  polygon: 'khoảng cách 2 mặt đối diện',
}

export const POLE_SHAPE_MEASUREMENT_HINT: Record<PolePhysicalDraft['cross_section_shape'], string> = {
  '': 'Đo tại chân thân trụ, không tính đế móng.',
  round: 'Đo đường kính ngoài tại chân thân trụ.',
  square: 'Đo cạnh tại chân thân trụ.',
  polygon: 'Đo khoảng cách hai mặt đối diện tại chân thân trụ.',
  other: 'Đo tại chân thân trụ, không tính đế móng.',
}

const VALID_MATERIALS = new Set<string>(POLE_MATERIAL_OPTIONS.map((o) => o.value))
const VALID_SHAPES = new Set<string>(POLE_SHAPE_OPTIONS.map((o) => o.value))

/** Dữ liệu trụ từ BE → giá trị form (boolean + chuỗi; rỗng = chưa rõ). */
export function toPolePhysicalDraft(source?: PoleListItem | null): PolePhysicalDraft {
  return {
    is_owned: Boolean(source?.is_owned),
    material:
      source?.material && VALID_MATERIALS.has(source.material)
        ? (source.material as NonNullable<CreatePoleRequest['material']>)
        : '',
    material_other:
      source?.material === 'other' && source?.material_other ? source.material_other : '',
    height_m: source?.height_m != null ? String(source.height_m) : '',
    cross_section_size_mm:
      source?.cross_section_size_mm != null ? String(source.cross_section_size_mm) : '',
    cross_section_shape:
      source?.cross_section_shape && VALID_SHAPES.has(source.cross_section_shape)
        ? (source.cross_section_shape as NonNullable<CreatePoleRequest['cross_section_shape']>)
        : '',
    cross_section_shape_other:
      source?.cross_section_shape === 'other' && source?.cross_section_shape_other
        ? source.cross_section_shape_other
        : '',
  }
}

/** Cập nhật trường trên draft và tự xóa mô tả "Khác" khi đổi sang lựa chọn chuẩn / rỗng. */
export function updatePolePhysicalDraft<K extends keyof PolePhysicalDraft>(
  prev: PolePhysicalDraft,
  field: K,
  value: PolePhysicalDraft[K]
): PolePhysicalDraft {
  const next: PolePhysicalDraft = { ...prev, [field]: value }
  if (field === 'material' && value !== 'other') {
    next.material_other = ''
  }
  if (field === 'cross_section_shape' && value !== 'other') {
    next.cross_section_shape_other = ''
  }
  return next
}

/** True khi chọn tiết diện "Khác" và có nhập kích thước ngang → bắt buộc nhập tên hình dạng & cách đo ngay trong cross_section_shape_other. */
export function requiresOtherShapeDescription(draft: PolePhysicalDraft): boolean {
  return draft.cross_section_shape === 'other' && draft.cross_section_size_mm.trim() !== ''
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
 * - height_m, cross_section_size_mm: trống → null; có giá trị phải là số hữu hạn > 0.
 * - Khi cross_section_shape === 'other' và cross_section_size_mm != null, bắt buộc nhập tên hình dạng & cách đo trong cross_section_shape_other.
 */
export function parsePolePhysical(draft: PolePhysicalDraft):
  | {
      values: Required<
        Pick<
          CreatePoleRequest,
          | 'is_owned'
          | 'material'
          | 'material_other'
          | 'height_m'
          | 'cross_section_size_mm'
          | 'cross_section_shape'
          | 'cross_section_shape_other'
        >
      >
      error: null
    }
  | { values: null; error: string } {
  const material = draft.material
    ? VALID_MATERIALS.has(draft.material)
      ? draft.material
      : null
    : null
  if (draft.material && !material) {
    return { values: null, error: 'Chất liệu trụ không hợp lệ.' }
  }

  const rawMaterialOther = material === 'other' ? draft.material_other.trim() : ''
  if (rawMaterialOther.length > POLE_OTHER_MAX_LENGTH) {
    return {
      values: null,
      error: `Tên chất liệu khác tối đa ${POLE_OTHER_MAX_LENGTH} ký tự.`,
    }
  }

  const shape = draft.cross_section_shape
    ? VALID_SHAPES.has(draft.cross_section_shape)
      ? draft.cross_section_shape
      : null
    : null
  if (draft.cross_section_shape && !shape) {
    return { values: null, error: 'Hình dạng tiết diện trụ không hợp lệ.' }
  }

  const rawShapeOther = shape === 'other' ? draft.cross_section_shape_other.trim() : ''
  if (rawShapeOther.length > POLE_OTHER_MAX_LENGTH) {
    return {
      values: null,
      error: `Tên hình dạng tiết diện khác tối đa ${POLE_OTHER_MAX_LENGTH} ký tự.`,
    }
  }

  const height = parsePositiveNumber(draft.height_m, 'Chiều cao trụ phải là số lớn hơn 0.')
  if (height.error) return { values: null, error: height.error }

  const size = parsePositiveNumber(
    draft.cross_section_size_mm,
    'Kích thước ngang trụ phải là số lớn hơn 0.'
  )
  if (size.error) return { values: null, error: size.error }

  if (shape === 'other' && size.value !== null && !rawShapeOther) {
    return {
      values: null,
      error: 'Tiết diện Khác có kích thước ngang cần nhập tên hình dạng & cách đo.',
    }
  }

  return {
    values: {
      is_owned: Boolean(draft.is_owned),
      material,
      material_other: rawMaterialOther || null,
      height_m: height.value,
      cross_section_size_mm: size.value,
      cross_section_shape: shape,
      cross_section_shape_other: rawShapeOther || null,
    },
    error: null,
  }
}

export function formatPoleOwnership(isOwned?: PoleListItem['is_owned'] | null): string {
  if (isOwned === true) return 'Tự sở hữu'
  if (isOwned === false) return 'Cột đi thuê'
  return '-'
}

export function formatPoleMaterial(
  value?: PoleListItem['material'],
  other?: PoleListItem['material_other']
): string {
  if (!value) return '-'
  if (value === 'other') return other?.trim() || POLE_MATERIAL_LABEL.other
  return POLE_MATERIAL_LABEL[value as NonNullable<CreatePoleRequest['material']>] ?? value
}

export function formatPoleShape(
  value?: PoleListItem['cross_section_shape'],
  other?: PoleListItem['cross_section_shape_other']
): string {
  if (!value) return '-'
  if (value === 'other') return other?.trim() || POLE_SHAPE_LABEL.other
  return POLE_SHAPE_LABEL[value as NonNullable<CreatePoleRequest['cross_section_shape']>] ?? value
}

export function getPoleShapeMeasurementLabel(shape?: PoleListItem['cross_section_shape']): string | null {
  if (!shape) return null
  return (
    POLE_SHAPE_MEASUREMENT_LABEL[shape as NonNullable<CreatePoleRequest['cross_section_shape']>] ??
    null
  )
}

export function formatPoleHeight(heightM?: PoleListItem['height_m']): string {
  return heightM != null ? `${heightM} m` : '-'
}

export function formatPoleCrossSection(
  shape?: PoleListItem['cross_section_shape'],
  sizeMm?: PoleListItem['cross_section_size_mm'],
  shapeOther?: PoleListItem['cross_section_shape_other']
): string {
  const shapeText = shape ? formatPoleShape(shape, shapeOther) : ''
  const sizeText = sizeMm != null ? `${sizeMm} mm` : ''
  if (shapeText && sizeText) return `${shapeText} · ${sizeText}`
  return shapeText || sizeText || '-'
}

/** Tóm tắt ngắn 1 dòng cho header thu gọn ở form thêm nhiều cột. */
export function summarizePolePhysical(draft: PolePhysicalDraft): string {
  const parts: string[] = [formatPoleOwnership(draft.is_owned)]
  if (draft.material) parts.push(formatPoleMaterial(draft.material, draft.material_other))
  if (draft.height_m.trim()) parts.push(`${draft.height_m.trim()} m`)
  const section = formatPoleCrossSection(
    draft.cross_section_shape || null,
    draft.cross_section_size_mm.trim()
      ? Number(draft.cross_section_size_mm.trim().replace(',', '.')) || null
      : null,
    draft.cross_section_shape_other
  )
  if (section !== '-') parts.push(section)
  return parts.join(' · ')
}
