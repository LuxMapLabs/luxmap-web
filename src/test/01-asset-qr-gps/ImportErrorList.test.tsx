import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ImportErrorList } from '../../pages/assets/components/import/ImportErrorList'

describe('ImportErrorList', () => {
  it('hiện địa chỉ ô, giá trị đang ghi và ô trống; dòng tiêu đề không có giá trị', () => {
    render(
      <ImportErrorList
        issues={[
          { sheet: 'Cột điện', row: 2, field: 'height_m', cell: 'M2', value: '8,5 m', message: 'A' },
          { sheet: 'Cột điện', row: 3, field: 'note', cell: 'G3', value: null, message: 'B' },
          { sheet: 'Bóng đèn', row: 1, field: 'lamp_count', cell: 'F1', value: null, message: 'C' },
        ]}
      />
    )
    expect(screen.getByText('Ô M2')).toBeTruthy()
    expect(screen.getByText('8,5 m')).toBeTruthy()
    expect(screen.getAllByText('Ô đang trống.')).toHaveLength(1)
    expect(screen.getByText('Tệp có 3 chỗ cần sửa. Sửa trong Excel rồi chọn lại.')).toBeTruthy()
  })
})
