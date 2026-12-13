import { describe, it, expect } from 'vitest'
import { poleStatusConfidenceText, poleStatusSourceLabel } from '../../utils/gis-map/poleStatusSource'

describe('poleStatusSourceLabel (PSS-1)', () => {
  it('có nhãn riêng cho nghiệm thu sửa chữa', () => {
    expect(poleStatusSourceLabel('repair')).toBe('Nghiệm thu sửa chữa')
    expect(poleStatusSourceLabel('cv')).toBe('AI/CV')
    expect(poleStatusSourceLabel('iot')).toBe('Cảm biến IoT')
    expect(poleStatusSourceLabel('field_report')).toBe('Báo cáo hiện trường')
  })

  it('nguồn null hiện "—", không mặc định là CV', () => {
    expect(poleStatusSourceLabel(null)).toBe('—')
    expect(poleStatusSourceLabel(undefined)).toBe('—')
  })
})

describe('poleStatusConfidenceText', () => {
  it('không tự điền độ tin cậy khi backend trả null', () => {
    expect(poleStatusConfidenceText(null)).toBeNull()
    expect(poleStatusConfidenceText(0.876)).toBe('88%')
  })
})
