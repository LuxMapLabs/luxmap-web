import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore, type Action } from '@reduxjs/toolkit'
import { runSaga } from 'redux-saga'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('../../feature/dashboard/dashboardAPI', () => ({
  sendDashboardReportEmail: vi.fn(),
  fetchFaultsListOrNull: vi.fn(),
}))

vi.mock('../../utils/dashboard/dashboardReportPdf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/dashboard/dashboardReportPdf')>()),
  renderBlocksToPdfBlob: vi.fn(),
  downloadBlob: vi.fn(),
}))

import { toast } from 'sonner'
import * as dashboardAPI from '../../feature/dashboard/dashboardAPI'
import * as reportPdf from '../../utils/dashboard/dashboardReportPdf'
import dashboardReducer, {
  sendReportEmailRequest,
  sendReportEmailSuccess,
  sendReportEmailFailure,
} from '../../feature/dashboard/dashboardSlice'
import assetReducer, { fetchPoleCodesSuccess } from '../../feature/assets/assetSlice'
import { handleSendReportEmail, loadPeriodFaults, reportEmailErrorMessage } from '../../feature/dashboard/dashboardSaga'
import { resolveReportPeriod, summarizePeriodFaults } from '../../utils/dashboard/reportPeriod'
import type { FaultItem } from '../../types/faults/faults'
import { dashboardReportFileName } from '../../utils/dashboard/dashboardReportPdf'
import {
  DashboardReportTemplate,
  type DashboardReportData,
} from '../../pages/dashboard/components/report/DashboardReportTemplate'
import { DashboardReportModal } from '../../pages/dashboard/components/report/DashboardReportModal'
import type { ReportEmailResult } from '../../types/statistics/report-email'
import type { SegmentListItem } from '../../types/assets/segments'

const mocked = <T extends (...args: never[]) => unknown>(fn: T) => fn as unknown as ReturnType<typeof vi.fn>

const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' })

const baseData = (over: Partial<DashboardReportData> = {}): DashboardReportData => ({
  communeName: 'Xã Tân Phú',
  scopeLabel: 'Tất cả các tuyến',
  preparedBy: 'Nguyễn Văn Quản Lý',
  generatedAt: new Date('2026-12-05T07:30:00Z'),
  period: { from: '2026-11-06', to: '2026-12-05' },
  periodFaults: summarizePeriodFaults([]),
  missing: { lighting: false, faults: false, unlocated: false, iot: false, warranty: false },
  staleLabels: [],
  lighting: { totalPoles: 40, normal: 30, dim: 4, out: 2, unknown: 4 },
  segments: [
    { id: 'SEG-001', name: 'Tuyến A - Tỉnh Lộ 8', poleCount: 25, normal: 20, dim: 2, out: 1, unknown: 2, missingGps: 3 },
    { id: 'SEG-002', name: 'Tuyến B - Nguyễn Văn Ni', poleCount: 15, normal: 10, dim: 2, out: 1, unknown: 2, missingGps: 0 },
  ],
  faults: { total: 7, detected: 2, confirmed: 1, inProgress: 4, blackout: 3, dim: 2, offline: 2, unassigned: 1 },
  urgentFaults: [
    {
      fault_id: 'FAULT-0009',
      pole_id: 'POLE-0003',
      segment_id: 'SEG-001',
      fault_type: 'lamp_out',
      severity: 'high',
      detected_at: '2026-12-01T12:00:00Z',
    } as DashboardReportData['urgentFaults'][number],
  ],
  unlocatedPoleCount: 3,
  unlocatedPolesCapped: false,
  maintenance: { overdue: 2, soon: 1, isWholeCommune: false },
  repairSla: { completed: 8, onTime: 6, late: 1, noDueDate: 1, onTimeRate: 6 / 7 },
  overdueOrders: { total: 0, byKind: [], rows: [] },
  warranty: { total: 5, expired: 2, expiring: 3 },
  iot: { total: 4, normal: 2, anomaly: 1, stale: 1, nodata: 0 },
  citizen: null,
  segmentNameMap: { 'SEG-001': 'Tuyến A - Tỉnh Lộ 8', 'SEG-002': 'Tuyến B - Nguyễn Văn Ni' },
  ...over,
})

