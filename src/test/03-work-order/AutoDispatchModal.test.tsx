import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: {
    getAutoDispatchPreview: vi.fn(),
    getAutoDispatchKindCounts: vi.fn(),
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
  assigned_to: 'USR-1',
  assigned_to_name: 'Nguyễn Văn Huy',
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
  vi.mocked(workScheduleAPI.getAutoDispatchKindCounts).mockResolvedValue({ inspection: 1, repair: 2, pole_gps_update: 3 })
  vi.mocked(workScheduleAPI.getAssignees).mockResolvedValue({ items: [] })
  vi.mocked(fetchFaultsList).mockResolvedValue([])
  vi.mocked(toast.error).mockReset()
})

describe('AutoDispatchModal — 3 loại lịch', () => {
  it('hiện sẵn số ca của cả ba loại trên tab', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(preview([proposal(1)]))
    renderModal()

    await screen.findByText('Kiểm tra ca 1')
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Sửa chữa' }).closest('label')?.textContent).toContain('2')
    })
    expect(screen.getByRole('radio', { name: 'Cập nhật vị trí và trạng thái đèn' }).closest('label')?.textContent).toContain('3')
    expect(workScheduleAPI.getAutoDispatchKindCounts).toHaveBeenCalledWith({
      commune_id: 'COM-001',
      task_kinds: ['inspection', 'repair', 'pole_gps_update'],
    })
  })

  it('mặc định Kiểm tra, luôn chọn một loại và chỉ tải đề xuất cho loại đang chọn', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(preview([proposal(1)]))
      .mockResolvedValueOnce(preview([proposal(2, { task_kind: 'repair', title: 'Sửa chữa ca 2' })]))
      .mockResolvedValueOnce(preview([]))
    renderModal()

    expect(screen.getByRole('radio', { name: 'Kiểm tra' })).toHaveProperty('checked', true)
    await screen.findByText('Kiểm tra ca 1')
    expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenCalledWith({
      commune_id: 'COM-001',
      task_kinds: ['inspection'],
    })

    fireEvent.click(screen.getByRole('radio', { name: 'Kiểm tra' }))
    expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('radio', { name: 'Sửa chữa' }))
    await screen.findByText('Sửa chữa ca 2')
    expect(screen.getByRole('radio', { checked: true })).toBe(screen.getByRole('radio', { name: 'Sửa chữa' }))
    expect(screen.queryByText('Kiểm tra ca 1')).toBeNull()
    expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenLastCalledWith({
      commune_id: 'COM-001',
      task_kinds: ['repair'],
    })

    fireEvent.click(screen.getByRole('radio', { name: 'Cập nhật vị trí và trạng thái đèn' }))
    expect(await screen.findByText('Không có ca cập nhật vị trí được đề xuất.')).toBeTruthy()
    expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenLastCalledWith({
      commune_id: 'COM-001',
      task_kinds: ['pole_gps_update'],
    })
    expect(workScheduleAPI.getAssignees).toHaveBeenCalledTimes(1)
    expect(fetchFaultsList).toHaveBeenCalledTimes(1)
  })

  it('ca cập nhật vị trí hiện số cột cần định vị', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(preview([]))
      .mockResolvedValueOnce(preview([
        proposal(1, {
          task_kind: 'pole_gps_update',
          title: 'Cập nhật vị trí và trạng thái đèn 2 cột - Tuyến A',
          fault_ids: [],
          pole_ids: ['POLE-0001', 'POLE-0002'],
          max_severity: undefined,
        }),
      ]))
    renderModal()
    await screen.findByText('Không có ca kiểm tra được đề xuất.')
    fireEvent.click(screen.getByRole('radio', { name: 'Cập nhật vị trí và trạng thái đèn' }))
    expect(await screen.findByText('2 cột cần định vị')).toBeTruthy()
    expect(screen.queryByText('Tiêu chuẩn')).toBeNull()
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
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(preview([]))
      .mockResolvedValueOnce(preview([proposal(1, { task_kind: 'repair', fault_ids: ['FAULT-7'] })]))
    vi.mocked(fetchFaultsList).mockResolvedValue([
      { fault_id: 'FAULT-7', recovered_at: '2099-01-01T00:00:00Z', location: {}, allowed_actions: [], needs_inspection: false } as FaultItem,
    ])
    renderModal()
    await screen.findByText('Không có ca kiểm tra được đề xuất.')
    fireEvent.click(screen.getByRole('radio', { name: 'Sửa chữa' }))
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
  }, 20000)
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

  it('hiện sẵn ghi chú và giữ chỉnh sửa khi hủy đổi loại', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(preview([proposal(1)]))
      .mockResolvedValueOnce(preview([]))
      .mockResolvedValueOnce(preview([proposal(1)]))
    renderModal()

    const note = await screen.findByPlaceholderText('Ghi chú cho kỹ sư...')
    fireEvent.change(note, { target: { value: 'Mang thêm thang' } })

    const repair = () => screen.getByRole('radio', { name: 'Sửa chữa' })
    fireEvent.click(repair())
    expect(screen.getByText('Đổi loại sẽ mất các thay đổi chưa duyệt')).toBeTruthy()
    expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenCalledTimes(1)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Huỷ' }))
    expect(screen.getByRole('radio', { checked: true })).toBe(screen.getByRole('radio', { name: 'Kiểm tra' }))
    expect(note).toHaveProperty('value', 'Mang thêm thang')

    fireEvent.click(repair())
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Đổi loại' }))
    await screen.findByText('Không có ca sửa chữa được đề xuất.')
    fireEvent.click(screen.getByRole('radio', { name: 'Kiểm tra' }))
    expect(await screen.findByPlaceholderText('Ghi chú cho kỹ sư...')).not.toHaveProperty('value', 'Mang thêm thang')
  })

  it('xác nhận loại ca riêng lẻ và hàng loạt, giữ lựa chọn khi quay lại loại cũ', async () => {
    const inspection = preview([proposal(1), proposal(2), proposal(3)])
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(inspection)
      .mockResolvedValueOnce(preview([]))
      .mockResolvedValueOnce(inspection)
    renderModal()

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn ca Kiểm tra ca 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Loại bỏ ca Kiểm tra ca 1' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Huỷ' }))
    expect(screen.getByText('Kiểm tra ca 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Loại bỏ ca Kiểm tra ca 1' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Loại bỏ' }))
    expect(screen.queryByText('Kiểm tra ca 1')).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'Sửa chữa' }))
    await screen.findByText('Không có ca sửa chữa được đề xuất.')
    fireEvent.click(screen.getByRole('radio', { name: 'Kiểm tra' }))
    const unchecked = await screen.findByRole('checkbox', { name: 'Chọn ca Kiểm tra ca 2' })
    expect(unchecked).toHaveProperty('checked', false)
    expect(screen.queryByText('Kiểm tra ca 1')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Loại bỏ (1)' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Loại bỏ' }))
    expect(screen.queryByText('Kiểm tra ca 3')).toBeNull()
    expect(screen.getByText('Kiểm tra ca 2')).toBeTruthy()
    expect(workScheduleAPI.createBatchWorkOrders).not.toHaveBeenCalled()
  })

})

