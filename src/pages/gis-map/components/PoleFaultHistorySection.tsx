import React, { memo, useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useInRouterContext } from 'react-router-dom'
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  History,
  Maximize2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import type { AppDispatch, RootState } from '../../../redux/store'
import type { FaultStatus, FaultType, Severity, SourceChannel } from '../../../types/common/enums'
import type { FaultItem } from '../../../types/faults/faults'
import { clearFaultList, fetchFaultListRequest } from '../../../feature/faults/faultSlice'
import { iotAnomalyLabel } from '../../../constants/iot'
import { formatFaultNoteLines } from '../../../utils/faults/faultNote'
import { workOrderPath } from '../../../utils/assets/maintenanceWorkOrder'

import type { PoleMapRepairPhoto } from '../../../types/map/poles'
import { EvidenceImage } from '../../work-schedule/components/EvidenceImage'

export interface PoleFaultHistorySectionProps {
  repairPhotos?: PoleMapRepairPhoto[]
  onOpenRepairPhoto: (photo: PoleMapRepairPhoto) => void
  poleId: string
  canManage: boolean
  openFaultCount: number
  liveFixtureStatus?: string | null
}

const POLE_FAULT_HISTORY_PAGE_SIZE = 10

const OPEN_FAULT_STATUSES = new Set<string>(['detected', 'confirmed', 'in_progress'])
const CLOSED_FAULT_STATUSES = new Set<string>(['resolved', 'verified', 'rejected'])

const FAULT_TYPE_LABELS: Record<FaultType, string> = {
  lamp_out: 'Đèn tắt hoàn toàn',
  lamp_dim: 'Đèn mờ / Sụt quang thông',
  segment_outage: 'Mất điện toàn tuyến',
  node_offline: 'Cảm biến IoT mất tín hiệu',
  runtime_decline: 'Suy giảm thời gian chiếu sáng',
  voltage_anomaly: 'Bất thường điện áp',
  current_anomaly: 'Bất thường dòng điện',
  iot_hardware_fault: 'Lỗi phần cứng IoT',
}

