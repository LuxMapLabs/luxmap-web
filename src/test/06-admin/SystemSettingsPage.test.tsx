import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
import { SystemSettingsPage } from '../../pages/settings/SystemSettingsPage'
import settingsReducer from '../../feature/settings/settingsSlice'
import settingsSaga from '../../feature/settings/settingsSaga'
import settingsAPI from '../../feature/settings/settingsAPI'
import type { SettingItem } from '../../types/admin/settings'
import { renderWithSagaStore } from '../utils/sagaStore'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
  },
}))

vi.mock('../../feature/settings/settingsAPI', () => ({
  default: {
    getSettings: vi.fn(),
    updateSetting: vi.fn(),
  },
}))

const makeDim = (overrides: Partial<SettingItem> = {}): SettingItem => ({
  key: 'dim_threshold_ratio',
  value: 0.8,
  default_value: 0.8,
  min: 0.5,
  max: 0.95,
  unit: 'ratio',
  updated_at: null,
  updated_by: null,
  ...overrides,
})

const makeIot = (overrides: Partial<SettingItem> = {}): SettingItem => ({
  key: 'iot_offline_after_minutes',
  value: 60,
  default_value: 60,
  min: 5,
  max: 1440,
  unit: 'phút',
  updated_at: null,
  updated_by: null,
  ...overrides,
})

const renderPage = () =>
  renderWithSagaStore(<SystemSettingsPage />, {
    reducers: {
      settings: settingsReducer,
      adminUsers: () => ({ users: [] }),
    },
    sagas: [settingsSaga],
  })

const getCardForInput = (label: string): HTMLElement => {
  const input = screen.getByLabelText(label)
  const card = input.closest('.glass-tile')
  if (!(card instanceof HTMLElement)) throw new Error(`Không tìm thấy thẻ cho ${label}`)
  return card
}

const getSaveButton = (card: HTMLElement): HTMLElement =>
  within(card).getByRole('button', { name: 'Lưu cấu hình' })

const getIotCard = () => getCardForInput('Thời gian chờ ngoại tuyến (phút)')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(settingsAPI.getSettings).mockResolvedValue({ items: [makeDim(), makeIot()] })
  vi.mocked(settingsAPI.updateSetting).mockImplementation(async (key, data) => ({
    ...makeIot(),
    key,
    // Yêu cầu cho phép null (đặt lại mặc định), còn bản ghi trả về luôn có số
    value: data.value ?? undefined,
    updated_at: '2026-11-29T10:00:00.000Z',
  }))
})

afterEach(() => cleanup())

