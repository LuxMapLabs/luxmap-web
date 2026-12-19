import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { ReportDetailModal } from '../../pages/reports/components/ReportDetailModal'
import { pageStarts } from '../../utils/reports/pdfPages'
import { buildReportHtmlString } from '../../utils/reports/reportPdfGenerator'
import { toReportPhotos } from '../../utils/reports/reportPhotos'
import type { SuperiorReportItem } from '../../types/reports/report'
import type { EvidenceItem, WorkOrderDetail } from '../../types/workorders/orders'

const photo = (id: string, kind: EvidenceItem['kind'], pole_id: string | null) =>
  ({ evidence_id: id, kind, pole_id, original_url: `/${id}.jpg`, captured_at: '2026-12-17T13:21:55Z' }) as EvidenceItem

const order = {
  faults: [{ pole_id: 'LB-001' }, { pole_id: 'LB-002' }, { pole_id: 'LB-003' }],
  fixture_changes: [{ pole_id: 'LB-003', action: 'not_fixed' }],
} as Pick<WorkOrderDetail, 'faults' | 'fixture_changes'>

const codes = { 'LB-001': 'PTA-01' }

describe('Ảnh đưa vào báo cáo nghiệm thu', () => {
  it('mỗi cột một ảnh sau sửa mới nhất, xếp theo thứ tự sự cố, ghi mã cột', () => {
    const photos = toReportPhotos(
      [photo('OLD', 'after', 'LB-001'), photo('B', 'after', 'LB-002'), photo('NEW', 'after', 'LB-001')],
      order,
      codes
    )
    expect(photos.map((p) => [p.id, p.kind, p.locationText])).toEqual([
      ['NEW', 'after', 'Cột PTA-01'],
      ['B', 'after', 'Cột LB-002'],
    ])
  })

  it('chỉ có ảnh sau sửa thì không sinh ra ảnh trước; có ảnh trước thì đứng trước ảnh sau của cùng cột', () => {
    expect(toReportPhotos([photo('A', 'after', 'LB-001')], order, codes).map((p) => p.kind)).toEqual(['after'])
    expect(
      toReportPhotos([photo('B', 'before', 'LB-001'), photo('A', 'after', 'LB-001')], order, codes).map((p) => p.id)
    ).toEqual(['B', 'A'])
  })

  it('cột chưa sửa được không có ảnh sau sửa, ảnh tem nhãn không đưa vào', () => {
    expect(toReportPhotos([photo('A', 'after', 'LB-003'), photo('T', 'fixture_label', 'LB-001')], order, codes)).toEqual([])
  })

  it('ảnh không gắn cột của phiếu cũ để cuối, không bịa mã cột', () => {
    const photos = toReportPhotos([photo('X', 'after', null), photo('A', 'after', 'LB-001')], order, codes)
    expect(photos.map((p) => [p.id, p.locationText])).toEqual([
      ['A', 'Cột PTA-01'],
      ['X', undefined],
    ])
  })

  it('cửa sổ báo cáo hiện ảnh của từng cột kèm mã cột', () => {
    const report = {
      workOrderId: 'WO-0085',
      road: 'Phước Thiện 2',
      evidencePhotos: toReportPhotos([photo('A', 'after', 'LB-001'), photo('B', 'after', 'LB-002')], order, codes),
    } as SuperiorReportItem
    render(
      <Provider store={configureStore({ reducer: rootReducer })}>
        <ReportDetailModal isOpen report={report} onClose={vi.fn()} />
      </Provider>
    )
    expect(screen.getByText('Cột PTA-01')).toBeInTheDocument()
    expect(screen.getByText('Cột LB-002')).toBeInTheDocument()
    expect(screen.getAllByText('Sau sửa chữa')).toHaveLength(2)
    expect(screen.queryByText('Trước sửa chữa')).toBeNull()
  })
})

describe('Ngắt trang PDF', () => {
  it('vừa một trang thì không ngắt', () => {
    expect(pageStarts(900, 1000, [])).toEqual([0])
  })

  it('khung vắt qua cuối trang thì cả khung sang trang sau', () => {
    expect(pageStarts(1800, 1000, [{ top: 700, bottom: 900 }, { top: 920, bottom: 1120 }])).toEqual([0, 920])
  })

  it('khung cao hơn một trang vẫn cắt được, không lặp vô hạn', () => {
    expect(pageStarts(2500, 1000, [{ top: 100, bottom: 2400 }])).toEqual([0, 100, 1100, 2100])
  })
})

describe('Biên bản xuất PDF nhanh', () => {
  it('mã HTML trong chữ người dùng nhập chỉ hiện thành chữ, không chạy', () => {
    const code = '<img src=x onerror="alert(1)">'
    const report = {
      workOrderId: 'WO-0085',
      communeName: code,
      road: code,
      managerName: code,
      engineerName: code,
      initialFaultDesc: code,
      solutionDesc: `Thay bóng & dây ${code}`,
      evidencePhotos: toReportPhotos([photo('A', 'after', 'LB-001')], order, { 'LB-001': code }),
    } as SuperiorReportItem
    const html = new DOMParser().parseFromString(buildReportHtmlString(report, code), 'text/html')

    expect(html.querySelector('[onerror]')).toBeNull()
    expect(html.querySelectorAll('img')).toHaveLength(1)
    expect(html.body.textContent).toContain(`Thay bóng & dây ${code}`)
  })
})
