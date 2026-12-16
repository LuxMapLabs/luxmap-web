import React, { memo, useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useInRouterContext } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  PenLine,
  Plus,
  RotateCcw,
  Wrench,
} from 'lucide-react'
import type { AppDispatch } from '../../../redux/store'
import type { RootState } from '../../../redux/rootReducer'
import type { MaintenanceStatus } from '../../../types/common/enums'
import type { AssetMaintenanceItem } from '../../../types/assets/maintenance'
import {
  MAINTENANCE_HISTORY_PAGE_SIZE,
  fetchMaintenanceHistoryRequest,
} from '../../../feature/assets/assetSlice'
import { MAINTENANCE_STATUS_META, formatYmdVn } from '../../../utils/assets/assetRegister'
import { daysUntilYmd, maintenanceDueLabel } from '../../../utils/dashboard/maintenanceList'
import { getLocalTodayYmd } from '../../../utils/work-schedule/scheduleRules'
import { workOrderPath } from '../../../utils/assets/maintenanceWorkOrder'
import { MaintenanceLogModal } from '../../assets/components/maintenance/MaintenanceLogModal'

export interface CabinetMaintenanceSectionProps {
  cabinetId: string
  cabinetLabel: string
  communeId: string | null
  canManage: boolean
  hasAssetMeta: boolean
  intervalMonths?: number | null
  lastMaintainedAt?: string | null
  nextMaintenanceDue?: string | null
  maintenanceStatus?: MaintenanceStatus
  activeWorkOrderId?: string | null
}

const PAGE_BUTTON_CLASS =
  'p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:pointer-events-none transition'

const formatDateTime = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '-'

const WorkOrderRefBadge: React.FC<{
  to: string
  label: string
  clickable: boolean
  inRouter: boolean
  className: string
  title?: string
  children: React.ReactNode
}> = ({ to, label, clickable, inRouter, className, title, children }) => {
  if (!clickable) {
    return (
      <span title={title} className={className}>
        {children}
      </span>
    )
  }
  if (inRouter) {
    return (
      <Link to={to} title={title} aria-label={label} className={className}>
        {children}
      </Link>
    )
  }
  return (
    <a href={to} title={title} aria-label={label} className={className}>
      {children}
    </a>
  )
}

/**
 * Khối "Lịch sử bảo dưỡng" trong Drawer chi tiết tủ điện (Tab Bản đồ GIS).
 * Dùng hoàn toàn primitive props + React.memo để nhịp làm mới IoT 5s không gây render lại thừa.
 */
