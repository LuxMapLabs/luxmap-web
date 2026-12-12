import type { CabinetListItem } from '../../types/assets/cabinets'
import type { FeederListItem } from '../../types/assets/feeders'

/** Bảng tra mã hiển thị: mã nội bộ → external_ref (thiếu thì tên, cuối cùng mới là mã nội bộ) */
export type AssetCodeMap = Record<string, string>

export function buildCabinetCodes(cabinets: CabinetListItem[] | undefined): AssetCodeMap {
  const map: AssetCodeMap = {}
  cabinets?.forEach((c) => {
    if (c.cabinet_id) map[c.cabinet_id] = c.external_ref || c.cabinet_name || c.cabinet_id
  })
  return map
}

export function buildFeederCodes(feeders: FeederListItem[] | undefined): AssetCodeMap {
  const map: AssetCodeMap = {}
  feeders?.forEach((f) => {
    if (f.feeder_id) map[f.feeder_id] = f.external_ref || f.feeder_name || f.feeder_id
  })
  return map
}

/** Mã hiển thị của một tài sản; chưa có trong bảng tra thì giữ mã nội bộ, rỗng thì trả '' */
export const assetCodeOf = (codes: AssetCodeMap, id?: string | null): string => (id ? codes[id] || id : '')
