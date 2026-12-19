import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { useModalEscape } from '../../hooks/useModalEscape'
import qrCodeSaga from '../../feature/qr-code/qrCodeSaga'
import rootReducer, { type RootState } from '../../redux/rootReducer'
import assetSaga from '../../feature/assets/assetSaga'
import faultSaga from '../../feature/faults/faultSaga'
import workScheduleSaga from '../../feature/work-schedule/workScheduleSaga'
import { CreateScheduleDialog } from '../../pages/work-schedule/components/CreateScheduleDialog'
import type { FaultItem } from '../../types/faults/faults'
import {
  MAX_FAULTS_PER_ORDER,
  buildCreateWorkOrderRequest,
  buildSegmentFaultsPrefill,
  type CreateSchedulePayload,
  type CreateSchedulePrefill,
} from '../../utils/work-schedule/createSchedule'

vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 5_000 })

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../config/apiClient', () => ({ default: http, apiClient: http }))
vi.mock('../../utils/work-schedule/poleQrLabelsPdf', () => ({
  buildPoleQrLabelsPdf: async () => new File(['x'], 'tem-qr.pdf', { type: 'application/pdf' }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

const fault = (n: number, over: Partial<FaultItem> = {}): FaultItem =>
  ({
    fault_id: `F-${n}`, pole_id: `POLE-${n}`, segment_id: 'SEG-001', fault_type: 'lamp_out', fault_status: 'confirmed',
    data_source: 'field', ...over,
  }) as FaultItem

describe('buildSegmentFaultsPrefill', () => {
  const run = (faults: FaultItem[], type: 'lamp_out' | 'lamp_dim' = 'lamp_out') =>
    buildSegmentFaultsPrefill('SEG-001', 'Tuyến A', type, faults)

  it('có sự cố sửa được thì lập phiếu sửa chữa, đếm riêng số phải kiểm tra trước', () => {
    const result = run([
      fault(1),
      fault(2, { fault_status: 'detected' }),
      fault(3, { needs_inspection: true }),
      fault(4, { work_order_id: 'WO-1' }),
      fault(5, { fault_type: 'lamp_dim' }),
      fault(6, { segment_id: 'SEG-002' }),
    ])
    expect(result).toEqual({
      needsInspection: 2,
      remaining: 0,
      prefill: {
        initialPhase: 'repair', initialSegmentId: 'SEG-001', initialPoleIds: ['POLE-1'], initialFaultIds: ['F-1'],
        initialTitle: 'Sửa chữa 1 cột mất sáng - Tuyến A',
      },
    })
  })

  it('chỉ có sự cố mới phát hiện thì lập phiếu kiểm tra; không còn gì để giao thì trả null', () => {
    expect(run([fault(1, { fault_status: 'detected' })])).toMatchObject({
      needsInspection: 0, prefill: { initialPhase: 'inspection', initialFaultIds: ['F-1'] },
    })
    expect(run([fault(1, { work_order_id: 'WO-1' }), fault(2, { fault_status: 'resolved' })])).toBeNull()
  })
})

describe('giới hạn 200 sự cố mỗi phiếu', () => {
  it('chọn sẵn tối đa 200 sự cố và báo số còn lại; tự chọn quá 200 thì báo lỗi, không gửi', () => {
    const many = Array.from({ length: 203 }, (_, i) => fault(i + 1))
    const result = buildSegmentFaultsPrefill('SEG-001', 'Tuyến A', 'lamp_out', many)!
    expect(result.prefill.initialFaultIds).toHaveLength(MAX_FAULTS_PER_ORDER)
    expect(result.prefill.initialTitle).toBe('Sửa chữa 200 cột mất sáng - Tuyến A')
    expect(result.remaining).toBe(3)
    expect(
      buildCreateWorkOrderRequest(
        { title: 'T', segment: '(SEG-001)', initPhase: 'repair', assigneeId: 'U1', assigneeName: 'A', date: '2026-12-20', faultIds: many.map((f) => f.fault_id as string) },
        'COM-1'
      )
    ).toEqual({ error: 'Mỗi phiếu tối đa 200 sự cố, đang chọn 203. Vui lòng bỏ bớt.' })
  })
})

describe('buildCreateWorkOrderRequest', () => {
  const payload = (over: Partial<CreateSchedulePayload>): CreateSchedulePayload => ({
    title: 'T', segment: 'Tuyến A (SEG-001)', initPhase: 'survey', assigneeId: 'U1', assigneeName: 'A', date: '2026-12-20', ...over,
  })

  it('mỗi loại phiếu gửi đúng trường của mình; thiếu tuyến thì báo lỗi', () => {
    expect(buildCreateWorkOrderRequest(payload({ segmentIds: ['SEG-001', 'SEG-002'] }), 'COM-1')).toMatchObject({
      request: { commune_id: 'COM-1', segment_ids: ['SEG-001', 'SEG-002'] },
    })
    expect(buildCreateWorkOrderRequest(payload({ initPhase: 'pole_gps_update', poleIds: ['P1'] }), 'COM-1')).toMatchObject({
      request: { segment_id: 'SEG-001', pole_ids: ['P1'] },
    })
    const repair = buildCreateWorkOrderRequest(payload({ initPhase: 'repair', faultIds: ['F-1'] }), 'COM-1')
    expect(repair).toMatchObject({ request: { fault_ids: ['F-1'] } })
    expect((repair as { request: object }).request).not.toHaveProperty('segment_id')
    expect(buildCreateWorkOrderRequest(payload({ segment: '' }), 'COM-1')).toHaveProperty('error')
  })
})

describe('CreateScheduleDialog', () => {
  const faults = [fault(1), fault(2)]
  /** `keepMounted`: như trang Lịch, form đóng nhưng component vẫn còn */
  const Host = ({ prefill, keepMounted }: { prefill: CreateSchedulePrefill; keepMounted: boolean }) => {
    const [isOpen, setIsOpen] = useState(true)
    useModalEscape()
    return (
      <>
        {(isOpen || keepMounted) && (
          <CreateScheduleDialog isOpen={isOpen} prefill={prefill} onClose={() => setIsOpen(false)} />
        )}
        {!isOpen && <p>Đã đóng</p>}
      </>
    )
  }
  const prefill = buildSegmentFaultsPrefill('SEG-001', 'Tuyến A', 'lamp_out', faults)!.prefill
  const renderDialog = (initial: CreateSchedulePrefill = prefill, keepMounted = false) => {
    const saga = createSagaMiddleware()
    const base = rootReducer(undefined, { type: '@@init' })
    const store = configureStore({
      reducer: rootReducer,
      preloadedState: {
        ...base,
        auth: { ...base.auth, user: { user_id: 'USR-001', role: 'manager', commune_ids: ['COM-001'] } },
        dashboard: { ...base.dashboard, faultsList: faults },
      } as unknown as RootState,
      middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }).concat(saga),
    })
    saga.run(assetSaga)
    saga.run(qrCodeSaga)
    saga.run(faultSaga)
    saga.run(workScheduleSaga)
    render(
      <Provider store={store}>
        <MemoryRouter>
          {/* jsdom không nạp Tailwind: khai báo z-index để Esc biết lớp nào nằm trên */}
          <style>{'.z-50{z-index:50}.z-\\[9999\\]{z-index:9999}'}</style>
          <Host prefill={initial} keepMounted={keepMounted} />
        </MemoryRouter>
      </Provider>
    )
  }
  const submit = () => screen.getByRole('button', { name: '+ Tạo sự vụ' }) as HTMLButtonElement
  const created = () => http.post.mock.calls.filter(([url]) => url === '/work-orders').map(([, body]) => body)

  beforeEach(() => {
    vi.clearAllMocks()
    http.get.mockImplementation(async (url: string) => {
      if (url === '/work-orders/assignees') return { data: { total: 1, items: [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }] } }
      if (url === '/assets/segments') {
        return { data: { total: 2, items: [
          { segment_id: 'SEG-000', segment_name: 'Tuyến khác', commune_id: 'COM-001' },
          { segment_id: 'SEG-001', segment_name: 'Tuyến A', commune_id: 'COM-001' },
        ] } }
      }
      if (url === '/faults') return { data: { total: 2, items: faults } }
      return { data: { total: 0, items: [] } }
    })
    http.post.mockResolvedValue({ data: { work_order_id: 'WO-0200' } })
  })

  it('mở từ Dashboard (chưa tải kỹ sư, tuyến): giữ đúng sự cố chọn sẵn khi dữ liệu về, tạo xong thì đóng', async () => {
    renderDialog()
    await screen.findByText('Đã chọn 2 / 2 sự cố')
    await waitFor(() => expect(screen.getAllByText(/Kỹ sư B/).length).toBeGreaterThan(0))
    await waitFor(() => expect(submit().disabled).toBe(false))
    fireEvent.click(submit())
    await screen.findByText('Đã đóng')
    expect(created()).toHaveLength(1)
    expect(created()[0]).toMatchObject({
      task_kind: 'repair', title: 'Sửa chữa 2 cột mất sáng - Tuyến A', fault_ids: ['F-1', 'F-2'], assigned_to: 'USR-004',
    })
  })

  it('máy chủ báo phải kiểm tra trước: giữ form, đồng ý thì chuyển sang phiếu kiểm tra cho đúng sự cố đó', async () => {
    http.post.mockRejectedValueOnce({
      response: { status: 409, data: { error: { code: 'INSPECTION_REQUIRED', details: { fault_ids: ['F-2'] } } } },
    })
    renderDialog()
    await screen.findByText('Đã chọn 2 / 2 sự cố')
    await waitFor(() => expect(submit().disabled).toBe(false))
    fireEvent.click(submit())
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo phiếu kiểm tra' }))
    expect(await screen.findByDisplayValue('Kiểm tra sự cố từ báo cáo người dân')).toBeInTheDocument()
    await waitFor(() => expect(submit().disabled).toBe(false))
    fireEvent.click(submit())
    await screen.findByText('Đã đóng')
    expect(created()[1]).toMatchObject({ task_kind: 'inspection', fault_ids: ['F-2'] })
  })

  const overrideGet = (path: string, reply: (params: Record<string, unknown>) => unknown) => {
    const base = http.get.getMockImplementation()!
    http.get.mockImplementation(async (url: string, config: { params?: Record<string, unknown> } = {}) =>
      url === path ? reply(config.params ?? {}) : base(url, config)
    )
  }
  const getCalls = (path: string) => http.get.mock.calls.filter(([url]) => url === path).length

  it('chưa có kỹ sư thì khoá nút tạo; tải lỗi thì báo và tải lại được', async () => {
    const assignees = { data: { total: 1, items: [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }] } }
    let isDown = true
    overrideGet('/work-orders/assignees', () => {
      if (isDown) throw new Error('500')
      return assignees
    })
    renderDialog()
    await screen.findByText('Đã chọn 2 / 2 sự cố')
    const retry = await screen.findByRole('button', { name: 'Tải lại' })
    expect(submit().disabled).toBe(true)
    isDown = false
    fireEvent.click(retry)
    await waitFor(() => expect(submit().disabled).toBe(false))
    expect(created()).toHaveLength(0)
  })

  it('sự cố vừa vào phiếu khác: máy chủ từ chối thì tự bỏ sự cố đó, giữ nội dung đã nhập và gửi lại được', async () => {
    http.post.mockImplementationOnce(async () => {
      overrideGet('/faults', () => ({ data: { total: 2, items: [faults[0], { ...faults[1], work_order_id: 'WO-9' }] } }))
      throw { response: { status: 409, data: { error: { code: 'FAULT_ALREADY_IN_WORK_ORDER', details: { fault_id: 'F-2', work_order_id: 'WO-9' } } } } }
    })
    renderDialog()
    await screen.findByText('Đã chọn 2 / 2 sự cố')
    await waitFor(() => expect(submit().disabled).toBe(false))
    fireEvent.change(screen.getByPlaceholderText(/Yêu cầu kiểm tra an toàn/), { target: { value: 'Mang thang' } })
    fireEvent.click(submit())
    await screen.findByText('Đã chọn 1 / 1 sự cố')
    expect(toast.info).toHaveBeenCalledWith('Đã bỏ 1 sự cố vừa được đưa vào phiếu khác.')
    fireEvent.click(submit())
    await screen.findByText('Đã đóng')
    expect(created()[1]).toMatchObject({ fault_ids: ['F-1'], note: 'Mang thang' })
  })

  it('sự cố đang chọn không còn trong danh sách: có nút bỏ chọn riêng', async () => {
    overrideGet('/faults', () => ({ data: { total: 1, items: [faults[0]] } }))
    renderDialog()
    await screen.findByText('1 sự cố đang chọn không có trong danh sách này.')
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ các mục này' }))
    await screen.findByText('Đã chọn 1 / 1 sự cố')
  })

  it('phiếu kiểm tra: sự cố vào phiếu khác thì bỏ cùng cột; tải lỗi thì báo lỗi, không báo "đã lên lịch hết"', async () => {
    const detected = faults.map((f) => ({ ...f, fault_status: 'detected' as const }))
    let isDown = true
    overrideGet('/faults', () => {
      if (isDown) throw new Error('500')
      return { data: { total: 2, items: [detected[0], { ...detected[1], work_order_id: 'WO-9' }] } }
    })
    renderDialog({ ...prefill, initialPhase: 'inspection' })
    const retry = await screen.findByRole('button', { name: 'Thử lại' })
    expect(screen.queryByText(/đều đã được lên lịch xử lý/)).toBeNull()
    isDown = false
    fireEvent.click(retry)
    await screen.findByText('Đã chọn 1 / 1 cột có sự cố')
    await waitFor(() => expect(submit().disabled).toBe(false))
    fireEvent.click(submit())
    await screen.findByText('Đã đóng')
    expect(created()[0]).toMatchObject({ task_kind: 'inspection', fault_ids: ['F-1'] })
  })

  it('sự cố mất điện cả tuyến (không gắn cột): tạo được phiếu kiểm tra, chọn thêm cột không làm mất sự cố này', async () => {
    const outage = fault(9, { pole_id: null, fault_type: 'segment_outage', fault_status: 'detected' })
    overrideGet('/faults', () => ({ data: { total: 2, items: [outage, fault(1, { fault_status: 'detected' })] } }))
    renderDialog({ initialPhase: 'inspection', initialSegmentId: 'SEG-001', initialPoleIds: [], initialFaultIds: ['F-9'], initialTitle: 'Kiểm tra mất điện' })
    const card = await screen.findByRole('button', { name: /Mất điện cả tuyến/ })
    expect(card).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(submit().disabled).toBe(false))

    // Bỏ chọn hết thì khoá nút, chọn lại thì mở
    fireEvent.click(card)
    expect(submit().disabled).toBe(true)
    fireEvent.click(card)
    fireEvent.click(screen.getByText('Đã chọn 0 / 1 cột có sự cố').closest('div')!.parentElement!.querySelector('button')!)
    fireEvent.click(submit())
    await screen.findByText('Đã đóng')
    expect(created()[0]).toMatchObject({ task_kind: 'inspection', fault_ids: ['F-9', 'F-1'] })
    expect(created()[0]).not.toHaveProperty('segment_id')
  })

  it('chỉ có sự cố cả tuyến: không báo "đã lên lịch hết" và vẫn tạo được phiếu', async () => {
    overrideGet('/faults', () => ({
      data: { total: 1, items: [fault(9, { pole_id: null, fault_type: 'segment_outage', fault_status: 'detected' })] },
    }))
    renderDialog({ initialPhase: 'inspection', initialSegmentId: 'SEG-001', initialFaultIds: ['F-9'], initialTitle: 'Kiểm tra mất điện' })
    await screen.findByText('Đã chọn 1 / 1 sự cố cả tuyến')
    expect(screen.queryByText(/đều đã được lên lịch xử lý/)).toBeNull()
    await waitFor(() => expect(submit().disabled).toBe(false))
    fireEvent.click(submit())
    await screen.findByText('Đã đóng')
    expect(created()[0]).toMatchObject({ task_kind: 'inspection', fault_ids: ['F-9'] })
  })

  it('Esc ở hộp "Sự cố cần kiểm tra trước" chỉ đóng hộp đó, form bên dưới còn nguyên', async () => {
    http.post.mockRejectedValueOnce({
      response: { status: 409, data: { error: { code: 'INSPECTION_REQUIRED', details: { fault_ids: ['F-2'] } } } },
    })
    renderDialog()
    await waitFor(() => expect(submit().disabled).toBe(false))
    fireEvent.click(submit())
    await screen.findByRole('button', { name: 'Tạo phiếu kiểm tra' })
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Tạo phiếu kiểm tra' })).toBeNull())
    expect(screen.queryByText('Đã đóng')).toBeNull()
    // Không còn hộp nào ở trên thì Esc đóng form như cũ
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await screen.findByText('Đã đóng')
  })

  it('bấm Hủy lúc đang tạo tem QR thì không tạo phiếu nữa; mã QR lấy song song từng nhóm, tài sản chỉ tải một lần', async () => {
    const poleIds = Array.from({ length: 10 }, (_, i) => `POLE-${i + 1}`)
    overrideGet('/assets/poles', () => ({
      data: { total: 10, items: poleIds.map((pole_id) => ({ pole_id, segment_id: 'SEG-001', commune_id: 'COM-001', location: null })) },
    }))
    const release: (() => void)[] = []
    overrideGet('/qr-codes', async ({ pole_id }) => {
      await new Promise<void>((resolve) => release.push(resolve))
      return { data: { total: 1, items: [{ pole_id, url: `https://luxmap.test/r/${pole_id}` }] } }
    })
    renderDialog({ initialPhase: 'pole_gps_update', initialSegmentId: 'SEG-001', initialPoleIds: poleIds }, true)
    await waitFor(() => expect(submit().disabled).toBe(false))
    expect(getCalls('/assets/segments')).toBe(1)
    fireEvent.click(submit())
    await waitFor(() => expect(release).toHaveLength(8))
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    await screen.findByText('Đã đóng')
    release.splice(0).forEach((resolve) => resolve())
    await waitFor(() => expect(release).toHaveLength(2))
    release.splice(0).forEach((resolve) => resolve())
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(created()).toHaveLength(0)
  })
})
