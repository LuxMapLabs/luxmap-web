import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { AddCabinetModal } from '../../pages/assets/components/cabinets/components/AddCabinetModal'
import type { CabinetListItem } from '../../types/assets/cabinets'

// Bản đồ không liên quan tới phần nhập mã, thay bằng khung rỗng để khỏi cần maplibre
vi.mock('../../pages/assets/components/cabinets/components/AddCabinetMap', () => ({
  AddCabinetMap: () => <div data-testid="add-cabinet-map" />,
}))

const existingCabinet: CabinetListItem = {
  cabinet_id: 'cab_001',
  external_ref: 'CAB-TL01',
  cabinet_name: 'Tủ điện Tỉnh Lộ 8 - Trạm 1',
  commune_id: 'commune_tl8',
  commune_name: 'Xã Phú Hòa Đông',
  data_source: 'field',
  location: { lat: 10.9701, lng: 106.4896 },
  feeder_ids: [],
  iot_node_ids: [],
  updated_at: '2026-10-08T10:00:00Z',
}

const renderAdd = (availableCabinets: CabinetListItem[] = []) => {
  const store = configureStore({ reducer: rootReducer })
  const onAddCabinets = vi.fn()
  render(
    <Provider store={store}>
      <AddCabinetModal
        isOpen={true}
        existingCount={0}
        availableCabinets={availableCabinets}
        onClose={vi.fn()}
        onAddCabinets={onAddCabinets}
      />
    </Provider>
  )
  return onAddCabinets
}
const addRow = () => fireEvent.click(screen.getByRole('button', { name: /Thêm Tủ Điện/i }))
const save = () => fireEvent.click(screen.getByRole('button', { name: /Lưu danh sách tủ/ }))
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const place = (row: number) => {
  type(`Vĩ độ hàng ${row}`, '10.9701')
  type(`Kinh độ hàng ${row}`, '106.4896')
}

describe('AddCabinetModal: mã tham chiếu (external_ref) do Quản lý nhập', () => {
  it('gửi mã đã bỏ khoảng trắng, không tự sinh mã hay cabinet_id', () => {
    const onAddCabinets = renderAdd()
    addRow()
    addRow()
    type('Mã tham chiếu hàng 1', '  CAB-NX-3 ')
    type('Tên tủ điện hàng 1', 'Tủ 3 - Nguyễn Xiển')
    type('Mã tham chiếu hàng 2', 'CAB-NX-4')
    type('Tên tủ điện hàng 2', 'Tủ 4')
    place(1)
    place(2)
    save()

    const sent = onAddCabinets.mock.calls[0][0] as CabinetListItem[]
    expect(sent.map((c) => [c.external_ref, c.cabinet_id, c.cabinet_name])).toEqual([
      ['CAB-NX-3', null, 'Tủ 3 - Nguyễn Xiển'],
      ['CAB-NX-4', null, 'Tủ 4'],
    ])
  })

  it('để trống mã thì báo lỗi, không lưu', () => {
    const onAddCabinets = renderAdd()
    addRow()
    type('Tên tủ điện hàng 1', 'Tủ 1')
    type('Mã tham chiếu hàng 1', '   ')
    save()

    expect(onAddCabinets).not.toHaveBeenCalled()
    expect(screen.getByText('Hàng #1: Mã tham chiếu không được để trống!')).toBeInTheDocument()
  })

  it('trùng mã với tủ đã có (không phân biệt hoa thường) thì báo lỗi, không lưu', () => {
    const onAddCabinets = renderAdd([existingCabinet])
    addRow()
    type('Mã tham chiếu hàng 1', 'cab-tl01')
    type('Tên tủ điện hàng 1', 'Tủ mới')
    save()

    expect(onAddCabinets).not.toHaveBeenCalled()
    expect(screen.getByText(/Hàng #1: Mã tham chiếu "cab-tl01" đã dùng cho tủ/)).toBeInTheDocument()
  })

  it('hàng chưa có vị trí thì báo lỗi, không tự đặt tọa độ', () => {
    const onAddCabinets = renderAdd()
    addRow()
    expect(screen.getByLabelText('Vĩ độ hàng 1')).toHaveValue('')
    type('Mã tham chiếu hàng 1', 'CAB-Y')
    type('Tên tủ điện hàng 1', 'Tủ Y')
    save()

    expect(onAddCabinets).not.toHaveBeenCalled()
    expect(screen.getByText(/Hàng #1 \(Tủ Y\): Chưa có vị trí/)).toBeInTheDocument()
  })

  it('hai hàng cùng mã thì báo lỗi, không lưu', () => {
    const onAddCabinets = renderAdd()
    addRow()
    addRow()
    type('Mã tham chiếu hàng 1', 'CAB-X')
    type('Mã tham chiếu hàng 2', 'cab-x')
    type('Tên tủ điện hàng 1', 'Tủ 1')
    type('Tên tủ điện hàng 2', 'Tủ 2')
    place(1)
    place(2)
    save()

    expect(onAddCabinets).not.toHaveBeenCalled()
    expect(
      screen.getByText('Hàng #2: Mã tham chiếu "cab-x" bị trùng với hàng khác trong danh sách.')
    ).toBeInTheDocument()
  })
})