const makeStore = () => {
  const store = configureStore({
    reducer: { dashboard: dashboardReducer, assets: assetReducer },
    middleware: (gdm) => gdm({ serializableCheck: false }),
  })
  store.dispatch(fetchPoleCodesSuccess({ 'POLE-0003': 'EXT-CAY-03' }))
  return store
}

const run = async (action: ReturnType<typeof sendReportEmailRequest>) => {
  const dispatched: Action[] = []
  await runSaga({ dispatch: (a: Action) => dispatched.push(a) }, handleSendReportEmail, action).toPromise()
  return dispatched
}

const axiosError = (status: number, code?: string, headers: Record<string, string> = {}) => ({
  response: { status, headers, data: code ? { error: { code, message: 'server' } } : '' },
})

beforeEach(() => vi.clearAllMocks())

describe('dashboardReportFileName', () => {
  it('đặt tên theo mã xã và ngày Việt Nam (UTC+7), không ghi giờ', () => {
    expect(dashboardReportFileName('COM-001', new Date('2026-12-05T07:30:00Z'))).toBe(
      'bao-cao-dashboard-COM-001-20261205.pdf'
    )
    // 18:00 UTC đã sang ngày hôm sau ở Việt Nam
    expect(dashboardReportFileName('', new Date('2026-12-05T18:05:00Z'))).toBe('bao-cao-dashboard-20261206.pdf')
  })
})

