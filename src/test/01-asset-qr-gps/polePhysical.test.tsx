import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import {
  fetchSegmentDetailSuccess,
} from '../../feature/assets/assetSlice'
import {
  formatPoleCrossSection,
  formatPoleMaterial,
  formatPoleOwnership,
  formatPoleShape,
  parsePolePhysical,
  summarizePolePhysical,
  toPolePhysicalDraft,
  updatePolePhysicalDraft,
} from '../../utils/assets/polePhysical'
import { poleUpdateRequest } from '../../utils/assets/poleUpdateRequest'
import { EditPoleModal } from '../../pages/assets/components/poles/components/EditPoleModal'
import { AddPoleModal } from '../../pages/assets/components/poles/components/AddPoleModal'
import { PoleDetailModal } from '../../pages/assets/components/poles/components/PoleDetailModal'
import type { PoleListItem } from '../../types/assets/poles'
import type { SegmentListItem } from '../../types/assets/segments'
import type { CabinetListItem } from '../../types/assets/cabinets'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))
vi.mock('../../pages/assets/components/poles/components/EditPoleMap', () => ({
  EditPoleMap: () => <div data-testid="edit-pole-map" />,
  ADDED_COLOR: '#16a34a',
  REMOVED_COLOR: '#dc2626',
  diffRouteLines: () => ({ added: [], removed: [] }),
}))
vi.mock('maplibre-gl', () => {
  class MockMap {
    addControl() {}
    on() {}
    once() {}
    remove() {}
    resize() {}
    fitBounds() {}
    getCenter() {
      return { lng: 106.8, lat: 10.8 }
    }
    getSource() {
      return undefined
    }
    isStyleLoaded() {
      return true
    }
  }
  class MockMarker {
    on() {
      return this
    }
    off() {
      return this
    }
    setLngLat() {
      return this
    }
    addTo() {
      return this
    }
    remove() {}
    getElement() {
      return document.createElement('div')
    }
    getLngLat() {
      return { lng: 106.8, lat: 10.8 }
    }
  }
  class MockLngLatBounds {
    extend() {
      return this
    }
  }
  return {
    Map: MockMap,
    Marker: MockMarker,
    NavigationControl: class {},
    Popup: class {
      remove() {}
    },
    LngLatBounds: MockLngLatBounds,
  }
})

const segment: SegmentListItem = {
  segment_id: 'seg_01',
  external_ref: 'SEG-01',
  segment_name: 'Tuyến nhánh Đông',
  road_class: 'inter_commune',
  length_m: 1200,
  commune_id: 'com_01',
  commune_name: 'Phường Long Bình',
  data_source: 'field',
  pole_count: 2,
  has_geometry: true,
  updated_at: '2026-12-01T00:00:00Z',
}

const cabinet: CabinetListItem = {
  cabinet_id: 'cab_01',
  external_ref: 'CAB-01',
  cabinet_name: 'Tủ nhánh Đông',
  commune_id: 'com_01',
  commune_name: 'Phường Long Bình',
  data_source: 'field',
  location: { lat: 10.8, lng: 106.8 },
  feeder_ids: ['fdr_01'],
  iot_node_ids: [],
  updated_at: '2026-12-01T00:00:00Z',
}

const basePole: PoleListItem = {
  pole_id: 'POLE-0162',
  external_ref: 'LB-001',
  segment_id: 'seg_01',
  cabinet_id: 'cab_01',
  feeder_id: 'fdr_01',
  commune_id: 'com_01',
  commune_name: 'Phường Long Bình',
  data_source: 'field',
  near_sensitive_poi: false,
  location: { lat: 10.852313, lng: 106.83941 },
  is_owned: true,
  material: 'reinforced_concrete',
  height_m: 8.5,
  cross_section_size_mm: 200,
  cross_section_shape: 'round',
  updated_at: '2026-12-01T00:00:00Z',
}

const renderWithStore = (ui: React.ReactElement) => {
  const store = configureStore({ reducer: rootReducer })
  const view = render(<Provider store={store}>{ui}</Provider>)
  act(() => {
    store.dispatch(
      fetchSegmentDetailSuccess({
        segmentId: segment.segment_id!,
        geomWkt: null,
      })
    )
  })
  return view
}

