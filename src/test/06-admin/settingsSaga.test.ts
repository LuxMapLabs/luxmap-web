import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runSaga, type Saga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import settingsAPI from '../../feature/settings/settingsAPI'
import {
  handleFetchSettings,
  handleUpdateSetting,
} from '../../feature/settings/settingsSaga'
import {
  fetchSettingsRequest,
  updateSettingRequest,
} from '../../feature/settings/settingsSlice'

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

const run = async <A extends Action>(saga: Saga<[A]>, action: A) => {
  const dispatched: Action[] = []
  await runSaga({ dispatch: (nextAction: Action) => dispatched.push(nextAction) }, saga, action).toPromise()
  return dispatched
}

beforeEach(() => vi.clearAllMocks())

describe('settingsSaga', () => {
  it('ánh xạ lỗi value sang tiếng Việt, không lộ message tiếng Anh', async () => {
    vi.mocked(settingsAPI.updateSetting).mockRejectedValueOnce({
      response: {
        data: {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Value must be a finite number',
            details: { field: 'value' },
          },
        },
      },
    })

    const out = await run(
      handleUpdateSetting,
      updateSettingRequest({ key: 'dim_threshold_ratio', data: { value: 0.7 } })
    )

    expect(toast.error).toHaveBeenCalledWith('Giá trị cấu hình không hợp lệ.')
    expect(toast.error).not.toHaveBeenCalledWith(
      expect.stringContaining('Value must be a finite number')
    )
    expect(out).toEqual([
      { type: 'settings/updateSettingFailure', payload: 'Giá trị cấu hình không hợp lệ.' },
    ])
  })

  it('dùng câu tiếng Việt chung cho lỗi mạng khi tải và khi lưu', async () => {
    vi.mocked(settingsAPI.getSettings).mockRejectedValueOnce(new Error('Network Error'))
    vi.mocked(settingsAPI.updateSetting).mockRejectedValueOnce(new Error('Request failed with status code 500'))

    await run(handleFetchSettings, fetchSettingsRequest())
    await run(
      handleUpdateSetting,
      updateSettingRequest({ key: 'iot_offline_after_minutes', data: { value: 90 } })
    )

    expect(toast.error).toHaveBeenNthCalledWith(
      1,
      'Không thể tải cấu hình hệ thống. Vui lòng thử lại.'
    )
    expect(toast.error).toHaveBeenNthCalledWith(
      2,
      'Không thể lưu cấu hình. Vui lòng thử lại.'
    )
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringContaining('Network Error'))
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringContaining('status code 500'))
  })

  it.each([
    ['SETTING_NOT_FOUND', 'Không tìm thấy cấu hình.'],
    ['ROLE_FORBIDDEN', 'Bạn không có quyền quản lý cấu hình.'],
  ])('ánh xạ mã %s sang câu tiếng Việt', async (code, message) => {
    vi.mocked(settingsAPI.updateSetting).mockRejectedValueOnce({
      response: {
        data: {
          error: {
            code,
            message: 'English server message',
            details: { field: 'value' },
          },
        },
      },
    })

    await run(
      handleUpdateSetting,
      updateSettingRequest({ key: 'dim_threshold_ratio', data: { value: 0.7 } })
    )

    expect(toast.error).toHaveBeenCalledWith(message)
    expect(toast.error).not.toHaveBeenCalledWith(
      expect.stringContaining('English server message')
    )
  })

  it('toast lưu thành công dùng tên tiếng Việt của cấu hình', async () => {
    vi.mocked(settingsAPI.updateSetting).mockResolvedValueOnce({
      key: 'iot_offline_after_minutes',
      value: 90,
      default_value: 60,
      min: 5,
      max: 1440,
      unit: 'phút',
      updated_at: '2026-11-29T10:00:00.000Z',
      updated_by: 'user-1',
    })

    await run(
      handleUpdateSetting,
      updateSettingRequest({ key: 'iot_offline_after_minutes', data: { value: 90 } })
    )

    expect(toast.success).toHaveBeenCalledWith('Đã lưu Thời gian chờ mất kết nối IoT.')
    expect(toast.success).not.toHaveBeenCalledWith(
      expect.stringContaining('iot_offline_after_minutes')
    )
  })
})
