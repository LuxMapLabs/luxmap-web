import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React, { useState } from 'react'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import rootReducer from '../../redux/rootReducer'
import { fetchAssigneesSuccess } from '../../feature/work-schedule/workScheduleSlice'
import faultSaga from '../../feature/faults/faultSaga'
import { faultAPI } from '../../feature/faults/faultAPI'
import { FaultSelector } from '../../pages/work-schedule/components/FaultSelector'
import { PoleSelector } from '../../pages/work-schedule/components/PoleSelector'
import { mapAPI } from '../../feature/map/mapAPI'
import { fetchFixtureStatusOrNull } from '../../feature/dashboard/dashboardAPI'
import type { FaultItem } from '../../types/faults/faults'

vi.mock('../../hooks/assets/usePoleCode', () => ({
  usePoleCode: () => (id?: string | null) => (id === 'POLE-0120' ? 'H275A-06' : id || ''),
}))
vi.mock('../../feature/map/mapAPI', () => ({ mapAPI: { getPoles: vi.fn(async () => ({ features: [] })) } }))
vi.mock('../../feature/dashboard/dashboardAPI', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../feature/dashboard/dashboardAPI')>()),
  fetchFixtureStatusOrNull: vi.fn(async () => ({ as_of: null, group_by: [], rows: [] })),
}))

// 0,01 độ vĩ ≈ 1,1 km
const fault = (
  id: string,
  segment: string,
  pole: string,
  lat: number,
  over: Partial<FaultItem> = {}
): FaultItem => ({
  fault_id: id,
  pole_id: pole,
  segment_id: segment,
  location: { lat, lng: 106.5 },
  fault_type: 'lamp_out',
  fault_status: 'confirmed',
  severity: 'high',
  allowed_actions: [],
  needs_inspection: false,
  ...over,
})

const NAMES: Record<string, string> = {
  'SEG-A': 'Tuyến A',
  'SEG-B': 'Tuyến B',
  'SEG-C': 'Tuyến C',
  'SEG-X': 'Tuyến X',
}
const segmentName = (id: string) => NAMES[id] || id

const renderWithStore = (ui: React.ReactElement) => {
  const saga = createSagaMiddleware()
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }).concat(saga),
  })
  saga.run(faultSaga)
  store.dispatch(fetchAssigneesSuccess([{ user_id: 'USR-ENG', full_name: 'Kỹ sư A' }]))
  return render(<Provider store={store}><MemoryRouter>{ui}</MemoryRouter></Provider>)
}

let lastFaultIds: string[] = []
let lastPoleIds: string[] = []

const RepairHarness = ({ allowed = ['SEG-A', 'SEG-B', 'SEG-C'] }: { allowed?: string[] }) => {
  const [segmentIds, setSegmentIds] = useState(['SEG-A'])
  const [selected, setSelected] = useState<string[]>([])
  lastFaultIds = selected
  return (
    <FaultSelector
      segmentIds={segmentIds}
      allowedSegmentIds={allowed}
      segmentName={segmentName}
      onSegmentIdsChange={setSegmentIds}
      selectedFaultIds={selected}
      onChange={setSelected}
    />
  )
}

const InspectionHarness = () => {
  const [segmentIds, setSegmentIds] = useState(['SEG-A'])
  const [selected, setSelected] = useState<string[]>([])
  lastPoleIds = selected
  return (
    <PoleSelector
      segmentIds={segmentIds}
      allowedSegmentIds={['SEG-A', 'SEG-B']}
      segmentName={segmentName}
      onSegmentIdsChange={setSegmentIds}
      selectedPoleIds={selected}
      onChange={(poleIds) => setSelected(poleIds)}
    />
  )
}

/** Giả lập GET /faults: có segment_id thì lọc theo tuyến, không thì trả trang cả xã (cắt còn communeLimit dòng) */
const serveFaults = (all: FaultItem[], communeLimit = all.length) =>
  vi.spyOn(faultAPI, 'getFaults').mockImplementation(async (filter) => ({
    items: filter?.segment_id
      ? all.filter((f) => f.segment_id === filter.segment_id)
      : all.slice(0, communeLimit),
  }))

const callsOf = (filter: Record<string, unknown>) =>
  vi
    .mocked(faultAPI.getFaults)
    .mock.calls.filter(([f]) => JSON.stringify(f) === JSON.stringify(filter)).length

