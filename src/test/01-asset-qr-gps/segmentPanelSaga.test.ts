import { afterEach, describe, expect, it, vi } from 'vitest'
import { runSaga } from 'redux-saga'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import assetAPI from '../../feature/assets/assetAPI'
import mapAPI from '../../feature/map/mapAPI'
import { handleFetchSegmentPanel } from '../../feature/map/mapSaga'
import { fetchSegmentPanelRequest } from '../../feature/map/mapSlice'
import { loginSuccess } from '../../feature/auth/authSlice'
import type { CurrentUserResponse } from '../../types/auth/me'

afterEach(() => vi.restoreAllMocks())

describe('segmentPanel saga', () => {
  const setup = (withBounds = true) => {
    const store = configureStore({ reducer: rootReducer })
    store.dispatch(loginSuccess({ user: {
      role: 'MaintenanceEngineer', map_bounds: withBounds ? { bbox: { min_lng: 106, min_lat: 10, max_lng: 107, max_lat: 11 } } : null,
    } as CurrentUserResponse }))
    const action = fetchSegmentPanelRequest('SEG-001')
    store.dispatch(action)
    return { store, run: () => runSaga({ dispatch: store.dispatch, getState: store.getState }, handleFetchSegmentPanel, action).toPromise() }
  }

  it('luôn gửi bbox và segment_id, không dùng bộ lọc trạng thái của bản đồ', async () => {
    vi.spyOn(assetAPI, 'getSegmentDetail').mockResolvedValue({ geom_wkt: 'LINESTRING(106 10, 107 11)' } as never)
    const poles = vi.spyOn(mapAPI, 'getPoles').mockResolvedValue({ features: [] })
    const { store, run } = setup()
    await run()
    expect(poles).toHaveBeenCalledWith({ bbox: '106,10,107,11', segment_id: 'SEG-001' })
    expect(store.getState().map.segmentPanel).toMatchObject({ loading: false, error: null, geomWkt: 'LINESTRING(106 10, 107 11)' })
  })

  it('thiếu hình tuyến vẫn tải trạng thái; thiếu bbox thì báo lỗi, không gọi API map sai hợp đồng', async () => {
    vi.spyOn(assetAPI, 'getSegmentDetail').mockRejectedValue(new Error('no geometry'))
    const poles = vi.spyOn(mapAPI, 'getPoles').mockResolvedValue({ features: [] })
    const first = setup()
    await first.run()
    expect(first.store.getState().map.segmentPanel).toMatchObject({ loading: false, error: null, geomWkt: null })
    poles.mockClear()
    const second = setup(false)
    await second.run()
    expect(poles).not.toHaveBeenCalled()
    expect(second.store.getState().map.segmentPanel?.error).toContain('phạm vi bản đồ')
  })
})
