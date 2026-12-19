import React, { useMemo, useState } from 'react'
import { AlertTriangle, Camera, Check, Maximize2, Play, X } from 'lucide-react'
import type { PolePhotoItem, WorkOrderPole } from '../../../types/workorders/orders'
import type { SurveyPoleConflict } from '../../../utils/work-schedule/surveyPreview'
import {
  buildSurveyReport,
  photoConfirmBlocker,
  SURVEY_GROUP_ORDER,
  type SurveyCardGroup,
  type SurveyPoleCard,
} from '../../../utils/work-schedule/surveyReport'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { PolePhotoImage } from './PolePhotoImage'
import { PoleVideoPlayer } from './PoleVideoPlayer'
import { ReportNoteText } from './ReportNoteText'
import LuxVerdictBadge from './LuxVerdictBadge'

const GROUP_STYLES: Record<SurveyCardGroup, { title: string; chip: string; chipClass: string }> = {
  off: { title: 'Có sự cố', chip: 'Có sự cố', chipClass: 'bg-rose-100 text-rose-800' },
  dim: { title: 'Sự cố đèn mờ', chip: 'Sự cố đèn mờ', chipClass: 'bg-orange-100 text-orange-900' },
  unclear: { title: 'Chưa rõ', chip: 'Chưa rõ', chipClass: 'bg-amber-100 text-amber-900' },
  on: { title: 'Bình thường', chip: 'Bình thường', chipClass: 'bg-emerald-100 text-emerald-800' },
  rejected: { title: 'Đã từ chối', chip: 'Bị từ chối', chipClass: 'bg-slate-200 text-slate-700' },
}

const VIDEO_REASON_LABELS: Record<string, string> = {
  NO_LAMP: 'Không tìm thấy đèn trong khung hình',
  MULTIPLE_LAMPS: 'Có nhiều nguồn sáng gây nhiễu',
  TOO_BRIGHT: 'Khung hình quá sáng / ban ngày',
  INCONSISTENT: 'Đèn chập chờn giữa các khung hình',
}

const stateLabel = (state?: string | null) => (state === 'off' ? 'Có sự cố' : state === 'on' ? 'Bình thường' : 'Chưa rõ')

const aiLabel = (photo: PolePhotoItem) =>
  photo.ai_status === 'unavailable'
    ? 'Không khả dụng'
    : `${stateLabel(photo.cv_state)}${typeof photo.confidence === 'number' ? ` ${Math.round(photo.confidence * 100)}%` : ''}`

const dateTime = (value?: string | null) => (value ? new Date(value).toLocaleString('vi-VN') : '-')

function videoFramesLabel(photo: PolePhotoItem): string | null {
  const video = photo.video
  if (typeof video?.sampled_frames !== 'number') return null
  const parts = [
    video.on_frames ? `${video.on_frames} bình thường` : '',
    video.off_frames ? `${video.off_frames} có sự cố` : '',
    video.daylight_frames ? `${video.daylight_frames} quá sáng` : '',
  ].filter(Boolean)
  return `AI xem ${video.sampled_frames} khung hình: ${parts.join(', ') || 'không rõ'}`
}

/** Những điều Quản lý cần lưu ý về một thẻ, phần lớn chỉ có trong ghi chú của app */
function cardWarnings({ photo, note }: SurveyPoleCard): string[] {
  const warnings: string[] = []
  if (note.skipReason !== undefined) {
    warnings.push(`Kỹ sư đã báo bỏ qua cột này${note.skipReason ? `: ${note.skipReason}` : ''}`)
  }
  if (photo.final_cv_state && photo.cv_state && photo.final_cv_state !== photo.cv_state) {
    warnings.push('Kỹ sư kết luận khác AI')
  }
  if (photo.video?.reason_code) {
    warnings.push(`AI: ${VIDEO_REASON_LABELS[photo.video.reason_code] ?? photo.video.reason_code}`)
  }
  if (note.gallery !== undefined) warnings.push(`File từ thư viện${note.gallery ? `: ${note.gallery}` : ''}`)
  if (note.settled) warnings.push(`Chốt lại ở bước kiểm tra: ${note.settled}`)
  if (note.afterAi) warnings.push('Kỹ sư chọn lại sau khi xem kết quả AI')
  if (note.awaitingAi) warnings.push('Kỹ sư gửi khi chưa đối chiếu với AI')
  if (note.luxWaiver !== undefined) warnings.push(`Thiếu số đo lux${note.luxWaiver ? `: ${note.luxWaiver}` : ''}`)
  return warnings
}

