import { describe, it, expect } from 'vitest'
import type { WorkOrderFixtureChangeItem } from '../../types/workorders/orders'
import {
  addMonthsDateOnly,
  fixtureActionLabel,
  fixtureDeclarationStage,
  fixtureVerifyIssue,
  formatDateOnly,
  summarizeOldFixture,
  formatFixtureWarranty,
  summarizeFixtureChanges,
  summarizeNewFixture,
} from '../../utils/work-schedule/fixtureChanges'

const item = (poleId: string, action: WorkOrderFixtureChangeItem['action'], extra: Partial<WorkOrderFixtureChangeItem> = {}) =>
  ({ pole_id: poleId, action, ...extra }) as WorkOrderFixtureChangeItem

describe('fixtureChanges', () => {
  it('đặt nhãn cho 4 cách xử lý', () => {
    expect(fixtureActionLabel('repaired_in_place')).toBe('Sửa tại chỗ')
    expect(fixtureActionLabel('replaced')).toBe('Thay bộ đèn')
    expect(fixtureActionLabel('installed_new')).toBe('Lắp mới')
    expect(fixtureActionLabel('not_fixed')).toBe('Chưa sửa được')
    expect(fixtureActionLabel(undefined)).toBe('Chưa rõ')
  })

  it('đọc ngày của backend không lệch múi giờ', () => {
    expect(formatDateOnly('2026-12-10')).toBe('10/12/2026')
    expect(formatDateOnly(null)).toBe('—')
  })

  it('cộng tháng giống DateOnly.AddMonths (kẹp ngày cuối tháng)', () => {
    expect(addMonthsDateOnly('2026-12-10', 24)).toBe('2028-12-10')
    expect(addMonthsDateOnly('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonthsDateOnly('2027-11-30', 3)).toBe('2028-02-29')
  })

  it('phân biệt bảo hành chưa rõ, không bảo hành và có thời hạn', () => {
    expect(formatFixtureWarranty({ warranty_months: null, replaced_on: '2026-12-10' })).toBe('Chưa rõ')
    expect(formatFixtureWarranty({ warranty_months: 0, replaced_on: '2026-12-10' })).toBe('Không bảo hành')
    expect(formatFixtureWarranty({ warranty_months: 24, replaced_on: '2026-12-10' })).toBe('24 tháng, đến 10/12/2028')
  })

  it('tóm tắt bộ mới, bỏ qua trường trống', () => {
    expect(
      summarizeNewFixture({ manufacturer: 'Rạng Đông', lamp_model: 'LED-100', lamp_code: 'RD-001', lamp_watt: 100, lamp_count: 2 })
    ).toBe('Rạng Đông · LED-100 · Mã RD-001 · 2 × 100W')
    expect(summarizeNewFixture({ manufacturer: null, lamp_watt: 60, lamp_count: 1 })).toBe('60W')
    expect(summarizeNewFixture({})).toBe('—')
  })

  it('đếm số cột theo cách xử lý', () => {
    const s = summarizeFixtureChanges([
      item('POLE-1', 'replaced'),
      item('POLE-2', 'installed_new'),
      item('POLE-3', 'repaired_in_place'),
      item('POLE-4', 'not_fixed', { note: 'thiếu xe nâng' }),
    ])
    expect([s.replaced, s.installedNew, s.repairedInPlace]).toEqual([1, 1, 1])
    expect(s.notFixed.map((i) => i.pole_id)).toEqual(['POLE-4'])
  })

  it('biết khai báo đang chờ duyệt, bị trả lại, đã áp dụng hay bị hủy', () => {
    expect(fixtureDeclarationStage('done')).toBe('pending')
    expect(fixtureDeclarationStage('in_progress')).toBe('returned')
    expect(fixtureDeclarationStage('verified')).toBe('applied')
    expect(fixtureDeclarationStage('cancelled')).toBe('discarded')
  })

  describe('fixtureVerifyIssue', () => {
    const code = (id: string) => ({ 'POLE-12': 'CT-012', 'POLE-15': 'CT-015' })[id] ?? id

    it('báo đúng cột khi bộ đèn đã đổi trong lúc chờ duyệt', () => {
      const issue = fixtureVerifyIssue({ code: 'FIXTURE_STATE_CHANGED', details: { pole_ids: ['POLE-12'] } }, code)
      expect(issue?.message).toBe(
        'Cột CT-012: bộ đèn trên cột đã thay đổi kể từ lúc kỹ sư khai báo. Hãy trả lại phiếu để kỹ sư khai lại.'
      )
      expect(issue?.returnNote).toContain('Cột CT-012:')
    })

    it('gộp nhiều cột trùng mã đèn', () => {
      const issue = fixtureVerifyIssue({ code: 'LAMP_CODE_TAKEN', details: { pole_ids: ['POLE-12', 'POLE-15'] } }, code)
      expect(issue?.returnNote).toBe('Cột CT-012, CT-015: mã đèn đã được dùng ở cột khác, kiểm tra lại mã trên tem.')
    })

    it('đọc lỗi dữ liệu theo trường kèm cột', () => {
      const issue = fixtureVerifyIssue(
        { code: 'VALIDATION_FAILED', details: { field: 'replaced_on', pole_ids: ['POLE-15'] } },
        code
      )
      expect(issue?.message).toContain('Cột CT-015: ngày thay không hợp lệ')
    })

    it('bỏ qua lỗi không gắn với cột', () => {
      expect(fixtureVerifyIssue({ code: 'VALIDATION_FAILED', details: { field: 'note' } })).toBeNull()
      expect(fixtureVerifyIssue({ code: 'INVALID_STATE_TRANSITION', details: { pole_ids: ['POLE-1'] } })).toBeNull()
      expect(fixtureVerifyIssue(undefined)).toBeNull()
    })
  })
})

describe('summarizeOldFixture (RFW-2)', () => {
  it('cột chưa từng có bộ đèn: null', () => {
    expect(summarizeOldFixture({ pole_id: 'P1', action: 'replaced', old_fixture_id: null })).toBeNull()
  })

  it('ghép mã bộ, nhãn, công suất, ngày lắp và bảo hành', () => {
    const item: WorkOrderFixtureChangeItem = {
      pole_id: 'P1',
      action: 'replaced',
      old_fixture_id: 'FIX-001',
      old_manufacturer: 'Rạng Đông',
      old_lamp_model: 'LED-100',
      old_lamp_code: 'RD-1',
      old_lamp_watt: 100,
      old_lamp_count: 1,
      old_install_date: '2024-01-05',
      old_warranty_expiry: '2024-01-05',
    }
    expect(summarizeOldFixture(item)).toBe('FIX-001 · Rạng Đông · LED-100 · Mã RD-1 · 100W · lắp 05/01/2024 · không bảo hành')
  })
})
