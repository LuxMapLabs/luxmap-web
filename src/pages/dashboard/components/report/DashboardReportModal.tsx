import React, { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'sonner'
import { CheckCircle2, Download, Mail, Send, XCircle } from 'lucide-react'
import type { AppDispatch, RootState } from '../../../../redux/store'
import { Modal } from '../../../../components/Modal'
import { Button } from '../../../../components/Button'
import {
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
import { DashboardReportTemplate, type DashboardReportData } from './DashboardReportTemplate'

export const REPORT_NOTE_MAX_LENGTH = 1000

interface DashboardReportModalProps {
  isOpen: boolean
  onClose: () => void
  data: DashboardReportData
  communeId: string
  /** Tuyến đang lọc; `null` = toàn địa bàn */
  segmentId: string | null
}

type ReportAction = 'download' | ReportEmailTarget

export const DashboardReportModal: React.FC<DashboardReportModalProps> = ({
  isOpen,
  onClose,
  data,
  communeId,
  segmentId,
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const { reportEmailSending, reportEmailResult, reportEmailError } = useSelector(
    (state: RootState) => state.dashboard
  )
  const captureRef = useRef<HTMLDivElement>(null)
  const [rendering, setRendering] = useState<ReportAction | null>(null)
  const [note, setNote] = useState('')

  const busy = rendering !== null || reportEmailSending !== null
  const activeAction: ReportAction | null = rendering ?? reportEmailSending

  const handleClose = () => {
    if (busy) return
    dispatch(resetReportEmail())
    setNote('')
    onClose()
  }

  const handleAction = async (action: ReportAction) => {
    if (busy || !captureRef.current) return
    setRendering(action)
    try {
      const blob = await renderBlocksToPdfBlob(captureRef.current)
      const fileName = dashboardReportFileName(communeId, data.generatedAt)
      if (action === 'download') {
        downloadBlob(blob, fileName)
        return
      }
      if (blob.size > MAX_REPORT_PDF_BYTES) {
        toast.error('File báo cáo vượt quá 5 MB. Hãy lọc theo một tuyến rồi xuất lại.')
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
      <Modal
        isOpen={isOpen}
        onClose={handleClose}
        title="Xuất báo cáo dashboard"
        maxWidth="2xl"
        footer={
          <>
            <Button
              variant="secondary"
              leftIcon={<Download className="w-4 h-4" />}
              loading={activeAction === 'download'}
              disabled={busy}
              onClick={() => handleAction('download')}
            >
              Tải PDF
            </Button>
            <Button
              variant="outline"
              leftIcon={<Mail className="w-4 h-4" />}
              loading={activeAction === 'self'}
              disabled={busy}
              onClick={() => handleAction('self')}
            >
              Gửi vào email của tôi
            </Button>
            <Button
              leftIcon={<Send className="w-4 h-4" />}
              loading={activeAction === 'superiors'}
              disabled={busy}
              onClick={() => handleAction('superiors')}
            >
              Gửi cấp trên
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            Báo cáo gồm số liệu dashboard đang hiển thị, phạm vi{' '}
            <strong className="text-slate-800">{data.scopeLabel}</strong>. <strong>Gửi cấp trên</strong> gửi tới
            mọi tài khoản cấp trên của xã; <strong>Gửi vào email của tôi</strong> gửi tới email tài khoản của bạn.
          </p>

          <div>
            <label htmlFor="dashboard-report-note" className="block text-xs font-semibold text-slate-700 mb-1">
              Lời nhắn kèm email (không bắt buộc)
            </label>
            <textarea
              id="dashboard-report-note"
              value={note}
              maxLength={REPORT_NOTE_MAX_LENGTH}
              disabled={busy}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Ví dụ: Kính gửi anh/chị số liệu chiếu sáng tuần này."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-400 disabled:bg-slate-50"
            />
            <p className="text-[11px] text-slate-400 text-right">
              {note.length}/{REPORT_NOTE_MAX_LENGTH}
            </p>
          </div>

          {reportEmailResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2">
              <p className="text-xs font-semibold text-emerald-800">
                Đã gửi {reportEmailResult.sent_count} thư
                {reportEmailResult.failed_count > 0 ? `, ${reportEmailResult.failed_count} thư chưa gửi được` : ''}
              </p>
              <ul className="mt-1 space-y-0.5">
                {reportEmailResult.recipients.map((r, i) => (
                  <li key={`${r.display_name}-${i}`} className="flex items-center gap-1.5 text-xs text-slate-700">
                    {r.status === 'sent' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-600" />
                    )}
                    {r.display_name || '-'}
                    <span className="text-slate-500">· {r.status === 'sent' ? 'đã gửi' : 'chưa gửi được'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {reportEmailError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-700">
              {reportEmailError}
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-1">Xem trước</p>
            <div className="max-h-[45vh] overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-2">
              {/* zoom chỉ để xem trước; bản chụp PDF dùng bản ẩn đủ khổ bên dưới */}
              <div style={{ zoom: 0.76 }} className="shadow-sm">
                <DashboardReportTemplate data={data} />
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {isOpen &&
        createPortal(
          <div
            aria-hidden="true"
            style={{ position: 'fixed', left: -10000, top: 0, zIndex: -1, pointerEvents: 'none' }}
          >
            <DashboardReportTemplate ref={captureRef} data={data} />
          </div>,
          document.body
        )}
    </>
  )
}
