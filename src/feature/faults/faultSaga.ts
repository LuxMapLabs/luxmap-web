import { all, call, put, takeEvery, takeLatest } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { faultAPI, type GetFaultsFilter } from './faultAPI'
import type { FaultItem, FaultItemPagedResult } from '../../types/faults/faults'
import { extractApiErrorMessage } from '../work-schedule/workScheduleSaga'
import {
  fetchFaultListRequest,
  fetchFaultListSuccess,
  fetchFaultListFailure,
  fetchFaultDetailsRequest,
  fetchFaultDetailsSuccess,
  faultFilterKey,
} from './faultSlice'

/**
 * Tải danh sách sự cố cho một nơi dùng (key).
 * Kết quả của lượt tải cũ (đổi tuyến nhanh) bị reducer bỏ qua nhờ so filterKey.
 */
function* handleFetchFaultList(action: PayloadAction<{ key: string; filter: GetFaultsFilter }>) {
  const { key, filter } = action.payload
  const filterKey = faultFilterKey(filter)
  try {
    const res: FaultItemPagedResult = yield call([faultAPI, faultAPI.getFaults], filter)
    yield put(fetchFaultListSuccess({ key, filterKey, faults: res.items || [] }))
  } catch (error: unknown) {
    const errorMsg = extractApiErrorMessage(error, 'Không thể tải danh sách sự cố từ máy chủ.')
    yield put(fetchFaultListFailure({ key, filterKey, error: errorMsg }))
  }
}

/** Tải chi tiết từng sự cố; mã nào lỗi thì đưa vào failedIds, không làm hỏng cả danh sách */
function* fetchOneFault(id: string) {
  try {
    const fault: FaultItem = yield call([faultAPI, faultAPI.getFaultDetail], id)
    return fault || null
  } catch {
    return null
  }
}

function* handleFetchFaultDetails(action: PayloadAction<string[]>) {
  const ids = action.payload
  const results: (FaultItem | null)[] = yield all(ids.map((id) => call(fetchOneFault, id)))
  const faults: FaultItem[] = []
  const failedIds: string[] = []
  results.forEach((fault, idx) => {
    if (fault) faults.push(fault)
    else failedIds.push(ids[idx])
  })
  yield put(fetchFaultDetailsSuccess({ requestKey: ids.join(','), faults, failedIds }))
}

export default function* faultSaga() {
  yield all([
    takeEvery(fetchFaultListRequest.type, handleFetchFaultList),
    takeLatest(fetchFaultDetailsRequest.type, handleFetchFaultDetails),
  ])
}