const SEVERITY_BADGES: Record<Severity, { label: string; className: string }> = {
  critical: {
    label: 'Khẩn cấp',
    className:
      'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
  high: {
    label: 'Cao',
    className:
      'bg-orange-100 text-orange-800 dark:bg-orange-950/80 dark:text-orange-300 border-orange-200 dark:border-orange-800',
  },
  medium: {
    label: 'Trung bình',
    className:
      'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  low: {
    label: 'Thấp',
    className:
      'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  },
}

const FAULT_STATUS_META: Record<
  FaultStatus,
  { label: string; badgeClass: string; dotClass: string; cardClass: string }
> = {
  detected: {
    label: 'Mới phát hiện',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
    dotClass: 'bg-rose-600 dark:bg-rose-400 ring-3 ring-rose-100 dark:ring-rose-950',
    cardClass: 'bg-white dark:bg-slate-900 border-rose-200/90 dark:border-rose-800/70 shadow-2xs',
  },
  confirmed: {
    label: 'Đã xác nhận',
    badgeClass:
      'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800',
    dotClass: 'bg-orange-500 dark:bg-orange-400 ring-3 ring-orange-100 dark:ring-orange-950',
    cardClass: 'bg-white dark:bg-slate-900 border-orange-200/90 dark:border-orange-800/70 shadow-2xs',
  },
  in_progress: {
    label: 'Đang sửa chữa',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    dotClass: 'bg-amber-500 dark:bg-amber-400 ring-3 ring-amber-100 dark:ring-amber-950',
    cardClass: 'bg-white dark:bg-slate-900 border-amber-200/90 dark:border-amber-800/70 shadow-2xs',
  },
  resolved: {
    label: 'Đã khắc phục',
    badgeClass:
      'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
    dotClass: 'bg-white dark:bg-slate-900 border-2 border-emerald-500 dark:border-emerald-400',
    cardClass: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/60',
  },
  verified: {
    label: 'Đã nghiệm thu',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    dotClass: 'bg-white dark:bg-slate-900 border-2 border-emerald-500 dark:border-emerald-400',
    cardClass: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/60',
  },
  rejected: {
    label: 'Đã từ chối',
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-white dark:bg-slate-900 border-2 border-slate-400 dark:border-slate-500',
    cardClass: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/60',
  },
}

const SOURCE_CHANNEL_LABELS: Record<SourceChannel, string> = {
  cv: 'AI/CV',
  iot: 'IoT',
  field_report: 'Hiện trường',
}

const PAGE_BUTTON_CLASS =
  'p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:pointer-events-none transition'

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '-'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

const faultTitle = (fault: FaultItem): string => {
  if (fault.iot_anomaly_code) {
    const label = iotAnomalyLabel(fault.iot_anomaly_code)
    if (label && label !== '-') return label
  }
  if (fault.fault_type) return FAULT_TYPE_LABELS[fault.fault_type] || fault.fault_type
  return 'Sự cố chiếu sáng'
}

const WorkOrderBadge: React.FC<{
  workOrderId: string
  canManage: boolean
  inRouter: boolean
}> = ({ workOrderId, canManage, inRouter }) => {
  const label = `Phiếu ${workOrderId}`
  if (!canManage) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold font-mono">
        <ClipboardList className="w-2.5 h-2.5 shrink-0" />
        <span>{label}</span>
      </span>
    )
  }

  const className =
    'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:underline text-[10px] font-semibold font-mono'
  const to = workOrderPath(workOrderId)
  if (inRouter) {
    return (
      <Link to={to} title="Mở phiếu ở Lịch làm việc" aria-label={label} className={className}>
        <ClipboardList className="w-2.5 h-2.5 shrink-0" />
        <span>{label}</span>
      </Link>
    )
  }
  return (
    <a href={to} title="Mở phiếu ở Lịch làm việc" aria-label={label} className={className}>
      <ClipboardList className="w-2.5 h-2.5 shrink-0" />
      <span>{label}</span>
    </a>
  )
}

/**
 * Khối "Lịch sử sự cố" của một cột đèn trên Drawer bản đồ GIS (nằm dưới mục Thao tác).
 * Tải toàn bộ sự cố của cột (mở + đã đóng) qua Redux-Saga `faultSlice` (`GET /api/v1/faults`).
 */
