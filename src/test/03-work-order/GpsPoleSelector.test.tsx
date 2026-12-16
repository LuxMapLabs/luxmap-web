import { act } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { GpsPoleSelector } from '../../pages/work-schedule/components/GpsPoleSelector'
import { fetchBusyGpsPolesSuccess, fetchNoStatusPolesSuccess } from '../../feature/work-schedule/workScheduleSlice'
import type { PoleListItem } from '../../types/assets/poles'

const pole = (id: string, hasGps = true) =>
  ({
    pole_id: id,
    segment_id: 'SEG-001',
    location: hasGps ? { lat: 10, lng: 106 } : null,
  }) as unknown as PoleListItem

describe('GpsPoleSelector', () => {
  it('đưa cột chưa có GPS lên đầu, rồi đến cột chưa có trạng thái', () => {
    const base = rootReducer(undefined, { type: '@@init' })
    const store = configureStore({
      reducer: rootReducer,
      preloadedState: { ...base, assets: { ...base.assets, poles: [pole('POLE-1'), pole('POLE-2'), pole('POLE-3', false)] } },
    })
    render(
      <Provider store={store}>
        <GpsPoleSelector segmentId="SEG-001" selectedPoleIds={[]} onChange={() => {}} />
      </Provider>
    )
    act(() => {
      store.dispatch(fetchBusyGpsPolesSuccess([]))
      store.dispatch(fetchNoStatusPolesSuccess(['POLE-2']))
    })

    const rows = screen.getAllByText(/^POLE-/).map((el) => el.textContent)
    expect(rows).toEqual(['POLE-3', 'POLE-2', 'POLE-1'])
    expect(screen.getByRole('button', { name: /chưa có trạng thái \(1\)/ })).toBeTruthy()
    expect(screen.queryByText(/Tất cả cột trên tuyến đã có/)).toBeNull()
  })
})