describe('polePhysical helper', () => {
  it('chuyển dữ liệu BE ↔ draft và format tiếng Việt (kể cả tên tự nhập khi Khác)', () => {
    expect(toPolePhysicalDraft(null)).toEqual({
      is_owned: false,
      material: '',
      material_other: '',
      height_m: '',
      cross_section_size_mm: '',
      cross_section_shape: '',
      cross_section_shape_other: '',
    })
    expect(toPolePhysicalDraft(basePole)).toEqual({
      is_owned: true,
      material: 'reinforced_concrete',
      material_other: '',
      height_m: '8.5',
      cross_section_size_mm: '200',
      cross_section_shape: 'round',
      cross_section_shape_other: '',
    })
    expect(
      toPolePhysicalDraft({
        ...basePole,
        material: 'other',
        material_other: 'Composite',
        cross_section_shape: 'other',
        cross_section_shape_other: 'Lục giác',
      })
    ).toMatchObject({
      material: 'other',
      material_other: 'Composite',
      cross_section_shape: 'other',
      cross_section_shape_other: 'Lục giác',
    })

    // Đổi từ Khác sang lựa chọn chuẩn -> tự xóa tên tự nhập
    const updatedDraft = updatePolePhysicalDraft(
      toPolePhysicalDraft({
        ...basePole,
        material: 'other',
        material_other: 'Composite',
        cross_section_shape: 'other',
        cross_section_shape_other: 'Lục giác',
      }),
      'material',
      'steel'
    )
    expect(updatedDraft.material).toBe('steel')
    expect(updatedDraft.material_other).toBe('')
    expect(updatedDraft.cross_section_shape_other).toBe('Lục giác')

    expect(formatPoleMaterial('reinforced_concrete')).toBe('Bê tông cốt thép')
    expect(formatPoleMaterial('wood')).toBe('Gỗ')
    expect(formatPoleMaterial('steel')).toBe('Thép')
    expect(formatPoleMaterial('other')).toBe('Khác')
    expect(formatPoleMaterial('other', '  ')).toBe('Khác')
    expect(formatPoleMaterial('other', 'Composite')).toBe('Composite')
    expect(formatPoleShape('round')).toBe('Tròn')
    expect(formatPoleShape('square')).toBe('Vuông')
    expect(formatPoleShape('polygon')).toBe('Đa giác')
    expect(formatPoleShape('other')).toBe('Khác')
    expect(formatPoleShape('other', 'Lục giác')).toBe('Lục giác')
    expect(formatPoleCrossSection('round', 200)).toBe('Tròn · 200 mm')
    expect(formatPoleCrossSection('other', 200, 'Bát giác')).toBe('Bát giác · 200 mm')
    expect(formatPoleCrossSection(null, null)).toBe('-')
    expect(
      summarizePolePhysical({
        is_owned: true,
        material: 'other',
        material_other: 'Composite',
        height_m: '9',
        cross_section_size_mm: '200',
        cross_section_shape: 'other',
        cross_section_shape_other: 'Lục giác',
      })
    ).toBe('Tự sở hữu · Composite · 9 m · Lục giác · 200 mm')
    expect(formatPoleOwnership(true)).toBe('Tự sở hữu')
    expect(formatPoleOwnership(false)).toBe('Cột đi thuê')
    expect(formatPoleOwnership(undefined)).toBe('-')
  })

  it('validate ô trống → null, nhận dấu phẩy thập phân, validate *_other ≤ 128 ký tự và bắt buộc tên/cách đo khi Khác có kích thước', () => {
    expect(parsePolePhysical(toPolePhysicalDraft(null))).toEqual({
      values: {
        is_owned: false,
        material: null,
        material_other: null,
        height_m: null,
        cross_section_size_mm: null,
        cross_section_shape: null,
        cross_section_shape_other: null,
      },
      error: null,
    })

    const comma = parsePolePhysical({
      is_owned: true,
      material: 'steel',
      material_other: 'Không nên giữ lại',
      height_m: '8,5',
      cross_section_size_mm: '220',
      cross_section_shape: 'square',
      cross_section_shape_other: 'Không nên giữ lại',
    })
    expect(comma).toEqual({
      values: {
        is_owned: true,
        material: 'steel',
        material_other: null,
        height_m: 8.5,
        cross_section_size_mm: 220,
        cross_section_shape: 'square',
        cross_section_shape_other: null,
      },
      error: null,
    })

    expect(
      parsePolePhysical({
        ...toPolePhysicalDraft(null),
        material: 'other',
        material_other: '  Composite sợi thủy tinh  ',
        cross_section_shape: 'other',
        cross_section_shape_other: '  Bát giác  ',
      })
    ).toEqual({
      values: {
        is_owned: false,
        material: 'other',
        material_other: 'Composite sợi thủy tinh',
        height_m: null,
        cross_section_size_mm: null,
        cross_section_shape: 'other',
        cross_section_shape_other: 'Bát giác',
      },
      error: null,
    })

    expect(
      parsePolePhysical({
        ...toPolePhysicalDraft(null),
        material: 'other',
        material_other: 'a'.repeat(129),
      }).error
    ).toBe('Tên chất liệu khác tối đa 128 ký tự.')

    expect(
      parsePolePhysical({
        ...toPolePhysicalDraft(null),
        cross_section_shape: 'other',
        cross_section_shape_other: 'b'.repeat(129),
      }).error
    ).toBe('Tên hình dạng tiết diện khác tối đa 128 ký tự.')

    expect(
      parsePolePhysical({ ...toPolePhysicalDraft(null), height_m: '0' }).error
    ).toBe('Chiều cao trụ phải là số lớn hơn 0.')

    expect(
      parsePolePhysical({ ...toPolePhysicalDraft(null), cross_section_size_mm: '-10' }).error
    ).toBe('Kích thước ngang trụ phải là số lớn hơn 0.')

    expect(
      parsePolePhysical({
        ...toPolePhysicalDraft(null),
        cross_section_shape: 'other',
        cross_section_size_mm: '200',
        cross_section_shape_other: '   ',
      }).error
    ).toBe('Tiết diện Khác có kích thước ngang cần nhập tên hình dạng & cách đo.')

    expect(
      parsePolePhysical({
        ...toPolePhysicalDraft(null),
        cross_section_shape: 'other',
        cross_section_size_mm: '200',
        cross_section_shape_other: 'Chữ H - đo ngang chân trụ',
      }).error
    ).toBeNull()
  })
})

