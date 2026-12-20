import { configureStore } from '@reduxjs/toolkit'
import { fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import mapReducer, { fetchPoleDetailSuccess } from '../../feature/map/mapSlice'
import faultReducer, { fetchFaultListSuccess, faultFilterKey } from '../../feature/faults/faultSlice'
import { PoleQuickViewModal } from '../../pages/work-schedule/components/PoleQuickViewModal'

describe('PoleQuickViewModal', () => {
  it('hiện trạng thái đèn, sự cố mở và đóng được', async () => {
    const store = configureStore({ reducer: { map: mapReducer, faults: faultReducer } })
    const onClose = vi.fn()
    render(
      <Provider store={store}>
        <MemoryRouter>
          <PoleQuickViewModal poleId="POLE-0001" poleCode="H275A-08" onClose={onClose} />
        </MemoryRouter>
      </Provider>
    )
    expect(screen.getByText('Đang tải thông tin cột...')).toBeTruthy()
    store.dispatch(
      fetchPoleDetailSuccess({
        pole_id: 'POLE-0001',
        segment_id: null,
        segment_name: 'Đường 1',
        commune_id: null,
        location: {},
        current_status: { fixture_status: 'out' },
        luminance_baselines: [],
        luminance_history: [],
        runtime_history: [],
        open_faults: [{ fault_id: 'FAULT-0001', fault_type: 'lamp_out' }],
        recent_frames: [],
      })
    )
    expect(await screen.findByText('Đèn: Đèn tắt')).toBeTruthy()
    expect(screen.getByText('Sự cố đang mở (1)')).toBeTruthy()
    expect(screen.getByText('Chưa có GPS')).toBeTruthy()
    const key = 'quick-pole-repairs:POLE-0001'
    store.dispatch(
      fetchFaultListSuccess({
        key,
        filterKey: faultFilterKey({
          pole_id: 'POLE-0001',
          status: 'resolved,verified',
          sort: '-detected_at',
          page: 1,
          page_size: 3,
        }),
        total: 5,
        faults: [
          {
            fault_id: 'FAULT-0002',
            fault_type: 'lamp_dim',
            fault_status: 'verified',
            work_order_id: 'WO-0009',
            location: {},
            allowed_actions: [],
            needs_inspection: false,
          },
        ],
      })
    )
    expect(await screen.findByText('Lịch sử sửa chữa (5)')).toBeTruthy()
    expect(screen.getByText(/WO-0009/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Đóng'))
    expect(onClose).toHaveBeenCalled()
  })
})