describe('DashboardReportTemplate', () => {
  it('hiện đầu trang, số liệu chiếu sáng, bảng tuyến và sự cố chưa phân lịch theo mã cột', () => {
    render(
      <Provider store={makeStore()}>
        <DashboardReportTemplate data={baseData()} />
      </Provider>
    )
    expect(screen.getByText('BÁO CÁO TÌNH TRẠNG CHIẾU SÁNG')).toBeInTheDocument()
    expect(screen.getByText('Xã Tân Phú')).toBeInTheDocument()
    expect(screen.getByText('Nguyễn Văn Quản Lý')).toBeInTheDocument()
    expect(screen.getByText('75%')).toBeInTheDocument() // 30 / 40 bình thường
    expect(screen.getByText('Tuyến B - Nguyễn Văn Ni')).toBeInTheDocument()
    expect(screen.getByText('EXT-CAY-03')).toBeInTheDocument()
    expect(screen.getByText('Mất sáng', { selector: 'td' })).toBeInTheDocument()
    expect(screen.getByText('01/12/2026')).toBeInTheDocument()
  })

  it('chỉ ghi "Sáng yếu" khi có cột hoặc sự cố như vậy', () => {
    const renderReport = (data: DashboardReportData) => (
      <Provider store={makeStore()}>
        <DashboardReportTemplate data={data} />
      </Provider>
    )
    const { rerender } = render(renderReport(baseData()))
    expect(screen.getByRole('columnheader', { name: 'Sáng yếu' })).toBeInTheDocument()

    const base = baseData()
    rerender(
      renderReport({
        ...base,
        lighting: { ...base.lighting, normal: base.lighting.normal + base.lighting.dim, dim: 0 },
        segments: base.segments.map((s) => ({ ...s, normal: s.normal + s.dim, dim: 0 })),
        faults: { ...base.faults, dim: 0 },
      })
    )
    expect(screen.queryByText(/sáng yếu/i)).not.toBeInTheDocument()
  })

  it('báo rõ khi không có dữ liệu thay vì hiện số giả', () => {
    render(
      <Provider store={makeStore()}>
        <DashboardReportTemplate
          data={baseData({
            communeName: '',
            lighting: { totalPoles: 0, normal: 0, dim: 0, out: 0, unknown: 0 },
            segments: [],
            urgentFaults: [],
            citizen: null,
          })}
        />
      </Provider>
    )
    expect(screen.getAllByText('-').length).toBeGreaterThan(0)
    expect(screen.getByText('Chưa có dữ liệu cột đèn trên phạm vi đang chọn.')).toBeInTheDocument()
    expect(screen.getByText('Chưa có tuyến nào trên phạm vi đang chọn.')).toBeInTheDocument()
    expect(screen.getByText('Không có sự cố nào đang chờ phân lịch.')).toBeInTheDocument()
    expect(screen.getByText('Chưa tải được số liệu báo cáo QR tại thời điểm xuất.')).toBeInTheDocument()
  })

  it('sự cố IoT hiện tủ và mạch, không đổ ghi chú kỹ thuật vào báo cáo', () => {
    const iotFault = {
      fault_id: 'FAULT-0010',
      origin_node_id: 'NODE-035',
      cabinet_id: 'CAB-016',
      feeder_id: 'FDR-014',
      fault_type: 'node_offline',
      severity: 'medium',
      note: 'telemetry_stale lúc 2026-12-05T11:32:00Z',
    } as DashboardReportData['urgentFaults'][number]
    render(
      <Provider store={makeStore()}>
        <DashboardReportTemplate data={baseData({ urgentFaults: [iotFault] })} />
      </Provider>
    )
    expect(screen.getByText('NODE-035 • CAB-016')).toBeInTheDocument()
    expect(screen.getByText('Mạch FDR-014')).toBeInTheDocument()
    expect(screen.queryByText(/telemetry_stale/)).not.toBeInTheDocument()
  })

  it('chia bảng tuyến thành khối 20 dòng để PDF không cắt ngang trang', () => {
    const segments = Array.from({ length: 45 }, (_, i) => ({
      id: `SEG-${i}`,
      name: `Tuyến ${i}`,
      poleCount: 1,
      normal: 1,
      dim: 0,
      out: 0,
      unknown: 0,
      missingGps: 0,
    }))
    const { container } = render(
      <Provider store={makeStore()}>
        <DashboardReportTemplate data={baseData({ segments })} />
      </Provider>
    )
    // đầu trang + 3 khối tuyến + sự cố + sự cố chưa phân lịch + phiếu quá hạn + QR
    expect(container.querySelectorAll('[data-pdf-block]')).toHaveLength(8)
    expect(screen.getAllByText(/2\. Tình trạng theo tuyến \(tiếp\)/)).toHaveLength(2)
  })

  const renderTemplate = (over: Partial<DashboardReportData>) =>
    render(
      <Provider store={makeStore()}>
        <DashboardReportTemplate data={baseData(over)} />
      </Provider>
    )

  it('liệt kê phiếu quá hạn, đưa quá hạn và bảo dưỡng vào phần cần chú ý', () => {
    const rows = [
      {
        order: {
          work_order_id: 'WO-0009', title: 'Thay bóng 3 cột', segment_id: 'SEG-001', due_date: '2026-08-24',
          assigned_to: 'USR-004', assigned_to_name: 'Kỹ sư B',
        },
        lateDays: 103,
      },
      { order: { work_order_id: 'WO-0010', title: 'Sửa dây', due_date: '2026-12-01', assigned_to: null }, lateDays: 4 },
    ] as unknown as NonNullable<DashboardReportData['overdueOrders']>['rows']
    renderTemplate({
      overdueOrders: { total: 12, byKind: [{ label: 'Sửa chữa', count: 9 }, { label: 'Kiểm tra', count: 3 }], rows },
      maintenance: { overdue: 2, soon: 1, isWholeCommune: true },
      unlocatedPoleCount: 200,
      unlocatedPolesCapped: true,
    })
    expect(screen.getByText(/5\. Phiếu quá hạn/)).toHaveTextContent('(2 phiếu trễ lâu nhất / 12)')
    const row = screen.getByText('Thay bóng 3 cột').closest('tr')
    expect(row).toHaveTextContent('Tuyến A - Tỉnh Lộ 8')
    expect(row).toHaveTextContent('Kỹ sư B')
    expect(row).toHaveTextContent('24/08/2026')
    expect(row).toHaveTextContent('103 ngày')
    expect(screen.getByText('Sửa dây').closest('tr')).toHaveTextContent('Chưa giao')
    expect(screen.getByText(/Tỷ lệ đúng hạn: 85.7%/)).toBeInTheDocument()

    expect(screen.getByText('12 phiếu quá hạn (9 sửa chữa, 3 kiểm tra), trễ lâu nhất 103 ngày.')).toBeInTheDocument()
    expect(screen.getByText('2 thiết bị (tủ điện hoặc bộ điều khiển IoT) quá hạn bảo dưỡng (tính toàn xã).')).toBeInTheDocument()
    expect(screen.getByText('Ít nhất 200 cột chưa có tọa độ GPS.')).toBeInTheDocument()
    expect(screen.getByText('Bảo dưỡng tủ điện, bộ điều khiển IoT (toàn xã)')).toBeInTheDocument()
  })

  it('mở đầu bằng câu kết luận và ẩn cột phụ toàn số 0', () => {
    const segments = [{ id: 'SEG-001', name: 'A', poleCount: 5, normal: 4, dim: 0, out: 1, unknown: 0, missingGps: 0 }]
    renderTemplate({
      segments,
      lighting: { totalPoles: 5, normal: 4, dim: 0, out: 1, unknown: 0 },
      faults: { total: 3, detected: 0, confirmed: 3, inProgress: 0, unassigned: 2, blackout: 1, dim: 0, offline: 0 },
      overdueOrders: { total: 0, byKind: [], rows: [] },
      unlocatedPolesCapped: false,
    })
    expect(screen.getByText('Kết luận:').parentElement).toHaveTextContent(
      'Kết luận: 1 cột mất sáng. Còn tồn đọng 2 sự cố chưa phân lịch xử lý.'
    )
    expect(screen.queryByRole('columnheader', { name: 'Chưa quét' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Chưa có GPS' })).not.toBeInTheDocument()
  })

  it('phần chưa tải được thì in dấu gạch và nói rõ báo cáo chưa đầy đủ, phần dùng số cũ thì ghi chú cuối trang', () => {
    renderTemplate({
      missing: { lighting: true, faults: true, unlocated: false, iot: false, warranty: false },
      staleLabels: ['thiết bị IoT'],
      lighting: { totalPoles: 0, normal: 0, dim: 0, out: 0, unknown: 0 },
      faults: { total: 0, detected: 0, confirmed: 0, inProgress: 0, unassigned: 0, blackout: 0, dim: 0, offline: 0 },
      urgentFaults: [],
    })
    expect(
      screen.getByText('Chưa tải được số liệu: tình trạng chiếu sáng, sự cố. Báo cáo này chưa đầy đủ.')
    ).toBeInTheDocument()
    expect(screen.getByText('Kết luận:').parentElement).toHaveTextContent('Chưa đủ số liệu để kết luận.')
    expect(screen.getByText('Đang mở').nextElementSibling).toHaveTextContent('-')
    expect(screen.getByText('Chưa tải được danh sách sự cố tại thời điểm xuất.')).toBeInTheDocument()
    expect(screen.getByText('Chưa tải được tình trạng chiếu sáng tại thời điểm xuất.')).toBeInTheDocument()
    expect(screen.queryByText('Không có sự cố nào đang chờ phân lịch.')).not.toBeInTheDocument()
    expect(screen.getByText(/đang dùng số tải trước đó: thiết bị IoT\./)).toBeInTheDocument()
  })

  it('phiếu quá hạn và bảo dưỡng tải lỗi thì ghi rõ, không hiện số 0', () => {
    renderTemplate({ overdueOrders: null, repairSla: null, maintenance: null })
    expect(screen.getByText('Chưa tải được danh sách phiếu quá hạn tại thời điểm xuất.')).toBeInTheDocument()
    expect(screen.getByText('Chưa tải được tỷ lệ đúng hạn tại thời điểm xuất.')).toBeInTheDocument()
    expect(screen.getByText('Chưa tải được số liệu bảo dưỡng tại thời điểm xuất.')).toBeInTheDocument()
    expect(screen.queryByText('Không có phiếu nào quá hạn.')).not.toBeInTheDocument()
  })
})

describe('handleSendReportEmail', () => {
  const request = sendReportEmailRequest({
    file: pdf,
    fileName: 'bao-cao.pdf',
    target: 'superiors',
    segmentId: 'SEG-001',
    note: '  Kính gửi anh chị  ',
  })

  it('gửi đúng tham số, báo thành công kèm tên người nhận', async () => {
    const result: ReportEmailResult = {
      dispatch_id: 'd1',
      file_name: 'bao-cao.pdf',
      sent_count: 0,
      failed_count: 0,
      pending_count: 1,
      recipients: [{ display_name: 'Trần Cấp Trên', status: 'pending' }],
    }
    mocked(dashboardAPI.sendDashboardReportEmail).mockResolvedValue(result)

    const dispatched = await run(request)

    expect(dashboardAPI.sendDashboardReportEmail).toHaveBeenCalledWith({
      file: pdf,
      fileName: 'bao-cao.pdf',
      target: 'superiors',
      segmentId: 'SEG-001',
      note: 'Kính gửi anh chị',
    })
    expect(dispatched).toEqual([sendReportEmailSuccess(result)])
    expect(toast.success).toHaveBeenCalledWith('Đã nhận báo cáo, đang gửi tới 1 người.')
  })

  it('lỗi thì lưu câu báo lỗi và hiện toast', async () => {
    mocked(dashboardAPI.sendDashboardReportEmail).mockRejectedValue(axiosError(409, 'NO_REPORT_RECIPIENT'))
    const dispatched = await run(request)
    const message = 'Xã chưa có tài khoản cấp trên đang hoạt động để nhận báo cáo.'
    expect(dispatched).toEqual([sendReportEmailFailure(message)])
    expect(toast.error).toHaveBeenCalledWith(message)
  })
})

describe('reportEmailErrorMessage', () => {
  it('đổi mã lỗi của backend thành câu dễ hiểu', () => {
    expect(reportEmailErrorMessage(axiosError(413))).toMatch(/vượt quá 5 MB/)
    expect(reportEmailErrorMessage(axiosError(415, 'UNSUPPORTED_MEDIA_TYPE'))).toMatch(/không phải PDF/)
    expect(reportEmailErrorMessage(axiosError(403, 'SEGMENT_NOT_ACCESSIBLE'))).toMatch(/Tuyến đang lọc/)
    expect(reportEmailErrorMessage(axiosError(404, 'SEGMENT_NOT_FOUND'))).toMatch(/Tuyến đang lọc/)
    expect(reportEmailErrorMessage(axiosError(502, 'MAIL_SEND_FAILED'))).toMatch(/Máy chủ email/)
    expect(reportEmailErrorMessage(axiosError(400, 'VALIDATION_FAILED'))).toBe('server')
    expect(reportEmailErrorMessage(new Error('Network Error'))).toBe('Không gửi được báo cáo. Vui lòng thử lại.')
  })

  it('429 đọc Retry-After (giây) để báo số phút cần chờ', () => {
    expect(reportEmailErrorMessage(axiosError(429, 'RATE_LIMITED', { 'retry-after': '1500' }))).toBe(
      'Bạn đã gửi báo cáo quá nhiều lần. Vui lòng thử lại sau khoảng 25 phút.'
    )
    expect(reportEmailErrorMessage(axiosError(429, 'RATE_LIMITED'))).toBe(
      'Bạn đã gửi báo cáo quá nhiều lần. Vui lòng thử lại sau.'
    )
  })
})

describe('DashboardReportModal', () => {
  const segment = (segment_id: string, segment_name: string): SegmentListItem => ({
    segment_id,
    segment_name,
    road_class: 'inter_village',
    length_m: 0,
    commune_id: 'COM-001',
    commune_name: 'Xã Tân Phú',
    data_source: 'field',
    pole_count: 0,
    has_geometry: true,
    updated_at: null,
  })

  const renderModal = (
    props: {
      onSegmentChange?: (id: string) => void
      dataLoading?: boolean
      data?: Partial<DashboardReportData>
      onPeriodChange?: () => void
    } = {}
  ) => {
    const store = makeStore()
    render(
      <Provider store={store}>
        <DashboardReportModal
          isOpen
          onClose={vi.fn()}
          data={baseData(props.data)}
          periodChoice={{ preset: props.data?.period === null ? 'custom' : 'last30', from: '', to: '' }}
          onPeriodChange={props.onPeriodChange ?? vi.fn()}
          communeId="COM-001"
          segmentId="SEG-001"
          segments={[segment('SEG-001', 'Tuyến A'), segment('SEG-002', 'Tuyến B')]}
          onSegmentChange={props.onSegmentChange ?? vi.fn()}
          dataLoading={props.dataLoading}
        />
      </Provider>
    )
    return store
  }

  // Giờ trên PDF và tên file lấy lúc bấm, nên cố định đồng hồ trùng giờ mẫu (14:30 giờ Việt Nam)
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-05T07:30:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('giờ xuất trên PDF là lúc bấm, không phải lúc mở hộp thoại', async () => {
    mocked(reportPdf.renderBlocksToPdfBlob).mockResolvedValue(pdf)
    renderModal()
    vi.setSystemTime(new Date('2026-12-05T08:05:00Z'))
    fireEvent.click(screen.getByRole('button', { name: /Tải PDF/ }))
    await waitFor(() =>
      expect(reportPdf.downloadBlob).toHaveBeenCalledWith(pdf, 'bao-cao-dashboard-COM-001-20261205.pdf')
    )
    const captured = mocked(reportPdf.renderBlocksToPdfBlob).mock.calls[0][0] as HTMLElement
    expect(captured.textContent).toContain('15:05 05/12/2026')
  })

  it('ô chọn tuyến: mở danh sách có số cột, chọn thì báo tuyến mới cho báo cáo', () => {
    const onSegmentChange = vi.fn()
    renderModal({ onSegmentChange })
    expect(screen.getByLabelText('Tuyến báo cáo')).toHaveValue('SEG-001')
    expect(screen.getByText('Chỉ áp dụng cho báo cáo này, dashboard giữ nguyên.')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Tuyến A'))
    const option = within(screen.getByRole('listbox')).getByRole('option', { name: /Tuyến B/ })
    expect(option).toHaveTextContent('0 cột')
    fireEvent.click(option)
    expect(onSegmentChange).toHaveBeenCalledWith('SEG-002')
    expect(screen.queryByText('Phạm vi báo cáo')).not.toBeInTheDocument()
  })

  it('khoá tải và gửi khi số liệu tuyến vừa chọn chưa tải xong', () => {
    renderModal({ dataLoading: true })
    expect(screen.getByRole('button', { name: /Tải PDF/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Gửi báo cáo/ })).toBeDisabled()
  })

  it('Tải PDF dựng file từ bản ẩn rồi tải về, không gọi API', async () => {
    mocked(reportPdf.renderBlocksToPdfBlob).mockResolvedValue(pdf)
    const store = renderModal()
    fireEvent.click(screen.getByRole('button', { name: /Tải PDF/ }))
    await waitFor(() =>
      expect(reportPdf.downloadBlob).toHaveBeenCalledWith(pdf, 'bao-cao-dashboard-COM-001-20261205.pdf')
    )
    expect(store.getState().dashboard.reportEmailSending).toBeNull()
  })

  it('mặc định gửi cấp trên: gửi PDF, tuyến đang lọc và lời nhắn qua Redux', async () => {
    mocked(reportPdf.renderBlocksToPdfBlob).mockResolvedValue(pdf)
    const store = renderModal()
    const dispatchSpy = vi.spyOn(store, 'dispatch')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByText('Cấp trên của xã')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Ghi chú của bạn/), { target: { value: 'Kính gửi' } })
    fireEvent.click(screen.getByRole('button', { name: /Gửi báo cáo/ }))

    await waitFor(() =>
      expect(dispatchSpy).toHaveBeenCalledWith(
        sendReportEmailRequest({
          file: pdf,
          fileName: 'bao-cao-dashboard-COM-001-20261205.pdf',
          target: 'superiors',
          segmentId: 'SEG-001',
          note: 'Kính gửi',
        })
      )
    )
    expect(store.getState().dashboard.reportEmailSending).toBe('superiors')
  })

  it('Gửi thử cho tôi gửi đúng email đó về tài khoản đang đăng nhập', async () => {
    mocked(reportPdf.renderBlocksToPdfBlob).mockResolvedValue(pdf)
    const store = renderModal()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi thử cho tôi' }))
    await waitFor(() => expect(store.getState().dashboard.reportEmailSending).toBe('self'))
  })

  it('file quá 5 MB thì báo lỗi, không gửi', async () => {
    const big = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'application/pdf' })
    mocked(reportPdf.renderBlocksToPdfBlob).mockResolvedValue(big)
    const store = renderModal()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi thử cho tôi' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/vượt quá 5 MB/)))
    expect(store.getState().dashboard.reportEmailSending).toBeNull()
  })

  it('hiện kết quả từng người nhận sau khi gửi', async () => {
    const store = renderModal()
    store.dispatch(
      sendReportEmailSuccess({
        dispatch_id: 'd1',
        file_name: 'bao-cao.pdf',
        sent_count: 1,
        failed_count: 1,
        pending_count: 0,
        recipients: [
          { display_name: 'Trần A', status: 'sent' },
          { display_name: 'Lê B', status: 'failed' },
        ],
      })
    )
    expect(await screen.findByText('Đã gửi 1 thư, 1 thư chưa gửi được')).toBeInTheDocument()
    expect(screen.getByText('Lê B')).toBeInTheDocument()
  })

  it('khoảng ngày chưa hợp lệ thì không tải hay gửi được', () => {
    renderModal({ data: { period: null } })
    expect(screen.getByRole('button', { name: /Tải PDF/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Gửi báo cáo/ })).toBeDisabled()
    expect(screen.getByLabelText('Từ ngày')).toBeInTheDocument()
  })
})

