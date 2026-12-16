import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CommuneDetailModal } from '../../pages/communes/components/CommuneDetailModal'
import { useModalEscape } from '../../hooks/useModalEscape'
import type { CommuneItem } from '../../types/admin/communes'

const commune: CommuneItem = {
  commune_id: 'COM-002',
  name: 'Phường Long Bình',
  is_active: false,
}

const renderModal = (isActive: boolean) => {
  const onStatusChange = vi.fn()
  const onClose = vi.fn()
  const Page = () => {
    useModalEscape()
    return (
      <CommuneDetailModal
        isOpen
        commune={{ ...commune, is_active: isActive }}
        isSubmitting={false}
        onStatusChange={onStatusChange}
        onClose={onClose}
      />
    )
  }
  render(<Page />)
  return { onStatusChange, onClose }
}

describe('CommuneDetailModal - xác nhận đổi trạng thái', () => {
  it.each([
    [false, 'Kích hoạt lại', 'Xác nhận kích hoạt lại', true],
    [true, 'Ngừng hoạt động', 'Xác nhận ngừng hoạt động', false],
  ])('is_active=%s chỉ đổi sau khi xác nhận trong popup', (isActive, trigger, confirm, next) => {
    const { onStatusChange } = renderModal(isActive)

    fireEvent.click(screen.getByRole('button', { name: trigger }))
    expect(screen.getByText(`${trigger} Phường Long Bình?`)).toBeTruthy()
    expect(onStatusChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: confirm }))
    expect(onStatusChange).toHaveBeenCalledWith('COM-002', next)
  })

  it('Esc chỉ đóng popup, giữ khung chi tiết', () => {
    const { onStatusChange, onClose } = renderModal(false)

    fireEvent.click(screen.getByRole('button', { name: 'Kích hoạt lại' }))
    // jsdom không nạp CSS Tailwind: gán z-index thật để useModalEscape nhận ra khung chi tiết
    const detail = screen.getByText('Thông Tin Địa Giới Hành Chính').closest<HTMLElement>('div.fixed')!
    detail.style.zIndex = '9998'
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(onClose).not.toHaveBeenCalled()
    expect(onStatusChange).not.toHaveBeenCalled()
  })
})
