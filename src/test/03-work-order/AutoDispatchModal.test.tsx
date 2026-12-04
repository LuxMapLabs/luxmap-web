import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: {
    getAutoDispatchPreview: vi.fn(),
    getAssignees: vi.fn(),
    createBatchWorkOrders: vi.fn(),
  },
}))

vi.mock('../../feature/dashboard/dashboardAPI', () => ({
  fetchFaultsList: vi.fn(),
}))

import { toast } from 'sonner'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { fetchFaultsList } from '../../feature/dashboard/dashboardAPI'
import workScheduleReducer from '../../feature/work-schedule/workScheduleSlice'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { AutoDispatchModal } from '../../pages/work-schedule/components/AutoDispatchModal'
import type { AutoDispatchPreview, DispatchProposal } from '../../types/workorders/orders'
import type { FaultItem } from '../../types/faults/faults'

const proposal = (i: number, patch: Partial<DispatchProposal> = {}): DispatchProposal => ({
  task_kind: 'inspection',
  title: `Kiểm tra ca ${i}`,
  scheduled_date: '2099-01-10',
  due_date: '2099-01-10',
  assigned_to: null,
  fault_ids: [`FAULT-${i}`],
  pole_ids: [],
  segment_id: 'SEG-001',
  segment_name: 'Tuyến A',
  note: 'Phân lịch tự động',
  max_severity: 'medium',
  ...patch,
})

const preview = (proposals: DispatchProposal[], patch: Partial<AutoDispatchPreview> = {}): AutoDispatchPreview => ({
  start_date: '2099-01-10',
  fault_count: proposals.length,
  order_count: proposals.length,
  pole_target_count: 0,
  proposals,
  skipped: [],
  ...patch,
})

// Popup đọc dữ liệu từ store và tải bằng saga nên test chạy với store + saga thật (API vẫn giả lập)
const renderModal = () => {
  const sagaMiddleware = createSagaMiddleware()
  const store = configureStore({
    reducer: { workSchedule: workScheduleReducer },
    middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sagaMiddleware),
  })
  sagaMiddleware.run(workScheduleSaga)
  render(
    <Provider store={store}>
      <AutoDispatchModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} communeId="COM-001" />
    </Provider>
  )
}

beforeEach(() => {
  vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockReset()
  vi.mocked(workScheduleAPI.createBatchWorkOrders).mockReset()
  vi.mocked(workScheduleAPI.getAssignees).mockResolvedValue({ items: [] } as never)
  vi.mocked(fetchFaultsList).mockResolvedValue([])
  vi.mocked(toast.error).mockReset()
})

describe('AutoDispatchModal — 3 loại lịch', () => {
  it('mặc định chỉ xin đề xuất Kiểm tra; tích thêm Sửa chữa thì gửi lại cả hai loại', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(preview([proposal(1)]))
    renderModal()
    await waitFor(() =>
      expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenCalledWith({
        commune_id: 'COM-001',
        task_kinds: ['inspection'],
      })
    )
    await screen.findByText('Kiểm tra ca 1')
    fireEvent.click(screen.getByRole('button', { name: 'Sửa chữa' }))
    await waitFor(() =>
      expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenLastCalledWith({
        commune_id: 'COM-001',
        task_kinds: ['inspection', 'repair'],
      })
    )
  })

  it('ca cập nhật vị trí: không có nhãn mức nghiêm trọng, hiện số cột cần định vị', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(
      preview([
        proposal(1, {
          task_kind: 'pole_gps_update',
          title: 'Cập nhật vị trí 2 cột - Tuyến A',
          fault_ids: [],
          pole_ids: ['POLE-0001', 'POLE-0002'],
          max_severity: null as never,
        }),
      ])
    )
    renderModal()
    expect(await screen.findByText('2 cột cần định vị')).toBeTruthy()
    expect(screen.queryByText('ℹ️ Tiêu chuẩn')).toBeNull()
  })

  it('hiện mục không phân được kèm lý do tiếng Việt', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(
      preview([proposal(1)], {
        skipped: [{ task_kind: 'pole_gps_update', pole_id: 'POLE-0099', fault_id: null, reason: 'POLE_SEGMENT_REQUIRED' }],
      })
    )
    renderModal()
    fireEvent.click(await screen.findByText(/Không phân được \(1\)/))
    expect(screen.getByText('POLE-0099')).toBeTruthy()
    expect(screen.getByText('Cột chưa gắn tuyến đường')).toBeTruthy()
  })

  it('cảnh báo ca sửa chữa có sự cố IoT đã tự phục hồi', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(
      preview([proposal(1, { task_kind: 'repair', fault_ids: ['FAULT-7'] })])
    )
    vi.mocked(fetchFaultsList).mockResolvedValue([
      { fault_id: 'FAULT-7', recovered_at: '2099-01-01T00:00:00Z', location: {}, allowed_actions: [], needs_inspection: false } as FaultItem,
    ])
    renderModal()
    expect(await screen.findByText('1 sự cố đã tự phục hồi')).toBeTruthy()
  })

  it('60 đề xuất: tạo theo 2 lô, lô 2 lỗi thì báo đã tạo 50/60', async () => {
    const many = Array.from({ length: 60 }, (_, i) => proposal(i + 1))
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(preview(many))
    vi.mocked(workScheduleAPI.createBatchWorkOrders)
      .mockResolvedValueOnce({ count: 50 })
      .mockRejectedValueOnce({ response: { data: { error: { code: 'FAULT_ALREADY_IN_WORK_ORDER', details: {} } } } })
    renderModal()
    fireEvent.click(await screen.findByText('Phê duyệt (60 ca)'))
    await waitFor(() => expect(workScheduleAPI.createBatchWorkOrders).toHaveBeenCalledTimes(2))
    expect(vi.mocked(workScheduleAPI.createBatchWorkOrders).mock.calls[0][0]).toHaveLength(50)
    expect(vi.mocked(workScheduleAPI.createBatchWorkOrders).mock.calls[1][0]).toHaveLength(10)
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('Đã tạo 50/60 ca')
  }, 20000) // 60 thẻ ca (mỗi thẻ có DatePicker, ô ghi chú) render chậm khi máy bận
})

