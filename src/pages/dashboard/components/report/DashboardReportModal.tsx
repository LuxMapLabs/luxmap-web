import React, { useEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'sonner'
import { CalendarRange, CheckCircle2, Download, Loader2, Route, Send, XCircle } from 'lucide-react'
import type { AppDispatch, RootState } from '../../../../redux/store'
import type { SegmentListItem } from '../../../../types/assets/segments'
import { Modal } from '../../../../components/Modal'
import { Button } from '../../../../components/Button'
import { OpsSelect } from '../../../../components/ops/OpsSelect'
import { DatePicker } from '../../../../components/DatePicker'
import { tonightVN } from '../../../../utils/dashboard/citizenScreening'
import { getLocalTodayYmd } from '../../../../utils/work-schedule/scheduleRules'
import {
  fetchReportScheduleRequest,
  resetReportEmail,
  sendReportEmailRequest,
  type ReportEmailTarget,
} from '../../../../feature/dashboard/dashboardSlice'
import {
  MAX_REPORT_PDF_BYTES,
  dashboardReportFileName,
  downloadBlob,
  renderBlocksToPdfBlob,
} from '../../../../utils/dashboard/dashboardReportPdf'
import { REPORT_PRESETS, type ReportPeriodChoice, type ReportPreset } from '../../../../utils/dashboard/reportPeriod'
import { ReportSchedulePanel } from './ReportSchedulePanel'
import { DashboardReportTemplate, REPORT_PAGE_WIDTH_PX, type DashboardReportData } from './DashboardReportTemplate'

export const REPORT_NOTE_MAX_LENGTH = 1000

interface DashboardReportModalProps {
  isOpen: boolean
  onClose: () => void
  data: DashboardReportData
  communeId: string
  /** Tuyến của báo cáo; `null` = toàn địa bàn */
  segmentId: string | null
  segments: SegmentListItem[]
  /** Đổi tuyến báo cáo, không đổi bộ lọc tuyến của dashboard */
  onSegmentChange: (segmentId: string) => void
  periodChoice: ReportPeriodChoice
  onPeriodChange: (choice: ReportPeriodChoice) => void
  /** Số liệu của tuyến vừa chọn chưa tải xong */
  dataLoading?: boolean
}

type ReportAction = 'download' | ReportEmailTarget

const ymdToDate = (ymd: string): Date | null => {
  const [y, m, d] = ymd.split('-').map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}

const NOTE_TEMPLATES = [
  'Kính đề nghị anh/chị xem và cho ý kiến về các sự cố mức cao.',
  'Gửi anh/chị báo cáo tình trạng chiếu sáng định kỳ.',
]

const RECIPIENT_OPTIONS: { value: ReportEmailTarget; label: string; hint: string }[] = [
  { value: 'superiors', label: 'Cấp trên của xã', hint: 'Mọi tài khoản cấp trên phụ trách xã' },
  { value: 'self', label: 'Email của tôi', hint: 'Email tài khoản bạn đang đăng nhập' },
]

/** Thu nhỏ trang báo cáo cho vừa bề ngang khung xem trước */
const usePreviewZoom = () => {
  const ref = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(0.76)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      if (width > 0) setZoom(Math.min(1, width / REPORT_PAGE_WIDTH_PX))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, zoom }
}

