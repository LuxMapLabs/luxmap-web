import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore, type Middleware, type UnknownAction } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { PolesTab } from '../../pages/assets/components/poles/PolesTab'
import { PoleTable } from '../../pages/assets/components/poles/components/PoleTable'
import { PoleDetailModal } from '../../pages/assets/components/poles/components/PoleDetailModal'
import { PoleQrModal } from '../../pages/assets/components/poles/components/PoleQrModal'
import { FixtureDetailModal } from '../../pages/assets/components/fixtures/components/FixtureDetailModal'
import { ConfirmDeleteAssetModal } from '../../pages/assets/components/common/ConfirmDeleteAssetModal'
import { fetchPoleQrSuccess, issueQrCodeRequest } from '../../feature/qr-code/qrCodeSlice'
import type { PoleListItem } from '../../types/assets/poles'
import type { CabinetListItem } from '../../types/assets/cabinets'
import type { SegmentListItem } from '../../types/assets/segments'
import type { FeederListItem } from '../../types/assets/feeders'
import type { ManagedFixture } from '../../hooks/assets/useAssetData'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))
vi.mock('qrcode', () => ({
  default: { toDataURL: (_url: string, _opts: unknown, cb: (e: Error | null, u: string) => void) => cb(null, 'data:image/png;base64,QR') },
}))

const cabinet = {
  cabinet_id: 'cab_01',
  external_ref: 'CAB-01',
  cabinet_name: 'Tủ điện Tỉnh Lộ 8',
  feeder_ids: ['fdr_01'],
  iot_node_ids: [],
} as unknown as CabinetListItem

const segment = {
  segment_id: 'seg_01',
  external_ref: 'SEG-01',
  segment_name: 'Tuyến Tỉnh Lộ 8',
} as unknown as SegmentListItem

const feeder = {
  feeder_id: 'fdr_01',
  external_ref: 'FDR-01',
  feeder_name: 'Lộ 1',
  pole_count: 1,
  cabinet: { cabinet_id: 'cab_01' },
} as unknown as FeederListItem

const poleWithFixture = {
  pole_id: 'pole_01',
  external_ref: 'POLE-A',
  segment_id: 'seg_01',
  feeder_id: 'fdr_01',
  cabinet_id: 'cab_01',
  commune_id: 'com_01',
  commune_name: 'Xã Phú Hòa Đông',
  data_source: 'field',
  near_sensitive_poi: false,
  location: { lat: 10.97, lng: 106.49 },
  updated_at: null,
  active_fixture: {
    fixture_id: 'FIX-0080',
    fixture_type: 'led_road_lamp',
    power_source: 'grid',
    lamp_watt: 60,
    lamp_count: 2,
    install_date: '2025-01-15',
    warranty_status: 'active',
  },
} as unknown as PoleListItem

const poleWithoutFixture = {
  ...poleWithFixture,
  pole_id: 'pole_02',
  external_ref: 'POLE-B',
  segment_id: null,
  feeder_id: null,
  cabinet_id: null,
  active_fixture: undefined,
} as unknown as PoleListItem

const renderPolesTab = (poles = [poleWithFixture, poleWithoutFixture]) =>
  render(
    <Provider store={configureStore({ reducer: rootReducer })}>
      <PolesTab
        poles={poles}
        cabinets={[cabinet]}
        segments={[segment]}
        feeders={[feeder]}
        onAddPole={vi.fn()}
        onAddPoles={vi.fn()}
        onUpdatePole={vi.fn()}
      />
    </Provider>
  )

