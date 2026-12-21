import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { FaultItem } from '../../types/faults/faults'
import type { PolePhotoItem, WorkOrderItem, WorkOrderPole } from '../../types/workorders/orders'
import { parseSurveyPoleNotes } from '../../utils/work-schedule/reportNote'
import { buildSurveyConflicts } from '../../utils/work-schedule/surveyPreview'
import { buildSurveyReport } from '../../utils/work-schedule/surveyReport'
import { SurveyReportView } from '../../pages/work-schedule/components/SurveyReportView'
import { SurveyReportSummary } from '../../pages/work-schedule/components/SurveyReportSummary'
import { SurveyConflictModal } from '../../pages/work-schedule/components/SurveyConflictModal'

vi.mock('../../hooks/assets/usePoleCode', () => ({
  usePoleCode: () => (id?: string | null) => (id ?? '').replace('POLE-', 'LB-'),
}))
vi.mock('../../pages/work-schedule/components/PolePhotoImage', () => ({
  PolePhotoImage: ({ alt }: { alt: string }) => <img alt={alt} />,
}))
vi.mock('../../pages/work-schedule/components/PoleVideoPlayer', () => ({
  PoleVideoPlayer: ({ photoId }: { photoId?: string | null }) => <div data-testid={`video-${photoId}`} />,
}))

const NOTE =
  'Đã khảo sát 3/4 cột: sáng 1, tắt 2, không rõ 0. ' +
  'Bỏ qua 1 cột: POLE-0004 (Không tiếp cận được). ' +
  'Chốt lại ở bước kiểm tra 1 cột: POLE-0002 (Không rõ → Tắt). ' +
  'Chưa đối chiếu AI 1 cột: POLE-0003. ' +
  'Dùng file từ thư viện 1 cột: POLE-0001 (không có thời điểm chụp, không có vị trí). ' +
  'Chọn lại sau khi xem kết quả AI 2 cột: POLE-0001, POLE-0002. ' +
  'Gửi thiếu số đo lux: POLE-0003 (Máy đo hết pin. Đã thử lại; không được).'

const photo = (n: number, over: Partial<PolePhotoItem> = {}): PolePhotoItem => ({
  photo_id: `PPH-${n}`,
  pole_id: `POLE-000${n}`,
  ai_status: 'available',
  cv_state: 'off',
  final_cv_state: 'off',
  confidence: 0.9,
  captured_at: '2026-12-18T12:00:00Z',
  lat: 10.8523,
  lng: 106.8394,
  ...over,
})
const poles = [1, 2, 3, 4].map((n) => ({ pole_id: `POLE-000${n}` }) as WorkOrderPole)
const photos = [
  photo(1, { cv_state: 'on', final_cv_state: 'on' }),
  photo(2),
  photo(3, { video: { sampled_frames: 4, on_frames: 0, off_frames: 4, viewed_by: null } }),
]

describe('parseSurveyPoleNotes', () => {
  it('gom mọi câu trong ghi chú của app theo từng cột', () => {
    expect(Object.fromEntries(parseSurveyPoleNotes(NOTE))).toEqual({
      'POLE-0004': { skipReason: 'Không tiếp cận được' },
      'POLE-0002': { settled: 'Không rõ → Tắt', afterAi: true },
      'POLE-0003': { awaitingAi: true, luxWaiver: 'Máy đo hết pin. Đã thử lại; không được' },
      'POLE-0001': { gallery: 'không có thời điểm chụp, không có vị trí', afterAi: true },
    })
  })

  it('ghi chú tự gõ hoặc trống thì không suy ra gì', () => {
    expect(parseSurveyPoleNotes('Bỏ qua cột cuối: trời mưa.').size).toBe(0)
    expect(parseSurveyPoleNotes(null).size).toBe(0)
  })
})

