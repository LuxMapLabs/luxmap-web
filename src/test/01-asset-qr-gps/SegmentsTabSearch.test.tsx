import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { SegmentsTab } from '../../pages/assets/components/segments/SegmentsTab'
import type { SegmentListItem } from '../../types/assets/segments'

describe('Tìm kiếm tuyến đường', () => {
  it('khớp mã hiển thị và tên không dấu khi mã nội bộ khác mã hiển thị', () => {
    const segment: SegmentListItem = {
      segment_id: 'SEG-001',
      external_ref: 'osm-way-12345',
      segment_name: 'Hẻm 275',
      road_class: 'inter_commune',
      length_m: null,
      commune_id: 'COM-001',
      commune_name: null,
      data_source: 'field',
      pole_count: 0,
      has_geometry: false,
      updated_at: '2026-12-17T00:00:00Z',
    }
    render(
      <Provider store={configureStore({ reducer: rootReducer })}>
        <SegmentsTab segments={[segment]} onAddSegment={vi.fn()} onUpdateSegment={vi.fn()} />
      </Provider>
    )

    const search = screen.getByPlaceholderText(/Tìm theo mã hiển thị/)
    fireEvent.change(search, { target: { value: '  OSM-WAY-12345  ' } })
    expect(screen.getByText('Hẻm 275')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'hem 275' } })
    expect(screen.getByText('osm-way-12345')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'SEG-001' } })
    expect(screen.queryByText('osm-way-12345')).not.toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'COM-001' } })
    expect(screen.queryByText('osm-way-12345')).not.toBeInTheDocument()
  })
})
