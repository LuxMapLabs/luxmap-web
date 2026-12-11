import type { ImportPreviewData } from '../feature/assetImport/importSlice'
import { assetHeaderKey } from '../utils/assets/workbookStyler'
import { describe, expect, it } from 'vitest'
import { choicesOf, linkWarnings, skipCause } from '../pages/assets/components/import/importModel'

const lamp = (incoming: Record<string, string>) => ({
  available_actions: ['KEEP_EXISTING', 'ASSIGN_CODE_TO_EXISTING', 'REPLACE_LAMP'],
  existing_data: { lamp_code: '', lamp_watt: '100' },
  incoming_data: incoming,
})

describe('choicesOf', () => {
  it('chỉ thêm mã thì gán mã cho đèn đang lắp', () => {
    const actions = choicesOf(lamp({ lamp_code: 'D1', lamp_watt: '100' })).map((c) => c.action)
    expect(actions).toEqual(['KEEP_EXISTING', 'ASSIGN_CODE_TO_EXISTING'])
  })

  it('thông số khác thì thay đèn', () => {
    const actions = choicesOf(lamp({ lamp_code: 'D1', lamp_watt: '120' })).map((c) => c.action)
    expect(actions).toEqual(['KEEP_EXISTING', 'REPLACE_LAMP'])
  })

  it('tài sản mới thì chọn thêm hoặc không thêm', () => {
    const choices = choicesOf({
      asset_type: 'cabinet',
      available_actions: ['SKIP_BRANCH', 'MERGE_BRANCH'],
    })
    expect(choices.map((c) => c.label)).toEqual(['Không thêm', 'Thêm tủ'])
  })
})

describe('choicesOf tuyến mới', () => {
  it('Không thêm / Thêm tuyến', () => {
    const labels = choicesOf({
      asset_type: 'segment',
      available_actions: ['SKIP_BRANCH', 'MERGE_BRANCH'],
    } as never).map((c) => c.label)
    expect(labels).toEqual(['Không thêm', 'Thêm tuyến'])
  })
})

describe('assetHeaderKey', () => {
  it('nhận cả tên kỹ thuật lẫn nhãn tiếng Việt, theo từng sheet', () => {
    expect(assetHeaderKey('Tuyến đường', 'Mã tuyến')).toBe('external_ref')
    expect(assetHeaderKey('Tuyến đường', 'external_ref')).toBe('external_ref')
    expect(assetHeaderKey('Tủ điện', 'Ngày lắp đặt')).toBe('install_date')
    expect(assetHeaderKey('Bóng đèn', 'Mã đèn')).toBe('lamp_code')
    expect(assetHeaderKey('Bóng đèn', '  Hết   bảo hành ')).toBe('warranty_expiry')
    expect(assetHeaderKey('Cột điện', 'Cột lạ')).toBe('Cột lạ')
  })
})

describe('skipCause', () => {
  const data = {
    preview: {
      items: [{ asset_type: 'cabinet', asset_code: 'TU-2', conflict_id: 'c1' }],
      conflicts: [],
    },
    file: {
      feederCabinet: { 'MACH-2': 'TU-2' },
      poleFeeder: { 'COT-9': 'MACH-2' },
      poleSegment: {},
      lampPole: { 'DEN-9': 'COT-9' },
    },
  } as unknown as ImportPreviewData

  it('nêu tài sản gốc đã chọn Không thêm, kể cả khi cách vài cấp', () => {
    expect(skipCause(data, { c1: 'SKIP_BRANCH' }, 'fixture', 'DEN-9')).toBe('tủ TU-2')
    expect(skipCause(data, { c1: 'SKIP_BRANCH' }, 'feeder', 'MACH-2')).toBe('tủ TU-2')
    expect(skipCause(data, { c1: 'MERGE_BRANCH' }, 'fixture', 'DEN-9')).toBeNull()
  })
})

describe('linkWarnings', () => {
  const item = (asset_type: string, asset_code: string) => ({
    asset_type,
    asset_code,
    status: 'NEW',
  })
  const data = {
    preview: {
      items: [
        item('cabinet', 'TU-1'),
        item('cabinet', 'TU-2'),
        item('feeder', 'MACH-1'),
        item('feeder', 'MACH-2'),
        item('pole', 'COT-1'),
        item('pole', 'COT-2'),
      ],
      conflicts: [],
    },
    existingCabinets: [],
    existingFeeders: [],
    file: {
      feederCabinet: { 'MACH-1': 'TU-1' },
      poleFeeder: { 'COT-1': 'MACH-1' },
      poleSegment: { 'COT-1': 'TUYEN-1' },
      lampPole: {},
    },
  } as unknown as ImportPreviewData

  it('cảnh báo tủ chưa có mạch, mạch chưa thuộc tủ, cột chưa thuộc mạch hoặc tuyến', () => {
    expect(linkWarnings(data, {}).map((w) => w.text)).toEqual([
      'Tủ TU-2 chưa có mạch nào.',
      'Mạch MACH-2 chưa thuộc tủ nào.',
      'Cột COT-2 chưa thuộc mạch nào.',
      'Cột COT-2 chưa thuộc tuyến nào.',
    ])
  })
})