export const DashboardReportModal: React.FC<DashboardReportModalProps> = ({
  isOpen,
  onClose,
  data,
  communeId,
  segmentId,
  segments,
  onSegmentChange,
  periodChoice,
  onPeriodChange,
  dataLoading = false,
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const { reportEmailSending, reportEmailResult, reportEmailError } = useSelector(
    (state: RootState) => state.dashboard
  )
  const schedule = useSelector((state: RootState) => state.dashboard.reportSchedule)
  const superiors = schedule.data?.recipients
  const [tab, setTab] = useState<'now' | 'schedule'>('now')
  useEffect(() => {
    if (isOpen) dispatch(fetchReportScheduleRequest())
  }, [isOpen, dispatch])
  const captureRef = useRef<HTMLDivElement>(null)
  const preview = usePreviewZoom()
  const [rendering, setRendering] = useState<ReportAction | null>(null)
  const [note, setNote] = useState('')
  const [target, setTarget] = useState<ReportEmailTarget>('superiors')
  // Giờ bấm Tải/Gửi gần nhất: số liệu dashboard vẫn tự làm mới, nên giờ trên PDF phải là lúc chụp, không phải lúc mở hộp thoại
  const [exportedAt, setExportedAt] = useState<Date | null>(null)
  const reportData: DashboardReportData = exportedAt ? { ...data, generatedAt: exportedAt } : data

  const busy = rendering !== null || reportEmailSending !== null
  const actionsDisabled = busy || dataLoading || !data.period
  const activeAction: ReportAction | null = rendering ?? reportEmailSending
  const sendingEmail = activeAction === 'self' || activeAction === 'superiors'

  const handleClose = () => {
    if (busy) return
    dispatch(resetReportEmail())
    setNote('')
    setTarget('superiors')
    setTab('now')
    setExportedAt(null)
    onClose()
  }

  const segmentOptions = [
    { value: 'all', label: 'Tất cả các tuyến', subLabel: 'Tổng hợp toàn địa bàn' },
    ...segments
      .filter((seg) => Boolean(seg.segment_id))
      .map((seg) => ({
        value: seg.segment_id as string,
        label: seg.segment_name || (seg.segment_id as string),
        badge: seg.pole_count != null ? `${seg.pole_count} cột` : undefined,
      })),
  ]

  const handleTargetChange = (value: ReportEmailTarget) => {
    if (value === target) return
    setTarget(value)
    dispatch(resetReportEmail())
  }

  const handleSegmentChange = (value: string) => {
    onSegmentChange(value)
    dispatch(resetReportEmail())
  }

  const handlePeriodChange = (choice: ReportPeriodChoice) => {
    onPeriodChange(choice)
    dispatch(resetReportEmail())
  }

  const handleAction = async (action: ReportAction) => {
    if (actionsDisabled || !captureRef.current) return
    const now = new Date()
    // Vẽ lại bản ẩn với giờ mới trước khi chụp
    flushSync(() => {
      setExportedAt(now)
      setRendering(action)
    })
    try {
      const blob = await renderBlocksToPdfBlob(captureRef.current)
      const fileName = dashboardReportFileName(communeId, now)
      if (action === 'download') {
        downloadBlob(blob, fileName)
        return
      }
      if (blob.size > MAX_REPORT_PDF_BYTES) {
        toast.error('File báo cáo vượt quá 5 MB. Hãy chọn một tuyến rồi xuất lại.')
        return
      }
      dispatch(sendReportEmailRequest({ file: blob, fileName, target: action, segmentId, note }))
    } catch (error) {
      console.error('[DashboardReport] Render PDF failed:', error)
      toast.error('Không tạo được file PDF. Vui lòng thử lại.')
    } finally {
      setRendering(null)
    }
  }

  return (
    <>
      <Modal isOpen={isOpen} onClose={handleClose} title="Xuất báo cáo dashboard" maxWidth="5xl">
        <div className="flex flex-col-reverse gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:h-[72vh]">
          {/* Xem trước */}
          <section aria-label="Xem trước báo cáo" className="flex min-h-0 flex-col">
            <p className="mb-1.5 text-xs font-semibold text-slate-700">Xem trước</p>
            <div className="h-[50vh] overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-3 lg:h-auto lg:flex-1">
              <div ref={preview.ref}>
                {/* zoom chỉ để xem trước; bản chụp PDF dùng bản ẩn đủ khổ bên dưới */}
                <div style={{ zoom: preview.zoom }} className="bg-white shadow-sm">
                  <DashboardReportTemplate data={reportData} />
                </div>
              </div>
            </div>
          </section>

          {/* Thao tác */}
          <aside className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:p-0.5">
            <div role="tablist" aria-label="Cách gửi" className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  ['now', 'Gửi ngay'],
                  ['schedule', 'Gửi định kỳ'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className={`cursor-pointer rounded-lg py-1.5 text-xs font-bold ${
                    tab === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'schedule' ? (
              <ReportSchedulePanel />
            ) : (
              <>
            <div>
              <label htmlFor="dashboard-report-segment" className="mb-1 block text-xs font-semibold text-slate-700">
                Tuyến báo cáo
              </label>
              <OpsSelect
                id="dashboard-report-segment"
                ariaLabel="Tuyến báo cáo"
                value={segmentId ?? 'all'}
                disabled={busy}
                onChange={handleSegmentChange}
                icon={<Route className="h-3.5 w-3.5" />}
                headerLabel="Phạm vi báo cáo"
                headerBadge={`${segmentOptions.length - 1} tuyến`}
                className="w-full"
                triggerClassName="w-full min-h-[42px]"
                popoverClassName="w-full"
                options={segmentOptions}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {dataLoading ? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" /> Đang tải số liệu tuyến…
                  </span>
                ) : (
                  'Chỉ áp dụng cho báo cáo này, dashboard giữ nguyên.'
                )}
              </p>
            </div>

            <div>
              <label htmlFor="dashboard-report-period" className="mb-1 block text-xs font-semibold text-slate-700">
                Kỳ báo cáo
              </label>
              <OpsSelect
                id="dashboard-report-period"
                ariaLabel="Kỳ báo cáo"
                value={periodChoice.preset}
                disabled={busy}
                onChange={(preset) =>
                  handlePeriodChange({
                    // Chuyển sang tùy chọn thì điền sẵn kỳ đang xem
                    ...(data.period ?? { from: periodChoice.from, to: periodChoice.to }),
                    preset: preset as ReportPreset,
                  })
                }
                icon={<CalendarRange className="h-3.5 w-3.5" />}
                headerLabel="Khoảng thời gian"
                hideOptionIcons
                className="w-full"
                triggerClassName="w-full min-h-[42px]"
                popoverClassName="w-full"
                options={REPORT_PRESETS.map((preset) => ({ value: preset.value, label: preset.label }))}
              />
              {periodChoice.preset === 'custom' && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <DatePicker
                    id="dashboard-report-from"
                    label="Từ ngày"
                    value={ymdToDate(periodChoice.from)}
                    maxDate={ymdToDate(periodChoice.to || tonightVN(data.generatedAt))}
                    onChange={(date) =>
                      handlePeriodChange({ ...periodChoice, from: date ? getLocalTodayYmd(date) : '' })
                    }
                    compact
                    fullWidth
                    clearable={false}
                  />
                  <DatePicker
                    id="dashboard-report-to"
                    label="Đến ngày"
                    value={ymdToDate(periodChoice.to)}
                    minDate={ymdToDate(periodChoice.from)}
                    maxDate={ymdToDate(tonightVN(data.generatedAt))}
                    onChange={(date) => handlePeriodChange({ ...periodChoice, to: date ? getLocalTodayYmd(date) : '' })}
                    compact
                    fullWidth
                    clearable={false}
                    align="right"
                  />
                </div>
              )}
              {!data.period && (
                <p role="alert" className="mt-1 text-[11px] text-rose-600">
                  Chọn đủ hai ngày, từ ngày không sau đến ngày và không quá hôm nay.
                </p>
              )}
            </div>

            <Button
              variant="secondary"
              fullWidth
              leftIcon={<Download className="w-4 h-4" />}
              loading={activeAction === 'download'}
              disabled={actionsDisabled}
              onClick={() => handleAction('download')}
            >
              Tải PDF
            </Button>

            <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 px-3.5 py-3">
              <p className="text-xs font-bold text-slate-900">Gửi qua email</p>
              <p className="text-[11px] text-slate-500">Email hiện sẵn số liệu chính và điểm cần chú ý, kèm file PDF.</p>

              <fieldset disabled={busy} className="space-y-1.5">
                <legend className="mb-1 text-[11px] text-slate-500">Người nhận</legend>
                {RECIPIENT_OPTIONS.map((opt) => {
                  const checked = target === opt.value
                  return (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-1.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-500/40 ${
                        checked ? 'border-teal-500 bg-teal-50/60' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="dashboard-report-target"
                        value={opt.value}
                        checked={checked}
                        onChange={() => handleTargetChange(opt.value)}
                        className="mt-0.5 accent-teal-600"
                      />
                      <span>
                        <span className="block text-xs font-semibold text-slate-800">{opt.label}</span>
                        <span className="block text-[11px] text-slate-500">
                          {opt.value === 'superiors' && superiors
                            ? superiors.length > 0
                              ? `${superiors.length} người: ${superiors.join(', ')}`
                              : 'Xã chưa có tài khoản cấp trên đang hoạt động'
                            : opt.hint}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </fieldset>

              <div>
                <label htmlFor="dashboard-report-note" className="mb-1 block text-[11px] text-slate-500">
                  Ghi chú của bạn, hiện dưới số liệu (không bắt buộc)
                </label>
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  {NOTE_TEMPLATES.map((template, i) => (
                    <button
                      key={template}
                      type="button"
                      disabled={busy}
                      title={template}
                      onClick={() => setNote(template)}
                      className="cursor-pointer rounded-full border border-slate-200 px-2.5 py-0.5 text-[11px] text-slate-600 hover:border-teal-400"
                    >
                      {i === 0 ? 'Xin ý kiến chỉ đạo' : 'Báo cáo định kỳ'}
                    </button>
                  ))}
                </div>
                <textarea
                  id="dashboard-report-note"
                  value={note}
                  maxLength={REPORT_NOTE_MAX_LENGTH}
                  disabled={busy}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Ví dụ: tuyến Hẻm 275 đã lên lịch sửa trong tuần này."
                  className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-400 disabled:bg-slate-50"
                />
                <p className="text-right text-[11px] text-slate-400">
                  {note.length}/{REPORT_NOTE_MAX_LENGTH}
                </p>
              </div>

              <div className="sticky bottom-0 bg-white pt-1">
              <Button
                fullWidth
                leftIcon={<Send className="w-4 h-4" />}
                loading={sendingEmail}
                disabled={actionsDisabled}
                onClick={() => handleAction(target)}
              >
                Gửi báo cáo
              </Button>
              </div>

              {reportEmailResult && (
                <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                  <p className="text-xs font-semibold text-emerald-800">
                    {reportEmailResult.pending_count > 0
                      ? `Đang gửi ${reportEmailResult.pending_count} thư, bạn có thể đóng hộp thoại`
                      : `Đã gửi ${reportEmailResult.sent_count} thư${
                          reportEmailResult.failed_count > 0 ? `, ${reportEmailResult.failed_count} thư chưa gửi được` : ''
                        }`}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {reportEmailResult.recipients.map((r, i) => (
                      <li key={`${r.display_name}-${i}`} className="flex items-center gap-1.5 text-xs text-slate-700">
                        {r.status === 'sent' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                        ) : r.status === 'pending' ? (
                          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-slate-400" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                        )}
                        <span className="truncate">{r.display_name || '-'}</span>
                        {r.status === 'failed' && <span className="shrink-0 text-rose-600">chưa gửi được</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {reportEmailError && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-700">
                  {reportEmailError}
                </div>
              )}
            </div>
              </>
            )}
          </aside>
        </div>
      </Modal>

      {isOpen &&
        createPortal(
          <div
            aria-hidden="true"
            style={{ position: 'fixed', left: -10000, top: 0, zIndex: -1, pointerEvents: 'none' }}
          >
            <DashboardReportTemplate ref={captureRef} data={reportData} />
          </div>,
          document.body
        )}
    </>
  )
}
