import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DashboardKpiCards } from '../../pages/dashboard/components/DashboardKpiCards'
import { addDaysYmd, countMaintenanceDue } from '../../utils/dashboard/maintenanceList'
import { isOpenFault } from '../../utils/faults/adminReport'
import type { MaintenanceDueItem } from '../../types/assets/maintenance-due'
import type { FaultItem } from '../../types/faults/faults'

const today = '2026-12-15'
const due = (id: string, daysLeft: number | null): MaintenanceDueItem => ({
  asset_kind: 'cabinet',
  asset_id: id,
  commune_id: 'COM-001',
  next_maintenance_due: daysLeft === null ? null : addDaysYmd(today, daysLeft),
})

describe('countMaintenanceDue', () => {
  it('tách quá hạn và sắp tới; bỏ thiết bị chưa có hạn hoặc còn xa hơn 90 ngày', () => {
    const items = [due('CAB-001', -3), due('CAB-002', 0), due('CAB-003', 90), due('CAB-004', 91), due('CAB-005', null)]
    expect(countMaintenanceDue(items, today)).toEqual({ overdue: 1, soon: 2 })
  })
})

describe('isOpenFault', () => {
  it('chỉ detected, confirmed, in_progress là đang mở', () => {
    const open = (['detected', 'confirmed', 'in_progress', 'resolved', 'verified', 'rejected'] as const).filter((s) =>
      isOpenFault({ fault_id: 'FAULT-0001', fault_status: s } as FaultItem)
    )
    expect(open).toEqual(['detected', 'confirmed', 'in_progress'])
  })
})

const baseProps = {
  fixtureKpis: {
    totalPoles: 120,
    totalNormal: 100,
    totalDim: 10,
    totalOut: 2,
    normalPct: '83.3',
    dimPct: '8.3',
    outPct: '1.7',
  },
  openFaultKpis: { total: 32, detected: 19, confirmed: 8, inProgress: 5, unassigned: 7 },
  maintenanceKpis: { overdue: 2, soon: 3, isLoaded: true },
  warrantyKpis: { itemsCount: 4, expiringCount: 3, expiredCount: 1 },
}

describe('DashboardKpiCards', () => {
  afterEach(cleanup)

  it('thẻ tỷ lệ sáng ghi thêm số cột mất sáng, không còn thẻ "Mất sáng nghiêm trọng"', () => {
    render(<DashboardKpiCards {...baseProps} />)
    expect(screen.getByText('100 / 120 cột · 2 mất sáng')).toBeTruthy()
    expect(screen.queryByText('Mất sáng nghiêm trọng')).toBeNull()
  })

  it('thẻ sự cố đếm sự cố đang mở và số chưa phân lịch', () => {
    render(<DashboardKpiCards {...baseProps} />)
    expect(screen.getByText('Sự cố đang mở')).toBeTruthy()
    expect(screen.getByText('7 chưa phân lịch')).toBeTruthy()
    expect(screen.queryByText('Sự cố đang tồn đọng')).toBeNull()
  })

  it('thẻ bảo dưỡng: tổng quá hạn + sắp tới, ghi "toàn xã" khi đang lọc tuyến, bấm thì gọi onClickMaintenance', () => {
    const onClickMaintenance = vi.fn()
    render(<DashboardKpiCards {...baseProps} isSegmentFiltered onClickMaintenance={onClickMaintenance} />)
    expect(screen.getByText('Bảo dưỡng cần xử lý (≤ 90 ngày)')).toBeTruthy()
    expect(screen.getByText('2 quá hạn · toàn xã')).toBeTruthy()
    fireEvent.click(screen.getByTitle('Cuộn xuống bảng bảo dưỡng tủ điện, IoT node'))
    expect(onClickMaintenance).toHaveBeenCalledOnce()
  })

  it('thẻ bảo dưỡng hiện "-" khi chưa tải xong', () => {
    render(<DashboardKpiCards {...baseProps} maintenanceKpis={{ overdue: 0, soon: 0, isLoaded: false }} />)
    expect(screen.getByText('-')).toBeTruthy()
    expect(screen.getByText('Đang tải')).toBeTruthy()
  })
})
