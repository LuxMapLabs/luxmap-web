import { describe, expect, it } from 'vitest'
import reducer, {
  fetchCitizenScreeningRequest,
  fetchCitizenScreeningSuccess,
} from '../../feature/dashboard/dashboardSlice'
import type { CitizenScreeningStatistics } from '../../types/statistics/citizen-screening'

const stats = (asOf: string): CitizenScreeningStatistics => ({ as_of: asOf, from: '2026-11-03', to: '2026-12-02', sources: [] })

const start = () => reducer(undefined, { type: '@@init' })

describe('dashboardSlice · báo cáo QR sàng lọc bằng CV', () => {
  it('tải lỗi lần đầu để số liệu rỗng và tắt trạng thái đang tải', () => {
    let state = reducer(start(), fetchCitizenScreeningRequest(null))
    expect(state.citizenScreeningLoading).toBe(true)
    state = reducer(state, fetchCitizenScreeningSuccess(null))
    expect(state.citizenScreening).toBeNull()
    expect(state.citizenScreeningLoading).toBe(false)
  })

  it('tải lại lỗi cùng phạm vi giữ số liệu cũ và tắt trạng thái đang tải', () => {
    let state = reducer(start(), fetchCitizenScreeningRequest('seg-1'))
    state = reducer(state, fetchCitizenScreeningSuccess(stats('A')))
    state = reducer(state, fetchCitizenScreeningRequest('seg-1'))
    expect(state.citizenScreening?.as_of).toBe('A')
    expect(state.citizenScreeningLoading).toBe(true)
    state = reducer(state, fetchCitizenScreeningSuccess(null))
    expect(state.citizenScreening?.as_of).toBe('A')
    expect(state.citizenScreeningLoading).toBe(false)
    state = reducer(state, fetchCitizenScreeningSuccess(stats('B')))
    expect(state.citizenScreening?.as_of).toBe('B')
  })

  it('đổi phạm vi xoá số liệu cũ ngay lúc yêu cầu; toàn địa bàn là phạm vi all', () => {
    let state = reducer(start(), fetchCitizenScreeningRequest('seg-1'))
    state = reducer(state, fetchCitizenScreeningSuccess(stats('A')))
    expect(state.citizenScreeningScope).toBe('seg-1')

    state = reducer(state, fetchCitizenScreeningRequest('seg-2'))
    expect(state.citizenScreening).toBeNull()
    expect(state.citizenScreeningScope).toBe('seg-2')
    state = reducer(state, fetchCitizenScreeningSuccess(null))
    expect(state.citizenScreening).toBeNull()

    state = reducer(state, fetchCitizenScreeningRequest(null))
    expect(state.citizenScreeningScope).toBe('all')
  })
})
