import React, { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { CalendarClock, ClipboardList, PenLine } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { MaintenanceDueItem } from '../../../types/assets/maintenance-due'
import { MAINTENANCE_HISTORY_PAGE_SIZE, fetchMaintenanceHistoryRequest } from '../../../feature/assets/assetSlice'
import { Modal } from '../../../components/Modal'
import { formatYmdVn } from '../../../utils/assets/assetRegister'
import { daysUntilDue, maintenanceDueLabel, maintenanceProgress } from '../../../utils/dashboard/maintenanceList'
import { getLocalTodayYmd } from '../../../utils/work-schedule/scheduleRules'
import { TablePager } from './TableCardControls'

/** Tiến độ phiếu bảo dưỡng đang giữ thiết bị; bấm để mở phiếu ngay trên Tổng quan */
export const MaintenanceProgressBadge: React.FC<{ workOrderId: string; onOpen: (workOrderId: string) => void }> = ({
  workOrderId,
  onOpen,
}) => {
  const status = useSelector((state: RootState) => state.dashboard.maintenance.orderStatuses[workOrderId])
  const progress = maintenanceProgress(status)
  return (
    <button
      type="button"
      // Nằm trong hàng bấm được: chỉ mở phiếu, không mở thêm popup
      onClick={(e) => {
        e.stopPropagation()
        onOpen(workOrderId)
      }}
      title="Mở phiếu"
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold hover:underline cursor-pointer ${progress.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${progress.dotClass}`} />
      {progress.label} ({workOrderId})
    </button>
  )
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

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-slate-500">{label}</span>
    <strong className="text-right text-slate-800">{children}</strong>
  </div>
)

interface MaintenanceLatestModalProps {
  item: MaintenanceDueItem
  label: string
  /** Tên tủ đang gắn node; null với tủ điện */
  cabinetLabel: string | null
  onClose: () => void
  onOpenOrder: (workOrderId: string) => void
}

/** Toàn bộ lịch sử bảo dưỡng của một tủ / node (chỉ xem), mới nhất đứng đầu, chia trang */
export const MaintenanceLatestModal: React.FC<MaintenanceLatestModalProps> = ({
  item,
  label,
  cabinetLabel,
  onClose,
  onOpenOrder,
}) => {
  const dispatch = useDispatch()
  const history = useSelector((state: RootState) => state.assets.maintenanceHistory)
  const assetKind = item.asset_kind === 'iot_node' ? 'iot_node' : 'cabinet'
  const assetId = item.asset_id || ''

  // Dashboard tự làm mới: có lần bảo dưỡng mới trong lúc popup đang mở thì đọc lại từ trang đầu
  useEffect(() => {
    if (assetId) dispatch(fetchMaintenanceHistoryRequest({ assetKind, assetId, page: 1 }))
  }, [dispatch, assetKind, assetId, item.last_maintained_at])

  // Store giữ lịch sử của một tài sản, mới nhất đứng đầu; của tài sản khác thì coi như đang tải
  const isCurrent = history?.query?.assetKind === assetKind && history.query.assetId === assetId
  const records = isCurrent ? history.items : []
  const page = isCurrent ? history.query?.page ?? 1 : 1
  const total = isCurrent ? history.total : 0
  const totalPages = Math.max(1, Math.ceil(total / MAINTENANCE_HISTORY_PAGE_SIZE))
  const error = isCurrent ? history.error : null
  const isLoading = !isCurrent || history.isLoading
  const daysLeft = daysUntilDue(item, getLocalTodayYmd())
  const load = (nextPage: number) => dispatch(fetchMaintenanceHistoryRequest({ assetKind, assetId, page: nextPage }))

  return (
    <Modal isOpen onClose={onClose} title="Lịch sử bảo dưỡng" maxWidth="md">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-slate-900">{label}</div>
            <div className="text-[11px] text-slate-500">
              {assetKind === 'iot_node' ? `IoT node · ${cabinetLabel || '-'}` : 'Tủ điện'}
            </div>
          </div>
          {item.active_maintenance_work_order_id && (
            <MaintenanceProgressBadge workOrderId={item.active_maintenance_work_order_id} onOpen={onOpenOrder} />
          )}
        </div>

        <section aria-label="Các lần bảo dưỡng" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-800">Các lần đã bảo dưỡng</span>
            {total > 0 && <span className="text-[11px] text-slate-500 tabular-nums">{total} lần</span>}
          </div>

          {error ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/50 p-4 text-rose-600">
              <span>{error}</span>
              <button type="button" onClick={() => load(page)} className="shrink-0 font-bold underline cursor-pointer">
                Tải lại
              </button>
            </div>
          ) : records.length > 0 ? (
            // Đang đổi trang: giữ danh sách cũ, làm mờ đến khi có trang mới
            <ul className={`space-y-2 ${isLoading ? 'opacity-60' : ''}`}>
              {records.map((record, index) => {
                const isLatest = page === 1 && index === 0
                return (
                  <li
                    key={record.maintenance_id}
                    className={`space-y-2 rounded-2xl border p-4 ${
                      isLatest ? 'border-cyan-200/80 bg-cyan-50/50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-slate-900">{formatDateTime(record.performed_at)}</strong>
                        {isLatest && (
                          <span className="rounded-full bg-cyan-600 px-2 py-0.5 text-[10px] font-bold text-white">Gần nhất</span>
                        )}
                      </div>
                      {record.work_order_id ? (
                        <button
                          type="button"
                          onClick={() => onOpenOrder(record.work_order_id!)}
                          title="Mở phiếu để xem ảnh"
                          className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                        >
                          <ClipboardList className="h-3 w-3" />
                          Theo phiếu {record.work_order_id}
                        </button>
                      ) : (
                        <span
                          title="Quản lý nhập trực tiếp, không qua phiếu"
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-600"
                        >
                          <PenLine className="h-3 w-3" />
                          Ghi tay
                        </span>
                      )}
                    </div>
                    <Row label="Người thực hiện:">{record.performed_by_name || '-'}</Row>
                    <div>
                      <span className="text-slate-500">Nội dung:</span>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-800">{record.note || '-'}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : isLoading ? (
            <p className="text-slate-500">Đang tải lịch sử bảo dưỡng…</p>
          ) : (
            <p className="text-slate-500">Chưa có lần bảo dưỡng nào.</p>
          )}

          {!error && totalPages > 1 && (
            <div className="flex justify-end text-xs">
              <TablePager page={page} totalPages={totalPages} onPageChange={load} disabled={isLoading} />
            </div>
          )}
        </section>

        {/* Nền khác hẳn các thẻ ở trên để không bị nhìn nhầm thành một lần bảo dưỡng */}
        <section aria-label="Thông tin lịch bảo dưỡng" className="space-y-2 rounded-2xl border border-blue-300 bg-blue-100/70 p-4">
          <div className="flex items-center gap-1.5 border-b border-blue-200 pb-2 font-bold text-blue-800">
            <CalendarClock className="h-4 w-4 shrink-0" aria-hidden />
            Thông tin lịch bảo dưỡng
          </div>
          <Row label="Ngày lắp đặt:">{formatYmdVn(item.install_date)}</Row>
          <Row label="Chu kỳ bảo dưỡng:">
            {item.maintenance_interval_months != null ? `${item.maintenance_interval_months} tháng` : '-'}
          </Row>
          <Row label="Hạn kế tiếp:">
            {item.next_maintenance_due ? (
              <span className={daysLeft !== null && daysLeft < 0 ? 'text-rose-600' : 'text-blue-700'}>
                {formatYmdVn(item.next_maintenance_due)} · {maintenanceDueLabel(daysLeft)}
              </span>
            ) : (
              '-'
            )}
          </Row>
        </section>
      </div>
    </Modal>
  )
}
