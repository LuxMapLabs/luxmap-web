import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { FixtureTable } from '../../pages/assets/components/fixtures/components/FixtureTable'
import { FixtureDetailModal } from '../../pages/assets/components/fixtures/components/FixtureDetailModal'
import { PoleDetailModal } from '../../pages/assets/components/poles/components/PoleDetailModal'
import type { ManagedFixture } from '../../hooks/assets/useAssetData'
import type { PoleListItem } from '../../types/assets/poles'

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
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3)
  })

  it('chi tiết bộ đèn hiện đủ ba trường', () => {
    renderWithStore(<FixtureDetailModal isOpen fixture={fixture} onClose={vi.fn()} />)
    expect(screen.getByText('Hãng sản xuất')).toBeInTheDocument()
    expect(screen.getByText('Rạng Đông')).toBeInTheDocument()
    expect(screen.getByText('LED-100')).toBeInTheDocument()
    expect(screen.getByText('RD-001')).toBeInTheDocument()
  })

  it('bảng đèn hiện mã đèn và hãng dưới mã bộ đèn', () => {
    renderWithStore(<FixtureTable fixtures={[fixture]} poles={[pole]} onEditFixture={vi.fn()} />)
    expect(screen.getByTitle('Mã đèn trên tem')).toHaveTextContent('RD-001')
    expect(screen.getByText(/Rạng Đông LED-100/)).toBeInTheDocument()
  })
})
