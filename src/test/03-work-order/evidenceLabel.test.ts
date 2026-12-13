import { describe, it, expect } from 'vitest'
import { evidenceCaption, evidenceKindShortLabel } from '../../utils/work-schedule/evidenceLabel'

const poleCode = (id: string) => `cot-${id}`
const cabinetCode = (id?: string | null) => (id === 'CAB-001' ? 'TU-A' : '')

describe('evidenceKindShortLabel', () => {
  it('tem nhãn không bị ghi là "Hiện trường"', () => {
    expect(evidenceKindShortLabel('before')).toBe('Trước sửa')
    expect(evidenceKindShortLabel('after')).toBe('Sau sửa')
    expect(evidenceKindShortLabel('fixture_label')).toBe('Tem nhãn')
    expect(evidenceKindShortLabel('observation')).toBe('Hiện trường')
  })
})

describe('evidenceCaption', () => {
  it('ảnh gắn cột ghi tên cột trước loại ảnh', () => {
    expect(evidenceCaption({ kind: 'after', pole_id: 'lan222' }, poleCode, cabinetCode)).toBe('cot-lan222 · Sau sửa')
  })

  it('ảnh bảo dưỡng ghi mã tủ điện hoặc IoT node', () => {
    expect(evidenceCaption({ kind: 'observation', asset_kind: 'cabinet', asset_id: 'CAB-001' }, poleCode, cabinetCode)).toBe(
      'TU-A · Hiện trường'
    )
    expect(evidenceCaption({ kind: 'observation', asset_kind: 'iot_node', asset_id: 'NODE-001' }, poleCode, cabinetCode)).toBe(
      'NODE-001 · Hiện trường'
    )
  })

  it('ảnh không gắn đối tượng chỉ ghi loại ảnh', () => {
    expect(evidenceCaption({ kind: 'before' }, poleCode, cabinetCode)).toBe('Trước sửa')
  })
})
