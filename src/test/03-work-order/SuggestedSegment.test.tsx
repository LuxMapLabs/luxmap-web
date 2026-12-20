import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import createSagaMiddleware from 'redux-saga'
import rootReducer from '../../redux/rootReducer'
import { CreateManualModal } from '../../pages/work-schedule/components/CreateManualModal'
import { fetchSuggestedSegmentsSuccess } from '../../feature/work-schedule/workScheduleSlice'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import type { SegmentListItem } from '../../types/assets/segments'
import type { SchedulingSuggestionItem } from '../../types/workorders/orders'
import type { TaskKind } from '../../types/common/enums'

vi.mock('../../hooks/work-schedule/usePoleQrLabelsPdf', () => ({
  usePoleQrLabelsPdf: () => ({ generate: vi.fn(), isGenerating: false }),
}))

const segments = ['A', 'B', 'C'].map((id) => ({
  segment_id: `SEG-${id}`,
  segment_name: `Tuyến ${id}`,
  commune_id: 'COM-1',
})) as SegmentListItem[]

// Không chạy saga: gợi ý "về" khi test tự dispatch kết quả
const setup = (phase: TaskKind) => {
  const initial = rootReducer(undefined, { type: '@@INIT' })
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: { ...initial, assets: { ...initial.assets, segments, poles: [], assetsLoaded: true } },
  })
  render(
    <Provider store={store}>
      <CreateManualModal isOpen initialPhase={phase} assignees={[]} onClose={vi.fn()} onSubmit={vi.fn()} />
    </Provider>
  )
  const arrive = (kind: 'missing_gps' | 'survey_needed', segmentIds: string[]) =>
    act(() => {
      store.dispatch(fetchSuggestedSegmentsSuccess({ kind, segmentIds }))
    })
  return { arrive }
}

const routeSelect = () => screen.getByLabelText('Tuyến đường') as HTMLSelectElement
const optionNames = () => Array.from(routeSelect().options).map((o) => o.textContent)

afterEach(cleanup)

describe('Tạo sự vụ — chọn sẵn tuyến theo loại phiếu', () => {
  it('Cập nhật vị trí: chọn tuyến nhiều cột thiếu GPS nhất, đưa tuyến có việc lên đầu', () => {
    const { arrive } = setup('pole_gps_update')
    expect(routeSelect().value).toBe('Tuyến A (SEG-A)')

    arrive('missing_gps', ['SEG-B', 'SEG-C', 'SEG-C'])
    expect(routeSelect().value).toBe('Tuyến C (SEG-C)')
    expect(optionNames()).toEqual([
      'Tuyến B (SEG-B), 1 cột thiếu GPS',
      'Tuyến C (SEG-C), 2 cột thiếu GPS',
      'Tuyến A (SEG-A)',
    ])
  })

  it('Khảo sát: chọn tuyến theo cột chưa có trạng thái; gợi ý của loại khác bị bỏ', () => {
    const { arrive } = setup('survey')
    arrive('missing_gps', ['SEG-C'])
    expect(routeSelect().value).toBe('Tuyến A (SEG-A)')

    arrive('survey_needed', ['SEG-B'])
    expect(routeSelect().value).toBe('Tuyến B (SEG-B)')
    expect(screen.getByRole('option', { name: 'Tuyến B (SEG-B), 1 cột chưa có trạng thái' })).toBeTruthy()
  })

  it('Quản lý đã tự chọn tuyến thì không ghi đè', () => {
    const { arrive } = setup('pole_gps_update')
    fireEvent.change(routeSelect(), { target: { value: 'Tuyến B (SEG-B)' } })

    arrive('missing_gps', ['SEG-C'])
    expect(routeSelect().value).toBe('Tuyến B (SEG-B)')
  })

  it('Gọi API gợi ý qua saga rồi chọn tuyến theo kết quả', async () => {
    const spy = vi
      .spyOn(workScheduleAPI, 'getReadySuggestionItems')
      .mockResolvedValue([{ segment_id: 'SEG-C' }, { segment_id: null }] as SchedulingSuggestionItem[])
    const sagaMiddleware = createSagaMiddleware()
    const initial = rootReducer(undefined, { type: '@@INIT' })
    const store = configureStore({
      reducer: rootReducer,
      preloadedState: { ...initial, assets: { ...initial.assets, segments, poles: [], assetsLoaded: true } },
      middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }).concat(sagaMiddleware),
    })
    sagaMiddleware.run(workScheduleSaga)
    render(
      <Provider store={store}>
        <CreateManualModal isOpen initialPhase="pole_gps_update" assignees={[]} onClose={vi.fn()} onSubmit={vi.fn()} />
      </Provider>
    )

    await waitFor(() => expect(routeSelect().value).toBe('Tuyến C (SEG-C)'))
    expect(spy).toHaveBeenCalledWith('missing_gps')
    spy.mockRestore()
  })

  it('Không có cột nào đang chờ thì giữ tuyến mặc định', () => {
    const { arrive } = setup('pole_gps_update')
    arrive('missing_gps', [])
    expect(routeSelect().value).toBe('Tuyến A (SEG-A)')
  })
})