describe('AutoDispatchModal — kỹ sư phụ trách', () => {
  const picker = () => screen.findByRole('combobox', { name: 'Kỹ sư phụ trách' }) as Promise<HTMLSelectElement>
  const labels = (select: HTMLSelectElement) => [...select.options].map((o) => o.text)

  beforeEach(() => {
    vi.mocked(workScheduleAPI.getAssignees).mockResolvedValue({
      items: [
        { user_id: 'USR-2', full_name: 'Ngô Minh Hoàng' },
        { user_id: 'USR-1', full_name: 'Nguyễn Văn Huy' },
      ],
    })
    vi.mocked(workScheduleAPI.createBatchWorkOrders).mockResolvedValue({ count: 1 })
  })

  it('mặc định là kỹ sư hệ thống đề xuất, đổi người rồi quay lại được, không có mục Chưa gán', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(preview([proposal(1)]))
    renderModal()
    const select = await picker()
    expect(select.value).toBe('USR-1')
    expect(labels(select)).toEqual([
      'Hệ thống đề xuất: Nguyễn Văn Huy, 1 ca đề xuất/ngày',
      'Ngô Minh Hoàng, 1 ca đề xuất/ngày',
    ])

    fireEvent.change(select, { target: { value: 'USR-2' } })
    expect(select.value).toBe('USR-2')
    expect(labels(select)[0]).toContain('Hệ thống đề xuất: Nguyễn Văn Huy')

    fireEvent.change(select, { target: { value: 'USR-1' } })
    fireEvent.click(screen.getByText('Phê duyệt (1 ca)'))
    await waitFor(() => expect(workScheduleAPI.createBatchWorkOrders).toHaveBeenCalledTimes(1))
    expect(vi.mocked(workScheduleAPI.createBatchWorkOrders).mock.calls[0][0][0].assigned_to).toBe('USR-1')
  })

  it('hệ thống không chọn được ai: báo lý do và khoá phê duyệt đến khi chọn kỹ sư', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview).mockResolvedValue(
      preview([proposal(1, { assigned_to: null, assigned_to_name: null, unassigned_reason: 'SEARCH_LIMIT_EXCEEDED' })])
    )
    renderModal()
    const select = await picker()
    const approve = screen.getByRole('button', { name: 'Phê duyệt (1 ca)' }) as HTMLButtonElement
    expect(select.selectedOptions[0].text).toBe('Chọn kỹ sư')
    expect(screen.getByText('Kỹ sư trong xã đã kín lịch')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('1 ca chưa có kỹ sư')
    expect(approve.disabled).toBe(true)

    // Bỏ chọn ca thì không còn chặn vì thiếu kỹ sư
    fireEvent.click(screen.getByLabelText('Chọn ca Kiểm tra ca 1'))
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByLabelText('Chọn ca Kiểm tra ca 1'))

    fireEvent.change(select, { target: { value: 'USR-2' } })
    expect(labels(select)).not.toContain('Chọn kỹ sư')
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(approve)
    await waitFor(() => expect(workScheduleAPI.createBatchWorkOrders).toHaveBeenCalledTimes(1))
    expect(vi.mocked(workScheduleAPI.createBatchWorkOrders).mock.calls[0][0][0].assigned_to).toBe('USR-2')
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

  it('đổi loại lịch bị lỗi: ẩn ca cũ và tải lại đúng loại đang chọn', async () => {
    vi.mocked(workScheduleAPI.getAutoDispatchPreview)
      .mockResolvedValueOnce(preview([proposal(1)]))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(preview([]))
    renderModal()
    await screen.findByText('Kiểm tra ca 1')
    fireEvent.click(screen.getByRole('radio', { name: 'Sửa chữa' }))
    expect(await screen.findByText('Không tải được đề xuất phân lịch')).toBeTruthy()
    expect(screen.queryByText('Kiểm tra ca 1')).toBeNull()
    expect((screen.getByRole('button', { name: 'Phê duyệt (0 ca)' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(await screen.findByText('Không có ca sửa chữa được đề xuất.')).toBeTruthy()
    expect(workScheduleAPI.getAutoDispatchPreview).toHaveBeenLastCalledWith({
      commune_id: 'COM-001',
      task_kinds: ['repair'],
    })
  })
})
