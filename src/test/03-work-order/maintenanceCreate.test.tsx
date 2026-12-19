import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import rootReducer, { type RootState } from '../../redux/rootReducer'
import assetSaga from '../../feature/assets/assetSaga'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { WorkSchedulePage } from '../../pages/work-schedule/WorkSchedulePage'
import { CreateScheduleDialog } from '../../pages/work-schedule/components/CreateScheduleDialog'
import type { CreateSchedulePrefill } from '../../utils/work-schedule/createSchedule'
import { maintenancePickBlock } from '../../utils/assets/maintenanceWorkOrder'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'

// Dựng cả trang Lịch nên chậm khi chạy song song với toàn bộ test
vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 5_000 })

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../config/apiClient', () => ({ default: http, apiClient: http }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

const cabA: MaintenanceDueItem = {
  asset_kind: 'cabinet',
  asset_id: 'CAB-001',
  commune_id: 'COM-001',
  maintenance_status: 'overdue',
  next_maintenance_due: '2026-07-10',
  active_maintenance_work_order_id: null,
}
const node: MaintenanceDueItem = { ...cabA, asset_kind: 'iot_node', asset_id: 'NODE-007', cabinet_id: 'CAB-001' }
const busy: MaintenanceDueItem = { ...cabA, asset_id: 'CAB-002', active_maintenance_work_order_id: 'WO-0123' }
const otherCommune: MaintenanceDueItem = { ...cabA, asset_id: 'CAB-900', commune_id: 'COM-002' }

let dueItems: MaintenanceDueItem[] = []

const DialogHost = ({ prefill }: { prefill: CreateSchedulePrefill }) => {
  const [isOpen, setIsOpen] = useState(true)
  return <CreateScheduleDialog isOpen={isOpen} prefill={prefill} onClose={() => setIsOpen(false)} />
}

/** Có `prefill` thì chỉ dựng form tạo phiếu (như Dashboard mở), không thì dựng cả trang Lịch */
const renderPage = (prefill?: CreateSchedulePrefill) => {
  const saga = createSagaMiddleware()
  const base = rootReducer(undefined, { type: '@@init' })
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: {
      ...base,
      auth: {
        ...base.auth,
        user: { user_id: 'USR-001', full_name: 'Quản lý A', role: 'manager', commune_ids: ['COM-001'] },
      },
    } as unknown as RootState,
    middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }).concat(saga),
  })
  saga.run(assetSaga)
  saga.run(workScheduleSaga)
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/work-schedule']}>
        {prefill ? <DialogHost prefill={prefill} /> : <WorkSchedulePage />}
      </MemoryRouter>
    </Provider>
  )
  return store
}

const prefill: CreateSchedulePrefill = {
  initialPhase: 'maintenance',
  initialTitle: 'Bảo dưỡng 2 tài sản',
  initialMaintenanceTargets: [
    { asset_kind: 'cabinet', asset_id: 'CAB-001' },
    { asset_kind: 'iot_node', asset_id: 'NODE-007' },
  ],
}

const submitButton = () => screen.getByRole('button', { name: '+ Tạo sự vụ' }) as HTMLButtonElement
const createCalls = () => http.post.mock.calls.filter(([url]) => url === '/work-orders')

/** Lịch tháng này có một phiếu bảo dưỡng tủ CAB-008 ở trạng thái cho trước */
const mockMaintenanceOrder = (woStatus: string) => {
  const original = http.get.getMockImplementation()!
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  http.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) =>
    url === '/work-orders'
      ? {
          data: {
            total: 1,
            items: [
              {
                work_order_id: 'WO-0076',
                case_id: 'WO-0076',
                task_kind: 'maintenance',
                title: 'Bảo dưỡng định kỳ',
                wo_status: woStatus,
                scheduled_date: today,
                due_date: today,
                asset_targets: [{ asset_kind: 'cabinet', asset_id: 'CAB-008' }],
              },
            ],
          },
        }
      : original(url, config)
  )
}

describe('maintenancePickBlock', () => {
  it('khoá tài sản đang có phiếu hoặc khác xã', () => {
    expect(maintenancePickBlock(busy, null)).toBe('Đang có phiếu WO-0123')
    expect(maintenancePickBlock(otherCommune, 'COM-001')).toContain('Khác xã')
    expect(maintenancePickBlock(cabA, 'COM-001')).toBeNull()
    expect(maintenancePickBlock(cabA, null)).toBeNull()
  })
})