describe('buildSurveyReport', () => {
  it('xếp cột theo kết quả và liệt kê cột bỏ qua', () => {
    const report = buildSurveyReport(photos, poles, NOTE)
    expect(report.polesByGroup).toEqual({ off: ['POLE-0002', 'POLE-0003'], dim: [], unclear: [], on: ['POLE-0001'], rejected: [] })
    expect(report.skipped).toEqual([{ poleId: 'POLE-0004', reason: 'Không tiếp cận được' }])
    expect([report.surveyedPoles, report.totalPoles, report.pendingPhotos]).toEqual([3, 4, 3])
  })

  it('cột gửi lại sau khi bị từ chối chỉ tính một lần', () => {
    const report = buildSurveyReport(
      [photo(2, { photo_id: 'OLD', decision: 'reject' }), photo(2, { photo_id: 'NEW' })],
      [],
      ''
    )
    expect(report.cards).toHaveLength(1)
    expect(report.cards[0].photo.photo_id).toBe('NEW')
    expect(report.cards[0].previous.map((p) => p.photo_id)).toEqual(['OLD'])
    expect(report.polesByGroup.off).toEqual(['POLE-0002'])
  })

  it('bản cũ chưa quyết vẫn có thẻ để duyệt, cột chỉ đếm một lần', () => {
    const report = buildSurveyReport([photo(2, { photo_id: 'OLD' }), photo(2, { photo_id: 'NEW' })], [], '')
    expect(report.cards.map((c) => c.photo.photo_id).sort()).toEqual(['NEW', 'OLD'])
    expect(report.polesByGroup.off).toEqual(['POLE-0002'])
    expect(report.pendingPhotos).toBe(2)
  })
})

describe('buildSurveyConflicts', () => {
  it('gom nhiều phiếu của cùng một cột, bỏ phiếu hiện tại và sự cố đã đóng', () => {
    const fault = (pole: string, wo: string, status = 'confirmed') =>
      ({ pole_id: pole, work_order_id: wo, fault_status: status, fault_type: 'lamp_out', data_source: 'field' }) as FaultItem
    expect(
      buildSurveyConflicts({
        faults: [
          fault('POLE-0003', 'WO-0022'),
          fault('POLE-0002', 'WO-0014'),
          fault('POLE-0003', 'WO-0036'),
          fault('POLE-0003', 'WO-0022'),
          fault('POLE-0003', 'WO-0030'),
          fault('POLE-0002', 'WO-0001', 'resolved'),
        ],
        targets: [
          { poleId: 'POLE-0003', faultType: 'lamp_out', dataSource: 'field' },
          { poleId: 'POLE-0002', faultType: 'lamp_out', dataSource: 'field' },
        ],
        currentWorkOrderId: 'WO-0030',
      })
    ).toEqual([
      { poleId: 'POLE-0003', workOrderIds: ['WO-0022', 'WO-0036'] },
      { poleId: 'POLE-0002', workOrderIds: ['WO-0014'] },
    ])
  })

  it('phiếu giữ sự cố khác loại, khác nguồn, hoặc sự cố khảo sát còn trống thì không tính là trùng', () => {
    const f = (patch: Partial<FaultItem>) =>
      ({ pole_id: 'A', work_order_id: 'WO-9', fault_status: 'confirmed', fault_type: 'lamp_out', data_source: 'field', ...patch }) as FaultItem
    const run = (faults: FaultItem[]) =>
      buildSurveyConflicts({
        faults,
        targets: [{ poleId: 'A', faultType: 'lamp_out', dataSource: 'field' }],
        currentWorkOrderId: 'WO-1',
      })
    expect(run([f({ fault_type: 'node_offline' })])).toEqual([])
    expect(run([f({ data_source: 'simulated' })])).toEqual([])
    expect(run([f({}), f({ work_order_id: null })])).toEqual([])
    expect(run([f({}), f({ fault_type: 'node_offline', work_order_id: 'WO-8' })])).toEqual([
      { poleId: 'A', workOrderIds: ['WO-9'] },
    ])
  })
})

