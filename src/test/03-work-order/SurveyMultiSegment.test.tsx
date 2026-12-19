import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { WorkSchedulePage } from '../../pages/work-schedule/WorkSchedulePage'
import { createWorkOrderRequest } from '../../feature/work-schedule/workScheduleSlice'
import rootReducer from '../../redux/rootReducer'
import { CreateManualModal } from '../../pages/work-schedule/components/CreateManualModal'
import type { WorkOrderAssignee } from '../../types/workorders/orders'
import type { SegmentListItem } from '../../types/assets/segments'
import type { PoleListItem } from '../../types/assets/poles'

vi.mock('../../hooks/work-schedule/usePoleQrLabelsPdf', () => ({
  usePoleQrLabelsPdf: () => ({ generate: vi.fn(), isGenerating: false }),
}))

const segments = ['A', 'B', 'C', 'X'].map((id, i) => ({
  segment_id: `SEG-${id}`, segment_name: `Tuyến ${id}`,
  commune_id: id === 'X' ? 'OTHER' : 'COM-1', pole_count: [100, 42, 10, 20][i],
  length_m: [2200, 1800, null, 1000][i],
})) as SegmentListItem[]
const poles = segments.map((s, i) => ({
  pole_id: `P-${i}`, segment_id: s.segment_id,
  location: { lat: 10 + i * 0.001, lng: 106.5 },
})) as PoleListItem[]

const setup = (data = segments) => {
  const initial = rootReducer(undefined, { type: '@@INIT' })
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: { ...initial, assets: { ...initial.assets, segments: data, poles, assetsLoaded: true } },
  })
  const onSubmit = vi.fn()
  render(<Provider store={store}>
    <CreateManualModal isOpen assignees={[{ user_id: 'U-1', full_name: 'Kỹ sư A' } as WorkOrderAssignee]} onClose={vi.fn()} onSubmit={onSubmit} />
  </Provider>)
  return onSubmit
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: '+ Tạo sự vụ' }))
afterEach(cleanup)

describe('Khảo sát nhiều tuyến', () => {
  it('hiện picker ngay dưới tuyến, badge trung tính, tổng và payload đầy đủ; không cảnh báo dù hơn 100 cột', () => {
    const onSubmit = setup()
    expect(screen.getByRole('radio', { name: '3 km' })).toHaveProperty('checked', true)
    expect(screen.getByText('1 tuyến · 100 cột · 2,2 km')).toBeTruthy()
    const add = screen.getByRole('button', { name: 'Thêm tuyến Tuyến B' })
    expect(within(add).getByText('42 cột · 1,8 km').className).toContain('bg-blue-50')
    expect(screen.queryByRole('button', { name: 'Thêm tuyến Tuyến X' })).toBeNull()
    fireEvent.click(add)
    expect(screen.getByLabelText('Bỏ tuyến Tuyến B')).toBeTruthy()
    expect(screen.getByText('2 tuyến · 142 cột · 4,0 km')).toBeTruthy()
    expect(screen.queryByText(/Phiếu lớn:|Cân nhắc tách phiếu/)).toBeNull()
    expect(screen.queryByText(/Chọn tất cả/)).toBeNull()
    submit()
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({
      initPhase: 'survey', segmentIds: ['SEG-A', 'SEG-B'], title: 'Khảo sát đêm: Tuyến A, Tuyến B',
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tuyến Tuyến C' }))
    expect(screen.getByText('3 tuyến · 152 cột · 4,0 km')).toBeTruthy()
    submit()
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({
      segmentIds: ['SEG-A', 'SEG-B', 'SEG-C'], title: 'Khảo sát đêm: Tuyến A, Tuyến B +1 tuyến',
    }))
  })

  it('bỏ chip và đổi tuyến chính reset tuyến thêm; một tuyến giữ tiêu đề cũ', () => {
    const onSubmit = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tuyến Tuyến B' }))
    fireEvent.click(screen.getByLabelText('Bỏ tuyến Tuyến B'))
    expect(screen.getByText('1 tuyến · 100 cột · 2,2 km')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tuyến Tuyến B' }))
    fireEvent.change(screen.getByLabelText('Tuyến đường'), { target: { value: 'Tuyến C (SEG-C)' } })
    expect(screen.queryByLabelText('Bỏ tuyến Tuyến B')).toBeNull()
    expect(screen.getByText('1 tuyến · 10 cột')).toBeTruthy()
    submit()
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ segmentIds: ['SEG-C'], title: 'Khảo sát đêm tuyến Tuyến C' }))
  })

  it('chuyển giai đoạn rồi trở lại khảo sát bỏ tuyến thêm', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tuyến Tuyến B' }))
    const phase = screen.getByLabelText('Khởi động tại giai đoạn')
    fireEvent.change(phase, { target: { value: 'pole_gps_update' } })
    fireEvent.change(phase, { target: { value: 'survey' } })
    expect(screen.queryByLabelText('Bỏ tuyến Tuyến B')).toBeNull()
    expect(screen.getByText('1 tuyến · 100 cột · 2,2 km')).toBeTruthy()
  })

  it('trang lịch dispatch survey với commune_id và mọi segment_ids, tuyến chính trước', () => {
    const initial = rootReducer(undefined, { type: '@@INIT' })
    const store = configureStore({
      reducer: rootReducer,
      preloadedState: {
        ...initial,
        auth: { ...initial.auth, user: { user_id: 'USR-1', role: 'MaintenanceEngineer', commune_ids: ['COM-1'] } },
        assets: { ...initial.assets, segments, poles, assetsLoaded: true },
        workSchedule: {
          ...initial.workSchedule,
          assignees: [{ user_id: 'U-1', full_name: 'Kỹ sư A' } as WorkOrderAssignee],
        },
      },
    })
    const dispatch = vi.spyOn(store, 'dispatch')
    render(<Provider store={store}><MemoryRouter initialEntries={[
      { pathname: '/work-schedule' },
    ]}><WorkSchedulePage /></MemoryRouter></Provider>)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo sự vụ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tuyến Tuyến B' }))
    submit()
    const action = dispatch.mock.calls.map(([action]) => action).find(createWorkOrderRequest.match)
    expect(action?.payload.request).toMatchObject({
      task_kind: 'survey', commune_id: 'COM-1', segment_ids: ['SEG-A', 'SEG-B'],
    })
  })

  it('không gợi ý tuyến khi chưa xác định được xã của tuyến chính', () => {
    setup([{ ...segments[0], commune_id: null }, segments[1]])
    expect(screen.queryByRole('button', { name: 'Thêm tuyến Tuyến B' })).toBeNull()
  })

  it('empty state khảo sát không nhắc sự cố; có thể mở rộng bán kính', () => {
    setup([segments[0]])
    expect(screen.getByText('Không có tuyến nào trong vòng 3 km.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng bán kính' }))
    expect(screen.getByText('Không có tuyến nào trong vòng 5 km.')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Tất cả' }))
    expect(screen.getByText('Không còn tuyến nào có vị trí trong dữ liệu hiện có.')).toBeTruthy()
  })
})