describe('Tạo phiếu bảo dưỡng và xem phiếu trên Lịch làm việc', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dueItems = [cabA, node, busy, otherCommune]
    http.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === '/assets/maintenance-due') return { data: { total: dueItems.length, items: dueItems } }
      if (url === '/work-orders/assignees') {
        const communeId = config?.params?.commune_id
        return {
          data: {
            total: 1,
            items:
              communeId === 'COM-002'
                ? [{ user_id: 'USR-900', full_name: 'Kỹ sư xã 2' }]
                : [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }],
          },
        }
      }
      return { data: { total: 0, items: [] } }
    })
    http.post.mockResolvedValue({ data: { work_order_id: 'WO-0200' } })
  })

  it('mở với dữ liệu điền sẵn: gửi đúng body BE cho phép', async () => {
    renderPage(prefill)
    await waitFor(() => expect(submitButton().disabled).toBe(false))
    // Bảo dưỡng không có ô vật tư mang theo (BE không bắt buộc materials_note)
    expect(screen.queryByText(/vật tư mang theo/)).toBeNull()
    fireEvent.click(submitButton())
    await waitFor(() => expect(createCalls().length).toBe(1))

    const body = JSON.parse(JSON.stringify(createCalls()[0][1]))
    expect(body).not.toHaveProperty('materials_note')
    expect(body).toMatchObject({
      task_kind: 'maintenance',
      title: 'Bảo dưỡng 2 tài sản',
      assigned_to: 'USR-004',
      asset_targets: prefill.initialMaintenanceTargets,
    })
    // BE từ chối các khoá này với phiếu bảo dưỡng, kể cả khi rỗng
    for (const key of ['commune_id', 'segment_id', 'segment_ids', 'pole_ids', 'fault_ids']) {
      expect(body).not.toHaveProperty(key)
    }
    await waitFor(() => expect(screen.queryByText('Tạo sự vụ mới')).toBeNull())
  })

  it('đang gửi thì khoá nút: bấm hai lần chỉ tạo một phiếu', async () => {
    let finish: (value: unknown) => void = () => {}
    http.post.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    renderPage(prefill)
    await waitFor(() => expect(submitButton().disabled).toBe(false))
    fireEvent.click(submitButton())

    const sending = (await screen.findByRole('button', { name: 'Đang tạo sự vụ...' })) as HTMLButtonElement
    expect(sending.disabled).toBe(true)
    fireEvent.click(sending)
    finish({ data: { work_order_id: 'WO-0200' } })
    await waitFor(() => expect(screen.queryByText('Tạo sự vụ mới')).toBeNull())
    expect(createCalls().length).toBe(1)
  })

  it('BE báo tài sản vừa có phiếu khác: giữ form và nội dung, bỏ đúng tài sản đó', async () => {
    renderPage(prefill)
    await waitFor(() => expect(submitButton().disabled).toBe(false))
    fireEvent.change(screen.getByPlaceholderText(/Yêu cầu kiểm tra an toàn/), { target: { value: 'Mang thang' } })

    http.post.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error: {
            code: 'ASSET_ALREADY_IN_MAINTENANCE',
            details: { asset_kind: 'iot_node', asset_id: 'NODE-007', work_order_id: 'WO-0150' },
          },
        },
      },
    })
    dueItems = [cabA, { ...node, active_maintenance_work_order_id: 'WO-0150' }, busy]
    fireEvent.click(submitButton())

    await screen.findByText('Đang có phiếu WO-0150')
    const { toast } = await import('sonner')
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('NODE-007 đang có phiếu bảo dưỡng WO-0150'))
    expect(screen.getByDisplayValue('Bảo dưỡng 2 tài sản')).toBeTruthy()
    expect(screen.getByDisplayValue('Mang thang')).toBeTruthy()
    expect((screen.getByRole('checkbox', { name: 'Chọn CAB-001' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: 'Chọn NODE-007' }) as HTMLInputElement).checked).toBe(false)
  })

  it('khoá dòng đang có phiếu và dòng khác xã, kỹ sư theo xã của tài sản', async () => {
    renderPage({ initialPhase: 'maintenance' })
    const box = async (name: string) => (await screen.findByRole('checkbox', { name })) as HTMLInputElement

    expect((await box('Chọn CAB-002')).disabled).toBe(true)
    expect(submitButton().disabled).toBe(true)

    fireEvent.click(await box('Chọn CAB-900'))
    expect((await box('Chọn CAB-001')).disabled).toBe(true)
    await waitFor(() => expect(screen.getAllByText('Kỹ sư xã 2').length).toBeGreaterThan(0))
    expect(http.get).toHaveBeenCalledWith('/work-orders/assignees', { params: { commune_id: 'COM-002', page: 1 } })
  })

  it('thẻ trên lịch hiện đủ mã tài sản; popup phiếu đã báo cáo ẩn nút sửa / huỷ', async () => {
    mockMaintenanceOrder('done')
    renderPage()
    fireEvent.click(await screen.findByText(/Tủ CAB-008/))

    // Phiếu đã có báo cáo: ẩn hẳn hai nút không dùng được, nút Đóng đứng sau nút duyệt
    const approve = await screen.findByRole('button', { name: 'Duyệt báo cáo bảo dưỡng' })
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa lịch' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Hủy lịch' })).toBeNull()
    const close = screen.getByRole('button', { name: 'Đóng' })
    expect(approve.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('form chỉnh sửa lịch ghi đúng "Tài sản bảo dưỡng", không phải tuyến đường', async () => {
    mockMaintenanceOrder('assigned')
    renderPage()
    fireEvent.click(await screen.findByText(/Tủ CAB-008/))
    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa lịch' }))

    await screen.findByText('Chỉnh Sửa Lịch Công Tác')
    expect(screen.getByDisplayValue('Tủ CAB-008')).toBeTruthy()
    expect(screen.queryByText('Tuyến đường phụ trách')).toBeNull()
  })

  it('xã chưa có tuyến đường: vẫn tạo được phiếu, không tải lại tài sản liên tục', async () => {
    renderPage(prefill)
    await waitFor(() => expect(submitButton().disabled).toBe(false))
    // Trang Lịch tải một lần, form tải tối đa thêm một lần
    expect(http.get.mock.calls.filter(([url]) => url === '/assets/segments').length).toBeLessThanOrEqual(2)
  })

  it('tải danh sách tài sản lỗi thì thử lại được, không mất lựa chọn điền sẵn', async () => {
    const original = http.get.getMockImplementation()!
    let failed = false
    http.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === '/assets/maintenance-due' && !failed) {
        failed = true
        throw { response: { data: { error: { message: 'Máy chủ lỗi' } } } }
      }
      return original(url, config)
    })
    renderPage(prefill)
    const alert = await screen.findByText('Máy chủ lỗi')
    fireEvent.click(within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Thử lại' }))
    expect(((await screen.findByRole('checkbox', { name: 'Chọn CAB-001' })) as HTMLInputElement).checked).toBe(true)
  })
})
