import type { UpdateFixtureRequest } from '../../types/assets/fixtures'

type LabelFields = Pick<UpdateFixtureRequest, 'manufacturer' | 'lamp_model' | 'lamp_code'>

/**
 * Sửa bộ đèn: chỉ gửi hãng / model / mã đèn đã đổi. Trường không gửi thì backend giữ nguyên, nên nơi mở form
 * không có sẵn các trường này (popup bản đồ GIS đọc API bản đồ, không có ba trường) không vô tình xóa chúng.
 */
export function changedLabelFields(current: LabelFields, next: LabelFields): LabelFields {
  const changed: LabelFields = {}
  for (const key of ['manufacturer', 'lamp_model', 'lamp_code'] as const) {
    if ((current[key] || null) !== (next[key] || null)) changed[key] = next[key]
  }
  return changed
}

/** Mã bộ đèn hiển thị cho người dùng là `lamp_code`; `fixture_id` chỉ là khóa nội bộ cho logic. */
export const lampCodeLabel = (lampCode?: string | null): string => lampCode?.trim() || 'Chưa cấp mã'
