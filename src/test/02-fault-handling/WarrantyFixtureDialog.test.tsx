import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

vi.mock('../../feature/assets/assetAPI', () => ({
  default: { getPoleAssetDetail: vi.fn() },
}))

import assetAPI from '../../feature/assets/assetAPI'
import assetReducer from '../../feature/assets/assetSlice'
import assetSaga from '../../feature/assets/assetSaga'
import { WarrantyTableCard } from '../../pages/dashboard/components/WarrantyTableCard'
import type { WarrantyItem } from '../../types/statistics/warranty'
import type { PoleDetail } from '../../types/assets/poles'

const item = (patch: Partial<WarrantyItem> = {}): WarrantyItem => ({
  pole_id: 'POL-9',
  segment_id: 'SEG-1',
  commune_id: 'COM-1',
  data_source: 'field',
  fixture_id: 'FIX-0330',
  fixture_type: 'led_road_lamp',
  lamp_watt: 80,
  lamp_count: 1,
  install_date: '2019-05-10',
  warranty_expiry: '2022-05-10',
  warranty_status: 'expired',
  days_remaining: -1681,
  ...patch,
})

const poleDetail = (fixtureId: string): PoleDetail =>
  ({
    pole: {
      pole_id: 'POL-9',
      external_ref: 'IOT-009',
      active_fixtures: [
        {
          fixture_id: fixtureId,
          fixture_type: 'led_road_lamp',
          power_source: 'grid',
          lamp_watt: 80,
          lamp_count: 1,
          install_date: '2019-05-10',
          warranty_expiry: '2022-05-10',
          warranty_status: 'expired',
          data_source: 'field',
          manufacturer: 'Rạng Đông',
        },
      ],
    },
    segment_name: 'Tuyến 1',
    geom_wkt: null,
    created_at: null,
  }) as unknown as PoleDetail

const renderCard = (items: WarrantyItem[]) => {
  const sagaMiddleware = createSagaMiddleware()
  const store = configureStore({
    reducer: { assets: assetReducer },
    middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sagaMiddleware),
  })
  sagaMiddleware.run(assetSaga)
  // Bảng tra mã cột đã có sẵn: không gọi API mã cột
  store.dispatch({ type: 'assets/fetchPoleCodesSuccess', payload: { 'POL-9': 'IOT-009' } })
  render(
    <Provider store={store}>
      <WarrantyTableCard
        items={items}
        activeTab="all"
        onTabChange={vi.fn()}
        segmentNameMap={{ 'SEG-1': 'Tuyến 1' }}
        expiredCount={1}
        expiringCount={0}
        totalCount={items.length}
      />
    </Provider>
  )
  return store
}

beforeEach(() => {
  vi.mocked(assetAPI.getPoleAssetDetail).mockReset()
})

describe('Dashboard — bấm hàng ở tab Bảo hành bóng đèn mở chi tiết bóng', () => {
  it('tải cột rồi mở popup chi tiết đúng bộ đèn của hàng', async () => {
    vi.mocked(assetAPI.getPoleAssetDetail).mockResolvedValue(poleDetail('FIX-0330'))
    renderCard([item()])

    fireEvent.click(screen.getByText('FIX-0330').closest('tr')!)
    expect(screen.getByText(/Đang tải thông tin bóng FIX-0330/)).toBeTruthy()

    expect(await screen.findByText('Đèn LED Chiếu Sáng Đường Phố')).toBeTruthy()
    expect(screen.getByText('Rạng Đông')).toBeTruthy()
    expect(assetAPI.getPoleAssetDetail).toHaveBeenCalledWith('POL-9')
  })

  it('bóng đã thay khỏi cột thì báo, không hiện chi tiết bóng khác', async () => {
    vi.mocked(assetAPI.getPoleAssetDetail).mockResolvedValue(poleDetail('FIX-NEW'))
    renderCard([item()])

    fireEvent.click(screen.getByText('FIX-0330').closest('tr')!)
    expect(await screen.findByText('Bóng này không còn lắp trên cột')).toBeTruthy()
  })

  it('tải lỗi thì hiện lỗi và cho tải lại', async () => {
    vi.mocked(assetAPI.getPoleAssetDetail)
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce(poleDetail('FIX-0330'))
    renderCard([item()])

    fireEvent.click(screen.getByText('FIX-0330').closest('tr')!)
    expect(await screen.findByText('Không tải được thông tin bóng')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    await waitFor(() => expect(screen.getByText('Đèn LED Chiếu Sáng Đường Phố')).toBeTruthy())
    expect(assetAPI.getPoleAssetDetail).toHaveBeenCalledTimes(2)
  })

  it('hàng thiếu mã cột hoặc mã bóng thì không bấm được', () => {
    renderCard([item({ fixture_id: null })])
    fireEvent.click(screen.getByText('Chưa gán mã').closest('tr')!)
    expect(assetAPI.getPoleAssetDetail).not.toHaveBeenCalled()
  })
})