describe('poleUpdateRequest với 7 trường thông số & sở hữu', () => {
  it('gửi giá trị hoặc null khi có trên object và bỏ khỏi JSON khi undefined', () => {
    const withProps = poleUpdateRequest({
      ...basePole,
      material: 'other',
      material_other: 'Composite',
      cross_section_shape: 'other',
      cross_section_shape_other: 'Lục giác',
    })
    expect(withProps).toMatchObject({
      is_owned: true,
      material: 'other',
      material_other: 'Composite',
      height_m: 8.5,
      cross_section_size_mm: 200,
      cross_section_shape: 'other',
      cross_section_shape_other: 'Lục giác',
    })

    const cleared = poleUpdateRequest({
      ...basePole,
      is_owned: false,
      material: null,
      material_other: null,
      height_m: null,
      cross_section_size_mm: null,
      cross_section_shape: null,
      cross_section_shape_other: null,
    })
    expect(cleared).toMatchObject({
      is_owned: false,
      material: null,
      material_other: null,
      height_m: null,
      cross_section_size_mm: null,
      cross_section_shape: null,
      cross_section_shape_other: null,
    })

    const legacyJson = JSON.parse(
      JSON.stringify(
        poleUpdateRequest({
          pole_id: 'P-1',
          external_ref: 'C-01',
          data_source: 'field',
        } as PoleListItem)
      )
    )
    expect('is_owned' in legacyJson).toBe(false)
    expect('material' in legacyJson).toBe(false)
    expect('height_m' in legacyJson).toBe(false)
    expect('cross_section_size_mm' in legacyJson).toBe(false)
    expect('cross_section_shape' in legacyJson).toBe(false)
  })
})

