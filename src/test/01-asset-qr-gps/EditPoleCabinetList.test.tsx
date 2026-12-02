import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { EditPoleModal } from '../../pages/assets/components/poles/components/EditPoleModal'
import type { PoleListItem } from '../../types/assets/poles'
import type { SegmentListItem } from '../../types/assets/segments'
import type { CabinetListItem } from '../../types/assets/cabinets'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))
vi.mock('../../pages/assets/components/poles/components/EditPoleMap', () => ({
  EditPoleMap: () => <div data-testid="edit-pole-map" />,
}))

const segment: SegmentListItem = {
  segment_id: 'seg_pt2',
  external_ref: 'SEG-PT2',
  segment_name: 'Phước Thiện 2',
  road_class: 'inter_village',
  length_m: 800,
  commune_id: 'com_lt',
  commune_name: 'Phường Long Trường',
  data_source: 'field',
  pole_count: 2,
  has_geometry: true,
  updated_at: '2026-12-01T00:00:00Z',
}

const basePole: PoleListItem = {
  pole_id: 'pole_1',
  external_ref: 'POLE-1',
  segment_id: 'seg_pt2',
  commune_id: 'com_lt',
  commune_name: 'Phường Long Trường',
  data_source: 'field',
  near_sensitive_poi: false,
  location: { lat: 10.8, lng: 106.8 },
  updated_at: '2026-12-01T00:00:00Z',
}

// Cột khác trên cùng tuyến đang nối vào tủ A: trước đây khiến danh sách chỉ còn tủ A
const neighbour: PoleListItem = { ...basePole, pole_id: 'pole_2', external_ref: 'POLE-2', cabinet_id: 'cab_a' }

const cabinet = (id: string, name: string, communeId: string): CabinetListItem => ({
  cabinet_id: id,
  external_ref: id.toUpperCase(),
  cabinet_name: name,
  commune_id: communeId,
  commune_name: null,
  data_source: 'field',
  location: { lat: 10.8, lng: 106.8 },
  feeder_ids: [],
  iot_node_ids: [],
  updated_at: null,
})

describe('Sửa cột: danh sách tủ điện', () => {
  it('hiện đủ tủ cùng xã với cột, không giới hạn theo tuyến, bỏ tủ xã khác', () => {
    const store = configureStore({ reducer: rootReducer })
    render(
      <Provider store={store}>
        <EditPoleModal
          isOpen
          pole={basePole}
          allPoles={[basePole, neighbour]}
          segments={[segment]}
          cabinets={[
            cabinet('cab_a', 'Tủ điện Phước Thiện', 'com_lt'),
            cabinet('cab_b', 'Tủ 3 - Nguyễn Xiển', 'com_lt'),
            cabinet('cab_x', 'Tủ xã khác', 'com_other'),
          ]}
          onClose={vi.fn()}
          onSave={vi.fn()}
        />
      </Provider>
    )

    // Select ẩn của CabinetSearchSelect liệt kê đúng danh sách tủ được truyền vào
    const options = Array.from(document.querySelectorAll('option')).map((o) => o.value)
    expect(options).toEqual(expect.arrayContaining(['cab_a', 'cab_b']))
    expect(options).not.toContain('cab_x')
  })
})
