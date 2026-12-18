import React, { useState, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X, Loader2, AlertCircle, FileCheck, FileDown } from 'lucide-react'
import QRCode from 'qrcode'
import { jsPDF } from 'jspdf'
import { renderDecalToCanvas } from '../../../../../utils/assets/decalCanvas'
import { qrCodeAPI } from '../../../../../feature/qr-code/qrCodeAPI'
import { toast } from 'sonner'
import type { PoleListItem } from '../../../../../types/assets/poles'
import type { SegmentListItem } from '../../../../../types/assets/segments'

interface BulkPoleQrPrintModalProps {
  isOpen: boolean
  poles: PoleListItem[]
  segments: SegmentListItem[]
  onClose: () => void
}

interface SkippedPole {
  /** Chỉ làm key, không hiển thị */
  poleId: string
  poleCode: string
  reason: string
}

interface DecalItem {
  poleCode: string
  decalDataUrl: string
}

export const BulkPoleQrPrintModal: React.FC<BulkPoleQrPrintModalProps> = ({
  isOpen,
  poles,
  segments,
  onClose,
}) => {
  const [decals, setDecals] = useState<DecalItem[]>([])
  const [skipped, setSkipped] = useState<SkippedPole[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const printAreaRef = useRef<HTMLDivElement | null>(null)

  // Map segment map cache
  const segmentMap = useMemo(() => {
    const map = new Map<string, string>()
    segments.forEach((s) => {
      const name = s.segment_name || (s.external_ref ? `Tuyến ${s.external_ref}` : '')
      if (s.segment_id && name) map.set(s.segment_id, name)
      if (s.external_ref && name) map.set(s.external_ref.toLowerCase(), name)
    })
    return map
  }, [segments])

  // Tự động lấy mã QR đang hiệu lực (Trường hợp 1) hoặc tự động cấp mã QR mới nếu cột chưa có (Trường hợp 2)
  useEffect(() => {
    if (!isOpen || poles.length === 0) {
      setDecals([])
      setSkipped([])
      setIsGenerating(false)
      setProgress(0)
      return
    }

    let isCancelled = false
    setIsGenerating(true)
    setProgress(0)

    const generateAll = async () => {
      const results: DecalItem[] = []
      const skippedItems: SkippedPole[] = []
      const total = poles.length
      let newlyIssuedCount = 0

      for (let i = 0; i < total; i++) {
        if (isCancelled) return

        const pole = poles[i]
        // Chữ hiển thị chỉ dùng mã cột; pole_id chỉ làm key
        const poleId = pole.pole_id || ''
        const poleCode = pole.external_ref || 'Chưa cấp mã'
        const segName = (pole.segment_id && segmentMap.get(pole.segment_id)) || ''
        const comName = pole.commune_name || ''

        try {
          let activeQrUrl = ''

          // Trường hợp 1: Kiểm tra cột đèn đã có mã QR đang hiệu lực từ Backend hay chưa
          const listRes = await qrCodeAPI.getQrCodes({
            pole_id: pole.pole_id,
            active: true,
            page: 1,
            page_size: 1,
          })

          if (listRes.items && listRes.items.length > 0 && listRes.items[0]?.url) {
            activeQrUrl = listRes.items[0].url
          } else if (pole.pole_id) {
            // Trường hợp 2: Cột chưa có mã QR đang hiệu lực -> Tự động cấp mã QR mới
            const issuedRes = await qrCodeAPI.issueQrCode({
              pole_id: pole.pole_id,
            })
            if (issuedRes?.url) {
              activeQrUrl = issuedRes.url
              newlyIssuedCount++
            }
          }

          if (activeQrUrl) {
            const qrDataUrl = await QRCode.toDataURL(activeQrUrl, {
              width: 400,
              margin: 1,
              color: {
                dark: '#0f172a',
                light: '#ffffff',
              },
              errorCorrectionLevel: 'M',
            })

            try {
              const canvas = await renderDecalToCanvas({
                poleCode: pole.external_ref || '',
                segmentName: segName,
                communeName: comName,
                note: pole.note || '',
                qrDataUrl,
              })
              const decalDataUrl = canvas.toDataURL('image/png')
              results.push({
                poleCode,
                decalDataUrl,
              })
            } catch (renderErr) {
              console.error(`Lỗi render canvas cho cột ${poleCode}:`, renderErr)
              skippedItems.push({ poleId, poleCode, reason: 'Không thể vẽ tem decal' })
            }
          } else {
            skippedItems.push({ poleId, poleCode, reason: 'Không thể cấp hoặc tải mã QR' })
          }
        } catch (err) {
          console.error(`Lỗi tải/cấp mã QR cho cột ${poleCode}:`, err)
          skippedItems.push({ poleId, poleCode, reason: 'Không thể tải hoặc cấp mới mã QR' })
        }

        setProgress(Math.round(((i + 1) / total) * 100))
      }

      if (!isCancelled) {
        setDecals(results)
        setSkipped(skippedItems)
        setIsGenerating(false)
        if (results.length > 0) {
          if (newlyIssuedCount > 0) {
            toast.success(
              `Đã chuẩn bị ${results.length} tem QR để in (tự động cấp mới ${newlyIssuedCount} mã).`
            )
          } else {
            toast.success(`Đã chuẩn bị ${results.length} tem QR để in.`)
          }
        }
        if (skippedItems.length > 0) {
          toast.warning(`${skippedItems.length} cột gặp lỗi nên không thể in tem QR.`)
        }
      }
    }

    generateAll()

    return () => {
      isCancelled = true
    }
  }, [isOpen, poles, segmentMap])

  const [isExportingPdf, setIsExportingPdf] = useState(false)

  if (!isOpen) return null

  // Xuất file PDF toàn bộ danh sách tem (khổ A4, lưới 2 cột x 4 hàng = 8 tem/trang)
  const handleDownloadAllPdf = async () => {
    if (decals.length === 0) {
      toast.error('Không có tem nào để xuất.')
      return
    }

    try {
      setIsExportingPdf(true)
      toast.info('Đang kết xuất tệp PDF dàn trang tem...', { duration: 3000 })

      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      })

      // Cấu hình lưới A4 (2 cột x 4 hàng = 8 tem/trang)
      const cols = 2
      const rows = 4
      const itemsPerPage = cols * rows
      const cardWidth = 92
      const cardHeight = (cardWidth * 600) / 1050
      const marginX = 9
      const marginY = 12
      const gapX = 8
      const gapY = 8

      for (let index = 0; index < decals.length; index++) {
        const item = decals[index]
        const indexOnPage = index % itemsPerPage
        const col = indexOnPage % cols
        const row = Math.floor(indexOnPage / cols)

        if (index > 0 && indexOnPage === 0) {
          doc.addPage()
        }

        const x = marginX + col * (cardWidth + gapX)
        const y = marginY + row * (cardHeight + gapY)

        doc.addImage(item.decalDataUrl, 'PNG', x, y, cardWidth, cardHeight, undefined, 'FAST')
      }

      doc.save(`Danh_sach_tem_QR_decal_${decals.length}_cot.pdf`)
      toast.success(`Đã xuất file PDF cho ${decals.length} tem cột đèn!`)
    } catch (err) {
      console.error('Lỗi xuất file PDF:', err)
      const errorMsg = err instanceof Error ? err.message : 'Lỗi không xác định'
      toast.error(`Không thể tạo file PDF (${errorMsg})`)
    } finally {
      setIsExportingPdf(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4 print:p-0 print:m-0 print:static">
      {/* Print CSS Injection */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #bulk-qr-print-zone, #bulk-qr-print-zone * {
            visibility: visible !important;
          }
          #bulk-qr-print-zone {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
          }
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          .decal-page-card {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Backdrop (ẩn khi in) */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in print:hidden"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-5xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 z-10 flex flex-col max-h-[92dvh] md:max-h-[92vh] overflow-hidden animate-in zoom-in-95 print:border-none print:shadow-none print:max-h-none print:rounded-none">
        {/* Header (ẩn khi in) */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-[#1f3864] dark:bg-slate-950 text-white shrink-0 print:hidden max-md:relative max-md:flex-col max-md:items-stretch max-md:gap-3">
          <div className="flex items-center gap-3 max-md:pr-11">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center font-bold max-md:hidden">
              <FileDown className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 max-md:flex-wrap">
                <h3 className="font-bold text-white text-base">
                  Dàn Trang In Tem QR Decal Hàng Loạt
                </h3>
                <span className="bg-amber-400/20 text-amber-300 text-xs px-2.5 py-0.5 rounded-full font-semibold border border-amber-400/30">
                  Khổ A4 (Lưới 2 Cột)
                </span>
              </div>
              <p className="text-xs text-slate-200 dark:text-slate-400">
                Mỗi tem gồm mã QR, mã cột, tuyến đường, địa bàn và ghi chú. Khổ A4, 8 tem mỗi trang.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isGenerating || decals.length === 0 || isExportingPdf}
              onClick={handleDownloadAllPdf}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-2 shadow-xs transition cursor-pointer max-md:w-full max-md:justify-center max-md:min-h-11"
            >
              {isExportingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang xuất PDF...</span>
                </>
              ) : (
                <>
                  <FileDown className="w-4 h-4" />
                  <span>Tải File PDF Dàn Trang ({decals.length} tem)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer max-md:absolute max-md:top-3 max-md:right-2"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Info & Progress bar (ẩn khi in) */}
        {isGenerating && (
          <div className="px-5 py-2.5 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-100 dark:border-blue-900/40 flex items-center justify-between text-xs text-blue-700 dark:text-blue-300 shrink-0 print:hidden">
            <div className="flex items-center gap-2 font-medium">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Đang tải hoặc tự động cấp mã QR cho {poles.length} cột đèn đã chọn...</span>
            </div>
            <div className="w-36 bg-blue-200 dark:bg-blue-900 rounded-full h-2 overflow-hidden">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Content Body: Vùng xem trước và Vùng in ấn */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 dark:bg-slate-950/80 print:p-0 print:bg-white print:overflow-visible">
          {skipped.length > 0 && !isGenerating && (
            <div className="max-w-[210mm] mx-auto mb-4 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 print:hidden">
              <div className="flex items-center gap-2 font-bold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{skipped.length} cột không được in tem</span>
              </div>
              <p className="mt-1 text-amber-700 dark:text-amber-300">
                Không thể tải hoặc tự động cấp mã QR cho các cột dưới đây. Vui lòng kiểm tra kết nối và thử lại.
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {skipped.map((item) => (
                  <li
                    key={item.poleId}
                    title={item.reason}
                    className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/50 font-mono font-semibold"
                  >
                    {item.poleCode}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {poles.length === 0 ? (
            <div className="p-12 text-center text-slate-400 space-y-2">
              <AlertCircle className="w-10 h-10 mx-auto text-amber-500 opacity-60" />
              <p className="font-semibold text-sm">Chưa chọn cột đèn nào để in tem.</p>
              <p className="text-xs">Đóng hộp thoại, tích chọn các cột trong bảng rồi bấm In tem QR.</p>
            </div>
          ) : decals.length === 0 && !isGenerating ? (
            <div className="p-12 text-center text-slate-400 space-y-2">
              <AlertCircle className="w-10 h-10 mx-auto text-amber-500 opacity-60" />
              <p className="font-semibold text-sm">Không có tem nào sẵn sàng để in.</p>
            </div>
          ) : (
            <div
              id="bulk-qr-print-zone"
              ref={printAreaRef}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 print:grid-cols-2 print:gap-3 max-w-[210mm] mx-auto print:max-w-none print:w-full"
            >
              {decals.map((decal, index) => (
                <img
                  key={`${decal.poleCode}-${index}`}
                  src={decal.decalDataUrl}
                  alt={`Tem QR ${decal.poleCode}`}
                  className="decal-page-card w-full h-auto block"
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer actions (ẩn khi in) */}
        <div className="p-3.5 sm:p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-emerald-500" />
            <span>
              Tổng số tem sẵn sàng: <strong>{decals.length}</strong> tem
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-semibold rounded-xl text-xs hover:bg-blue-50 transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
