import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('../../feature/assets/assetAPI', () => ({
  default: {
    createCabinet: vi.fn(),
    getCabinets: vi.fn(),
    createFeeder: vi.fn(),
  },
}))

import assetAPI from '../../feature/assets/assetAPI'
import { handleCreateCabinetsBulk } from '../../feature/assets/assetSaga'
import { createCabinetsBulkRequest } from '../../feature/assets/assetSlice'
import type { CabinetListItem, CreateCabinetRequest } from '../../types/assets/cabinets'

const api = vi.mocked(assetAPI)

const request: CreateCabinetRequest = {
  external_ref: 'CAB-05',
  cabinet_name: 'Tủ A - 05',
  commune_id: 'COM-001',
  geom_wkt: 'POINT(106.4935 10.97)',
  data_source: 'field',
}

const cabinet = (cabinet_id: string, external_ref: string, commune_id = 'COM-001'): CabinetListItem => ({
  cabinet_id,
  external_ref,
  cabinet_name: external_ref,
  commune_id,
  commune_name: commune_id,
  data_source: 'field',
  location: { lat: 10.97, lng: 106.49 },
  feeder_ids: [],
  iot_node_ids: [],
  updated_at: '2026-12-02T00:00:00Z',
})

const run = () =>
  runSaga({ dispatch: (_a: Action) => undefined }, handleCreateCabinetsBulk, createCabinetsBulkRequest([request])).toPromise()

describe('Tủ mới: mạch đầu tiên phải gắn đúng tủ', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  it('không đọc được ID từ header Location thì tìm lại tủ theo mã tham chiếu trong xã rồi gắn mạch', async () => {
    api.createCabinet.mockResolvedValue(null)
    api.getCabinets.mockResolvedValue({
      items: [cabinet('cab_other', 'CAB-05', 'COM-002'), cabinet('cab_new', 'cab-05')],
      total: 2,
    })

    await run()

    expect(api.createFeeder).toHaveBeenCalledWith({
      feeder_name: 'Lộ 1 - Tủ A - 05',
      external_ref: 'FDR-CAB-05',
      cabinet_id: 'cab_new',
      commune_id: 'COM-001',
    })
  })

  it('có ID từ header Location thì dùng luôn, không gọi lại danh sách tủ', async () => {
    api.createCabinet.mockResolvedValue('cab_from_header')

    await run()

    expect(api.getCabinets).not.toHaveBeenCalled()
    expect(api.createFeeder).toHaveBeenCalledWith(expect.objectContaining({ cabinet_id: 'cab_from_header' }))
  })

  it('không tìm được tủ thì không tạo mạch không gắn tủ', async () => {
    api.createCabinet.mockResolvedValue(null)
    api.getCabinets.mockResolvedValue({ items: [cabinet('cab_x', 'CAB-99')], total: 1 })

    await run()

    expect(api.createFeeder).not.toHaveBeenCalled()
  })
})