describe('SystemSettingsPage', () => {
  it('hiển thị lỗi tải, không hiện thẻ hay số giả, rồi tải lại được', async () => {
    vi.mocked(settingsAPI.getSettings).mockRejectedValueOnce({
      response: {
        data: {
          error: {
            code: 'ROLE_FORBIDDEN',
            message: 'Forbidden by server',
            details: { field: 'value' },
          },
        },
      },
    })

    renderPage()

    expect(await screen.findByText('Bạn không có quyền quản lý cấu hình.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Thời gian chờ mất kết nối IoT' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Thời gian chờ ngoại tuyến (phút)')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))

    expect(await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')).toHaveValue('60')
  })

  it('không hiện ngưỡng đèn mờ dù API vẫn trả về', async () => {
    renderPage()
    await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')
    expect(screen.queryByText(/đèn mờ|dim_threshold_ratio/i)).not.toBeInTheDocument()
  })

  it('lấy default_value, min và max từ API để dựng preset và nhãn giới hạn', async () => {
    vi.mocked(settingsAPI.getSettings).mockResolvedValue({
      items: [makeIot({ default_value: 120, min: 10, max: 600 })],
    })

    renderPage()
    await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')

    expect(screen.getByRole('button', { name: '2 giờ (Mặc định)' })).toBeInTheDocument()
    expect(screen.getByText('Tối thiểu: 10 phút')).toBeInTheDocument()
    expect(screen.getByText('Tối đa: 10 giờ')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '12 giờ' })).not.toBeInTheDocument()
  })

  it('chặn để trống và phút không nguyên', async () => {
    renderPage()
    const iotInput = await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')

    fireEvent.change(iotInput, { target: { value: '' } })
    expect(screen.getByText('Vui lòng nhập số phút.')).toBeInTheDocument()
    expect(getSaveButton(getIotCard())).toBeDisabled()

    fireEvent.change(iotInput, { target: { value: '30.5' } })
    expect(screen.getByText('Chỉ nhập số nguyên phút.')).toBeInTheDocument()
    expect(getSaveButton(getIotCard())).toBeDisabled()
    expect(within(getIotCard()).queryByText(/30\.5 phút/)).not.toBeInTheDocument()
    expect(within(getIotCard()).getAllByText('-').length).toBeGreaterThan(0)
  })

  it('chỉ nhập lý do không bật Lưu và vẫn hiển thị Đang áp dụng', async () => {
    renderPage()
    await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')
    const card = getIotCard()

    fireEvent.change(within(card).getByLabelText('Lý do thay đổi Thời gian chờ mất kết nối IoT'), {
      target: { value: 'Kiểm tra lý do' },
    })

    expect(within(card).getByText('Đang áp dụng')).toBeInTheDocument()
    expect(getSaveButton(card)).toBeDisabled()
  })

  it('lưu thành công thì xoá note và toast dùng tên tiếng Việt', async () => {
    renderPage()
    const input = await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')
    const card = getIotCard()
    const note = within(card).getByLabelText('Lý do thay đổi Thời gian chờ mất kết nối IoT')

    fireEvent.change(input, { target: { value: '90' } })
    fireEvent.change(note, { target: { value: 'Lý do hợp lệ' } })
    fireEvent.click(getSaveButton(card))

    await waitFor(() => expect(note).toHaveValue(''))
    expect(toast.success).toHaveBeenCalledWith('Đã lưu Thời gian chờ mất kết nối IoT.')
  })

  it('lưu lỗi thì giữ draft, giữ note và không lộ message tiếng Anh', async () => {
    vi.mocked(settingsAPI.updateSetting).mockRejectedValueOnce({
      response: {
        data: {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Note must be at most 500 characters',
            details: { field: 'note' },
          },
        },
      },
    })

    renderPage()
    const input = await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')
    const card = getIotCard()
    const note = within(card).getByLabelText('Lý do thay đổi Thời gian chờ mất kết nối IoT')

    fireEvent.change(input, { target: { value: '90' } })
    fireEvent.change(note, { target: { value: 'Lý do đang chờ' } })
    fireEvent.click(getSaveButton(card))

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Lý do thay đổi không được vượt quá 500 ký tự.')
    )
    expect(input).toHaveValue('90')
    expect(note).toHaveValue('Lý do đang chờ')
    expect(screen.queryByText(/Note must be at most 500 characters/)).not.toBeInTheDocument()
  })

  it('khoá thẻ khi đang lưu và hiện Đang lưu...', async () => {
    let finishUpdate: (item: SettingItem) => void = () => undefined
    vi.mocked(settingsAPI.updateSetting).mockReturnValueOnce(
      new Promise<SettingItem>((resolve) => {
        finishUpdate = resolve
      })
    )

    renderPage()
    const input = await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')
    const card = getIotCard()

    fireEvent.change(input, { target: { value: '90' } })
    fireEvent.click(getSaveButton(card))

    expect(within(card).getByText('Đang lưu...')).toBeInTheDocument()
    expect(input).toBeDisabled()

    finishUpdate(makeIot({ value: 90, updated_at: '2026-11-29T10:00:00.000Z' }))
    await waitFor(() => expect(within(card).getByText('Đang áp dụng')).toBeInTheDocument())
  })

  it('hiển thị 100 phút thành 1 giờ 40 phút', async () => {
    vi.mocked(settingsAPI.getSettings).mockResolvedValue({
      items: [makeDim(), makeIot({ value: 100 })],
    })

    renderPage()
    const iotInput = await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')

    expect(iotInput).toHaveValue('100')
    expect(within(getIotCard()).getAllByText('1 giờ 40 phút')).toHaveLength(2)
  })

  it('hiển thị trạng thái rỗng cho thẻ thiếu dữ liệu và không cho lưu', async () => {
    vi.mocked(settingsAPI.getSettings).mockResolvedValue({
      items: [makeDim()],
    })

    renderPage()

    expect(await screen.findByText('Không có dữ liệu cấu hình hợp lệ để hiển thị.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Thời gian chờ ngoại tuyến (phút)')).not.toBeInTheDocument()
  })
})