describe('AutoDispatchModal — chọn ca và giữ chỉnh sửa', () => {
  it('bỏ chọn một ca: chỉ gửi các ca đang chọn, ca còn lại vẫn ở popup', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(
      preview([proposal(1), proposal(2), proposal(3)])
    )
    vi.mocked(workScheduleAPI.createBatchWorkOrders).mockResolvedValue({ count: 2 })
    renderModal()
    fireEvent.click(await screen.findByLabelText('Chọn ca Kiểm tra ca 2'))
    fireEvent.click(screen.getByText('Phê duyệt (2 ca)'))
    await waitFor(() => expect(workScheduleAPI.createBatchWorkOrders).toHaveBeenCalledTimes(1))
    const sent = vi.mocked(workScheduleAPI.createBatchWorkOrders).mock.calls[0][0]
    expect(sent.map((i) => i.title)).toEqual(['Kiểm tra ca 1', 'Kiểm tra ca 3'])
    await waitFor(() => expect(screen.queryByText('Kiểm tra ca 1')).toBeNull())
    expect(screen.getByText('Kiểm tra ca 2')).toBeTruthy()
  })

  it('đổi loại lịch: chỉ tải lại đề xuất, giữ ghi chú đã sửa', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(preview([proposal(1)]))
      .mockResolvedValueOnce(preview([proposal(1), proposal(2, { task_kind: 'repair' })]))
    renderModal()
    await screen.findByText('Kiểm tra ca 1')
    const note = screen.getAllByPlaceholderText('Ghi chú cho kỹ sư...')[0]
    fireEvent.change(note, { target: { value: 'Mang thêm thang' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sửa chữa' }))
    await screen.findByText('Kiểm tra ca 2')
    expect(screen.getAllByPlaceholderText('Ghi chú cho kỹ sư...')[0]).toHaveProperty('value', 'Mang thêm thang')
    expect(workScheduleAPI.getAssignees).toHaveBeenCalledTimes(1)
    expect(fetchFaultsList).toHaveBeenCalledTimes(1)
  })
})

describe('AutoDispatchModal — lỗi tải đề xuất', () => {
  it('lần tải đầu thất bại: hiện lỗi + nút Tải lại (không quay mãi); bấm tải lại thì hiện ca', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(preview([proposal(1)]))
    renderModal()
    expect(await screen.findByText('Không tải được đề xuất phân lịch')).toBeTruthy()
    expect(screen.queryByText(/Đang tính toán gom cụm/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(await screen.findByText('Kiểm tra ca 1')).toBeTruthy()
    expect(screen.queryByText('Không tải được đề xuất phân lịch')).toBeNull()
  })

  it('đổi loại lịch bị lỗi: giữ danh sách cũ và báo lỗi kèm nút Tải lại', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(preview([proposal(1)]))
      .mockRejectedValueOnce(new Error('network'))
    renderModal()
    await screen.findByText('Kiểm tra ca 1')
    fireEvent.click(screen.getByRole('button', { name: 'Sửa chữa' }))
    expect(await screen.findByText(/Không tính lại được đề xuất/)).toBeTruthy()
    expect(screen.getByText('Kiểm tra ca 1')).toBeTruthy()
  })
})
