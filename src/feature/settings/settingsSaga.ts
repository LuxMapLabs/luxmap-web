import { all, call, put, takeLatest } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import settingsAPI from './settingsAPI'
import type { SettingItem, SettingsResponse } from '../../types/admin/settings'
import {
  fetchSettingsRequest,
  fetchSettingsSuccess,
  fetchSettingsFailure,
  updateSettingRequest,
  updateSettingSuccess,
  updateSettingFailure,
  type UpdateSettingPayload,
} from './settingsSlice'

const SETTING_NAMES: Record<string, string> = {
  dim_threshold_ratio: 'Ngưỡng phát hiện đèn mờ',
  iot_offline_after_minutes: 'Thời gian chờ mất kết nối IoT',
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const readApiError = (error: unknown): { code: string | null; field: string | null } => {
  if (!isRecord(error) || !isRecord(error.response)) {
    return { code: null, field: null }
  }

  const data = error.response.data
  if (!isRecord(data) || !isRecord(data.error)) {
    return { code: null, field: null }
  }

  const details = data.error.details
  return {
    code: typeof data.error.code === 'string' ? data.error.code : null,
    field: isRecord(details) && typeof details.field === 'string' ? details.field : null,
  }
}

const getErrorMessage = (error: unknown, fallback: string): string => {
  const { code, field } = readApiError(error)

  if (code === 'ROLE_FORBIDDEN') return 'Bạn không có quyền quản lý cấu hình.'
  if (code === 'SETTING_NOT_FOUND') return 'Không tìm thấy cấu hình.'
  if (code === 'VALIDATION_FAILED' && field === 'value') return 'Giá trị cấu hình không hợp lệ.'
  if (code === 'VALIDATION_FAILED' && field === 'note') {
    return 'Lý do thay đổi không được vượt quá 500 ký tự.'
  }

  return fallback
}

/**
 * Worker saga: Tải danh sách cấu hình hệ thống
 */
export function* handleFetchSettings() {
  try {
    const result: SettingsResponse = yield call(settingsAPI.getSettings)
    yield put(fetchSettingsSuccess(result))
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể tải cấu hình hệ thống. Vui lòng thử lại.')
    yield put(fetchSettingsFailure(errorMsg))
    toast.error(errorMsg)
  }
}

/**
 * Worker saga: Cập nhật một thông số cấu hình
 */
export function* handleUpdateSetting(action: PayloadAction<UpdateSettingPayload>) {
  try {
    const { key, data } = action.payload
    const result: SettingItem = yield call(settingsAPI.updateSetting, key, data)
    yield put(updateSettingSuccess(result))
    toast.success(`Đã lưu ${SETTING_NAMES[key] ?? 'cấu hình hệ thống'}.`)
  } catch (error: unknown) {
    const errorMsg = getErrorMessage(error, 'Không thể lưu cấu hình. Vui lòng thử lại.')
    yield put(updateSettingFailure(errorMsg))
    toast.error(errorMsg)
  }
}

export default function* settingsSaga() {
  yield all([
    takeLatest(fetchSettingsRequest.type, handleFetchSettings),
    takeLatest(updateSettingRequest.type, handleUpdateSetting),
  ])
}
