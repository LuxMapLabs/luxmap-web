import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { renderWithSagaStore } from '../utils/sagaStore'
import assetReducer from '../../feature/assets/assetSlice'
import assetSaga from '../../feature/assets/assetSaga'
import assetAPI from '../../feature/assets/assetAPI'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { AssetMaintenanceHistory } from '../../pages/assets/components/maintenance/AssetMaintenanceHistory'
import {
  maintenanceLogErrorMessage,
  parseMaintenanceLog,
  toLocalDateTimeInput,
} from '../../utils/assets/maintenanceLog'
import type { AssetMaintenanceItem } from '../../types/assets/maintenance'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

vi.mock('../../feature/assets/assetAPI', () => ({
  default: {
    getMaintenanceHistory: vi.fn(),
    createMaintenance: vi.fn(),
    getMaintenanceDue: vi.fn(),
    getSegments: vi.fn(),
    getCabinets: vi.fn(),
    getFeeders: vi.fn(),
    getPoles: vi.fn(),
  },
}))

vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: { getAssignees: vi.fn() },
}))

const api = vi.mocked(assetAPI)
const wo = vi.mocked(workScheduleAPI)

const row = (over: Partial<AssetMaintenanceItem>): AssetMaintenanceItem => ({
  maintenance_id: 'AMT-000001',
  asset_kind: 'cabinet',
  asset_id: 'CAB-001',
  commune_id: 'COM-001',
  performed_at: '2026-09-01T03:00:00Z',
  performed_by: 'USR-004',
  performed_by_name: 'Kỹ sư B',
  note: 'Thay cầu chì',
  work_order_id: null,
  ...over,
})

const renderHistory = (activeWorkOrderId: string | null = null) =>
  renderWithSagaStore(
    <MemoryRouter>
      <AssetMaintenanceHistory
        assetKind="cabinet"
        assetId="CAB-001"
        assetLabel="Tủ A"
        communeId="COM-001"
        activeWorkOrderId={activeWorkOrderId}
      />
    </MemoryRouter>,
    { role: 'manager', reducers: { assets: assetReducer }, sagas: [assetSaga] }
  )

/** Mở form, điền đủ và sang bước xem lại */
async function openReview(note = '  Vệ sinh tủ  ') {
  fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận bảo dưỡng' }))
  const dialog = await screen.findByRole('dialog')
  await within(dialog).findByRole('option', { name: 'Kỹ sư B' })
  fireEvent.change(within(dialog).getByLabelText('Ngày giờ thực hiện'), { target: { value: '2026-09-01T10:00' } })
  fireEvent.change(within(dialog).getByLabelText('Người thực hiện'), { target: { value: 'USR-004' } })
  fireEvent.change(within(dialog).getByLabelText('Nội dung'), { target: { value: note } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))
  await within(dialog).findByText('Sau khi lưu sẽ không sửa hoặc xoá được.')
  return dialog
}

describe('parseMaintenanceLog', () => {
  const now = new Date(2026, 11, 11, 9, 0)
  const ok = { performedAt: '2026-12-11T08:30', performedBy: 'USR-004', note: ' Vệ sinh ' }

  it('đổi giờ địa phương sang UTC và cắt khoảng trắng', () => {
    expect(parseMaintenanceLog(ok, now).values).toEqual({
      performed_at: new Date(2026, 11, 11, 8, 30).toISOString(),
      performed_by: 'USR-004',
      note: 'Vệ sinh',
    })
  })

  it.each([
    [{ performedAt: '' }, 'Vui lòng chọn ngày giờ thực hiện.'],
    [{ performedAt: '2026-12-11T09:01' }, 'Ngày giờ thực hiện không được ở tương lai.'],
    [{ performedBy: '' }, 'Vui lòng chọn người thực hiện.'],
    [{ note: '   ' }, 'Vui lòng nhập nội dung bảo dưỡng.'],
    [{ note: 'a'.repeat(2001) }, 'Nội dung tối đa 2000 ký tự.'],
  ])('chặn %o', (over, message) => {
    expect(parseMaintenanceLog({ ...ok, ...over }, now).error).toBe(message)
  })

  it('giờ mặc định của form luôn hợp lệ', () => {
    expect(parseMaintenanceLog({ ...ok, performedAt: toLocalDateTimeInput(now) }, now).error).toBeNull()
  })
})

describe('maintenanceLogErrorMessage', () => {
  const apiError = (code: string, field?: string) => ({ response: { data: { error: { code, details: { field } } } } })
  it('phân biệt mất mạng, ghi trùng và lỗi từng trường', () => {
    expect(maintenanceLogErrorMessage(new Error('Network Error'))).toContain('không ghi trùng')
    expect(maintenanceLogErrorMessage(apiError('IDEMPOTENCY_CONFLICT'))).toContain('Lần ghi trước đã được lưu')
    expect(maintenanceLogErrorMessage(apiError('VALIDATION_FAILED', 'performed_by'))).toContain('không thuộc xã')
  })
})