describe('kỳ báo cáo', () => {
  // 08:00 UTC thứ Bảy 19/12/2026 = 15:00 giờ Việt Nam
  const now = new Date('2026-12-19T08:00:00Z')
  const period = (preset: Parameters<typeof resolveReportPeriod>[0]['preset'], from = '', to = '') =>
    resolveReportPeriod({ preset, from, to }, now)

  it('tính đúng tuần, tháng và 30 đêm; tuần bắt đầu thứ Hai', () => {
    expect(period('thisWeek')).toEqual({ from: '2026-12-14', to: '2026-12-19' })
    expect(period('lastWeek')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(period('thisMonth')).toEqual({ from: '2026-12-01', to: '2026-12-19' })
    expect(period('lastMonth')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(period('last30')).toEqual({ from: '2026-11-20', to: '2026-12-19' })
  })

  it('tùy chọn: thiếu ngày, ngược thứ tự hoặc quá đêm nay thì không hợp lệ', () => {
    expect(period('custom', '2026-12-01', '2026-12-05')).toEqual({ from: '2026-12-01', to: '2026-12-05' })
    expect(period('custom', '2026-12-01')).toBeNull()
    expect(period('custom', '2026-12-06', '2026-12-05')).toBeNull()
    expect(period('custom', '2026-12-01', '2026-12-20')).toBeNull()
  })

  it('đọc sự cố từng trang tới khi qua đầu kỳ, chỉ giữ sự cố trong kỳ', async () => {
    const fault = (detected_at: string) => ({ detected_at }) as FaultItem
    const full = Array.from({ length: 200 }, () => fault('2026-12-10T13:00:00Z'))
    mocked(dashboardAPI.fetchFaultsListOrNull)
      .mockResolvedValueOnce(full)
      .mockResolvedValueOnce([fault('2026-12-08T13:00:00Z'), fault('2026-12-01T13:00:00Z')])
    const faults = await loadPeriodFaults('2026-12-07', '2026-12-13')
    expect(faults).toHaveLength(201)
    expect(dashboardAPI.fetchFaultsListOrNull).toHaveBeenCalledTimes(2)
  })

  it('một trang lỗi thì trả null, không trả danh sách thiếu', async () => {
    mocked(dashboardAPI.fetchFaultsListOrNull).mockResolvedValueOnce(null)
    expect(await loadPeriodFaults('2026-12-07', '2026-12-13')).toBeNull()
  })

  it('PDF ghi kỳ báo cáo và số sự cố phát hiện trong kỳ', () => {
    const { container } = render(
      <Provider store={makeStore()}>
        <DashboardReportTemplate
          data={baseData({
            periodFaults: summarizePeriodFaults([
              { fault_type: 'lamp_out', fault_status: 'verified' } as FaultItem,
            ]),
          })}
        />
      </Provider>
    )
    expect(container.textContent).toContain('06/11/2026 đến 05/12/2026')
    expect(container.textContent).toContain('Sự cố phát hiện trong kỳTổng1')
    expect(container.textContent).toContain('Đã xử lý1')
  })
})
