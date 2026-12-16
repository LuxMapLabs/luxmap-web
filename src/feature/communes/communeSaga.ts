import { all, call, put, takeLatest } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import {
  communeAPI as adminCommuneAPI,
  getCommuneBoundary,
  type CommuneQueryParams,
} from './communeAPI'
import type {
  CommuneItemPagedResult,
  CommuneItem,
} from '../../types/admin/communes'
import type { ApiErrorResponse, Geometry } from '../../types/common/base'
import {
  fetchCommunesRequest,
  fetchCommunesSuccess,
  fetchCommunesFailure,
  fetchCommuneDetailRequest,
  fetchCommuneDetailSuccess,
  fetchCommuneDetailFailure,
  fetchCommuneBoundaryRequest,
  fetchCommuneBoundarySuccess,
  fetchCommuneBoundaryFailure,
  createCommuneRequest,
  createCommuneSuccess,
  createCommuneFailure,
  updateCommuneRequest,
  updateCommuneStatusRequest,
  updateCommuneSuccess,
  updateCommuneFailure,
  type CreateCommunePayload,
  type UpdateCommunePayload,
} from './communeSlice'

/**
 * Worker saga tải danh sách địa bàn
 */
function* handleFetchCommunes(action: PayloadAction<CommuneQueryParams | undefined>) {
  try {
    const result: CommuneItemPagedResult = yield call(adminCommuneAPI.getCommunes, action.payload)
    yield put(fetchCommunesSuccess(result))
  } catch (error: any) {
    const errorMsg =
      error?.response?.data?.message ||
      error?.response?.data?.detail ||
      error?.message ||
      'Không thể tải danh sách địa bàn từ hệ thống.'
    yield put(fetchCommunesFailure(errorMsg))
  }
}

/**
 * Worker saga tải chi tiết địa bàn
 */
function* handleFetchCommuneDetail(action: PayloadAction<string>) {
  try {
    const result: CommuneItem = yield call(adminCommuneAPI.getCommuneDetail, action.payload)
    yield put(fetchCommuneDetailSuccess(result))
  } catch (error: any) {
    const errorMsg =
      error?.response?.data?.message ||
      error?.response?.data?.detail ||
      error?.message ||
      'Không thể tải chi tiết địa bàn.'
    yield put(fetchCommuneDetailFailure(errorMsg))
  }
}

/**
 * Worker saga tải ranh giới của địa bàn đang sửa
 */
function* handleFetchCommuneBoundary(action: PayloadAction<string>) {
  try {
    const boundary: Geometry | null = yield call(getCommuneBoundary, action.payload)
    yield put(fetchCommuneBoundarySuccess(boundary))
  } catch {
    yield put(fetchCommuneBoundaryFailure())
    toast.error('Không thể tải ranh giới của địa bàn.')
  }
}

function communeSaveError(error: unknown, fallback: string): string {
  return isAxiosError<ApiErrorResponse>(error)
    ? error.response?.data?.error?.message || fallback
    : fallback
}

/** Worker saga tạo địa bàn cùng khung bản đồ và ranh giới. */
function* handleCreateCommune(action: PayloadAction<CreateCommunePayload>) {
  try {
    const { data, boundary } = action.payload
    const result: CommuneItem = yield call(adminCommuneAPI.createCommune, data, boundary)
    yield put(createCommuneSuccess(result))
    toast.success(`Đã thêm địa bàn "${result.name || result.commune_id}" thành công!`)
    // Tải lại danh sách
    yield put(fetchCommunesRequest())
  } catch (error) {
    yield put(createCommuneFailure(communeSaveError(error, 'Không thể thêm địa bàn. Vui lòng thử lại.')))
  }
}

/**
 * Worker saga cập nhật địa bàn
 */
function* handleUpdateCommune(action: PayloadAction<UpdateCommunePayload>) {
  const { id, data, boundary } = action.payload
  try {
    const result: CommuneItem = yield call(adminCommuneAPI.updateCommune, id, data, boundary)
    yield put(updateCommuneSuccess(result))
    toast.success(`Cập nhật địa bàn "${result.name || result.commune_id}" thành công!`)
  } catch (error) {
    yield put(updateCommuneFailure(communeSaveError(error, 'Không thể cập nhật địa bàn. Vui lòng thử lại.')))
  }
}

function* handleUpdateCommuneStatus(action: ReturnType<typeof updateCommuneStatusRequest>) {
  const { id, data } = action.payload
  try {
    const commune: CommuneItem = yield call(adminCommuneAPI.updateCommuneStatus, id, data)
    yield put(updateCommuneSuccess(commune))
    toast.success(commune.is_active ? 'Đã kích hoạt lại địa bàn.' : 'Đã ngừng hoạt động địa bàn.')
  } catch (error) {
    const message = communeSaveError(error, 'Không thể cập nhật trạng thái địa bàn. Vui lòng thử lại.')
    yield put(updateCommuneFailure(message))
    toast.error(message)
  }
}

export function* adminCommuneSaga() {
  yield all([
    takeLatest(fetchCommunesRequest.type, handleFetchCommunes),
    takeLatest(fetchCommuneDetailRequest.type, handleFetchCommuneDetail),
    takeLatest(fetchCommuneBoundaryRequest.type, handleFetchCommuneBoundary),
    takeLatest(createCommuneRequest.type, handleCreateCommune),
    takeLatest(updateCommuneRequest.type, handleUpdateCommune),
    takeLatest(updateCommuneStatusRequest.type, handleUpdateCommuneStatus),
  ])
}

export default adminCommuneSaga
