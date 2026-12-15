import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React, { useState } from 'react'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { Provider } from 'react-redux'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import rootReducer from '../../redux/rootReducer'
import faultSaga from '../../feature/faults/faultSaga'
import { faultAPI } from '../../feature/faults/faultAPI'
import { FaultSelector } from '../../pages/work-schedule/components/FaultSelector'
import { PoleSelector } from '../../pages/work-schedule/components/PoleSelector'
import type { FaultItem } from '../../types/faults/faults'

vi.mock('../../hooks/assets/usePoleCode', () => ({
  usePoleCode: () => (id?: string | null) => id || '',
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
  return render(<Provider store={store}>{ui}</Provider>)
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
    fireEvent.click(await screen.findByTitle('Thêm tuyến Tuyến B vào phiếu'))
    fireEvent.click(await screen.findByText('Cột POLE-B1'))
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

  it('đủ 3 tuyến thì không gợi ý thêm', async () => {
    renderWithStore(<RepairHarness />)
    fireEvent.click(await screen.findByTitle('Thêm tuyến Tuyến B vào phiếu'))
    fireEvent.click(await screen.findByTitle('Thêm tuyến Tuyến C vào phiếu'))
    expect(await screen.findByText('Đã đủ 3 tuyến cho một phiếu.')).toBeTruthy()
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

  it('thêm tuyến gần rồi chọn tất cả: cảnh báo khi quá 8 cột nhưng không chặn', async () => {
    renderWithStore(<InspectionHarness />)
    fireEvent.click(await screen.findByTitle('Thêm tuyến Tuyến B vào phiếu'))
    fireEvent.click(await screen.findByText(/Chọn tất cả \(9\)/))
    expect(lastPoleIds).toHaveLength(9)
    expect(screen.getByText(/Phiếu có 9 cột, nhiều hơn 8 cột/)).toBeTruthy()
    expect(callsOf({ status: 'detected,confirmed', page_size: 200 })).toBe(1)
    expect(callsOf({ segment_id: 'SEG-B', status: 'detected,confirmed', page_size: 200 })).toBe(1)
  })
})
