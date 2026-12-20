import { describe, expect, it } from 'vitest'
import { groupImportIssues } from '../../utils/assets/groupImportIssues'

describe('groupImportIssues', () => {
  it('gộp các lỗi cùng một ô và bỏ dòng "lớn hơn 0" thừa của ô chữ', () => {
    const cell = { sheet: 'Cột điện', row: 2, field: 'height_m', cell: 'M2', value: '8,5' }
    const [sheet] = groupImportIssues([
      { ...cell, message: 'Nhập số bằng ô Excel kiểu Number, không nhập dưới dạng văn bản.' },
      { ...cell, message: 'Nhập số dương không vượt quá 1.7976931348623157E+308.' },
    ])
    expect(sheet.cells).toHaveLength(1)
    expect(sheet.cells[0]).toMatchObject({ cell: 'M2', value: '8,5' })
    expect(sheet.cells[0].messages).toHaveLength(1)
  })

  it('không gộp lỗi toàn tệp và tách theo sheet', () => {
    const sheets = groupImportIssues([
      { row: 0, message: 'A' },
      { row: 0, message: 'B' },
      { sheet: 'Bóng đèn', row: 3, field: 'lamp_watt', message: 'C' },
    ])
    expect(sheets.map((s) => [s.sheet, s.cells.length])).toEqual([
      ['Toàn tệp', 2],
      ['Bóng đèn', 1],
    ])
  })
})
