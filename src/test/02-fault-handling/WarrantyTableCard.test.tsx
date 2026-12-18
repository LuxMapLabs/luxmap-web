import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import assetReducer, { fetchPoleCodesSuccess } from '../../feature/assets/assetSlice'
import { WarrantyTableCard, type WarrantyFilter } from '../../pages/dashboard/components/WarrantyTableCard'
import { fetchAllWarranty } from '../../feature/dashboard/warrantyPaging'
import { filterWarrantyItems, paginate } from '../../utils/dashboard/warrantyList'
import type { WarrantyItem, WarrantyList } from '../../types/statistics/warranty'

const item = (i: number, over: Partial<WarrantyItem> = {}): WarrantyItem => ({
  pole_id: `POLE-${String(i).padStart(4, '0')}`,
  segment_id: i % 2 === 0 ? 'SEG-001' : 'SEG-002',
  commune_id: 'COM-001',
  data_source: 'field',
  fixture_id: `FIX-${String(i).padStart(4, '0')}`,
  lamp_code: null,
  fixture_type: 'led_road_lamp',
  lamp_watt: 60,
  lamp_count: 1,
  install_date: '2021-03-05',
  warranty_expiry: '2023-03-05',
  warranty_status: 'expired',
  days_remaining: -100,
  ...over,
})

const segmentNameMap = { 'SEG-001': 'Tuyến A - Tỉnh Lộ 8', 'SEG-002': 'Tuyến B - Nguyễn Văn Ni' }
const lookups = {
  poleCode: (id?: string | null) => (id === 'POLE-0003' ? 'EXT-CAY-03' : id || '-'),
  segmentName: (id?: string | null) => segmentNameMap[(id || '') as keyof typeof segmentNameMap] || '',
}

it('tìm bảng bảo hành theo mã đèn (lamp_code)', () => {
  const rows = [item(1, { lamp_code: 'LB-001-D' }), item(2, { lamp_code: 'LB-002-D' })]
  expect(filterWarrantyItems(rows, 'lb-002-d', lookups)).toEqual([rows[1]])
})

describe('warrantyList — tìm kiếm và phân trang', () => {
  const items = Array.from({ length: 25 }, (_, i) => item(i + 1))

  it('tìm theo mã cột external_ref, pole_id, mã bóng và tên tuyến (không phân biệt dấu)', () => {
    expect(filterWarrantyItems(items, 'ext-cay-03', lookups).map((i) => i.pole_id)).toEqual(['POLE-0003'])
    expect(filterWarrantyItems(items, 'pole-0010', lookups)).toHaveLength(1)
    expect(filterWarrantyItems(items, 'FIX-0007', lookups)).toHaveLength(1)
    expect(filterWarrantyItems(items, 'tuyen b', lookups)).toHaveLength(13)
    expect(filterWarrantyItems(items, '  ', lookups)).toHaveLength(25)
    expect(filterWarrantyItems(items, 'khong co', lookups)).toHaveLength(0)
  })

  it('chia trang 10 hàng và kẹp trang vào khoảng hợp lệ', () => {
    expect(paginate(items, 1)).toMatchObject({ page: 1, totalPages: 3, from: 1, to: 10 })
    expect(paginate(items, 3)).toMatchObject({ page: 3, from: 21, to: 25 })
    expect(paginate(items, 9).page).toBe(3)
    expect(paginate(items, 0).page).toBe(1)
    expect(paginate([], 1)).toMatchObject({ page: 1, totalPages: 1, from: 0, to: 0 })
  })
})

const renderCard = (list: WarrantyItem[], codes: Record<string, string> = {}) => {
  const store = configureStore({ reducer: { assets: assetReducer } })
  store.dispatch(fetchPoleCodesSuccess(codes))
  function Card() {
    const [tab, setTab] = useState<WarrantyFilter>('all')
    return <WarrantyTableCard items={list} activeTab={tab} onTabChange={setTab} segmentNameMap={segmentNameMap} />
  }
  return render(<Provider store={store}><Card /></Provider>)
}

