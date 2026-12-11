import React, { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { ClipboardList, PenLine } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { MaintenanceDueItem } from '../../../types/assets/maintenance-due'
import { fetchMaintenanceHistoryRequest } from '../../../feature/assets/assetSlice'
import { Modal } from '../../../components/Modal'
import { formatYmdVn } from '../../../utils/assets/assetRegister'
import { workOrderPath } from '../../../utils/assets/maintenanceWorkOrder'
import { daysUntilDue, maintenanceDueLabel, maintenanceProgress } from '../../../utils/dashboard/maintenanceList'
import { getLocalTodayYmd } from '../../../utils/work-schedule/scheduleRules'

/** Tiến độ phiếu bảo dưỡng đang giữ thiết bị; bấm để mở phiếu ở Lịch làm việc */
export const MaintenanceProgressBadge: React.FC<{ workOrderId: string }> = ({ workOrderId }) => {
  const status = useSelector((state: RootState) => state.dashboard.maintenance.orderStatuses[workOrderId])
  const progress = maintenanceProgress(status)
  return (
    <Link
      to={workOrderPath(workOrderId)}
      // Nằm trong hàng bấm được: chỉ mở phiếu, không mở thêm popup
      onClick={(e) => e.stopPropagation()}
      title="Mở phiếu ở Lịch làm việc"
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold hover:underline ${progress.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${progress.dotClass}`} />
      {progress.label} ({workOrderId})
    </Link>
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
}

/** Lần bảo dưỡng gần nhất của một tủ / node (chỉ xem); các lần trước đó xem ở trang Quản lý tài sản */
export const MaintenanceLatestModal: React.FC<MaintenanceLatestModalProps> = ({ item, label, cabinetLabel, onClose }) => {
  const dispatch = useDispatch()
  const history = useSelector((state: RootState) => state.assets.maintenanceHistory)
  const assetKind = item.asset_kind === 'iot_node' ? 'iot_node' : 'cabinet'
  const assetId = item.asset_id || ''

  // Dashboard tự làm mới: lần bảo dưỡng gần nhất đổi trong lúc popup đang mở thì đọc lại
  useEffect(() => {
    if (assetId) dispatch(fetchMaintenanceHistoryRequest({ assetKind, assetId, page: 1 }))
  }, [dispatch, assetKind, assetId, item.last_maintained_at])

  // Store giữ lịch sử của một tài sản, mới nhất đứng đầu; của tài sản khác thì coi như đang tải
  const isCurrent = history?.query?.assetKind === assetKind && history.query.assetId === assetId
  const latest = isCurrent ? history.items[0] : undefined
  const error = isCurrent ? history.error : null
  const isLoading = !isCurrent || history.isLoading

  return (
    <Modal isOpen onClose={onClose} title="Bảo dưỡng gần nhất" maxWidth="md">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-slate-900">{label}</div>
            <div className="text-[11px] text-slate-500">
              {assetKind === 'iot_node' ? `IoT node · ${cabinetLabel || '-'}` : 'Tủ điện'}
            </div>
          </div>
          {item.active_maintenance_work_order_id && (
            <MaintenanceProgressBadge workOrderId={item.active_maintenance_work_order_id} />
          )}
        </div>

        <section aria-label="Lần bảo dưỡng gần nhất" className="space-y-2 rounded-2xl border border-cyan-200/80 bg-cyan-50/50 p-4">
          {error ? (
            <div role="alert" className="flex items-center justify-between gap-3 text-rose-600">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => dispatch(fetchMaintenanceHistoryRequest({ assetKind, assetId, page: 1 }))}
                className="shrink-0 font-bold underline cursor-pointer"
              >
                Tải lại
              </button>
            </div>
          ) : latest ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm text-slate-900">{formatDateTime(latest.performed_at)}</strong>
                {latest.work_order_id ? (
                  <Link
                    to={workOrderPath(latest.work_order_id)}
                    title="Mở phiếu để xem ảnh và vật tư"
                    className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 hover:underline"
                  >
                    <ClipboardList className="h-3 w-3" />
                    Theo phiếu {latest.work_order_id}
                  </Link>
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
              <Row label="Người thực hiện:">{latest.performed_by_name || '-'}</Row>
              <div>
                <span className="text-slate-500">Nội dung:</span>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-800">{latest.note || '-'}</p>
              </div>
            </>
          ) : isLoading ? (
            <p className="text-slate-500">Đang tải lần bảo dưỡng gần nhất…</p>
          ) : (
            <p className="text-slate-500">Chưa có lần bảo dưỡng nào.</p>
          )}
        </section>

        <div className="space-y-2 rounded-2xl border border-slate-200 p-4">
          <Row label="Ngày lắp đặt:">{formatYmdVn(item.install_date)}</Row>
          <Row label="Chu kỳ bảo dưỡng:">
            {item.maintenance_interval_months != null ? `${item.maintenance_interval_months} tháng` : '-'}
          </Row>
          <Row label="Hạn kế tiếp:">
            {item.next_maintenance_due
              ? `${formatYmdVn(item.next_maintenance_due)} · ${maintenanceDueLabel(daysUntilDue(item, getLocalTodayYmd()))}`
              : '-'}
          </Row>
        </div>
      </div>
    </Modal>
  )
}