interface SurveyReportViewProps {
  workOrderId: string
  photos: PolePhotoItem[]
  poles: WorkOrderPole[]
  reportNote: string | null | undefined
  conflicts: SurveyPoleConflict[]
  /** Chưa có dữ liệu để kết luận (đang tải hoặc tải lỗi, popup đã báo ở trên) */
  isUnavailable: boolean
  decidingPhotoId: string | null
  managerId: string | null | undefined
  onDecide: (photoId: string | null | undefined, decision: 'confirm' | 'reject') => void
  onVideoLoaded: (photoId: string) => void
  onZoom: (photo: PolePhotoItem) => void
}

/** Báo cáo khảo sát trên một trang: mỗi cột một thẻ (ảnh hoặc video), cột có sự cố lên trước, cột bỏ qua ở cuối. */
export const SurveyReportView: React.FC<SurveyReportViewProps> = ({
  workOrderId,
  photos,
  poles,
  reportNote,
  conflicts,
  isUnavailable,
  decidingPhotoId,
  managerId,
  onDecide,
  onVideoLoaded,
  onZoom,
}) => {
  const code = usePoleCode()
  const [playingPhotoId, setPlayingPhotoId] = useState<string | null>(null)
  const report = useMemo(() => buildSurveyReport(photos, poles, reportNote), [photos, poles, reportNote])
  const ordersByPole = useMemo(() => new Map(conflicts.map((c) => [c.poleId, c.workOrderIds])), [conflicts])

  if (isUnavailable && photos.length === 0) return null

  const renderCard = (card: SurveyPoleCard) => {
    const { photo, poleId, group, note } = card
    const style = GROUP_STYLES[group]
    const isPlaying = Boolean(photo.video && photo.photo_id && playingPhotoId === photo.photo_id)
    // Mỗi lần chỉ gửi một quyết định: khóa nút của mọi cột trong lúc chờ
    const isDeciding = decidingPhotoId !== null
    const blocker = photoConfirmBlocker(photo, managerId)
    const framesLabel = videoFramesLabel(photo)
    const warnings = cardWarnings(card)
    const otherOrders = ordersByPole.get(poleId)
    // File thư viện thiếu giờ / vị trí: app gửi giờ lưu và chỗ kỹ sư đang đứng, không phải của lúc chụp
    const hasNoShotTime = note.gallery?.includes('không có thời điểm chụp')
    const hasNoShotLocation = note.gallery?.includes('không có vị trí')

    return (
      <article
        key={photo.photo_id || poleId}
        aria-label={`Cột ${code(poleId)}`}
        className={`bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs flex flex-col text-xs ${
          group === 'rejected' ? 'opacity-75' : ''
        }`}
      >
        <div className="relative aspect-4/3 bg-slate-950 overflow-hidden">
          {isPlaying ? (
            <PoleVideoPlayer workOrderId={workOrderId} photoId={photo.photo_id} autoPlay onVideoLoaded={onVideoLoaded} />
          ) : (
            <>
              <PolePhotoImage
                workOrderId={workOrderId}
                photoId={photo.photo_id}
                fallbackSrc={photo.original_url || photo.thumbnail_url || undefined}
                alt={`Cột ${code(poleId)}`}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => (photo.video ? setPlayingPhotoId(photo.photo_id ?? null) : onZoom(photo))}
                aria-label={`${photo.video ? 'Xem video' : 'Phóng to ảnh'} cột ${code(poleId)}`}
                className="absolute inset-0 flex items-end justify-start p-2.5 hover:bg-blue-600/10 transition cursor-pointer"
              >
                <span className="bg-white/90 text-slate-900 px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1">
                  {photo.video ? <Play className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  {photo.video ? 'Xem video' : 'Phóng to'}
                </span>
              </button>
            </>
          )}
        </div>

        <div className="p-3.5 flex flex-col gap-1.5 flex-1 text-slate-600">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-slate-900 text-sm">{code(poleId)}</span>
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${style.chipClass}`}>{style.chip}</span>
          </div>
          <div>
            Kỹ sư:{' '}
            <strong className="text-slate-800">
              {photo.final_cv_state ? stateLabel(photo.final_cv_state) : 'Chưa chốt'}
            </strong>
            {' · '}AI: <strong className="text-slate-800">{aiLabel(photo)}</strong>
          </div>
          {framesLabel && <div>{framesLabel}</div>}
          {typeof photo.lux_value === 'number' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span title={photo.lux_measured_at ? `Đo lúc ${dateTime(photo.lux_measured_at)}` : undefined}>
                Lux: <strong className="text-slate-800">{photo.lux_value.toFixed(1)}</strong>
              </span>
              {group !== 'rejected' && <LuxVerdictBadge photo={photo} />}
            </div>
          )}
          <div className="text-[11px] text-slate-500">
            {hasNoShotTime ? 'Lưu trên app' : photo.video ? 'Quay' : 'Chụp'} lúc {dateTime(photo.captured_at)}
            {photo.lat && photo.lng ? (
              <div>
                {hasNoShotLocation ? 'Vị trí kỹ sư lúc lưu' : 'GPS'}: {photo.lat.toFixed(4)}, {photo.lng.toFixed(4)}
              </div>
            ) : null}
          </div>
          {photo.review_note && (
            <p>
              <strong>Ghi chú kỹ sư:</strong> {photo.review_note}
            </p>
          )}
          {(warnings.length > 0 || otherOrders) && (
            <div className="flex items-start gap-1.5 px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-px" />
              <div className="flex flex-col gap-0.5">
                {otherOrders && <strong>Đang ở phiếu {otherOrders.join(', ')}</strong>}
                {warnings.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>
            </div>
          )}
          {card.previous.length > 0 && (
            <div className="text-[11px] text-slate-500">
              Bản gửi khác:{' '}
              {card.previous
                .map(
                  (p) =>
                    `${stateLabel(p.final_cv_state || p.cv_state)}, ${p.decision === 'confirm' ? 'đã xác nhận' : 'đã từ chối'}`
                )
                .join('; ')}
            </div>
          )}

          <div className="mt-auto pt-2">
            {photo.decision === 'confirm' ? (
              <span className="flex items-center gap-1 font-bold text-emerald-700">
                <Check className="w-3.5 h-3.5" /> Đã xác nhận
              </span>
            ) : photo.decision === 'reject' ? (
              <span className="flex items-start gap-1 font-bold text-rose-700">
                <X className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span>Đã từ chối{photo.decision_note ? `: ${photo.decision_note}` : ''}</span>
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                {blocker === 'inconclusive' ? (
                  <span className="flex-1 text-[11px] text-amber-800">Kỹ sư chưa chốt nên chưa xác nhận được</span>
                ) : blocker === 'video' ? (
                  <button
                    type="button"
                    onClick={() => setPlayingPhotoId(photo.photo_id ?? null)}
                    className="flex-1 py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] transition cursor-pointer"
                  >
                    Xem video để xác nhận
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isDeciding}
                    onClick={() => onDecide(photo.photo_id, 'confirm')}
                    className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition cursor-pointer disabled:opacity-50"
                  >
                    Xác nhận
                  </button>
                )}
                <button
                  type="button"
                  disabled={isDeciding}
                  onClick={() => onDecide(photo.photo_id, 'reject')}
                  className="py-1.5 px-2.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px] transition cursor-pointer disabled:opacity-50"
                >
                  Từ chối
                </button>
              </div>
            )}
          </div>
        </div>
      </article>
    )
  }

  return (
    <div className="flex flex-col gap-5 animate-in fade-in duration-150">
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-2.5 text-xs">
        {photos.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <strong className="text-sm text-slate-900">
              Đã khảo sát {report.surveyedPoles}/{report.totalPoles} cột
            </strong>
            {SURVEY_GROUP_ORDER.filter((g) => report.polesByGroup[g].length > 0).map((g) => (
              <span key={g} className={`px-2 py-0.5 rounded-md font-bold ${GROUP_STYLES[g].chipClass}`}>
                {report.polesByGroup[g].length} {GROUP_STYLES[g].chip.toLowerCase()}
              </span>
            ))}
            {report.skipped.length > 0 && (
              <span className="px-2 py-0.5 rounded-md font-bold bg-slate-100 text-slate-700">
                {report.skipped.length} bỏ qua
              </span>
            )}
            <span className="text-slate-500">
              {report.pendingPhotos > 0 ? `${report.pendingPhotos} ảnh/video chưa duyệt` : 'Đã duyệt hết'}
            </span>
          </div>
        )}
        <details open={photos.length === 0}>
          <summary className="cursor-pointer font-semibold text-slate-600">Ghi chú đầy đủ của kỹ sư</summary>
          <ReportNoteText note={reportNote} className="mt-2 text-slate-700 leading-relaxed" />
        </details>
      </div>

      {photos.length === 0 && (
        <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center flex flex-col items-center gap-2">
          <Camera className="w-8 h-8 text-slate-400" />
          <span className="text-xs font-bold text-slate-700">Chưa có ảnh hoặc video khảo sát nào</span>
        </div>
      )}

      {SURVEY_GROUP_ORDER.map((group) => {
        const cards = report.cards.filter((c) => c.group === group)
        if (cards.length === 0) return null
        return (
          <section key={group} className="flex flex-col gap-2.5">
            <h4 className="text-sm font-extrabold text-slate-900">
              {GROUP_STYLES[group].title} ({cards.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">{cards.map(renderCard)}</div>
          </section>
        )
      })}

      {photos.length > 0 && report.skipped.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h4 className="text-sm font-extrabold text-slate-900">Bỏ qua ({report.skipped.length})</h4>
          <ul className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100 text-xs">
            {report.skipped.map(({ poleId, reason }) => (
              <li key={poleId} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <strong className="text-slate-900">{code(poleId)}</strong>
                <span className="text-slate-600 text-right">{reason || 'Không có ảnh, video và lý do'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
