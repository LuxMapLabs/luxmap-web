import type { ImportPreviewData } from '../feature/assetImport/importSlice'
import { assetHeaderKey } from '../utils/assets/workbookStyler'
import { describe, expect, it } from 'vitest'
import {
  FIELD_LABELS,
  buildPolePoints,
  choicesOf,
  formatFieldValue,
  linkWarnings,
  skippedKeys,
} from '../pages/assets/components/import/importModel'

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
    expect(assetHeaderKey('Cột điện', 'Thuộc đơn vị quản lý')).toBe('is_owned')
    expect(assetHeaderKey('Cột điện', 'Chất liệu trụ')).toBe('material')
    expect(assetHeaderKey('Cột điện', 'Chiều cao trụ (m)')).toBe('height_m')
    expect(assetHeaderKey('Cột điện', 'Kích thước ngang trụ (mm)')).toBe('cross_section_size_mm')
    expect(assetHeaderKey('Cột điện', 'Hình dạng tiết diện trụ')).toBe('cross_section_shape')
    expect(assetHeaderKey('Cột điện', 'Cột lạ')).toBe('Cột lạ')
  })
})

describe('FIELD_LABELS và formatFieldValue', () => {
  it('có đủ nhãn tiếng Việt cho 5 trường thông số trụ mới', () => {
    expect(FIELD_LABELS.is_owned).toBe('Thuộc đơn vị quản lý')
    expect(FIELD_LABELS.material).toBe('Chất liệu trụ')
    expect(FIELD_LABELS.height_m).toBe('Chiều cao trụ (m)')
    expect(FIELD_LABELS.cross_section_size_mm).toBe('Kích thước ngang trụ (mm)')
    expect(FIELD_LABELS.cross_section_shape).toBe('Hình dạng tiết diện trụ')
  })

  it('định dạng đúng boolean, enum chất liệu, hình dạng tiết diện, số và giá trị rỗng', () => {
    expect(formatFieldValue('is_owned', 'true')).toBe('Có')
    expect(formatFieldValue('is_owned', 'false')).toBe('Không')
    expect(formatFieldValue('material', 'reinforced_concrete')).toBe('Bê tông cốt thép')
    expect(formatFieldValue('material', 'wood')).toBe('Gỗ')
    expect(formatFieldValue('material', 'steel')).toBe('Thép')
    expect(formatFieldValue('material', 'other')).toBe('Khác')
    expect(formatFieldValue('cross_section_shape', 'round')).toBe('Tròn')
    expect(formatFieldValue('cross_section_shape', 'square')).toBe('Vuông')
    expect(formatFieldValue('cross_section_shape', 'polygon')).toBe('Đa giác')
    expect(formatFieldValue('cross_section_shape', 'other')).toBe('Khác')
    expect(formatFieldValue('cabinet_source', 'verified')).toBe('Đã xác minh')
    expect(formatFieldValue('feeder_source', 'inferred')).toBe('Suy ra, chưa xác minh')
    expect(formatFieldValue('road_class', 'inter_village')).toBe('Đường liên thôn')
    expect(formatFieldValue('initial_status', 'out')).toBe('Đèn tắt')
    expect(formatFieldValue('power_source', 'grid')).toBe('Điện lưới')
    expect(formatFieldValue('height_m', '8.5')).toBe('8.5')
    expect(formatFieldValue('material', null)).toBe('-')
    expect(formatFieldValue('material', '')).toBe('-')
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

describe('chọn từng dòng', () => {
  const item = (asset_type: string, asset_code: string, status = 'NEW') => ({
    asset_type,
    asset_code,
    status,
    conflict_id: asset_code,
  })
  const data = {
    preview: {
      items: [
        item('cabinet', 'TU-2'),
        item('feeder', 'MACH-2'),
        item('pole', 'COT-2'),
        item('pole', 'COT-CU', 'RELATION_CHANGED'),
        { ...item('fixture', 'DEN-2'), conflict_id: null },
      ],
      conflicts: [],
    },
    existingCabinets: [],
    existingFeeders: [],
    file: {
      feederCabinet: { 'MACH-2': 'TU-2' },
      poleFeeder: { 'COT-2': 'MACH-2', 'COT-CU': 'MACH-2' },
      poleSegment: {},
      lampPole: { 'DEN-2': 'COT-2' },
    },
  } as unknown as ImportPreviewData

  it('bỏ tủ thì mạch và cột vẫn được thêm, mạch chưa thuộc tủ', () => {
    const decisions = { 'TU-2': 'SKIP_BRANCH' }
    expect([...skippedKeys(data, decisions)]).toEqual(['cabinet:TU-2'])
    expect(linkWarnings(data, decisions).map((w) => w.text)).toContain(
      'Mạch MACH-2 chưa thuộc tủ nào.'
    )
  })

  it('bỏ mạch thì cột đang có giữ mạch hiện tại', () => {
    const decisions = { 'MACH-2': 'SKIP_BRANCH', 'COT-CU': 'USE_IMPORTED' }
    expect(linkWarnings(data, decisions).map((w) => w.text)).toContain(
      'Cột COT-CU giữ mạch hiện tại vì mạch MACH-2 không được thêm.'
    )
  })

  it('chỉ bỏ cột mới thì đèn trên cột đó bị bỏ theo', () => {
    expect([...skippedKeys(data, { 'COT-2': 'SKIP_BRANCH' })]).toEqual([
      'pole:COT-2',
      'fixture:DEN-2',
    ])
  })
})

describe('buildPolePoints', () => {
  it('marks only the poles that have a row in the file', () => {
    const data = {
      preview: {
        items: [{ asset_type: 'pole', asset_code: 'P-1', status: 'UNCHANGED' }],
        conflicts: [],
      },
      existingPoles: [{ external_ref: 'P-1' }, { external_ref: 'P-2' }],
      file: { poles: {}, lampPole: {} },
    } as unknown as Parameters<typeof buildPolePoints>[0]

    expect(buildPolePoints(data, {}).map((p) => [p.code, p.inFile ?? false])).toEqual([
      ['P-1', true],
      ['P-2', false],
    ])
  })
})
