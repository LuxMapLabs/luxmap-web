import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import assetReducer from '../../feature/assets/assetSlice'
import { FaultsTableCard } from '../../pages/dashboard/components/FaultsTableCard'
import type { FaultItem } from '../../types/faults/faults'
import type { DataSource } from '../../types/common/enums'

const makeFault = (faultId: string, dataSource: DataSource): FaultItem => ({
  fault_id: faultId,
  pole_id: null,
  location: {},
  fault_type: 'node_offline',
  fault_status: 'detected',
  source_channel: 'iot',
  data_source: dataSource,
  allowed_actions: [],
  needs_inspection: false,
})

// Thẻ tra mã cột (external_ref) từ store nên cần Provider; không có saga thì hiện pole_id
const renderCard = (faults: FaultItem[]) =>
  render(
    <Provider store={configureStore({ reducer: { assets: assetReducer } })}>
    <FaultsTableCard
      faults={faults}
      activeTab="all"
      onTabChange={vi.fn()}
      segmentNameMap={{}}
      onSelectFault={vi.fn()}
      totalCount={faults.length}
      blackoutCount={0}
      offlineCount={faults.length}
      unknownCount={0}
      unknownPanel={null}
    />
    </Provider>
  )

describe('FaultsTableCard — nguồn dữ liệu', () => {
  it('không còn ô "Kèm dữ liệu bộ thử"', () => {
    renderCard([])
    expect(screen.queryByText('Kèm dữ liệu bộ thử')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('gắn nhãn "Bộ thử" cho sự cố calibration_rig, không gắn cho sự cố field', () => {
    renderCard([makeFault('FAULT-0001', 'calibration_rig'), makeFault('FAULT-0002', 'field')])

    expect(screen.getAllByText('Bộ thử')).toHaveLength(1)
    const rigRow = screen.getByText('FAULT-0001').closest('tr')
    const fieldRow = screen.getByText('FAULT-0002').closest('tr')
    expect(rigRow?.textContent).toContain('Bộ thử')
    expect(fieldRow?.textContent).not.toContain('Bộ thử')
  })

  it('gắn nhãn "Mô phỏng" cho sự cố simulated', () => {
    renderCard([makeFault('FAULT-0003', 'simulated')])
    expect(screen.getByText('Mô phỏng')).toBeTruthy()
  })
})

describe('FaultsTableCard — lọc tiến độ cho lỗi do Admin sửa', () => {
  it('"Chưa phân lịch" không đếm lỗi báo Admin, tách riêng chưa báo và đang chờ Admin', () => {
    const hardware = (faultId: string, status: string): FaultItem => ({
      ...makeFault(faultId, 'field'),
      fault_type: 'iot_hardware_fault',
      admin_report: { status },
    })
    renderCard([
      hardware('FAULT-0001', 'not_reported'),
      hardware('FAULT-0002', 'reported'),
      { ...makeFault('FAULT-0003', 'field'), fault_type: 'voltage_anomaly' },
    ])

    for (const name of ['Chưa phân lịch (1)', 'Chưa báo Admin (1)', 'Chờ Admin xử lý (1)']) {
      expect(screen.getByRole('option', { name, hidden: true })).toBeTruthy()
    }
  })
})