describe('Tab Cột: các lỗi đã sửa sau review', () => {
  it.each(['  POLE_01  ', 'POLE-A', 'CAB-01', 'tu dien tinh', 'FDR-01', 'SEG-01', 'FIX-0080'])(
    'tìm "%s" ra đúng cột theo mã hoặc tài sản liên kết',
    (query) => {
      renderPolesTab()
      fireEvent.change(screen.getByPlaceholderText(/Tìm theo mã cột/), { target: { value: query } })
      expect(screen.getByText('POLE-A')).toBeInTheDocument()
      expect(screen.queryByText('POLE-B')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: '1 cột' })).toBeInTheDocument()
    }
  )

  it('tìm mã đầy đủ phân biệt mã cột với mã bộ đèn cùng phần số', () => {
    const fixture = poleWithFixture.active_fixture!
    renderPolesTab([
      { ...poleWithoutFixture, pole_id: 'POLE-0182', external_ref: 'POLE-0182' },
      {
        ...poleWithFixture,
        pole_id: 'POLE-0178',
        external_ref: 'POLE-0178',
        active_fixture: { ...fixture, fixture_id: 'FIX-0182' },
      },
    ])
    const search = screen.getByPlaceholderText(/Tìm theo mã cột/)

    fireEvent.change(search, { target: { value: 'POLE-0182' } })
    expect(screen.getByText('POLE-0182')).toBeInTheDocument()
    expect(screen.queryByText('POLE-0178')).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'FIX-0182' } })
    expect(screen.getByText('POLE-0178')).toBeInTheDocument()
    expect(screen.queryByText('POLE-0182')).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: '0182' } })
    expect(screen.getByText('POLE-0182')).toBeInTheDocument()
    expect(screen.getByText('POLE-0178')).toBeInTheDocument()
  })

  it('cột chưa gắn bộ đèn mang badge màu trung tính, không đỏ như "Mất sáng"', () => {
    render(
      <PoleTable
        poles={[poleWithoutFixture]}
        cabinets={[cabinet]}
        segments={[segment]}
        onViewDetail={vi.fn()}
        onEdit={vi.fn()}
        onViewCabinetDetail={vi.fn()}
      />
    )
    const badge = screen.getByText('Chưa gắn bộ đèn').closest('span') as HTMLElement
    expect(badge.className).not.toMatch(/rose/)
  })

  it('popup cột hiện mã tủ và mã mạch trên 2 dòng riêng', () => {
    render(
      <PoleDetailModal isOpen pole={poleWithFixture} cabinets={[cabinet]} segments={[segment]} feeders={[feeder]} onClose={vi.fn()} />
    )
    expect(screen.getByText('Tủ điện:').parentElement).toHaveTextContent('Tủ điện:CAB-01(Tủ điện Tỉnh Lộ 8)')
    expect(screen.getByText('Mạch điện:').parentElement).toHaveTextContent('Mạch điện:FDR-01(Lộ 1)')
    expect(screen.getByText('120 W')).toBeInTheDocument()
  })

  it('popup cột không tự điền công suất khi thiếu dữ liệu', () => {
    const pole = {
      ...poleWithFixture,
      active_fixture: { ...poleWithFixture.active_fixture, lamp_watt: 0 },
    } as PoleListItem
    render(<PoleDetailModal isOpen pole={pole} onClose={vi.fn()} />)
    expect(screen.queryByText(/100 W/)).not.toBeInTheDocument()
    expect(screen.getByText('Bộ đèn:').parentElement).toHaveTextContent('2 bóng·-')
  })

  it('cấp mã QR mới phải bấm xác nhận rồi mới gửi yêu cầu', () => {
    const actions: UnknownAction[] = []
    const recorder: Middleware = () => (next) => (action) => {
      actions.push(action as UnknownAction)
      return next(action)
    }
    const store = configureStore({
      reducer: rootReducer,
      middleware: (getDefault) => getDefault().concat(recorder),
    })
    render(
      <Provider store={store}>
        <PoleQrModal isOpen pole={poleWithFixture} onClose={vi.fn()} />
      </Provider>
    )
    act(() => {
      store.dispatch(
        fetchPoleQrSuccess({
          poleId: 'pole_01',
          qrItem: {
            qr_id: 'QR-1',
            code: 'abc',
            url: 'https://luxmap.test/r/abc',
            pole_id: 'pole_01',
            commune_id: 'com_01',
            active: true,
            created_at: '2026-11-18T00:00:00Z',
            created_by: 'manager',
            revoked_at: null,
            revoked_by: null,
          },
        })
      )
    })

    const issued = () => actions.filter((a) => a.type === issueQrCodeRequest.type)
    fireEvent.click(screen.getByRole('button', { name: /Cấp mã mới/ }))
    expect(issued()).toHaveLength(0)
    expect(screen.getByText('Xác nhận cấp mã QR mới?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Đồng ý cấp mã mới' }))
    expect(issued()).toHaveLength(1)
  })

  it('popup bộ đèn không tự bịa mã, công suất và đọc bảo hành từ warranty_status', () => {
    const fixture = {
      fixture_id: null,
      fixture_type: 'led_road_lamp',
      power_source: 'grid',
      lamp_watt: 0,
      lamp_count: 0,
      install_date: null,
      warranty_expiry: '2026-12-20',
      warranty_status: 'expiring',
      pole_id: 'pole_01',
      pole_external_ref: 'POLE-A',
      removed_date: null,
    } as unknown as ManagedFixture
    const { rerender } = render(<FixtureDetailModal isOpen fixture={fixture} onClose={vi.fn()} />)
    expect(screen.queryByText(/FIX-POLE-A|FIX-UNKNOWN/)).not.toBeInTheDocument()
    expect(screen.queryByText(/100 W/)).not.toBeInTheDocument()
    expect(screen.getByText('Sắp hết hạn')).toBeInTheDocument()

    rerender(
      <FixtureDetailModal
        isOpen
        fixture={{ ...fixture, warranty_expiry: null, warranty_status: 'unknown' } as ManagedFixture}
        onClose={vi.fn()}
      />
    )
    expect(screen.getAllByText('Chưa ghi nhận').length).toBeGreaterThan(0)
    expect(screen.queryByText('Còn hạn')).not.toBeInTheDocument()
  })

  it('popup cột chỉ hiện tên người cập nhật, không hiện mã tài khoản', () => {
    const pole = { ...poleWithFixture, note: 'Ghi chú', updated_by: 'USR-003', updated_by_name: 'Kỹ sư A' } as PoleListItem
    render(<PoleDetailModal isOpen pole={pole} onClose={vi.fn()} />)
    expect(screen.getByText('Kỹ sư A')).toBeInTheDocument()
    expect(screen.queryByText(/USR-003/)).not.toBeInTheDocument()
  })

  it('modal xoá hiện tên kèm mã hiển thị, không hiện mã nội bộ', () => {
    render(
      <ConfirmDeleteAssetModal
        isOpen
        assetTypeLabel="Mạch Điện"
        assetId="fdr_01"
        assetName="Lộ 1"
        assetCode="FDR-01"
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    )
    expect(screen.getAllByText('Lộ 1 (FDR-01)').length).toBeGreaterThan(0)
    expect(screen.queryByText(/fdr_01/)).not.toBeInTheDocument()
  })
})