describe('EditPoleModal — sở hữu & thông số trụ', () => {
  it('khởi tạo đủ 5 trường, cho phép cập nhật / xóa về null và kiểm tra ghi chú khi tiết diện Khác', () => {
    const onSave = vi.fn()
    renderWithStore(
      <EditPoleModal
        isOpen
        pole={basePole}
        segments={[segment]}
        cabinets={[cabinet]}
        allPoles={[basePole]}
        onClose={vi.fn()}
        onSave={onSave}
      />
    )

    const ownedSwitch = screen.getByRole('switch', { name: 'Quyền sở hữu' })
    const rentedBtn = screen.getByRole('button', { name: 'Cột đi thuê' })
    const materialSelect = screen.getByLabelText('Chất liệu trụ') as HTMLSelectElement
    const heightInput = screen.getByLabelText('Chiều cao trụ') as HTMLInputElement
    const shapeSelect = screen.getByLabelText('Hình dạng tiết diện') as HTMLSelectElement
    const sizeInput = screen.getByLabelText('Kích thước ngang') as HTMLInputElement
    const noteInput = screen.getByLabelText(/Ghi chú hiện trường/) as HTMLTextAreaElement

    expect(ownedSwitch).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText(/Tắt nếu là cột đi thuê/i)).not.toBeInTheDocument()
    expect(materialSelect.value).toBe('reinforced_concrete')
    expect(heightInput.value).toBe('8.5')
    expect(shapeSelect.value).toBe('round')
    expect(sizeInput.value).toBe('200')

    // Ô nhập tên khác chưa hiện khi đang chọn giá trị chuẩn
    expect(screen.queryByLabelText('Tên chất liệu khác')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tên hình dạng khác')).not.toBeInTheDocument()

    // Chọn tiết diện Khác + có kích thước nhưng chưa nhập Tên hình dạng khác -> KHÔNG nhắc ở Ghi chú hiện trường, chặn lưu & báo lỗi ở cross_section_shape_other
    fireEvent.change(shapeSelect, { target: { value: 'other' } })
    expect(screen.queryByText(/\* Bắt buộc mô tả cách đo/i)).not.toBeInTheDocument()
    expect(noteInput).toHaveAttribute('placeholder', 'Ghi chú điểm tham chiếu, tình trạng trụ...')
    const shapeOtherInput = screen.getByLabelText('Tên hình dạng khác')
    expect(shapeOtherInput).toHaveAttribute('placeholder', 'Bắt buộc: hình dạng & cách đo...')
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/i }))
    expect(onSave).not.toHaveBeenCalled()
    expect(
      screen.getByText(/Tiết diện Khác có kích thước ngang cần nhập tên hình dạng & cách đo\./i)
    ).toBeInTheDocument()

    // Chọn chất liệu Khác -> hiện ô Tên chất liệu khác
    fireEvent.change(materialSelect, { target: { value: 'other' } })
    const materialOtherInput = screen.getByLabelText('Tên chất liệu khác')
    fireEvent.change(materialOtherInput, { target: { value: 'Composite' } })

    // Nhập Tên hình dạng khác & để trống Ghi chú hiện trường -> vẫn lưu thành công
    fireEvent.change(shapeOtherInput, { target: { value: 'Chữ H - đo cạnh ngoài' } })
    fireEvent.click(rentedBtn)
    fireEvent.change(heightInput, { target: { value: '10' } })
    fireEvent.change(sizeInput, { target: { value: '240' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/i }))

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0]).toMatchObject({
      is_owned: false,
      material: 'other',
      material_other: 'Composite',
      height_m: 10,
      cross_section_size_mm: 240,
      cross_section_shape: 'other',
      cross_section_shape_other: 'Chữ H - đo cạnh ngoài',
      note: null,
    })

    // Đổi lại về lựa chọn chuẩn -> ẩn ô tên khác và tự xóa *_other về null
    fireEvent.change(materialSelect, { target: { value: 'steel' } })
    expect(screen.queryByLabelText('Tên chất liệu khác')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/i }))
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(onSave.mock.calls[1][0]).toMatchObject({
      material: 'steel',
      material_other: null,
      cross_section_shape: 'other',
      cross_section_shape_other: 'Chữ H - đo cạnh ngoài',
    })
  })

  it('xoá các ô nullable gửi null để BE xoá giá trị', () => {
    const onSave = vi.fn()
    renderWithStore(
      <EditPoleModal
        isOpen
        pole={basePole}
        segments={[segment]}
        cabinets={[cabinet]}
        allPoles={[basePole]}
        onClose={vi.fn()}
        onSave={onSave}
      />
    )

    fireEvent.change(screen.getByLabelText('Chất liệu trụ'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Chiều cao trụ'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Hình dạng tiết diện'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Kích thước ngang'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/i }))

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0]).toMatchObject({
      is_owned: true,
      material: null,
      height_m: null,
      cross_section_size_mm: null,
      cross_section_shape: null,
    })
  })
})