const conflicts = [{ poleId: 'POLE-0003', workOrderIds: ['WO-0022', 'WO-0036'] }]

describe('SurveyReportView', () => {
  const onDecide = vi.fn()
  const view = (list = photos, decidingPhotoId: string | null = null) => (
    <SurveyReportView
      workOrderId="WO-0030"
      photos={list}
      poles={poles}
      reportNote={NOTE}
      conflicts={conflicts}
      isUnavailable={false}
      decidingPhotoId={decidingPhotoId}
      managerId="USR-1"
      onDecide={onDecide}
      onVideoLoaded={vi.fn()}
      onZoom={vi.fn()}
    />
  )
  beforeEach(() => onDecide.mockClear())

  it('hiện tóm tắt, phiếu đang giữ cột, cảnh báo thư viện và cột bỏ qua', () => {
    render(view())
    expect(screen.getByText('Đã khảo sát 3/4 cột')).toBeInTheDocument()
    expect(within(screen.getByLabelText('Cột LB-0003')).getByText('Đang ở phiếu WO-0022, WO-0036')).toBeInTheDocument()
    const gallery = within(screen.getByLabelText('Cột LB-0001'))
    expect(gallery.getByText(/File từ thư viện/)).toBeInTheDocument()
    expect(gallery.getByText(/Lưu trên app lúc/)).toBeInTheDocument()
    expect(gallery.getByText(/Vị trí kỹ sư lúc lưu/)).toBeInTheDocument()
    expect(screen.getByText('Không tiếp cận được')).toBeInTheDocument()
  })

  it('cột có sự cố lên trước cột bình thường, ghi chú của kỹ sư giữ nguyên chữ', () => {
    render(view())
    expect(screen.getByRole('heading', { name: 'Có sự cố (2)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bình thường (1)' })).toBeInTheDocument()
    expect(screen.getByText('Chốt lại ở bước kiểm tra: Không rõ → Tắt')).toBeInTheDocument()
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual([
      'Cột LB-0002',
      'Cột LB-0003',
      'Cột LB-0001',
    ])
  })

  it('đèn sáng nhưng lux bị xếp mờ thì ghi là sự cố đèn mờ, không phải bình thường', () => {
    render(view([photo(1, { cv_state: 'on', final_cv_state: 'on', lux_value: 4, lux_classified_as: 'dim', lux_baseline_ratio: 0.4 })]))
    expect(screen.getByRole('heading', { name: 'Sự cố đèn mờ (1)' })).toBeInTheDocument()
    expect(screen.getByText('1 sự cố đèn mờ')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Bình thường/ })).toBeNull()
  })

  it('cột quay video phải xem video rồi mới xác nhận được', () => {
    const { rerender } = render(view())
    const card = () => within(screen.getByLabelText('Cột LB-0003'))
    expect(card().queryByRole('button', { name: 'Xác nhận' })).toBeNull()
    fireEvent.click(card().getByRole('button', { name: 'Xem video để xác nhận' }))
    expect(screen.getByTestId('video-PPH-3')).toBeInTheDocument()

    rerender(view(photos.map((p) => (p.video ? { ...p, video: { ...p.video, viewed_by: 'USR-1' } } : p))))
    fireEvent.click(card().getByRole('button', { name: 'Xác nhận' }))
    expect(onDecide).toHaveBeenCalledWith('PPH-3', 'confirm')
  })

  it('video do quản lý khác xem thì vẫn phải tự mở lại', () => {
    render(view(photos.map((p) => (p.video ? { ...p, video: { ...p.video, viewed_by: 'USR-2' } } : p))))
    const card = within(screen.getByLabelText('Cột LB-0003'))
    expect(card.queryByRole('button', { name: 'Xác nhận' })).toBeNull()
    expect(card.getByRole('button', { name: 'Xem video để xác nhận' })).toBeInTheDocument()
  })

  it('đang gửi quyết định của một cột thì khóa nút của mọi cột', () => {
    render(view(photos, 'PPH-1'))
    const card = within(screen.getByLabelText('Cột LB-0002'))
    expect(card.getByRole('button', { name: 'Xác nhận' })).toBeDisabled()
    expect(card.getByRole('button', { name: 'Từ chối' })).toBeDisabled()
  })

  it('kỹ sư chưa chốt thì không ghi kết quả AI thành của kỹ sư, và chỉ từ chối được nếu AI cũng không rõ', () => {
    render(view([photo(2, { final_cv_state: undefined, cv_state: 'inconclusive', confidence: null })]))
    const card = within(screen.getByLabelText('Cột LB-0002'))
    expect(card.getByText('Chưa chốt')).toBeInTheDocument()
    expect(card.queryByRole('button', { name: 'Xác nhận' })).toBeNull()
    fireEvent.click(card.getByRole('button', { name: 'Từ chối' }))
    expect(onDecide).toHaveBeenCalledWith('PPH-2', 'reject')
  })
})

