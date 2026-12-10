import { describe, it, expect } from 'vitest'
import {
  MAINTENANCE_STATUS_META,
  formatYmdVn,
  parseAssetRegister,
  toAssetRegisterDraft,
} from '../../utils/assets/assetRegister'
import { poleUpdateRequest } from '../../utils/assets/poleUpdateRequest'
import type { PoleListItem } from '../../types/assets/poles'

const draft = (extra: Partial<ReturnType<typeof toAssetRegisterDraft>> = {}) => ({
  ...toAssetRegisterDraft(),
  ...extra,
})

describe('sổ tài sản: chuyển dữ liệu BE ↔ form', () => {
  it('bản ghi rỗng thành ô trống', () => {
    expect(toAssetRegisterDraft(null)).toEqual({
      install_date: '',
      managing_unit: '',
      rated_capacity_kva: '',
      maintenance_interval_months: '',
    })
  })

  it('giữ số 0 chữ số thập phân và cắt ngày về YYYY-MM-DD', () => {
    expect(
      toAssetRegisterDraft({
        install_date: '2024-03-05',
        managing_unit: 'Điện lực xã',
        rated_capacity_kva: 15.5,
        maintenance_interval_months: 6,
      })
    ).toEqual({
      install_date: '2024-03-05',
      managing_unit: 'Điện lực xã',
      rated_capacity_kva: '15.5',
      maintenance_interval_months: '6',
    })
  })
})

describe('sổ tài sản: kiểm tra theo luật BE', () => {
  it('ô trống thành null để PUT xoá giá trị', () => {
    expect(parseAssetRegister(draft())).toEqual({
      values: { install_date: null, managing_unit: null, rated_capacity_kva: null, maintenance_interval_months: null },
      error: null,
    })
  })

  it('cắt khoảng trắng đơn vị, nhận dấu phẩy thập phân ở công suất', () => {
    const result = parseAssetRegister(
      draft({ managing_unit: '  Đội 1  ', rated_capacity_kva: '7,5', maintenance_interval_months: '12', install_date: '2023-01-04' })
    )
    expect(result.values).toEqual({
      install_date: '2023-01-04',
      managing_unit: 'Đội 1',
      rated_capacity_kva: 7.5,
      maintenance_interval_months: 12,
    })
  })

  it.each(['0', '-3', 'abc'])('báo lỗi công suất "%s"', (value) => {
    expect(parseAssetRegister(draft({ rated_capacity_kva: value })).error).toMatch(/Công suất/)
  })

  it.each(['0', '121', '2.5'])('báo lỗi chu kỳ "%s"', (value) => {
    expect(parseAssetRegister(draft({ maintenance_interval_months: value })).error).toMatch(/Chu kỳ/)
  })

  it('nhận chu kỳ ở hai biên 1 và 120', () => {
    expect(parseAssetRegister(draft({ maintenance_interval_months: '1' })).error).toBeNull()
    expect(parseAssetRegister(draft({ maintenance_interval_months: '120' })).error).toBeNull()
  })

  it('báo lỗi ngày không có thật', () => {
    expect(parseAssetRegister(draft({ install_date: '2024-02-30' })).error).toMatch(/Ngày lắp đặt/)
  })

  it('báo lỗi đơn vị quá 256 ký tự', () => {
    expect(parseAssetRegister(draft({ managing_unit: 'x'.repeat(257) })).error).toMatch(/256/)
  })
})

describe('sổ tài sản: hiển thị', () => {
  it('đổi ngày YYYY-MM-DD sang dd/mm/yyyy, thiếu thì "-"', () => {
    expect(formatYmdVn('2026-12-01')).toBe('01/12/2026')
    expect(formatYmdVn(null)).toBe('-')
  })

  it('đủ nhãn cho bốn trạng thái bảo dưỡng', () => {
    expect(MAINTENANCE_STATUS_META.unknown.label).toBe('Chưa rõ')
    expect(MAINTENANCE_STATUS_META.upcoming.label).toBe('Sắp tới')
    expect(MAINTENANCE_STATUS_META.due.label).toBe('Đến hạn')
    expect(MAINTENANCE_STATUS_META.overdue.label).toBe('Quá hạn')
  })
})

describe('poleUpdateRequest: trường sổ tài sản của cột', () => {
  const pole = (extra: Partial<PoleListItem>) =>
    ({ pole_id: 'P-1', external_ref: 'C-01', data_source: 'field', ...extra }) as PoleListItem

  it('gửi null khi form xoá giá trị', () => {
    const body = poleUpdateRequest(pole({ install_date: null, managing_unit: null }))
    expect(body.install_date).toBeNull()
    expect(body.managing_unit).toBeNull()
  })

  it('không có khoá thì JSON bỏ trường để BE giữ nguyên', () => {
    const json = JSON.parse(JSON.stringify(poleUpdateRequest(pole({}))))
    expect('install_date' in json).toBe(false)
    expect('managing_unit' in json).toBe(false)
  })

  it('gửi đúng giá trị đã nhập', () => {
    const body = poleUpdateRequest(pole({ install_date: '2020-06-01', managing_unit: 'Đội 2' }))
    expect(body).toMatchObject({ install_date: '2020-06-01', managing_unit: 'Đội 2' })
  })
})
