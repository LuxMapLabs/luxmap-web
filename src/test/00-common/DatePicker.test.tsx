import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { DatePicker } from '../../components/DatePicker'
import { computePopupPosition } from '../../utils/popupPosition'

const viewport = { width: 1280, height: 720 }
const popup = { width: 290, height: 372 }

describe('computePopupPosition', () => {
  it('đủ chỗ phía dưới: mở dưới ô chọn', () => {
    const pos = computePopupPosition({ top: 100, bottom: 140, left: 200, right: 500 }, popup, viewport)
    expect(pos.placement).toBe('below')
    expect(pos.top).toBe(148)
    expect(pos.left).toBe(200)
  })

  it('phía dưới thiếu chỗ nhưng phía trên đủ: lật lên trên', () => {
    const pos = computePopupPosition({ top: 560, bottom: 600, left: 200, right: 500 }, popup, viewport)
    expect(pos.placement).toBe('above')
    expect(pos.top).toBe(560 - 8 - 372)
  })

  it('cả hai phía đều thiếu: chọn phía rộng hơn và kẹp trong khung nhìn', () => {
    const small = { width: 1280, height: 400 }
    const pos = computePopupPosition({ top: 250, bottom: 290, left: 200, right: 500 }, popup, small)
    expect(pos.placement).toBe('above')
    expect(pos.top).toBeGreaterThanOrEqual(8)
    expect(pos.top + popup.height).toBeLessThanOrEqual(small.height - 8)
  })

  it('kẹp theo chiều ngang, và canh phải khi align = right', () => {
    const nearRight = computePopupPosition({ top: 100, bottom: 140, left: 1200, right: 1270 }, popup, viewport)
    expect(nearRight.left).toBe(viewport.width - popup.width - 8)
    const right = computePopupPosition({ top: 100, bottom: 140, left: 200, right: 700 }, popup, viewport, 'right')
    expect(right.left).toBe(700 - popup.width)
  })
})

describe('DatePicker', () => {
  it('vẽ lịch ngoài khung cha bị cắt (portal trong document.body)', () => {
    render(
      <div data-testid="clipped" style={{ overflow: 'hidden' }}>
        <DatePicker value={new Date(2026, 11, 4)} onChange={vi.fn()} fullWidth />
      </div>
    )
    fireEvent.click(screen.getByText('04/12/2026'))
    const dialog = screen.getByRole('dialog', { name: 'Chọn ngày' })
    expect(screen.getByTestId('clipped').contains(dialog)).toBe(false)
    expect(document.body.contains(dialog)).toBe(true)
  })

  it('mở đúng tháng của ngày đang chọn, kể cả khi ngày đó nằm ở tháng khác', () => {
    render(<DatePicker value={new Date(2027, 0, 5)} onChange={vi.fn()} fullWidth />)
    fireEvent.click(screen.getByText('05/01/2027'))
    const dialog = screen.getByRole('dialog', { name: 'Chọn ngày' })
    expect(within(dialog).getByText('2027')).toBeInTheDocument()
    expect(within(dialog).getByText('Tháng 1')).toBeInTheDocument()
  })

  it('chưa chọn ngày và có ngày nhỏ nhất ở tương lai: mở tháng của ngày nhỏ nhất, không lùi được', () => {
    const min = new Date(2099, 5, 10)
    render(<DatePicker value={null} onChange={vi.fn()} minDate={min} fullWidth />)
    fireEvent.click(screen.getByText('Chọn ngày'))
    const dialog = screen.getByRole('dialog', { name: 'Chọn ngày' })
    expect(within(dialog).getByText('2099')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Tháng trước' })).toBeDisabled()
  })

  it('chọn ngày gọi onChange; Escape và bấm ra ngoài đóng lịch', () => {
    const onChange = vi.fn()
    render(
      <div>
        <DatePicker value={new Date(2026, 11, 4)} onChange={onChange} minDate={new Date(2026, 11, 4)} fullWidth />
        <button>ngoài</button>
      </div>
    )
    fireEvent.click(screen.getByText('04/12/2026'))
    const dialog = screen.getByRole('dialog', { name: 'Chọn ngày' })
    fireEvent.click(within(dialog).getByText('15'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0].getDate()).toBe(15)

    // ngày trước ngày nhỏ nhất bị khóa
    onChange.mockClear()
    fireEvent.click(within(dialog).getAllByText('2')[0]) // 02/12, nằm trước ngày nhỏ nhất
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Chọn ngày' })).toBeNull()

    fireEvent.click(screen.getByText('04/12/2026'))
    expect(screen.getByRole('dialog', { name: 'Chọn ngày' })).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByText('ngoài'))
    expect(screen.queryByRole('dialog', { name: 'Chọn ngày' })).toBeNull()
  })

  it('clearable = false: không có nút xóa và Đặt lại', () => {
    render(<DatePicker value={new Date(2026, 11, 4)} onChange={vi.fn()} clearable={false} fullWidth />)
    expect(screen.queryByTitle('Xóa ngày')).toBeNull()
    fireEvent.click(screen.getByText('04/12/2026'))
    expect(screen.queryByText('Đặt lại')).toBeNull()
  })

  it('compact + id: gắn đúng label htmlFor, nổi trên modal (z-[10000]) và Escape không lan lên modal cha', () => {
    const parentEscape = vi.fn()
    const onParentKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') parentEscape()
    }
    document.addEventListener('keydown', onParentKeyDown)
    try {
      render(
        <div>
          <label htmlFor="dp-id">Ngày dựng cột</label>
          <DatePicker id="dp-id" value={new Date(2026, 11, 4)} onChange={vi.fn()} compact fullWidth />
        </div>
      )

      const trigger = screen.getByLabelText('Ngày dựng cột')
      expect(trigger.tagName).toBe('BUTTON')
      fireEvent.click(trigger)

      const dialog = screen.getByRole('dialog', { name: 'Chọn ngày' })
      expect(dialog.className).toContain('z-[10000]')

      fireEvent.keyDown(document, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: 'Chọn ngày' })).toBeNull()
      expect(parentEscape).not.toHaveBeenCalled()
    } finally {
      document.removeEventListener('keydown', onParentKeyDown)
    }
  })
})
