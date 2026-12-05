import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('../../feature/assets/assetAPI', () => ({
  default: {
    getSegments: vi.fn(),
    getCabinets: vi.fn(),
    getFeeders: vi.fn(),
    getPoles: vi.fn(),
  },
}))

import assetAPI from '../../feature/assets/assetAPI'
import { handleFetchAssets } from '../../feature/assets/assetSaga'
import { fetchAssetsSuccess } from '../../feature/assets/assetSlice'
import type { AssetQueryParams } from '../../feature/assets/assetAPI'
import type { PoleListItem } from '../../types/assets/poles'

const api = vi.mocked(assetAPI)

// Giống backend: page_size quá 200 bị cắt còn 200
const pagedPoles = (total: number) => async (params?: AssetQueryParams) => {
  const size = Math.min(params?.page_size ?? 50, 200)
  const page = params?.page ?? 1
  const start = (page - 1) * size
  const items = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, i) => ({
    pole_id: `pole_${start + i + 1}`,
    external_ref: `POLE-${start + i + 1}`,
  })) as PoleListItem[]
  return { page, page_size: size, total, items }
}

describe('Tải danh sách tài sản: đọc hết các trang', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.getSegments.mockResolvedValue({ page: 1, page_size: 200, total: 0, items: [] })
    api.getCabinets.mockResolvedValue({ page: 1, page_size: 200, total: 0, items: [] })
    api.getFeeders.mockResolvedValue({ page: 1, page_size: 200, total: 0, items: [] })
  })

  it('có 450 cột thì tải đủ 450 cột qua 3 trang, không dừng ở 200', async () => {
    api.getPoles.mockImplementation(pagedPoles(450))
    const dispatched: Action[] = []
    await runSaga({ dispatch: (a: Action) => dispatched.push(a) }, handleFetchAssets).toPromise()

    const success = dispatched.find((a) => a.type === fetchAssetsSuccess.type) as ReturnType<typeof fetchAssetsSuccess>
    expect(success.payload.poles).toHaveLength(450)
    expect(success.payload.poles[449].external_ref).toBe('POLE-450')
    expect(api.getPoles).toHaveBeenCalledTimes(3)
    expect(api.getPoles).toHaveBeenCalledWith({ page: 3, page_size: 200 })
  })

  it('ít hơn một trang thì chỉ gọi 1 lần', async () => {
    api.getPoles.mockImplementation(pagedPoles(105))
    const dispatched: Action[] = []
    await runSaga({ dispatch: (a: Action) => dispatched.push(a) }, handleFetchAssets).toPromise()

    const success = dispatched.find((a) => a.type === fetchAssetsSuccess.type) as ReturnType<typeof fetchAssetsSuccess>
    expect(success.payload.poles).toHaveLength(105)
    expect(api.getPoles).toHaveBeenCalledTimes(1)
  })
})
