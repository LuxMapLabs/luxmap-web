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

const getDimCard = () => getCardForInput('Tỷ lệ ngưỡng đèn mờ')
const getIotCard = () => getCardForInput('Thời gian chờ ngoại tuyến (phút)')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(settingsAPI.getSettings).mockResolvedValue({ items: [makeDim(), makeIot()] })
  vi.mocked(settingsAPI.updateSetting).mockImplementation(async (key, data) => ({
    ...(key === 'dim_threshold_ratio' ? makeDim() : makeIot()),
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
    expect(screen.queryByRole('heading', { name: 'Ngưỡng phát hiện đèn mờ' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tỷ lệ ngưỡng đèn mờ')).not.toBeInTheDocument()
    expect(screen.queryByText('0.8')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))

    expect(await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')).toHaveValue('0.8')
  })

  it('lấy default_value, min và max từ API để dựng preset và nhãn giới hạn', async () => {
    vi.mocked(settingsAPI.getSettings).mockResolvedValue({
      items: [
        makeDim({ default_value: 0.7, min: 0.4, max: 0.85 }),
        makeIot({ default_value: 120, min: 10, max: 600 }),
      ],
    })

    renderPage()
    await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')

    expect(screen.getByRole('button', { name: '70% (Mặc định)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '80% (Mặc định)' })).not.toBeInTheDocument()
    expect(screen.getByText('Tối thiểu: 0.4 (40%)')).toBeInTheDocument()
    expect(screen.getByText('Tối đa: 0.85 (85%)')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '90%' })).not.toBeInTheDocument()

    expect(screen.getByRole('button', { name: '2 giờ (Mặc định)' })).toBeInTheDocument()
    expect(screen.getByText('Tối thiểu: 10 phút')).toBeInTheDocument()
    expect(screen.getByText('Tối đa: 10 giờ')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '12 giờ' })).not.toBeInTheDocument()
  })

  it.each([
    ['0.75', 0.75],
    ['0,75', 0.75],
  ])('giữ nguyên chuỗi khi gõ, cho xoá rỗng và gửi đúng giá trị từ %s', async (draft, value) => {
    renderPage()
    const input = await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')

    fireEvent.change(input, { target: { value: '' } })
    expect(screen.getByText('Vui lòng nhập tỷ lệ.')).toBeInTheDocument()
    expect(getSaveButton(getDimCard())).toBeDisabled()

    fireEvent.change(input, { target: { value: draft } })
    expect(input).toHaveValue(draft)
    expect(getSaveButton(getDimCard())).toBeEnabled()

    fireEvent.click(getSaveButton(getDimCard()))
    await waitFor(() =>
      expect(settingsAPI.updateSetting).toHaveBeenCalledWith('dim_threshold_ratio', {
        value,
        note: undefined,
      })
    )
  })

  it('chặn tỷ lệ quá 2 số thập phân và phút không nguyên', async () => {
    renderPage()
    const dimInput = await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')
    const iotInput = screen.getByLabelText('Thời gian chờ ngoại tuyến (phút)')

    fireEvent.change(dimInput, { target: { value: '0.755' } })
    expect(screen.getByText('Chỉ nhập số với tối đa 2 chữ số thập phân.')).toBeInTheDocument()
    expect(getSaveButton(getDimCard())).toBeDisabled()

    fireEvent.change(iotInput, { target: { value: '30.5' } })
    expect(screen.getByText('Chỉ nhập số nguyên phút.')).toBeInTheDocument()
    expect(getSaveButton(getIotCard())).toBeDisabled()
    expect(within(getIotCard()).queryByText(/30\.5 phút/)).not.toBeInTheDocument()
    expect(within(getIotCard()).getAllByText('-').length).toBeGreaterThan(0)
  })

  it('hiển thị đúng 0.755 từ server là 75.5% và không báo thay đổi', async () => {
    vi.mocked(settingsAPI.getSettings).mockResolvedValue({
      items: [makeDim({ value: 0.755 }), makeIot()],
    })

    renderPage()
    const input = await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')

    expect(input).toHaveValue('0.755')
    expect(screen.getAllByText('75.5%').length).toBeGreaterThan(0)
    expect(within(getDimCard()).getByText('Đang áp dụng')).toBeInTheDocument()
    expect(getSaveButton(getDimCard())).toBeDisabled()
  })

  it('không để lộ sai số dấu phẩy động ở phần trăm', async () => {
    vi.mocked(settingsAPI.getSettings).mockResolvedValue({
      items: [makeDim({ value: 0.57 }), makeIot()],
    })

    renderPage()
    await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')

    expect(screen.getAllByText('57%').length).toBeGreaterThan(0)
  })

  it('chỉ nhập lý do không bật Lưu và vẫn hiển thị Đang áp dụng', async () => {
    renderPage()
    await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')
    const card = getDimCard()

    fireEvent.change(within(card).getByLabelText('Lý do thay đổi Ngưỡng phát hiện đèn mờ'), {
      target: { value: 'Kiểm tra lý do' },
    })

    expect(within(card).getByText('Đang áp dụng')).toBeInTheDocument()
    expect(getSaveButton(card)).toBeDisabled()
  })

  it('lưu thành công thì xoá note và toast dùng tên tiếng Việt', async () => {
    renderPage()
    const input = await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')
    const card = getDimCard()
    const note = within(card).getByLabelText('Lý do thay đổi Ngưỡng phát hiện đèn mờ')

    fireEvent.change(input, { target: { value: '0.75' } })
    fireEvent.change(note, { target: { value: 'Lý do hợp lệ' } })
    fireEvent.click(getSaveButton(card))

    await waitFor(() => expect(note).toHaveValue(''))
    expect(toast.success).toHaveBeenCalledWith('Đã lưu Ngưỡng phát hiện đèn mờ.')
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
    const input = await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')
    const card = getDimCard()
    const note = within(card).getByLabelText('Lý do thay đổi Ngưỡng phát hiện đèn mờ')

    fireEvent.change(input, { target: { value: '0.75' } })
    fireEvent.change(note, { target: { value: 'Lý do đang chờ' } })
    fireEvent.click(getSaveButton(card))

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Lý do thay đổi không được vượt quá 500 ký tự.')
    )
    expect(input).toHaveValue('0.75')
    expect(note).toHaveValue('Lý do đang chờ')
    expect(screen.queryByText(/Note must be at most 500 characters/)).not.toBeInTheDocument()
  })

  it('lưu thẻ này không làm mất draft và note của thẻ kia', async () => {
    renderPage()
    const dimInput = await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')
    const iotInput = screen.getByLabelText('Thời gian chờ ngoại tuyến (phút)')
    const iotCard = getIotCard()
    const iotNote = within(iotCard).getByLabelText('Lý do thay đổi Thời gian chờ mất kết nối IoT')

    fireEvent.change(iotInput, { target: { value: '120' } })
    fireEvent.change(iotNote, { target: { value: 'Giữ nguyên thẻ IoT' } })
    fireEvent.change(dimInput, { target: { value: '0.75' } })
    fireEvent.click(getSaveButton(getDimCard()))

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Đã lưu Ngưỡng phát hiện đèn mờ.')
    )
    expect(iotInput).toHaveValue('120')
    expect(iotNote).toHaveValue('Giữ nguyên thẻ IoT')
  })

  it('khoá cả hai thẻ khi đang lưu nhưng chỉ thẻ đang lưu hiện Đang lưu...', async () => {
    let finishUpdate: (item: SettingItem) => void = () => undefined
    vi.mocked(settingsAPI.updateSetting).mockReturnValueOnce(
      new Promise<SettingItem>((resolve) => {
        finishUpdate = resolve
      })
    )

    renderPage()
    const dimInput = await screen.findByLabelText('Tỷ lệ ngưỡng đèn mờ')
    const iotInput = screen.getByLabelText('Thời gian chờ ngoại tuyến (phút)')
    const dimCard = getDimCard()
    const iotCard = getIotCard()

    fireEvent.change(dimInput, { target: { value: '0.75' } })
    fireEvent.click(getSaveButton(dimCard))

    expect(within(dimCard).getByText('Đang lưu...')).toBeInTheDocument()
    expect(within(iotCard).queryByText('Đang lưu...')).not.toBeInTheDocument()
    expect(dimInput).toBeDisabled()
    expect(iotInput).toBeDisabled()

    finishUpdate(makeDim({ value: 0.75, updated_at: '2026-11-29T10:00:00.000Z' }))
    await waitFor(() => expect(within(dimCard).getByText('Đang áp dụng')).toBeInTheDocument())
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
      items: [makeIot()],
    })

    renderPage()
    await screen.findByLabelText('Thời gian chờ ngoại tuyến (phút)')

    expect(screen.queryByLabelText('Tỷ lệ ngưỡng đèn mờ')).not.toBeInTheDocument()
    expect(screen.getByText('Không có dữ liệu cấu hình hợp lệ để hiển thị.')).toBeInTheDocument()
  })
})