describe('WarrantyTableCard', () => {
  const list = Array.from({ length: 25 }, (_, i) => item(i + 1))

  it('hiện 10 hàng mỗi trang và chuyển trang bằng nút Trước / Sau', () => {
    renderCard(list)
    expect(screen.getAllByRole('row')).toHaveLength(11) // 1 hàng tiêu đề + 10 hàng
    expect(screen.getByText('Trang 1/3')).toBeInTheDocument()
    expect(screen.getByText('1–10 trong tổng số 25 bóng đèn')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
    expect(screen.getByText('Trang 3/3')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(6) // 5 hàng cuối
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
  })

  it('lọc bảo hành theo mốc cộng dồn, tính cả hôm nay và ngày cuối của mốc', () => {
    renderCard([-1, 0, 30, 31, 60, 61, 90].map((days, i) => item(i + 1, { days_remaining: days })))
    fireEvent.click(screen.getByRole('tab', { name: /Trong 30 ngày\s*2/ }))
    expect(screen.getByText('Hết hạn hôm nay')).toBeInTheDocument()
    expect(screen.getByText('Còn 30 ngày')).toBeInTheDocument()
    expect(screen.queryByText('Còn 31 ngày')).not.toBeInTheDocument()
    expect(screen.queryByText('Hết hạn 1 ngày')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Trong 60 ngày\s*4/ }))
    expect(screen.getByText('Còn 60 ngày')).toBeInTheDocument()
    expect(screen.queryByText('Còn 61 ngày')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Trong 90 ngày\s*6/ }))
    expect(screen.getByText('Còn 90 ngày')).toBeInTheDocument()
  })

  it('tìm theo mã cột external_ref, quay về trang 1 và báo khi không có kết quả', () => {
    renderCard(list, { 'POLE-0003': 'EXT-CAY-03' })
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
    const box = screen.getByRole('searchbox', { name: /Tìm bóng/ })
    fireEvent.change(box, { target: { value: 'ext-cay-03' } })
    expect(screen.getByText('1 bóng đèn')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Trang sau' })).not.toBeInTheDocument()
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(2)
    expect(within(rows[1]).getByText('EXT-CAY-03')).toBeInTheDocument()

    fireEvent.change(box, { target: { value: 'không có mã này' } })
    expect(screen.getByText('Không có bóng nào khớp với từ khóa tìm kiếm')).toBeInTheDocument()
    expect(screen.queryByText(/trong tổng số|^[0-9]+ bóng đèn$/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Xóa tìm kiếm' }))
    expect(screen.getByText('Trang 1/3')).toBeInTheDocument()
  })
})

describe('fetchAllWarranty — đọc mọi trang', () => {
  const page = (items: WarrantyItem[], total: number): WarrantyList => ({
    today: '2026-12-02',
    expiring_within_days: 30,
    page: 1,
    page_size: 200,
    total,
    items,
  })

  it('gộp các trang tới khi đủ total, không bỏ sót bóng sau bóng thứ 100', async () => {
    const first = Array.from({ length: 200 }, (_, i) => item(i + 1))
    const second = Array.from({ length: 30 }, (_, i) => item(i + 201))
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce(page(first, 230))
      .mockResolvedValueOnce(page(second, 230))
    const all = await fetchAllWarranty(fetchPage)
    expect(all.items).toHaveLength(230)
    expect(all.total).toBe(230)
    expect(fetchPage).toHaveBeenNthCalledWith(1, { page: 1, page_size: 200 })
    expect(fetchPage).toHaveBeenNthCalledWith(2, { page: 2, page_size: 200 })
  })

  it('một trang chưa đầy thì chỉ gọi một lần', async () => {
    const fetchPage = vi.fn().mockResolvedValue(page([item(1), item(2)], 2))
    const all = await fetchAllWarranty(fetchPage)
    expect(all.items).toHaveLength(2)
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })
})