describe('Lịch sử và ghi nhận bảo dưỡng', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.getMaintenanceHistory.mockResolvedValue({ page: 1, page_size: 10, total: 0, items: [] })
    api.getMaintenanceDue.mockResolvedValue({ page: 1, page_size: 50, total: 0, items: [] })
    api.getSegments.mockResolvedValue({ items: [], total: 0 })
    api.getCabinets.mockResolvedValue({ items: [], total: 0 })
    api.getFeeders.mockResolvedValue({ items: [], total: 0 })
    api.getPoles.mockResolvedValue({ items: [], total: 0 })
    wo.getAssignees.mockResolvedValue({ total: 1, items: [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }] })
  })

  it('phân biệt dòng từ phiếu và dòng ghi nhận thủ công', async () => {
    api.getMaintenanceHistory.mockResolvedValue({
      total: 2,
      items: [row({ maintenance_id: 'AMT-000002', work_order_id: 'WO-0123', note: 'Vệ sinh' }), row({})],
    })
    renderHistory()
    await screen.findByText('Phiếu WO-0123')
    expect(screen.getByText('Ghi nhận thủ công')).toBeTruthy()
    expect(api.getMaintenanceHistory).toHaveBeenCalledWith({
      asset_kind: 'cabinet',
      asset_id: 'CAB-001',
      page: 1,
      page_size: 10,
    })
  })

  it('đang có phiếu thì thay nút ghi nhận bằng link tới phiếu', async () => {
    renderHistory('WO-0076')
    await screen.findByText('Chưa có lần bảo dưỡng nào.')
    expect(screen.queryByRole('button', { name: 'Ghi nhận bảo dưỡng' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Đang có phiếu WO-0076' }).getAttribute('href')).toBe(
      '/work-schedule?work_order=WO-0076'
    )
  })

  it('rỗng, và lỗi thì tải lại được', async () => {
    api.getMaintenanceHistory.mockRejectedValueOnce({ response: { data: { error: { message: 'Máy chủ lỗi' } } } })
    renderHistory()
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Máy chủ lỗi')
    fireEvent.click(within(alert).getByRole('button', { name: 'Tải lại' }))
    await screen.findByText('Chưa có lần bảo dưỡng nào.')
  })

  it('đọc hết các trang kỹ sư', async () => {
    wo.getAssignees.mockImplementation(async (_commune, page = 1) =>
      page === 1
        ? { total: 2, items: [{ user_id: 'USR-004', full_name: 'Kỹ sư B' }] }
        : { total: 2, items: [{ user_id: 'USR-005', full_name: 'Kỹ sư C' }] }
    )
    renderHistory()
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận bảo dưỡng' }))
    await screen.findByRole('option', { name: 'Kỹ sư C' })
    expect(wo.getAssignees).toHaveBeenCalledTimes(2)
  })

  it('lưu xong thì đóng form, tải lại lịch sử và danh sách tủ (bảng Tủ điện đọc hạn từ đó)', async () => {
    api.createMaintenance.mockResolvedValue(row({}))
    renderHistory()
    const dialog = await openReview()
    expect(api.createMaintenance).not.toHaveBeenCalled()
    const historyCalls = api.getMaintenanceHistory.mock.calls.length

    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.createMaintenance).toHaveBeenCalledWith({
      asset_kind: 'cabinet',
      asset_id: 'CAB-001',
      performed_at: new Date(2026, 8, 1, 10, 0).toISOString(),
      performed_by: 'USR-004',
      note: 'Vệ sinh tủ',
      client_op_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
    await waitFor(() => {
      expect(api.getMaintenanceHistory.mock.calls.length).toBe(historyCalls + 1)
      expect(api.getCabinets).toHaveBeenCalled()
    })
    // Tab Bảo dưỡng đã bỏ: ghi nhận tủ không còn tải danh sách đến hạn
    expect(api.getMaintenanceDue).not.toHaveBeenCalled()
  })

  it('mất mạng rồi lưu lại vẫn gửi đúng nội dung và client_op_id cũ', async () => {
    api.createMaintenance.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValueOnce(row({}))
    renderHistory()
    const dialog = await openReview()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }))
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Lưu lại' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const [first, second] = api.createMaintenance.mock.calls.map(([payload]) => payload)
    expect(second).toEqual(first)
  })

  it('thiếu nội dung thì báo lỗi, không sang bước xem lại', async () => {
    renderHistory()
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận bảo dưỡng' }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('option', { name: 'Kỹ sư B' })
    fireEvent.change(within(dialog).getByLabelText('Người thực hiện'), { target: { value: 'USR-004' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))
    expect(within(dialog).getByRole('alert').textContent).toBe('Vui lòng nhập nội dung bảo dưỡng.')
    expect(api.createMaintenance).not.toHaveBeenCalled()
  })
})
