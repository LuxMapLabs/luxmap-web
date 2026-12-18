import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { FixtureTable } from '../../pages/assets/components/fixtures/components/FixtureTable'
import { FixtureDetailModal } from '../../pages/assets/components/fixtures/components/FixtureDetailModal'
import { PoleDetailModal } from '../../pages/assets/components/poles/components/PoleDetailModal'
import type { ManagedFixture } from '../../hooks/assets/useAssetData'
import type { PoleListItem } from '../../types/assets/poles'
import type { ActiveFixture, CreateFixtureRequest, UpdateFixtureRequest } from '../../types/assets/fixtures'
import { AddFixtureModal } from '../../pages/assets/components/fixtures/components/AddFixtureModal'
import { changedLabelFields } from '../../utils/assets/fixtureLabel'
import { isNoWarranty } from '../../utils/assets/fixtureWarranty'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))

const renderWithStore = (ui: React.ReactElement) =>
  render(<Provider store={configureStore({ reducer: rootReducer })}>{ui}</Provider>)

// Bộ đèn mới được gắn khi Quản lý duyệt phiếu sửa chữa có khai báo "Thay bộ đèn"
const activeFixture = {
  fixture_id: 'FIX-0101',
  fixture_type: 'led_road_lamp',
  power_source: 'grid',
  lamp_watt: 100,
  lamp_count: 1,
  install_date: '2026-12-10',
  warranty_expiry: '2028-12-10',
  warranty_status: 'active',
  data_source: 'field',
  manufacturer: 'Rạng Đông',
  lamp_model: 'LED-100',
  lamp_code: 'RD-001',
} as const

const pole = {
  pole_id: 'POLE-012',
  external_ref: 'CT-012',
  segment_id: 'SEG-001',
  feeder_id: null,
  commune_id: 'COM-001',
  commune_name: 'Xã A',
  near_sensitive_poi: false,
  data_source: 'field',
  location: { lat: 10.97, lng: 106.49 },
  updated_at: '2026-12-10T00:00:00Z',
  active_fixture: activeFixture,
} as unknown as PoleListItem

const fixture = { ...activeFixture, pole_id: 'POLE-012', pole_external_ref: 'CT-012', removed_date: null } as unknown as ManagedFixture

describe('Hãng, model, mã đèn của bộ đèn đang lắp', () => {
  it('chi tiết cột hiện hãng, model và mã đèn', () => {
    renderWithStore(<PoleDetailModal isOpen pole={pole} segments={[]} cabinets={[]} onClose={vi.fn()} />)
    expect(screen.getByText('Rạng Đông')).toBeInTheDocument()
    expect(screen.getByText('LED-100')).toBeInTheDocument()
    expect(screen.getByText('RD-001')).toBeInTheDocument()
  })

  it('chi tiết cột hiện "—" khi bộ đèn chưa có thông tin tem', () => {
    const bare = {
      ...pole,
      active_fixture: { ...activeFixture, manufacturer: null, lamp_model: null, lamp_code: null },
    } as unknown as PoleListItem
    renderWithStore(<PoleDetailModal isOpen pole={bare} segments={[]} cabinets={[]} onClose={vi.fn()} />)
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Chưa cấp mã')).toBeInTheDocument()
  })

  it('chi tiết bộ đèn hiện đủ ba trường', () => {
    renderWithStore(<FixtureDetailModal isOpen fixture={fixture} onClose={vi.fn()} />)
    expect(screen.getByText('Hãng sản xuất')).toBeInTheDocument()
    expect(screen.getByText('Rạng Đông')).toBeInTheDocument()
    expect(screen.getByText('LED-100')).toBeInTheDocument()
    expect(screen.getByText('RD-001')).toBeInTheDocument()
  })

  it('bảng đèn hiện mã đèn và hãng dưới mã đèn', () => {
    renderWithStore(<FixtureTable fixtures={[fixture]} poles={[pole]} onEditFixture={vi.fn()} />)
    expect(screen.getByText('RD-001')).toBeInTheDocument()
    expect(screen.getByText(/Rạng Đông LED-100/)).toBeInTheDocument()
  })
})