describe('Phiếu sửa chữa nhiều tuyến (FaultSelector)', () => {
  const repairFaults = [
    fault('F-B1', 'SEG-B', 'POLE-B1', 10.01), // ~1,1 km
    fault('F-B2', 'SEG-B', 'POLE-B2', 10.011),
    fault('F-C1', 'SEG-C', 'POLE-C1', 10.02), // ~2,2 km
    fault('F-X1', 'SEG-X', 'POLE-X1', 10.005), // gần nhất nhưng khác xã
    fault('F-B3', 'SEG-B', 'POLE-B3', 10.01, { work_order_id: 'WO-0001' }), // đã vào phiếu
    fault('F-A1', 'SEG-A', 'POLE-A1', 10.0),
  ]

  beforeEach(() => {
    lastFaultIds = []
    serveFaults(repairFaults)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('sự cố kỹ sư báo ghi "Có sự cố"; người dân báo (Quản lý duyệt), camera và đèn sáng yếu giữ đúng loại', async () => {
    serveFaults([
      fault('F-1', 'SEG-A', 'POLE-A1', 10.0, { source_channel: 'field_report', reported_by: 'USR-ENG' }),
      fault('F-2', 'SEG-A', 'POLE-A2', 10.0, { source_channel: 'field_report', reported_by: 'USR-MANAGER' }),
      fault('F-3', 'SEG-A', 'POLE-A3', 10.0, { source_channel: 'field_report', reported_by: 'USR-ENG', fault_type: 'lamp_dim' }),
      fault('F-4', 'SEG-A', 'POLE-A4', 10.0, { source_channel: 'cv' }),
    ])
    renderWithStore(<RepairHarness />)
    const labelOf = async (pole: string) => (await screen.findByText(`Cột ${pole}`)).closest('.flex-1')?.querySelector('p')?.textContent
    expect(await labelOf('POLE-A1')).toBe('Có sự cố')
    expect(await labelOf('POLE-A2')).toBe('Mất sáng')
    expect(await labelOf('POLE-A3')).toBe('Sáng yếu')
    expect(await labelOf('POLE-A4')).toBe('Mất sáng')
  })

  it('tải tuyến chính riêng và cả xã một lần; gợi ý tuyến gần cùng xã, gần nhất trước', async () => {
    renderWithStore(<RepairHarness />)
    const nearB = await screen.findByTitle('Thêm tuyến Tuyến B vào phiếu')
    const nearC = screen.getByTitle('Thêm tuyến Tuyến C vào phiếu')
    expect(nearB.textContent).toContain('2 sự cố')
    expect(nearB.compareDocumentPosition(nearC) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByTitle('Thêm tuyến Tuyến X vào phiếu')).toBeNull()
    expect(screen.getByText('Cột POLE-A1')).toBeTruthy()
    expect(screen.queryByText('Cột POLE-B1')).toBeNull()
    expect(callsOf({ status: 'confirmed,in_progress', page_size: 200 })).toBe(1)
    expect(callsOf({ segment_id: 'SEG-A', status: 'confirmed,in_progress', page_size: 200 })).toBe(
      1
    )
  })

  it('trang cả xã bị cắt vẫn không mất sự cố của tuyến đang chọn', async () => {
    vi.restoreAllMocks()
    serveFaults(repairFaults, 5) // F-A1 nằm ngoài trang cả xã
    renderWithStore(<RepairHarness />)
    expect(await screen.findByText('Cột POLE-A1')).toBeTruthy()
    // Sự cố của tuyến chính vẫn làm mốc đo nên vẫn gợi ý được tuyến gần
    expect(screen.getByTitle('Thêm tuyến Tuyến B vào phiếu')).toBeTruthy()
  })

  it('thêm tuyến chỉ tải tuyến đó, không tải lại cả xã; bỏ tuyến thì bỏ luôn sự cố đã chọn', async () => {
    renderWithStore(<RepairHarness />)
    await screen.findByTitle('Thêm tuyến Tuyến B vào phiếu')
    fireEvent.click(screen.getByRole('radio', { name: '10 km' }))
    fireEvent.click(screen.getByTitle('Thêm tuyến Tuyến B vào phiếu'))
    fireEvent.click(await screen.findByText('Cột POLE-B1'))
    expect(screen.getByRole('radio', { name: '10 km' })).toHaveProperty('checked', true)
    fireEvent.click(screen.getByText('Cột POLE-A1'))
    expect(lastFaultIds.sort()).toEqual(['F-A1', 'F-B1'])
    expect(screen.getAllByText('Tuyến B').length).toBeGreaterThan(0)
    expect(screen.queryByText('Cột POLE-B3')).toBeNull()
    expect(callsOf({ segment_id: 'SEG-B', status: 'confirmed,in_progress', page_size: 200 })).toBe(
      1
    )
    expect(callsOf({ status: 'confirmed,in_progress', page_size: 200 })).toBe(1)

    fireEvent.click(screen.getByLabelText('Bỏ tuyến Tuyến B'))
    expect(lastFaultIds).toEqual(['F-A1'])
    expect(screen.queryByText('Cột POLE-B1')).toBeNull()
    expect(vi.mocked(faultAPI.getFaults)).toHaveBeenCalledTimes(3)
  })

  it('chọn 3 tuyến vẫn có thể gợi ý và thêm tuyến thứ tư', async () => {
    vi.restoreAllMocks()
    serveFaults([...repairFaults, fault('F-D', 'SEG-D', 'POLE-D', 10.015)])
    renderWithStore(<RepairHarness allowed={['SEG-A', 'SEG-B', 'SEG-C', 'SEG-D']} />)
    fireEvent.click(await screen.findByTitle('Thêm tuyến Tuyến B vào phiếu'))
    fireEvent.click(await screen.findByTitle('Thêm tuyến Tuyến C vào phiếu'))
    fireEvent.click(await screen.findByLabelText('Thêm tuyến SEG-D'))
    expect(await screen.findByText('Cột POLE-D')).toBeTruthy()
    expect(screen.getByText('4 tuyến')).toBeTruthy()
  })
})

describe('Phiếu kiểm tra nhiều tuyến (PoleSelector)', () => {
  beforeEach(() => {
    lastPoleIds = []
    const many = Array.from({ length: 8 }, (_, i) =>
      fault(`F-B${i}`, 'SEG-B', `POLE-B${i}`, 10.01, { fault_status: 'detected' })
    )
    serveFaults([fault('F-A1', 'SEG-A', 'POLE-A1', 10.0, { fault_status: 'detected' }), ...many])
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('9 cột không còn cảnh báo thủ công', async () => {
    renderWithStore(<InspectionHarness />)
    fireEvent.click(await screen.findByTitle('Thêm tuyến Tuyến B vào phiếu'))
    fireEvent.click(await screen.findByText(/Chọn tất cả \(9\)/))
    expect(lastPoleIds).toHaveLength(9)
    expect(screen.queryByText(/Phiếu lớn:/)).toBeNull()
    expect(callsOf({ status: 'detected,confirmed', page_size: 200 })).toBe(1)
    expect(callsOf({ segment_id: 'SEG-B', status: 'detected,confirmed', page_size: 200 })).toBe(1)
  })
})


describe('Cột mất sáng / sáng yếu không chọn được vào phiếu', () => {
  const servePoles = (poles: [string, 'out' | 'dim'][], totals: { out: number; dim: number }) => {
    vi.mocked(mapAPI.getPoles).mockResolvedValue({
      features: poles.map(([pole_id, fixture_status]) => ({ properties: { pole_id, segment_id: 'SEG-A', fixture_status } })),
    } as never)
    vi.mocked(fetchFixtureStatusOrNull).mockResolvedValue({ as_of: null, group_by: [], rows: [totals] } as never)
  }
  const faults = [
    // Dân báo qua QR, trạng thái đèn của cột chưa đổi
    fault('F-QR', 'SEG-A', 'POLE-0120', 10, { fault_status: 'detected', needs_inspection: true }),
    fault('F-WO', 'SEG-A', 'POLE-WO', 10, { fault_status: 'in_progress', work_order_id: 'WO-9' }),
    fault('F-OK', 'SEG-A', 'POLE-OK', 10),
  ]

  beforeEach(() => {
    serveFaults(faults)
    servePoles([['POLE-WO', 'out'], ['POLE-OK', 'out'], ['POLE-NONE', 'dim']], { out: 3, dim: 1 })
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.mocked(mapAPI.getPoles).mockResolvedValue({ features: [] })
    vi.mocked(fetchFixtureStatusOrNull).mockResolvedValue({ as_of: null, as_of_night: null, group_by: [], rows: [] })
  })

  it('phiếu kiểm tra: nêu lý do từng cột, cột dân báo có nhãn riêng, dòng "Đã chỉ định" ghi mã cột', async () => {
    renderWithStore(<InspectionHarness />)
    const list = within(await screen.findByRole('region', { name: 'Cột không chọn được' }))
    expect(list.getByText('3 cột lỗi đèn không chọn được vào phiếu này')).toBeTruthy()
    expect(list.getByText('POLE-WO').closest('li')!.textContent).toContain('Đã có phiếu WO-9')
    expect(list.getByRole('link', { name: 'Xem phiếu WO-9' }).getAttribute('href')).toBe('/work-schedule?work_order=WO-9')
    expect(list.getByText('POLE-OK').closest('li')!.textContent).toContain('lập phiếu Sửa chữa')
    expect(list.getByText('POLE-NONE').closest('li')!.textContent).toContain('Chưa ghi nhận sự cố')
    expect(list.getByText(/Còn 1 cột lỗi đèn chưa có vị trí GPS/)).toBeTruthy()

    expect(screen.getByText('Dân báo, chưa khảo sát xác nhận')).toBeTruthy()
    fireEvent.click(screen.getByText('H275A-06'))
    expect(screen.getByText(/Đã chỉ định:/).textContent).toBe('Đã chỉ định: H275A-06')
  })

  it('phiếu sửa chữa: cột sửa được không bị liệt kê', async () => {
    renderWithStore(<RepairHarness />)
    const list = within(await screen.findByRole('region', { name: 'Cột không chọn được' }))
    expect(list.queryByText('POLE-OK')).toBeNull()
    expect(list.getByText('POLE-WO')).toBeTruthy()
  })

  it('tải lỗi thì báo riêng, vẫn chọn được sự cố và tải lại được', async () => {
    vi.mocked(mapAPI.getPoles).mockRejectedValueOnce(new Error('500'))
    renderWithStore(<RepairHarness />)
    expect(await screen.findByText(/Chưa tải được các cột lỗi đèn khác/)).toBeTruthy()
    expect(await screen.findByText('Cột POLE-OK')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại danh sách cột' }))
    expect(await screen.findByText('POLE-NONE')).toBeTruthy()
  })

  it('hết sự cố chọn được nhưng còn cột chưa có sự cố: không báo là đã lên lịch hết', async () => {
    vi.restoreAllMocks()
    serveFaults([])
    servePoles([['POLE-NONE', 'out']], { out: 1, dim: 0 })
    renderWithStore(<RepairHarness />)
    expect(await screen.findByText('Không có sự cố nào chọn được cho phiếu sửa chữa.')).toBeTruthy()
    expect(screen.queryByText(/đã được lên lịch xử lý/)).toBeNull()
  })
})

describe.each(['inspection', 'repair'])('Cảnh báo thủ công %s', (kind) => {
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it.each([100, 101])('%i cột: chỉ cảnh báo khi vượt 100, vẫn giữ đủ lựa chọn', async (count) => {
    const all = Array.from({ length: count }, (_, i) => fault(`F-${i}`, 'SEG-A', `POLE-${i}`, 10, {
      fault_status: kind === 'inspection' ? 'detected' : 'confirmed',
    }))
    serveFaults(all)
    renderWithStore(kind === 'inspection' ? <InspectionHarness /> : <RepairHarness />)
    fireEvent.click(await screen.findByText(kind === 'inspection' ? `Chọn tất cả (${count})` : 'Chọn tất cả'))
    expect(kind === 'inspection' ? lastPoleIds : lastFaultIds).toHaveLength(count)
    expect(Boolean(screen.queryByText(/Phiếu lớn:/))).toBe(count > 100)
    if (count > 100) expect(screen.getByText(`Phiếu lớn: ${count} cột, một ca đêm có thể không đủ. Cân nhắc tách phiếu.`)).toBeTruthy()
  })
})