describe('AddPoleModal — mẫu điền sẵn & thẻ thông số từng cột', () => {
  it('điền sẵn 4 trường mẫu cho cột mới, nhập chiều cao/kích thước riêng ở thẻ cột và chặn tiết diện Khác thiếu ghi chú', () => {
    const onAddPoles = vi.fn()
    renderWithStore(
      <AddPoleModal
        isOpen
        onClose={vi.fn()}
        onAddPoles={onAddPoles}
        existingPoleCount={0}
        availableSegments={[segment]}
        availableCabinets={[cabinet]}
      />
    )

    // Bật chế độ "Chưa biết GPS" để thêm thẻ cột không cần click bản đồ
    fireEvent.click(screen.getByRole('switch', { name: 'Chưa biết GPS' }))

    const selects = Array.from(document.querySelectorAll('select'))
    const segSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === segment.segment_id)
    )!
    fireEvent.change(segSelect, { target: { value: segment.segment_id } })

    const cabSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === cabinet.cabinet_id)
    )!
    fireEvent.change(cabSelect, { target: { value: cabinet.cabinet_id } })

    // Điền mẫu mặc định ở mục 2 (sở hữu, đơn vị quản lý, chất liệu, tiết diện Khác + tên tự nhập)
    fireEvent.click(document.getElementById('add-poles-tpl-is_owned')!)
    fireEvent.change(screen.getByLabelText('Đơn vị quản lý'), { target: { value: 'UBND xã' } })
    expect(document.getElementById('add-poles-tpl-material_other')).toBeNull()
    expect(document.getElementById('add-poles-tpl-cross_section_shape_other')).toBeNull()
    fireEvent.change(screen.getByLabelText('Chất liệu trụ'), { target: { value: 'other' } })
    fireEvent.change(document.getElementById('add-poles-tpl-material_other')!, {
      target: { value: 'Composite' },
    })
    fireEvent.change(screen.getByLabelText('Hình dạng tiết diện'), { target: { value: 'other' } })

    // Thêm 1 cột, điền ghi chú vị trí (vì chưa có GPS) và mở ngăn thông số trụ trên thẻ cột để nhập chiều cao, kích thước ngang & ngày dựng
    fireEvent.click(screen.getAllByRole('button', { name: /Thêm Cột/i })[0])
    const rowNoteInput = screen.getByLabelText('Ghi chú cột #1')
    expect(rowNoteInput).toHaveAttribute('placeholder', 'Bắt buộc mô tả vị trí...')
    fireEvent.change(rowNoteInput, { target: { value: 'Đầu ngã 3 đường nhánh Đông' } })

    fireEvent.click(screen.getByRole('button', { name: 'Thông số trụ cột #1' }))
    const drawer = screen.getByTestId('pole-row-custom-1')
    fireEvent.change(within(drawer).getByLabelText('Chiều cao trụ'), { target: { value: '9' } })
    fireEvent.change(within(drawer).getByLabelText('Kích thước ngang'), { target: { value: '180' } })
    fireEvent.click(within(drawer).getByLabelText('Ngày dựng cột'))
    const cal1 = screen.getByRole('dialog', { name: 'Chọn ngày' })
    fireEvent.click(within(cal1).getByRole('button', { name: 'Tháng trước' }))
    const day15 = within(cal1)
      .getAllByRole('button')
      .find((btn) => btn.textContent?.trim() === '15' && !btn.hasAttribute('disabled'))!
    fireEvent.click(day15)
    fireEvent.click(within(cal1).getByRole('button', { name: /Xác nhận & Đóng/i }))
    const now1 = new Date()
    const prev1 = new Date(now1.getFullYear(), now1.getMonth() - 1, 15)
    const expectedDate1 = `${prev1.getFullYear()}-${String(prev1.getMonth() + 1).padStart(2, '0')}-15`

    // Chưa nhập Tên hình dạng khác -> chặn lưu dù đã có ghi chú vị trí
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận lưu/i }))
    expect(onAddPoles).not.toHaveBeenCalled()
    expect(
      screen.getByText(/Hàng #1: Tiết diện Khác có kích thước ngang cần nhập tên hình dạng & cách đo\./i)
    ).toBeInTheDocument()

    // Điền tên hình dạng & cách đo ở thẻ cột -> lưu thành công
    fireEvent.change(within(drawer).getByLabelText('Tên hình dạng khác'), {
      target: { value: 'Lục giác - đo 2 mặt đối diện' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận lưu/i }))

    expect(onAddPoles).toHaveBeenCalledTimes(1)
    expect(onAddPoles.mock.calls[0][0][0]).toMatchObject({
      is_owned: true,
      managing_unit: 'UBND xã',
      material: 'other',
      material_other: 'Composite',
      height_m: 9,
      cross_section_size_mm: 180,
      cross_section_shape: 'other',
      cross_section_shape_other: 'Lục giác - đo 2 mặt đối diện',
      install_date: expectedDate1,
      note: 'Đầu ngã 3 đường nhánh Đông',
    })
  })

  it('cho phép chỉnh riêng từng thẻ cột, hiện nhãn "Khác mẫu" và "Lấy lại theo mẫu" giữ nguyên chiều cao/ngày dựng riêng', () => {
    const onAddPoles = vi.fn()
    renderWithStore(
      <AddPoleModal
        isOpen
        onClose={vi.fn()}
        onAddPoles={onAddPoles}
        existingPoleCount={0}
        availableSegments={[segment]}
        availableCabinets={[cabinet]}
      />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'Chưa biết GPS' }))

    const selects = Array.from(document.querySelectorAll('select'))
    const segSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === segment.segment_id)
    )!
    fireEvent.change(segSelect, { target: { value: segment.segment_id } })

    const cabSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === cabinet.cabinet_id)
    )!
    fireEvent.change(cabSelect, { target: { value: cabinet.cabinet_id } })

    // Mẫu mặc định
    fireEvent.click(document.getElementById('add-poles-tpl-is_owned')!)
    fireEvent.change(screen.getByLabelText('Đơn vị quản lý'), { target: { value: 'Đội 1' } })
    fireEvent.change(screen.getByLabelText('Chất liệu trụ'), {
      target: { value: 'reinforced_concrete' },
    })
    fireEvent.change(screen.getByLabelText('Hình dạng tiết diện'), { target: { value: 'round' } })

    // Thêm 2 cột và điền ghi chú
    const addRowBtn = screen.getAllByRole('button', { name: /Thêm Cột/i })[0]
    fireEvent.click(addRowBtn)
    fireEvent.click(addRowBtn)
    fireEvent.change(screen.getByLabelText('Ghi chú cột #1'), {
      target: { value: 'Cột đầu tuyến' },
    })
    fireEvent.change(screen.getByLabelText('Ghi chú cột #2'), {
      target: { value: 'Cột đi thuê gần cầu' },
    })

    // Nhập chiều cao riêng cho cột #1
    fireEvent.click(screen.getByRole('button', { name: 'Thông số trụ cột #1' }))
    fireEvent.change(
      within(screen.getByTestId('pole-row-custom-1')).getByLabelText('Chiều cao trụ'),
      { target: { value: '8.5' } }
    )

    // Chỉnh cột #2 thành cột đi thuê, vật liệu thép, cao 12m, đơn vị khác
    fireEvent.click(screen.getByRole('button', { name: 'Thông số trụ cột #2' }))
    const drawer2 = screen.getByTestId('pole-row-custom-2')
    const scoped2 = within(drawer2)
    fireEvent.click(scoped2.getByRole('switch', { name: 'Quyền sở hữu' }))
    fireEvent.change(scoped2.getByLabelText('Chất liệu trụ'), { target: { value: 'steel' } })
    fireEvent.change(scoped2.getByLabelText('Chiều cao trụ'), { target: { value: '12' } })
    fireEvent.change(scoped2.getByLabelText('Kích thước ngang'), { target: { value: '240' } })
    fireEvent.click(scoped2.getByLabelText('Ngày dựng cột'))
    const cal2 = screen.getByRole('dialog', { name: 'Chọn ngày' })
    fireEvent.click(within(cal2).getByRole('button', { name: 'Tháng trước' }))
    const day15Col2 = within(cal2)
      .getAllByRole('button')
      .find((btn) => btn.textContent?.trim() === '15' && !btn.hasAttribute('disabled'))!
    fireEvent.click(day15Col2)
    fireEvent.click(within(cal2).getByRole('button', { name: /Xác nhận & Đóng/i }))
    const now2 = new Date()
    const prev2 = new Date(now2.getFullYear(), now2.getMonth() - 1, 15)
    const expectedDate2 = `${prev2.getFullYear()}-${String(prev2.getMonth() + 1).padStart(2, '0')}-15`
    const expectedDate2Display = `15/${String(prev2.getMonth() + 1).padStart(2, '0')}/${prev2.getFullYear()}`
    fireEvent.change(scoped2.getByLabelText('Đơn vị quản lý'), { target: { value: 'Điện lực' } })

    const card2 = screen.getByTestId('pole-card-2')
    expect(within(card2).getByText('Khác mẫu')).toBeInTheDocument()

    // Bấm "Lấy lại theo mẫu" -> reset 4 trường mẫu, vẫn giữ chiều cao 12 / 240mm / ngày dựng
    fireEvent.click(scoped2.getByRole('button', { name: /Lấy lại theo mẫu/i }))
    expect(within(card2).queryByText('Khác mẫu')).not.toBeInTheDocument()
    expect((scoped2.getByLabelText('Chiều cao trụ') as HTMLInputElement).value).toBe('12')
    expect(scoped2.getByLabelText('Ngày dựng cột')).toHaveTextContent(expectedDate2Display)

    // Đổi lại thành đi thuê lần nữa để kiểm tra lưu độc lập 2 cột
    fireEvent.click(scoped2.getByRole('switch', { name: 'Quyền sở hữu' }))
    fireEvent.change(scoped2.getByLabelText('Chất liệu trụ'), { target: { value: 'steel' } })
    fireEvent.change(scoped2.getByLabelText('Đơn vị quản lý'), { target: { value: 'Điện lực' } })

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận lưu/i }))

    expect(onAddPoles).toHaveBeenCalledTimes(1)
    const created = onAddPoles.mock.calls[0][0]
    expect(created).toHaveLength(2)
    expect(created[0]).toMatchObject({
      is_owned: true,
      material: 'reinforced_concrete',
      height_m: 8.5,
      cross_section_shape: 'round',
      managing_unit: 'Đội 1',
    })
    expect(created[1]).toMatchObject({
      is_owned: false,
      material: 'steel',
      height_m: 12,
      cross_section_size_mm: 240,
      cross_section_shape: 'round',
      install_date: expectedDate2,
      managing_unit: 'Điện lực',
    })
  })

  it('bấm "Áp dụng mẫu cho N cột đã thêm" cập nhật 4 trường mẫu nhưng vẫn giữ chiều cao và ngày dựng riêng', () => {
    const onAddPoles = vi.fn()
    renderWithStore(
      <AddPoleModal
        isOpen
        onClose={vi.fn()}
        onAddPoles={onAddPoles}
        existingPoleCount={0}
        availableSegments={[segment]}
        availableCabinets={[cabinet]}
      />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'Chưa biết GPS' }))

    const selects = Array.from(document.querySelectorAll('select'))
    const segSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === segment.segment_id)
    )!
    fireEvent.change(segSelect, { target: { value: segment.segment_id } })

    const cabSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === cabinet.cabinet_id)
    )!
    fireEvent.change(cabSelect, { target: { value: cabinet.cabinet_id } })

    const addRowBtn = screen.getAllByRole('button', { name: /Thêm Cột/i })[0]
    fireEvent.click(addRowBtn)
    fireEvent.click(addRowBtn)
    fireEvent.change(screen.getByLabelText('Ghi chú cột #1'), { target: { value: 'Đầu hẻm' } })
    fireEvent.change(screen.getByLabelText('Ghi chú cột #2'), { target: { value: 'Cuối hẻm' } })

    // Nhập chiều cao riêng cho cột #1
    fireEvent.click(screen.getByRole('button', { name: 'Thông số trụ cột #1' }))
    fireEvent.change(
      within(screen.getByTestId('pole-row-custom-1')).getByLabelText('Chiều cao trụ'),
      { target: { value: '11' } }
    )

    // Đổi mẫu ở mục 2 rồi bấm "Áp dụng mẫu cho 2 cột đã thêm"
    fireEvent.click(document.getElementById('add-poles-tpl-is_owned')!)
    fireEvent.change(document.getElementById('add-poles-tpl-material')!, {
      target: { value: 'steel' },
    })
    fireEvent.change(document.getElementById('add-poles-tpl-managing_unit')!, {
      target: { value: 'Đội bảo trì' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng mẫu cho 2 cột đã thêm/i }))

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận lưu/i }))
    expect(onAddPoles).toHaveBeenCalledTimes(1)
    const created = onAddPoles.mock.calls[0][0]
    expect(created[0]).toMatchObject({
      is_owned: true,
      material: 'steel',
      managing_unit: 'Đội bảo trì',
      height_m: 11,
    })
    expect(created[1]).toMatchObject({
      is_owned: true,
      material: 'steel',
      managing_unit: 'Đội bảo trì',
    })
  })

  it('thu gọn và mở rộng được card Tuyến & nguồn cấp với dòng tóm tắt lựa chọn', () => {
    renderWithStore(
      <AddPoleModal
        isOpen
        onClose={vi.fn()}
        onAddPoles={vi.fn()}
        existingPoleCount={0}
        availableSegments={[segment]}
        availableCabinets={[cabinet]}
      />
    )

    const collapseBtn = screen.getByRole('button', { name: 'Thu gọn Tuyến & nguồn cấp' })
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(screen.getByRole('switch', { name: 'Chưa biết GPS' }))

    const selects = Array.from(document.querySelectorAll('select'))
    const segSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === segment.segment_id)
    )!
    fireEvent.change(segSelect, { target: { value: segment.segment_id } })

    const cabSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === cabinet.cabinet_id)
    )!
    fireEvent.change(cabSelect, { target: { value: cabinet.cabinet_id } })

    fireEvent.click(collapseBtn)

    const expandBtn = screen.getByRole('button', { name: 'Mở rộng Tuyến & nguồn cấp' })
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('switch', { name: 'Chưa biết GPS' })).not.toBeInTheDocument()
    expect(
      screen.getByText(`${segment.segment_name} · ${cabinet.cabinet_name} · Chưa biết GPS`)
    ).toBeInTheDocument()

    fireEvent.click(expandBtn)
    expect(screen.getByRole('switch', { name: 'Chưa biết GPS' })).toBeInTheDocument()
  })

  it('bật rồi tắt "Chưa biết GPS" vẫn giữ nguyên tuyến và tủ điện đã chọn', () => {
    renderWithStore(
      <AddPoleModal
        isOpen
        onClose={vi.fn()}
        onAddPoles={vi.fn()}
        existingPoleCount={0}
        availableSegments={[segment]}
        availableCabinets={[cabinet]}
      />
    )

    const selects = Array.from(document.querySelectorAll('select'))
    const segSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === segment.segment_id)
    )!
    fireEvent.change(segSelect, { target: { value: segment.segment_id } })

    const cabSelect = selects.find((el) =>
      Array.from(el.options).some((o) => o.value === cabinet.cabinet_id)
    )!
    fireEvent.change(cabSelect, { target: { value: cabinet.cabinet_id } })
    expect(cabSelect.value).toBe(cabinet.cabinet_id)

    const gpsSwitch = screen.getByRole('switch', { name: 'Chưa biết GPS' }) as HTMLInputElement
    fireEvent.click(gpsSwitch)
    expect(gpsSwitch.checked).toBe(true)
    expect(cabSelect.value).toBe(cabinet.cabinet_id)

    // Thêm 1 cột rồi tắt / bật lại "Chưa biết GPS" -> vẫn giữ nguyên cột đã thêm
    fireEvent.click(screen.getAllByRole('button', { name: /Thêm Cột/i })[0])
    expect(screen.getByTestId('pole-card-1')).toBeInTheDocument()

    fireEvent.click(gpsSwitch)
    expect(gpsSwitch.checked).toBe(false)
    expect(cabSelect.value).toBe(cabinet.cabinet_id)
    expect(screen.getByTestId('pole-card-1')).toBeInTheDocument()

    fireEvent.click(gpsSwitch)
    expect(gpsSwitch.checked).toBe(true)
    expect(screen.getByTestId('pole-card-1')).toBeInTheDocument()
  })

  it('switch sr-only có wrapper relative và đóng/mở lại AddPoleModal tự reset "Chưa biết GPS"', () => {
    const store = configureStore({ reducer: rootReducer })
    const { rerender } = render(
      <Provider store={store}>
        <AddPoleModal
          isOpen
          onClose={vi.fn()}
          onAddPoles={vi.fn()}
          existingPoleCount={0}
          availableSegments={[segment]}
          availableCabinets={[cabinet]}
        />
      </Provider>
    )

    // Kiểm tra dialog semantics, công tắc 2 đầu Quyền sở hữu và wrapper relative cho switch Chưa biết GPS
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    const ownedSwitch = document.getElementById('add-poles-tpl-is_owned')!
    expect(ownedSwitch).toHaveAttribute('role', 'switch')
    expect(ownedSwitch).toHaveAttribute('aria-checked', 'false')
    const ownedRow = ownedSwitch.closest('div')!.parentElement!
    expect(within(ownedRow).getByRole('button', { name: 'Cột đi thuê' })).toBeInTheDocument()
    expect(within(ownedRow).getByRole('button', { name: 'Tự sở hữu' })).toBeInTheDocument()
    fireEvent.click(within(ownedRow).getByRole('button', { name: 'Tự sở hữu' }))
    expect(ownedSwitch).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText(/Tắt nếu là cột đi thuê/i)).not.toBeInTheDocument()

    const gpsSwitch = screen.getByRole('switch', { name: 'Chưa biết GPS' }) as HTMLInputElement
    expect(gpsSwitch.closest('label')).toHaveClass('relative')
    expect(gpsSwitch.parentElement).toHaveClass('relative')

    fireEvent.click(gpsSwitch)
    expect(gpsSwitch.checked).toBe(true)

    // Đóng rồi mở lại -> "Chưa biết GPS" trở về tắt (false)
    rerender(
      <Provider store={store}>
        <AddPoleModal
          isOpen={false}
          onClose={vi.fn()}
          onAddPoles={vi.fn()}
          existingPoleCount={0}
          availableSegments={[segment]}
          availableCabinets={[cabinet]}
        />
      </Provider>
    )
    rerender(
      <Provider store={store}>
        <AddPoleModal
          isOpen
          onClose={vi.fn()}
          onAddPoles={vi.fn()}
          existingPoleCount={0}
          availableSegments={[segment]}
          availableCabinets={[cabinet]}
        />
      </Provider>
    )
    expect((screen.getByRole('switch', { name: 'Chưa biết GPS' }) as HTMLInputElement).checked).toBe(false)
  })
})

