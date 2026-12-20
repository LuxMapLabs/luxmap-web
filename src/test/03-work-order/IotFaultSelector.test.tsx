import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { fetchFaultsList } from '../../feature/dashboard/dashboardAPI'
import { IotFaultSelector } from '../../pages/work-schedule/components/IotFaultSelector'
import type { FaultItem } from '../../types/faults/faults'

vi.mock('../../feature/dashboard/dashboardAPI', () => ({ fetchFaultsList: vi.fn() }))
vi.mock('../../hooks/assets/useAssetCodes', () => ({
  useAssetCodes: () => ({ cabinetCode: (id?: string | null) => id, feederCode: (id?: string | null) => id }),
}))

const iot = (over: Partial<FaultItem>): FaultItem => ({
  fault_id: 'FAULT-X',
  location: {},
  allowed_actions: [],
  needs_inspection: false,
  source_channel: 'iot',
  fault_status: 'detected',
  origin_node_id: 'NODE-001',
  ...over,
})

describe('IotFaultSelector — bỏ sự cố báo Admin', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('không hiện lỗi phần cứng, mất kết nối IoT và lỗi kỹ sư kết luận IoT đo sai', async () => {
    vi.mocked(fetchFaultsList).mockResolvedValue([
      iot({ fault_id: 'FAULT-HW', fault_type: 'iot_hardware_fault', iot_anomaly_code: 'ds3231_unavailable' }),
      iot({ fault_id: 'FAULT-STALE', fault_type: 'node_offline', iot_anomaly_code: 'telemetry_stale' }),
      iot({
        fault_id: 'FAULT-MEASURE',
        fault_type: 'current_anomaly',
        iot_anomaly_code: 'current_drop',
        inspection_reports: [{ diagnosis: 'iot_measurement_fault', status: 'reported' }],
      }),
      iot({ fault_id: 'FAULT-VOLT', fault_type: 'voltage_anomaly', iot_anomaly_code: 'voltage_low' }),
    ])
    render(<IotFaultSelector cabinetId="" taskKind="inspection" selectedFaultIds={[]} onChange={() => {}} />)

    expect(await screen.findByText('FAULT-VOLT')).toBeTruthy()
    expect(screen.queryByText('FAULT-HW')).toBeNull()
    expect(screen.queryByText('FAULT-STALE')).toBeNull()
    expect(screen.queryByText('FAULT-MEASURE')).toBeNull()
    expect(screen.getByText('Sự cố IoT chờ Kiểm tra (1)')).toBeTruthy()
  })
})
