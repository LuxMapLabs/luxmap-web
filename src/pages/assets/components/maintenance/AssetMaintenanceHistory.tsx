import React, { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { ChevronLeft, ChevronRight, History, Plus } from 'lucide-react'
import type { AppDispatch } from '../../../../redux/store'
import type { RootState } from '../../../../redux/rootReducer'
import type { MaintenanceAssetKind } from '../../../../types/common/enums'
import { MAINTENANCE_HISTORY_PAGE_SIZE, fetchMaintenanceHistoryRequest } from '../../../../feature/assets/assetSlice'
import { ActiveMaintenanceLink } from './ActiveMaintenanceLink'
import { MaintenanceLogModal } from './MaintenanceLogModal'

export interface AssetMaintenanceHistoryProps {
  assetKind: MaintenanceAssetKind
  assetId: string
  assetLabel: string
  communeId?: string | null
  /** Phiếu đang giữ tài sản: việc được ghi qua phiếu, nên ẩn nút nhập tay để khỏi ghi trùng (không xoá được) */
  activeWorkOrderId?: string | null
}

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

const PAGE_BUTTON_CLASS =
  'p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:pointer-events-none'

/** Khối "Lịch sử bảo dưỡng" trong popup chi tiết tủ / IoT node / cột, kèm nút ghi nhận một lần đã làm */
export const AssetMaintenanceHistory: React.FC<AssetMaintenanceHistoryProps> = ({
  assetKind,
  assetId,
  assetLabel,
  communeId,
  activeWorkOrderId,
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const history = useSelector((state: RootState) => state.assets.maintenanceHistory)
  const [isLogOpen, setIsLogOpen] = useState(false)

  // Store chỉ giữ lịch sử của một tài sản: dữ liệu của tài sản khác thì coi như đang tải
  const isCurrent = history?.query?.assetKind === assetKind && history.query.assetId === assetId
  const items = isCurrent ? history.items : []
  const total = isCurrent ? history.total : 0
  const page = isCurrent ? history.query?.page ?? 1 : 1
  const isLoading = !isCurrent || history.isLoading
  const error = isCurrent ? history.error : null
  const totalPages = Math.max(1, Math.ceil(total / MAINTENANCE_HISTORY_PAGE_SIZE))

  const load = (nextPage: number) => dispatch(fetchMaintenanceHistoryRequest({ assetKind, assetId, page: nextPage }))

  useEffect(() => {
    dispatch(fetchMaintenanceHistoryRequest({ assetKind, assetId, page: 1 }))
  }, [assetKind, assetId, dispatch])

  return (
    <section
      aria-label="Lịch sử bảo dưỡng"
      className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-3 text-xs"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
          Lịch sử bảo dưỡng
        </span>
        {activeWorkOrderId ? (
          <ActiveMaintenanceLink workOrderId={activeWorkOrderId} />
        ) : (
          <button
            type="button"
            onClick={() => setIsLogOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-cyan-600 hover:bg-cyan-700 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Ghi nhận bảo dưỡng
          </button>
        )}
      </div>

      {assetKind === 'pole' && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">Không gồm các lần sửa chữa theo phiếu.</p>
      )}

      {error ? (
        <div role="alert" className="flex items-center justify-between gap-3 text-rose-600 dark:text-rose-400">
          <span>{error}</span>
          <button type="button" onClick={() => load(page)} className="font-bold underline cursor-pointer shrink-0">
            Tải lại
          </button>
        </div>
      ) : isLoading && items.length === 0 ? (
        <p className="text-slate-500 dark:text-slate-400">Đang tải lịch sử bảo dưỡng…</p>
      ) : items.length === 0 ? (
        <p className="text-slate-500 dark:text-slate-400">Chưa có lần bảo dưỡng nào.</p>
      ) : (
        <ul className={`divide-y divide-slate-100 dark:divide-slate-800 ${isLoading ? 'opacity-60' : ''}`}>
          {items.map((item) => (
            <li key={item.maintenance_id} className="py-2 first:pt-0 last:pb-0 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <strong className="text-slate-800 dark:text-slate-200">{formatDateTime(item.performed_at)}</strong>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                  {item.work_order_id ? `Phiếu ${item.work_order_id}` : 'Ghi nhận thủ công'}
                </span>
              </div>
              <div className="text-slate-500 dark:text-slate-400">{item.performed_by_name || '-'}</div>
              <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{item.note || '-'}</p>
            </li>
          ))}
        </ul>
      )}

      {!error && totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-slate-600 dark:text-slate-300">
          <button
            type="button"
            aria-label="Trang lịch sử trước"
            disabled={page <= 1 || isLoading}
            onClick={() => load(page - 1)}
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
            onClick={() => load(page + 1)}
            className={PAGE_BUTTON_CLASS}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isLogOpen && (
        <MaintenanceLogModal
          assetKind={assetKind}
          assetId={assetId}
          assetLabel={assetLabel}
          communeId={communeId}
          onClose={() => setIsLogOpen(false)}
        />
      )}
    </section>
  )
}

export default AssetMaintenanceHistory