export const PoleFaultHistorySection: React.FC<PoleFaultHistorySectionProps> = memo(
  ({ poleId, canManage, openFaultCount, liveFixtureStatus, repairPhotos, onOpenRepairPhoto }) => {
    const dispatch = useDispatch<AppDispatch>()
    const inRouter = useInRouterContext()
    const listKey = `gis-pole-faults:${poleId}`
    const entry = useSelector((state: RootState) => state.faults?.lists?.[listKey])
    const [page, setPage] = useState(1)
    const refreshTrackerRef = useRef<{
      poleId: string
      signal: string
    } | null>(null)

    const faults: FaultItem[] = entry?.faults ?? []
    const total = entry?.total ?? faults.length
    const isLoading = !entry || entry.isLoading
    const error = entry?.error ?? null
    const totalPages = Math.max(1, Math.ceil(total / POLE_FAULT_HISTORY_PAGE_SIZE))

    const signal = `${openFaultCount}|${liveFixtureStatus ?? ''}`

    useEffect(() => {
      if (!poleId) return
      const prev = refreshTrackerRef.current
      const isNewPole = !prev || prev.poleId !== poleId
      const stateChanged = Boolean(prev && prev.poleId === poleId && prev.signal !== signal)
      refreshTrackerRef.current = { poleId, signal }

      if (isNewPole || stateChanged) {
        setPage(1)
        dispatch(
          fetchFaultListRequest({
            key: listKey,
            filter: {
              pole_id: poleId,
              sort: '-detected_at',
              page: 1,
              page_size: POLE_FAULT_HISTORY_PAGE_SIZE,
            },
          })
        )
      }
    }, [poleId, listKey, signal, dispatch])

    useEffect(() => {
      return () => {
        refreshTrackerRef.current = null
        if (listKey) dispatch(clearFaultList(listKey))
      }
    }, [listKey, dispatch])

    const loadPage = (nextPage: number) => {
      if (!poleId) return
      setPage(nextPage)
      dispatch(
        fetchFaultListRequest({
          key: listKey,
          filter: {
            pole_id: poleId,
            sort: '-detected_at',
            page: nextPage,
            page_size: POLE_FAULT_HISTORY_PAGE_SIZE,
          },
        })
      )
    }

    const loadedOpenCount = faults.filter((f) => OPEN_FAULT_STATUSES.has(f.fault_status || '')).length
    const activeOpenCount = Math.max(openFaultCount, loadedOpenCount)

    return (
      <section
        aria-label="Lịch sử sự cố"
        className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5 text-xs"
      >
        {/* Header */}
        <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 min-w-0">
            {activeOpenCount > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <History className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span className="truncate">
              Lịch sử sự cố{!error && total > 0 ? ` (${total})` : ''}
            </span>
          </span>

          {activeOpenCount > 0 ? (
            <span className="shrink-0 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-800 bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 text-[10px] font-bold whitespace-nowrap">
              {activeOpenCount} chưa xử lý
            </span>
          ) : !isLoading && !error ? (
            <span className="shrink-0 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold whitespace-nowrap">
              {total > 0 ? 'Đã xử lý hết' : 'Chưa có sự cố'}
            </span>
          ) : null}
        </div>

        {/* 4 trạng thái UI: Error / Loading / Empty / Data */}
        {error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-[11.5px]"
          >
            <span className="min-w-0 break-words">{error}</span>
            <button
              type="button"
              onClick={() => loadPage(page)}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 font-bold text-[11px] text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Tải lại
            </button>
          </div>
        ) : isLoading && faults.length === 0 ? (
          <div className="space-y-2 py-1" aria-busy="true">
            <div className="h-14 rounded-lg bg-slate-200/70 dark:bg-slate-700/50 animate-pulse" />
            <div className="h-14 rounded-lg bg-slate-200/50 dark:bg-slate-700/40 animate-pulse" />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Đang tải lịch sử sự cố…
            </p>
          </div>
        ) : faults.length === 0 ? (
          <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center text-center gap-1">
            <div className="w-7 h-7 rounded-full bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <p className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
              Chưa ghi nhận sự cố nào trên cột này.
            </p>
            <p className="text-[10.5px] text-slate-400 dark:text-slate-500">
              Mọi sự cố từ khảo sát đêm, IoT hoặc phản ánh sẽ lưu tại đây.
            </p>
          </div>
        ) : (
          <ol
            className={`ml-1.5 border-l-2 border-slate-200 dark:border-slate-700 pl-4 space-y-2 ${
              isLoading ? 'opacity-60' : ''
            }`}
          >
            {faults.map((fault, idx) => {
              const statusMeta = fault.fault_status ? FAULT_STATUS_META[fault.fault_status] : undefined
              const sevMeta = fault.severity ? SEVERITY_BADGES[fault.severity] : undefined
              const sourceLabel = fault.source_channel
                ? SOURCE_CHANNEL_LABELS[fault.source_channel] || fault.source_channel
                : null
              const repairPhoto = repairPhotos?.find((photo) => photo.fault_id === fault.fault_id)
              const workOrderId = repairPhoto?.work_order_id ?? fault.work_order_id
              const isClosed = CLOSED_FAULT_STATUSES.has(fault.fault_status || '')
              const rawNote = fault.review_note || fault.note || ''
              const noteLines = rawNote ? formatFaultNoteLines(rawNote) : []

              return (
                <li key={fault.fault_id || `${fault.detected_at}-${idx}`} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[22px] top-3 w-2.5 h-2.5 rounded-full ${
                      statusMeta?.dotClass ??
                      'bg-white dark:bg-slate-900 border-2 border-slate-400 dark:border-slate-500'
                    }`}
                  />
                  <div
                    className={`p-2.5 rounded-lg border space-y-1.5 ${
                      statusMeta?.cardClass ??
                      'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                      <span className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {faultTitle(fault)}
                      </span>
                      {statusMeta ? (
                        <span
                          className={`shrink-0 px-1.5 py-0.2 rounded-full border text-[10px] font-bold whitespace-nowrap ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      ) : fault.fault_status ? (
                        <span className="shrink-0 px-1.5 py-0.2 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                          {fault.fault_status}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {fault.fault_id ? (
                        <span className="font-mono text-[10.5px] font-bold text-blue-900 dark:text-blue-300">
                          {fault.fault_id}
                        </span>
                      ) : null}
                      {sevMeta ? (
                        <span
                          className={`px-1.5 py-0.2 rounded border text-[9.5px] font-semibold ${sevMeta.className}`}
                        >
                          {sevMeta.label}
                        </span>
                      ) : null}
                      {sourceLabel ? (
                        <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9.5px] font-medium">
                          {sourceLabel}
                        </span>
                      ) : null}
                      {workOrderId ? (
                        <WorkOrderBadge
                          workOrderId={workOrderId}
                          canManage={canManage}
                          inRouter={inRouter}
                        />
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>Phát hiện: {formatDateTime(fault.detected_at)}</span>
                      {fault.recovered_at ? (
                        <>
                          <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                            Phục hồi: {formatDateTime(fault.recovered_at)}
                          </span>
                        </>
                      ) : isClosed && fault.updated_at ? (
                        <>
                          <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span>Đóng: {formatDateTime(fault.updated_at)}</span>
                        </>
                      ) : null}
                    </div>

                    {repairPhoto && (
                      <figure className="space-y-1">
                        <button
                          type="button"
                          aria-label={`Phóng to ảnh sau sửa chữa · ${repairPhoto.fault_id}`}
                          onClick={() => onOpenRepairPhoto(repairPhoto)}
                          className="relative block cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                        >
                          <EvidenceImage
                            key={repairPhoto.evidence_id}
                            evidenceId={repairPhoto.evidence_id}
                            alt={`Ảnh sau sửa chữa · ${repairPhoto.fault_id}`}
                            className="h-24 w-36 rounded-md object-cover"
                          />
                          <Maximize2 aria-hidden="true" className="absolute bottom-1 right-1 size-5 rounded bg-black/60 p-1 text-white" />
                        </button>
                        <figcaption className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          Ảnh sau sửa chữa · {formatDateTime(repairPhoto.captured_at)}
                        </figcaption>
                      </figure>
                    )}

                    {noteLines.length > 0 ? (
                      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {noteLines.map((line, lineIdx) => (
                          <p key={lineIdx} className="whitespace-pre-wrap break-words">
                            {line}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        )}

        {/* Phân trang */}
        {!error && totalPages > 1 ? (
          <div className="flex items-center justify-end gap-2 pt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            <button
              type="button"
              aria-label="Trang sự cố trước"
              disabled={page <= 1 || isLoading}
              onClick={() => loadPage(page - 1)}
              className={PAGE_BUTTON_CLASS}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-semibold tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              aria-label="Trang sự cố sau"
              disabled={page >= totalPages || isLoading}
              onClick={() => loadPage(page + 1)}
              className={PAGE_BUTTON_CLASS}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}
      </section>
    )
  }
)

PoleFaultHistorySection.displayName = 'PoleFaultHistorySection'

export default PoleFaultHistorySection
