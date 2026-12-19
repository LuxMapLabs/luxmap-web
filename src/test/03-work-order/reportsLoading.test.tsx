import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const { get, exportReportToPdf, fetchEvidenceBlob } = vi.hoisted(() => ({
  get: vi.fn(),
  exportReportToPdf: vi.fn(),
  fetchEvidenceBlob: vi.fn(),
}))
vi.mock('../../config/apiClient', () => ({ apiClient: { get }, default: { get } }))
vi.mock('../../utils/reports/reportPdfGenerator', () => ({ exportReportToPdf }))

import { reportsAPI } from '../../feature/reports/reportsAPI'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { ReportDetailModal } from '../../pages/reports/components/ReportDetailModal'
import { waitForImages } from '../../utils/reports/waitForImages'
import type { SuperiorReportItem } from '../../types/reports/report'

beforeEach(() => {
  vi.clearAllMocks()
  exportReportToPdf.mockResolvedValue(undefined)
  vi.spyOn(workScheduleAPI, 'fetchEvidenceBlob').mockImplementation(fetchEvidenceBlob)
})

describe('Tải danh sách báo cáo nghiệm thu', () => {
  it('chỉ tải chi tiết các phiếu của tháng đang xem, không tải ảnh', async () => {
    const order = (id: string, closed_at: string) => ({ work_order_id: id, task_kind: 'repair', title: id, closed_at })
    const orders = [
      order('WO-12', '2026-12-10T03:00:00Z'),
      order('WO-11', '2026-11-10T03:00:00Z'),
      order('WO-10', '2026-10-10T03:00:00Z'),
    ]
    get.mockImplementation(async (url: string) => {
      if (url === '/work-orders') return { data: { items: orders } }
      if (url === '/assets/segments') return { data: { items: [{ segment_id: 'SEG-1', segment_name: 'Tuyến A' }] } }
      return { data: { ...orders[0], faults: [{ segment_id: 'SEG-1' }] } }
    })

    const reports = await reportsAPI.getVerifiedReports({ taskKind: 'all', month: 11, year: 2026 }, {})

    expect(reports.map((r) => [r.workOrderId, r.road])).toEqual([['WO-12', 'Tuyến A']])
    expect(get.mock.calls.map(([url]) => url).sort()).toEqual(['/assets/segments', '/work-orders', '/work-orders/WO-12'])
  })
})

describe('Xuất PDF trong cửa sổ báo cáo', () => {
  const report = {
    workOrderId: 'WO-12',
    evidencePhotos: [{ id: 'EV-1', kind: 'after', url: '/EV-1.jpg', locationText: 'Cột PTA-01' }],
  } as SuperiorReportItem
  const exportButton = () => screen.getByRole('button', { name: 'Xuất file PDF' })

  it('chờ ảnh tải xong rồi mới xuất', async () => {
    let finish: (url: string) => void = () => undefined
    fetchEvidenceBlob.mockReturnValue(new Promise<string>((resolve) => (finish = resolve)))
    render(<ReportDetailModal isOpen report={report} onClose={vi.fn()} />)

    fireEvent.click(exportButton())
    expect(await screen.findByText('Đang tạo PDF...')).toBeInTheDocument()
    expect(exportReportToPdf).not.toHaveBeenCalled()

    finish('blob:1')
    await waitFor(() => expect(exportReportToPdf).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Đang tải ảnh...')).toBeNull()
    await waitFor(() => expect(exportButton()).toBeEnabled())
  })

  it('chưa có chi tiết thì khóa xuất; tải lỗi thì cho tải lại', () => {
    fetchEvidenceBlob.mockResolvedValue('blob:1')
    const onRetryDetail = vi.fn()
    const summary = { workOrderId: 'WO-12' } as SuperiorReportItem
    const { rerender } = render(<ReportDetailModal isOpen report={summary} detailStatus="loading" onClose={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải ảnh hiện trường')
    expect(exportButton()).toBeDisabled()

    rerender(<ReportDetailModal isOpen report={summary} detailStatus="failed" onRetryDetail={onRetryDetail} onClose={vi.fn()} />)
    expect(exportButton()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(onRetryDetail).toHaveBeenCalled()
  })

  it('ảnh tải mãi không xong thì báo lỗi; đóng biên bản thì thôi chờ', async () => {
    const paper = document.createElement('div')
    paper.innerHTML = '<div aria-busy="true"></div>'
    document.body.appendChild(paper)
    await expect(waitForImages(paper, 0)).rejects.toThrow('quá lâu')
    paper.remove()
    await expect(waitForImages(paper)).resolves.toBe(false)
  })
})
