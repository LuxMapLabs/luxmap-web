import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

const { get, html2canvas, toast } = vi.hoisted(() => ({
  get: vi.fn(),
  html2canvas: vi.fn(),
  toast: { loading: vi.fn(() => 'toast-1'), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))
vi.mock('../../config/apiClient', () => ({ apiClient: { get }, default: { get } }))
vi.mock('html2canvas', () => ({ default: html2canvas }))
vi.mock('sonner', () => ({ toast }))

import rootReducer from '../../redux/rootReducer'
import reportsSaga from '../../feature/reports/reportsSaga'
import SuperiorReportsPage from '../../pages/reports/SuperiorReportsPage'

const now = new Date().toISOString()
const orders = [
  { work_order_id: 'WO-1', title: 'Sửa đèn Lê Lợi', task_kind: 'repair', closed_at: now },
  { work_order_id: 'WO-2', title: 'Sửa đèn Nguyễn Huệ', task_kind: 'repair', closed_at: now },
]

const renderPage = () => {
  const saga = createSagaMiddleware()
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(saga),
  })
  saga.run(reportsSaga)
  render(
    <Provider store={store}>
      <SuperiorReportsPage />
    </Provider>
  )
}
const viewButtons = () => screen.queryAllByRole('button', { name: /^Xem báo cáo / }).map((b) => b.getAttribute('aria-label'))
const shows = (...ids: string[]) =>
  waitFor(() => expect([...new Set(viewButtons())].sort()).toEqual(ids.map((id) => `Xem báo cáo ${id}`)))

beforeEach(() => {
  vi.clearAllMocks()
  get.mockImplementation(async (url: string) => {
    if (url === '/work-orders') return { data: { items: orders } }
    if (url === '/assets/segments') return { data: { items: [] } }
    if (url.includes('/thumbnail')) throw new Error('500')
    if (url.endsWith('/evidence')) {
      return { data: { items: [{ evidence_id: 'EV-1', kind: 'after', pole_id: 'P1', original_url: '/EV-1' }], total: 1 } }
    }
    if (url.endsWith('/poles')) return { data: { items: [], total: 0 } }
    return { data: { ...orders.find((o) => url.endsWith(`/${o.work_order_id}`)), faults: [{ pole_id: 'P1' }] } }
  })
})

describe('Trang báo cáo nghiệm thu', () => {
  it('tải lại khi đang tìm rồi xóa ô tìm thì vẫn đủ báo cáo', async () => {
    renderPage()
    await shows('WO-1', 'WO-2')

    const search = screen.getByPlaceholderText('Tìm mã lệnh, tuyến đường, quản lý...')
    fireEvent.change(search, { target: { value: 'lê lợi' } })
    await shows('WO-1')

    const listCalls = () => get.mock.calls.filter(([url]) => url === '/work-orders').length
    const before = listCalls()
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới danh sách' }))
    await waitFor(() => expect(listCalls()).toBe(before + 1))
    await shows('WO-1')

    fireEvent.change(search, { target: { value: '' } })
    await shows('WO-1', 'WO-2')
  })

  it('xuất nhanh mà ảnh tải lỗi thì báo lỗi, không tạo file thiếu ảnh', async () => {
    renderPage()
    await shows('WO-1', 'WO-2')

    fireEvent.click(screen.getAllByRole('button', { name: 'Xuất PDF WO-1' })[0])

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Không thể xuất file PDF, vui lòng thử lại', { id: 'toast-1' }))
    expect(get).toHaveBeenCalledWith('/evidence/EV-1/thumbnail', expect.anything())
    expect(html2canvas).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })
})
