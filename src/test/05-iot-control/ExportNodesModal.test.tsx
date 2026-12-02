import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ExportNodesModal } from '../../pages/iot-bridge/components/ExportNodesModal'
import type { CommuneItem } from '../../types/admin/communes'

const communes: CommuneItem[] = [
  { commune_id: 'COM-071', name: 'Xã Tân Thông Hội' },
  { commune_id: 'COM-070', name: 'Phường Tân Định' },
]

const renderModal = (communeStatus: 'loading' | 'ready' | 'failed' = 'ready') => {
  const onExport = vi.fn()
  render(<ExportNodesModal communes={communes} communeStatus={communeStatus} onClose={vi.fn()} onExport={onExport} />)
  return onExport
}

describe('ExportNodesModal', () => {
  it('mặc định tất cả xã: bấm Xuất gửi danh sách rỗng', () => {
    const onExport = renderModal()
    expect(screen.getByLabelText('Tất cả xã / phường')).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: /Xuất Excel/ }))
    expect(onExport).toHaveBeenCalledWith([])
  })

  it('tích nhiều xã thì bỏ "Tất cả" và gửi đúng các commune_id đã chọn', () => {
    const onExport = renderModal()
    fireEvent.click(screen.getByLabelText('Phường Tân Định'))
    fireEvent.click(screen.getByLabelText('Xã Tân Thông Hội'))
    expect(screen.getByLabelText('Tất cả xã / phường')).not.toBeChecked()
    expect(screen.getByText('Đã chọn 2 xã / phường.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Xuất Excel/ }))
    expect(onExport).toHaveBeenCalledWith(['COM-070', 'COM-071'])
  })

  it('bỏ "Tất cả" mà chưa chọn xã nào thì không cho xuất', () => {
    renderModal()
    fireEvent.click(screen.getByLabelText('Tất cả xã / phường'))
    expect(screen.getByRole('button', { name: /Xuất Excel/ })).toBeDisabled()
  })

  it('tìm theo tên chỉ hiện xã khớp', () => {
    renderModal()
    fireEvent.change(screen.getByLabelText('Tìm xã / phường'), { target: { value: 'định' } })
    expect(screen.getByLabelText('Phường Tân Định')).toBeInTheDocument()
    expect(screen.queryByLabelText('Xã Tân Thông Hội')).not.toBeInTheDocument()
  })

  it('không tải được danh sách xã thì chỉ còn xuất tất cả', () => {
    renderModal('failed')
    expect(screen.getByText('Không tải được danh sách xã / phường, chỉ xuất được tất cả xã.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Tìm xã / phường')).not.toBeInTheDocument()
  })
})