describe('PoleDetailModal — hiển thị kết cấu & quyền sở hữu trụ', () => {
  it('hiển thị đầy đủ 5 trường thông số trụ và nhãn quyền sở hữu phù hợp', () => {
    const { rerender } = render(
      <PoleDetailModal
        isOpen
        pole={basePole}
        segments={[segment]}
        cabinets={[cabinet]}
        onClose={vi.fn()}
      />
    )

    const headerRow = screen.getByText('POLE-0162').parentElement!
    expect(within(headerRow).getByText('Tự sở hữu')).toBeInTheDocument()
    const managementCard = screen.getByText('Quản lý & bảo dưỡng').closest('div')!.parentElement!
    expect(within(managementCard).queryByText('Tự sở hữu')).not.toBeInTheDocument()

    expect(screen.getByText('Kết cấu & kích thước trụ')).toBeInTheDocument()
    expect(screen.getByText('Bê tông cốt thép')).toBeInTheDocument()
    expect(screen.getByText('8.5 m')).toBeInTheDocument()
    expect(screen.getByText('Tròn')).toBeInTheDocument()
    expect(screen.getByText('200 mm')).toBeInTheDocument()

    rerender(
      <PoleDetailModal
        isOpen
        pole={{
          ...basePole,
          is_owned: false,
          material: 'other',
          material_other: 'Composite',
          cross_section_shape: 'other',
          cross_section_shape_other: 'Lục giác',
        }}
        segments={[segment]}
        cabinets={[cabinet]}
        onClose={vi.fn()}
      />
    )
    expect(within(screen.getByText('POLE-0162').parentElement!).getByText('Cột đi thuê')).toBeInTheDocument()
    expect(screen.getByText('Composite')).toBeInTheDocument()
    expect(screen.getByText('Lục giác')).toBeInTheDocument()
    expect(screen.getAllByText('Khác')).toHaveLength(2)

    rerender(
      <PoleDetailModal
        isOpen
        pole={{
          ...basePole,
          is_owned: false,
          material: 'other',
          material_other: null,
          cross_section_shape: 'other',
          cross_section_shape_other: null,
        }}
        segments={[segment]}
        cabinets={[cabinet]}
        onClose={vi.fn()}
      />
    )
    expect(screen.getAllByText('Khác')).toHaveLength(2)
  })
})