export const CabinetMaintenanceSection: React.FC<CabinetMaintenanceSectionProps> = memo(
  ({
    cabinetId,
    cabinetLabel,
    communeId,
    canManage,
    hasAssetMeta,
    intervalMonths,
    lastMaintainedAt,
    nextMaintenanceDue,
    maintenanceStatus,
    activeWorkOrderId,
  }) => {
    const dispatch = useDispatch<AppDispatch>()
    const inRouter = useInRouterContext()
    const history = useSelector((state: RootState) => state.assets.maintenanceHistory)
    const [isLogOpen, setIsLogOpen] = useState(false)
    const fetchTrackerRef = useRef<{
      cabinetId: string
      hasAssetMeta: boolean
      lastMaintainedAt: string | null | undefined
    } | null>(null)

    // Store chỉ giữ lịch sử của một tài sản: dữ liệu của tài sản khác thì coi như đang tải
    const isCurrent =
      history?.query?.assetKind === 'cabinet' && history.query.assetId === cabinetId
    const items: AssetMaintenanceItem[] = isCurrent ? history.items : []
    const total = isCurrent ? history.total : 0
    const page = isCurrent ? history.query?.page ?? 1 : 1
    const isLoading = !isCurrent || history.isLoading
    const error = isCurrent ? history.error : null
    const totalPages = Math.max(1, Math.ceil(total / MAINTENANCE_HISTORY_PAGE_SIZE))

    useEffect(() => {
      setIsLogOpen(false)
    }, [cabinetId])

    useEffect(() => {
      if (!cabinetId) return
      const prev = fetchTrackerRef.current
      const isNewCabinet = !prev || prev.cabinetId !== cabinetId
      const maintenanceUpdated = Boolean(
        prev && prev.hasAssetMeta && hasAssetMeta && prev.lastMaintainedAt !== lastMaintainedAt
      )
      fetchTrackerRef.current = { cabinetId, hasAssetMeta, lastMaintainedAt }

      if (isNewCabinet || maintenanceUpdated) {
        dispatch(fetchMaintenanceHistoryRequest({ assetKind: 'cabinet', assetId: cabinetId, page: 1 }))
      }
    }, [cabinetId, hasAssetMeta, lastMaintainedAt, dispatch])

    const loadPage = (nextPage: number) =>
      dispatch(fetchMaintenanceHistoryRequest({ assetKind: 'cabinet', assetId: cabinetId, page: nextPage }))

    const statusMeta = MAINTENANCE_STATUS_META[maintenanceStatus || 'unknown']
    const dueDays = nextMaintenanceDue ? daysUntilYmd(nextMaintenanceDue, getLocalTodayYmd()) : null
    const dueCountdown = maintenanceDueLabel(dueDays)
    const dueCountdownTone =
      dueDays !== null && dueDays < 0
        ? 'text-rose-600 dark:text-rose-400'
        : dueDays === 0
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-slate-500 dark:text-slate-400'

    return (
      <section
        aria-label="Lịch sử bảo dưỡng"
        className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5 text-xs"
      >
        {/* Header */}
        <div className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200/80 dark:border-slate-700/60 pb-1.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 min-w-0">
            <Wrench className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <span className="truncate">
              Lịch sử bảo dưỡng{total > 0 ? ` (${total})` : ''}
            </span>
          </span>

          {activeWorkOrderId ? (
            <WorkOrderRefBadge
              to={workOrderPath(activeWorkOrderId)}
              label={`Đang có phiếu ${activeWorkOrderId}`}
              clickable={canManage}
              inRouter={inRouter}
              title={canManage ? 'Mở phiếu bảo dưỡng ở Lịch làm việc' : 'Phiếu bảo dưỡng đang thực hiện'}
              className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold whitespace-nowrap ${
                canManage
                  ? 'border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 hover:underline'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              Đang có phiếu {activeWorkOrderId}
            </WorkOrderRefBadge>
          ) : canManage ? (
            <button
              type="button"
              onClick={() => setIsLogOpen(true)}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-white bg-cyan-600 hover:bg-cyan-700 transition cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Ghi nhận bảo dưỡng
            </button>
          ) : null}
        </div>

        {/* Dải tóm tắt hạn định kỳ (2 cột gọn: trái ôm nội dung, phải giãn hết phần còn lại) */}
        {hasAssetMeta ? (
          <div className="grid grid-cols-[auto_1fr] gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/60">
            <div className="whitespace-nowrap">
              <span className="block text-[10.5px] text-slate-500 dark:text-slate-400">
                Chu kỳ định kỳ
              </span>
              <strong className="mt-0.5 block text-[11.5px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {intervalMonths != null ? `${intervalMonths} tháng` : '-'}
              </strong>
            </div>

            <div className="min-w-0 border-l border-slate-100 dark:border-slate-800 pl-3">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 shrink-0">
                  Hạn kế tiếp
                </span>
                <span
                  title={statusMeta.hint}
                  className={`px-1.5 py-0.2 rounded-full border text-[9.5px] font-bold whitespace-nowrap ${statusMeta.className}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1 gap-y-0.5 text-[11.5px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {nextMaintenanceDue ? (
                  <>
                    <span>{formatYmdVn(nextMaintenanceDue)}</span>
                    {dueCountdown !== '-' ? (
                      <span className={`font-semibold whitespace-nowrap ${dueCountdownTone}`}>
                        · {dueCountdown}
                      </span>
                    ) : null}
                  </>
                ) : (
                  '-'
                )}
              </div>
            </div>
          </div>
        ) : null}

        {/* Nội dung 4 trạng thái: Error / Loading / Empty / Data */}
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
        ) : isLoading && items.length === 0 ? (
          <div className="space-y-2 py-1" aria-busy="true">
            <div className="h-12 rounded-lg bg-slate-200/70 dark:bg-slate-700/50 animate-pulse" />
            <div className="h-12 rounded-lg bg-slate-200/50 dark:bg-slate-700/40 animate-pulse" />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Đang tải lịch sử bảo dưỡng…
            </p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-0.5">
            <p className="text-[11.5px] font-semibold text-slate-600 dark:text-slate-300">
              Chưa có lần bảo dưỡng nào.
            </p>
            <p className="text-[10.5px] text-slate-400 dark:text-slate-500">
              {canManage && !activeWorkOrderId
                ? 'Bấm “Ghi nhận bảo dưỡng” để ghi lại lần thực hiện.'
                : 'Các lần bảo dưỡng qua phiếu hoặc ghi nhận thủ công sẽ hiển thị tại đây.'}
            </p>
          </div>
        ) : (
          <ol
            className={`ml-1.5 border-l-2 border-slate-200 dark:border-slate-700 pl-4 space-y-2 ${
              isLoading ? 'opacity-60' : ''
            }`}
          >
            {items.map((item, idx) => {
              const isLatest = page === 1 && idx === 0
              return (
                <li key={item.maintenance_id || `${item.performed_at}-${idx}`} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[22px] top-3 w-2.5 h-2.5 rounded-full ${
                      isLatest
                        ? 'bg-cyan-600 dark:bg-cyan-400 ring-3 ring-cyan-100 dark:ring-cyan-950'
                        : 'bg-white dark:bg-slate-900 border-2 border-slate-400 dark:border-slate-500'
                    }`}
                  />
                  <div
                    className={`p-2.5 rounded-lg border space-y-1 ${
                      isLatest
                        ? 'bg-white dark:bg-slate-900 border-cyan-200/90 dark:border-cyan-800/70 shadow-2xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <strong className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatDateTime(item.performed_at)}
                      </strong>
                      {item.work_order_id ? (
                        <WorkOrderRefBadge
                          to={workOrderPath(item.work_order_id)}
                          label={`Phiếu ${item.work_order_id}`}
                          clickable={canManage}
                          inRouter={inRouter}
                          title={canManage ? 'Mở phiếu ở Lịch làm việc' : undefined}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-semibold font-mono ${
                            canManage
                              ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:underline'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <ClipboardList className="w-2.5 h-2.5 shrink-0" />
                          <span>Phiếu {item.work_order_id}</span>
                        </WorkOrderRefBadge>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                          <PenLine className="w-2.5 h-2.5 shrink-0" />
                          <span>Ghi nhận thủ công</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.performed_by_name || '-'}
                    </div>
                    <p className="text-[11.5px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                      {item.note || '-'}
                    </p>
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
              aria-label="Trang lịch sử trước"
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
              aria-label="Trang lịch sử sau"
              disabled={page >= totalPages || isLoading}
              onClick={() => loadPage(page + 1)}
              className={PAGE_BUTTON_CLASS}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {isLogOpen ? (
          <MaintenanceLogModal
            assetKind="cabinet"
            assetId={cabinetId}
            assetLabel={cabinetLabel}
            communeId={communeId}
            onClose={() => setIsLogOpen(false)}
          />
        ) : null}
      </section>
    )
  }
)

CabinetMaintenanceSection.displayName = 'CabinetMaintenanceSection'

export default CabinetMaintenanceSection