describe('SurveyReportSummary', () => {
  it('tóm tắt kết quả và chỉ nhắc cột đang ở phiếu khác', () => {
    render(
      <SurveyReportSummary
        photos={photos}
        poles={poles}
        reportNote={NOTE}
        suggestedPoleIds={[]}
        conflicts={conflicts}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
      />
    )
    expect(screen.getByText('2 có sự cố · 1 bình thường · 1 bỏ qua · 3 ảnh/video chưa duyệt')).toBeInTheDocument()
    expect(screen.getByText('LB-0002, LB-0003')).toBeInTheDocument()
    expect(screen.getByText('1 cột đang ở phiếu khác (LB-0003). Vẫn duyệt báo cáo được.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('tải lỗi thì báo lỗi và cho tải lại, không nói kỹ sư chưa gửi', () => {
    const onRetry = vi.fn()
    render(
      <SurveyReportSummary
        photos={[]}
        poles={[]}
        reportNote=""
        suggestedPoleIds={[]}
        conflicts={[]}
        isLoading={false}
        error="Lỗi máy chủ"
        onRetry={onRetry}
      />
    )
    expect(screen.getByText(/Chưa tải được kết quả khảo sát/)).toBeInTheDocument()
    expect(screen.queryByText(/Kỹ sư chưa gửi/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('SurveyConflictModal', () => {
  it('đếm theo cột, nút hủy theo từng phiếu, nói rõ cột bị ảnh hưởng và phiếu không hủy được', () => {
    const onCancel = vi.fn()
    render(
      <SurveyConflictModal
        isOpen
        conflicts={conflicts}
        faults={[{ pole_id: 'POLE-0007', work_order_id: 'WO-0036' } as FaultItem]}
        workOrders={[
          { work_order_id: 'WO-0022', wo_status: 'done' } as WorkOrderItem,
          { work_order_id: 'WO-0036', wo_status: 'assigned' } as WorkOrderItem,
        ]}
        freePoleIds={['POLE-0002']}
        isProcessing={false}
        onClose={vi.fn()}
        onRequestCancelOtherOrder={onCancel}
      />
    )
    expect(screen.getByText('Có 1 cột đang bận và 1 cột sẵn sàng tạo lịch kiểm tra.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy phiếu WO-0036' }))
    expect(onCancel).toHaveBeenCalledWith('WO-0036', 'POLE-0003')
    expect(screen.queryByText(/Từ chối/)).toBeNull()
    expect(screen.getByText('Hủy là hủy cả phiếu, gồm cả cột LB-0007')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hủy phiếu WO-0022' })).toBeNull()
    expect(screen.getByText(/Phiếu đã có báo cáo nên không hủy được/)).toBeInTheDocument()
  })
})
