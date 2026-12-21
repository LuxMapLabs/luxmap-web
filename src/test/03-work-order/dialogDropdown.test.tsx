import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { OpsSelect } from '../../components/ops/OpsSelect'

const options = Array.from({ length: 8 }, (_, i) => ({
  value: `USR-${i}`,
  label: `Kỹ sư ${i}`,
  subLabel: '1 ca đề xuất/ngày',
}))

/** Mở danh sách khi nút nằm ở `top` trên màn hình cao `height` */
const open = (top: number, height: number) => {
  vi.stubGlobal('innerHeight', height)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    top,
    bottom: top + 42,
    left: 500,
    width: 390,
  } as DOMRect)
  const onChange = vi.fn()
  const { container } = render(
    <div style={{ overflowY: 'auto' }}>
      <OpsSelect value="USR-0" onChange={onChange} options={options} ariaLabel="Kỹ sư phụ trách" portal />
    </div>
  )
  fireEvent.click(screen.getByRole('button'))
  const popover = screen.getByRole('listbox')
  return { container, popover, list: popover.querySelector<HTMLElement>('.overflow-y-auto')!, onChange }
}

describe('Danh sách chọn trong popup', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('vẽ ngoài khung cuộn nên không bị cắt, chọn được mục cuối', () => {
    const { container, popover, onChange } = open(496, 795)
    expect(container).not.toContainElement(popover)
    // Phía dưới không đủ chỗ: bật lên, neo vào mép trên của nút
    expect(popover).toHaveStyle({ bottom: `${795 - 496 + 6}px`, width: '390px' })
    fireEvent.click(within(popover).getByRole('option', { name: /Kỹ sư 7/ }))
    expect(onChange).toHaveBeenCalledWith('USR-7')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('đủ chỗ phía dưới thì xổ xuống', () => {
    const { popover, list } = open(100, 900)
    expect(popover).toHaveStyle({ top: '148px' })
    expect(list).toHaveStyle({ maxHeight: '288px' })
  })

  it('màn hình thấp: rút danh sách cho vừa chỗ trống thay vì tràn ra ngoài', () => {
    const { popover, list } = open(250, 500)
    expect(popover).toHaveStyle({ bottom: '256px' })
    expect(list).toHaveStyle({ maxHeight: `${250 - 6 - 8 - 16}px` })
  })
})