describe('Form bộ đèn: hãng, model, mã đèn', () => {
  const editTarget = {
    fixture: { ...activeFixture, fixture_id: 'FIX-0101' } as unknown as ActiveFixture & { fixture_id: string },
    poleLabel: 'CT-012',
  }

  it('sửa bộ đèn: điền sẵn ba trường và chỉ gửi trường đã đổi', () => {
    const onUpdateFixture = vi.fn()
    renderWithStore(
      <AddFixtureModal isOpen onClose={vi.fn()} poles={[pole]} editFixture={editTarget} onUpdateFixture={onUpdateFixture} />
    )
    expect((screen.getByLabelText('Hãng sản xuất') as HTMLInputElement).value).toBe('Rạng Đông')
    expect((screen.getByLabelText('Mã đèn') as HTMLInputElement).value).toBe('RD-001')

    fireEvent.change(screen.getByLabelText('Mã đèn'), { target: { value: ' RD-002 ' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/ }))
    const payload = onUpdateFixture.mock.calls[0][1] as UpdateFixtureRequest
    expect(payload.lamp_code).toBe('RD-002')
    expect(payload).not.toHaveProperty('manufacturer')
    expect(payload).not.toHaveProperty('lamp_model')
  })

  it('sửa từ nơi không có sẵn ba trường (bản đồ GIS) thì không xóa chúng', () => {
    const onUpdateFixture = vi.fn()
    const bare = {
      ...editTarget,
      fixture: { ...editTarget.fixture, manufacturer: undefined, lamp_model: undefined, lamp_code: undefined },
    }
    renderWithStore(
      <AddFixtureModal isOpen onClose={vi.fn()} poles={[pole]} editFixture={bare} onUpdateFixture={onUpdateFixture} />
    )
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/ }))
    const payload = onUpdateFixture.mock.calls[0][1] as UpdateFixtureRequest
    expect(payload).not.toHaveProperty('manufacturer')
    expect(payload).not.toHaveProperty('lamp_code')
  })

  it('xóa trắng một trường khi sửa thì gửi null', () => {
    expect(changedLabelFields({ manufacturer: 'Rạng Đông' }, { manufacturer: null })).toEqual({ manufacturer: null })
    expect(changedLabelFields({ lamp_code: null }, { lamp_code: null })).toEqual({})
  })

  it('gắn bộ đèn cho một cột thì gửi kèm mã đèn', () => {
    const onAddFixtures = vi.fn()
    const empty = { ...pole, pole_id: 'POLE-020', external_ref: 'CT-020', active_fixture: undefined } as PoleListItem
    renderWithStore(<AddFixtureModal isOpen onClose={vi.fn()} poles={[empty]} fixedPole={empty} onAddFixtures={onAddFixtures} />)
    fireEvent.change(screen.getByLabelText('Công suất (W)'), { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText('Hãng sản xuất'), { target: { value: 'Philips' } })
    fireEvent.change(screen.getByLabelText('Mã đèn'), { target: { value: 'PH-9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gắn bộ đèn' }))
    const [request] = onAddFixtures.mock.calls[0][0] as CreateFixtureRequest[]
    expect(request).toMatchObject({ manufacturer: 'Philips', lamp_model: null, lamp_code: 'PH-9' })
  })
})

describe('Không bảo hành (bảo hành 0 tháng)', () => {
  it('nhận ra hạn bảo hành bằng đúng ngày lắp', () => {
    expect(isNoWarranty({ install_date: '2026-12-10', warranty_expiry: '2026-12-10' })).toBe(true)
    expect(isNoWarranty({ install_date: '2026-12-10', warranty_expiry: '2028-12-10' })).toBe(false)
    expect(isNoWarranty({ install_date: '2026-12-10', warranty_expiry: null })).toBe(false)
  })

  it('bảng đèn và chi tiết bộ đèn hiện "Không bảo hành" thay vì hết hạn', () => {
    const zero = { ...fixture, warranty_expiry: '2026-12-10', warranty_status: 'expired' } as ManagedFixture
    const { unmount } = renderWithStore(<FixtureTable fixtures={[zero]} poles={[pole]} onEditFixture={vi.fn()} />)
    expect(screen.getByText('Không bảo hành')).toBeInTheDocument()
    unmount()
    renderWithStore(<FixtureDetailModal isOpen fixture={zero} onClose={vi.fn()} />)
    expect(screen.getAllByText('Không bảo hành').length).toBe(2)
    expect(screen.queryByText(/Hết hạn/)).not.toBeInTheDocument()
  })
})
