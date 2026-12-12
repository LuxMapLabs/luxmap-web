import { MOBILE_ASSET_TABLE, MOBILE_ASSET_WRAP } from '../../../../../utils/ui/mobileTable'
import { useShowCommune } from '../../../../../hooks/useShowCommune'
import React, { useEffect } from 'react'
import { RowActions } from '../../common/RowActions'
import { Trash2, Zap, Cpu } from 'lucide-react'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import type { FeederListItem } from '../../../../../types/assets/feeders'
import { formatFriendlyCommuneName } from '../../../../../utils/assets/communeUtils'
import { CabinetTableSkeleton } from './CabinetTableSkeleton'
import { MaintenanceDueCell } from '../../maintenance/MaintenanceDueCell'

export interface CabinetTableProps {
  cabinets: CabinetListItem[]
  /** Để cộng số cột đèn của các mạch thuộc tủ */
  feeders?: FeederListItem[]
  isLoading?: boolean
  flashingCabinetCode?: string
  onViewDetail?: (cabinet: CabinetListItem) => void
  onEdit: (cabinet: CabinetListItem) => void
  onDelete?: (cabinet: CabinetListItem) => void
}

/** Backend không cho xoá tủ còn mạch hoặc thiết bị IoT trỏ tới, nên khoá nút sẵn kèm lý do */
const cabinetDeleteBlock = (cab: CabinetListItem): string | undefined => {
  const feederCount = cab.feeder_ids?.length ?? 0
  if (feederCount > 0) return `Tủ còn ${feederCount} mạch. Chuyển hoặc xoá các mạch trước khi xoá tủ.`
  if ((cab.iot_node_ids?.length ?? 0) > 0) return 'Tủ còn gắn thiết bị IoT. Gỡ thiết bị trước khi xoá tủ.'
  return undefined
}

export const CabinetTable: React.FC<CabinetTableProps> = ({
  cabinets,
  feeders = [],
  isLoading = false,
  flashingCabinetCode,
  onViewDetail,
  onEdit,
  onDelete,
}) => {
  const showCommune = useShowCommune()
  // Scroll to active flashing cabinet row smoothly
  useEffect(() => {
    if (flashingCabinetCode) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`cabinet-row-${flashingCabinetCode.toLowerCase()}`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [flashingCabinetCode])

  return (
    <div className={`ops-rise bg-white dark:bg-slate-900 rounded-[20px] shadow-ops overflow-hidden ${MOBILE_ASSET_WRAP}`}>
      <div className="overflow-x-auto">
        <table className={`w-full text-left text-xs ${MOBILE_ASSET_TABLE}`}>
          <thead className="bg-[#f8fafc] dark:bg-slate-950/80 text-slate-500 dark:text-slate-200 font-semibold border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="p-3.5">Mã tủ điện</th>
              <th className="p-3.5">Tên tủ điện</th>
              {showCommune && <th className="p-3.5">Địa bàn</th>}
              <th className="p-3.5">Số mạch nguồn</th>
              <th className="p-3.5">Số cột đèn</th>
              <th className="p-3.5">Bảo dưỡng</th>
              <th className="p-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
            {isLoading ? (
              <CabinetTableSkeleton rowCount={8} />
            ) : cabinets.length === 0 ? (
              <tr>
                <td colSpan={showCommune ? 7 : 6} className="p-8 text-center text-slate-400 dark:text-slate-400 text-xs">
                  Không tìm thấy tủ điện nào phù hợp với bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              cabinets.map((cab) => {
                const cabExternal = cab.external_ref || ''
                const isFlashing = Boolean(
                  flashingCabinetCode &&
                  cabExternal &&
                  cabExternal.toLowerCase() === flashingCabinetCode.toLowerCase()
                )
                const hasGeo = Boolean(cab.location?.lat && cab.location?.lng)

                return (
                  <tr
                    key={cab.external_ref || cab.cabinet_id || Math.random()}
                    id={cabExternal ? `cabinet-row-${cabExternal.toLowerCase()}` : undefined}
                    className={`hover:bg-teal-50/40 dark:hover:bg-slate-800/80 hover:shadow-[inset_3px_0_0_var(--color-blue-600)] transition-all ${
                      isFlashing ? 'animate-row-flash' : ''
                    }`}
                  >
                  <td className="max-md:order-[-1] max-md:col-span-2 max-md:-mt-1.5 max-md:text-slate-500! max-md:font-medium! p-3.5 font-bold font-mono text-slate-900 dark:text-white">
                    {cab.external_ref || '-'}
                  </td>
                  <td className="max-md:order-[-2] max-md:col-span-2 max-md:text-[15px]! p-3.5">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                      <span>{cab.cabinet_name || cab.external_ref || '-'}</span>
                      {!hasGeo && (
                        <span className="shrink-0 whitespace-nowrap px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          Chưa định vị
                        </span>
                      )}
                    </div>
                  </td>
                  {showCommune && (
                    <td data-label="Địa bàn" className="p-3.5 text-slate-600 dark:text-slate-300 font-medium">
                      {formatFriendlyCommuneName(cab.commune_name, cab.commune_id)}
                    </td>
                  )}
                  <td data-label="Số mạch nguồn" className="p-3.5">
                    <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                        {cab.feeder_ids?.length || 0} mạch
                      </span>
                      {cab.iot_node_ids?.length > 0 && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                          title={`Thiết bị IoT: ${cab.iot_node_ids.join(', ')}`}
                        >
                          <Cpu className="w-3 h-3" />
                          {cab.iot_node_ids.length} IoT
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label="Số cột đèn" className="p-3.5">
                    <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                        {feeders
                          .filter((f) => f.cabinet?.cabinet_id && f.cabinet.cabinet_id === cab.cabinet_id)
                          .reduce((sum, f) => sum + (f.pole_count || 0), 0)}{' '}
                        cột
                      </span>
                    </div>
                  </td>
                  <td data-label="Bảo dưỡng" className="p-3.5">
                    <MaintenanceDueCell
                      nextDue={cab.next_maintenance_due}
                      status={cab.maintenance_status}
                      activeWorkOrderId={cab.active_maintenance_work_order_id}
                    />
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap max-md:col-span-2 max-md:static! max-md:w-full max-md:shadow-none max-md:[&>div]:justify-end">
                    <RowActions
                      viewLabel="Xem chi tiết tủ điện"
                      editLabel="Chỉnh sửa tủ điện"
                      onView={onViewDetail ? () => onViewDetail(cab) : undefined}
                      onEdit={() => onEdit(cab)}
                      menuItems={onDelete ? [{ key: 'delete', label: 'Xóa tủ điện', icon: <Trash2 />, danger: true, disabledReason: cabinetDeleteBlock(cab), onClick: () => onDelete?.(cab) }] : []}
                    />
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
        </table>
      </div>
    </div>
  )
}
