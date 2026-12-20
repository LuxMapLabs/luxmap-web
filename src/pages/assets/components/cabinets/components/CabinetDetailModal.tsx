import { useShowCommune } from '../../../../../hooks/useShowCommune'
import React from 'react'
import { createPortal } from 'react-dom'
import { X, Zap, MapPin, Cpu } from 'lucide-react'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import type { FeederListItem } from '../../../../../types/assets/feeders'
import { formatFriendlyCommuneName } from '../../../../../utils/assets/communeUtils'
import { AssetMaintenanceSummary } from '../../common/AssetMaintenanceSummary'
import { AssetMaintenanceHistory } from '../../maintenance/AssetMaintenanceHistory'

interface CabinetDetailModalProps {
  cabinet: CabinetListItem | null
  /** Để liệt kê các mạch của tủ và cộng số cột đèn */
  feeders?: FeederListItem[]
  onClose: () => void
}

// Popup tủ: gồm dữ liệu của bảng và phần bảng không hiện (mạch, IoT, tọa độ, cập nhật)
export const CabinetDetailModal: React.FC<CabinetDetailModalProps> = ({
  cabinet,
  feeders = [],
  onClose,
}) => {
  const showCommune = useShowCommune()
  if (!cabinet) return null

  const hasGeo = Boolean(cabinet.location?.lat && cabinet.location?.lng)
  const cabinetFeeders = feeders
    .filter((f) => f.cabinet?.cabinet_id && f.cabinet.cabinet_id === cabinet.cabinet_id)
    .sort((a, b) =>
      (a.external_ref || a.feeder_id || '').localeCompare(b.external_ref || b.feeder_id || '', undefined, { numeric: true })
    )
  const poleCount = cabinetFeeders.reduce((sum, f) => sum + (f.pole_count || 0), 0)
  const iotNodeIds = cabinet.iot_node_ids ?? []
  // Mỗi mạch gắn tối đa 1 IoT; node của tủ chưa thuộc mạch nào thì liệt kê riêng
  const unassignedNodeIds = iotNodeIds.filter((id) => !cabinetFeeders.some((f) => f.node_id === id))

  const cardClass = 'p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60'
  const cardLabelClass = 'text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase'

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 w-full max-w-xl overflow-hidden flex flex-col max-h-[90dvh] md:max-h-[90vh] animate-in zoom-in-95">
        {/* Header */}
        <div className="p-5 text-white flex items-center justify-between bg-linear-to-r from-teal-700 to-teal-600">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Zap className="w-6 h-6 text-white" />
            </div>
            <div>
              <span className="font-mono text-xs bg-white/25 px-2 py-0.5 rounded-md font-bold">
                {cabinet.external_ref || 'Chưa cấp mã'}
              </span>
              <h3 className="font-extrabold text-base mt-0.5">{cabinet.cabinet_name || cabinet.external_ref || '-'}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-white/80 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 text-xs text-slate-700 dark:text-slate-300 flex-1 min-h-0 overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div className={cardClass}>
              <div className={cardLabelClass}>Số mạch nguồn</div>
              <div className="text-base font-black text-slate-900 dark:text-slate-100 mt-1">{cabinetFeeders.length} mạch</div>
            </div>
            <div className={cardClass}>
              <div className={cardLabelClass}>Số cột đèn</div>
              <div className="text-base font-black text-slate-900 dark:text-slate-100 mt-1">{poleCount} cột</div>
            </div>
            <div className={cardClass}>
              <div className={cardLabelClass}>Thiết bị IoT</div>
              <div className="text-base font-black text-slate-900 dark:text-slate-100 mt-1">{iotNodeIds.length} thiết bị</div>
            </div>
          </div>

          <AssetMaintenanceSummary
            installDate={cabinet.install_date}
            managingUnit={cabinet.managing_unit}
            ratedCapacityKva={cabinet.rated_capacity_kva}
            showManagingUnit
            showCapacity
            intervalMonths={cabinet.maintenance_interval_months}
            lastMaintainedAt={cabinet.last_maintained_at}
            nextMaintenanceDue={cabinet.next_maintenance_due}
            status={cabinet.maintenance_status}
          />

          {cabinet.cabinet_id && (
            <AssetMaintenanceHistory
              assetKind="cabinet"
              assetId={cabinet.cabinet_id}
              assetLabel={cabinet.cabinet_name || cabinet.external_ref || '-'}
              communeId={cabinet.commune_id}
              activeWorkOrderId={cabinet.active_maintenance_work_order_id}
            />
          )}

          <div className="p-4 bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 rounded-2xl space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-500" />
                Tọa độ GIS:
              </span>
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {hasGeo ? `${cabinet.location.lat.toFixed(6)}, ${cabinet.location.lng.toFixed(6)}` : 'Chưa định vị'}
              </strong>
            </div>
            {cabinet.segment_id && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Tuyến đặt tủ:</span>
                <strong className="text-slate-800 dark:text-slate-200 text-right">
                  {cabinet.segment_name || cabinet.segment_id}
                </strong>
              </div>
            )}
            {unassignedNodeIds.length > 0 && (
              <div className="flex items-start justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0">
                  <Cpu className="w-3.5 h-3.5 text-indigo-500" />
                  IoT chưa gắn mạch:
                </span>
                <strong className="font-mono text-slate-800 dark:text-slate-200 text-right">{unassignedNodeIds.join(', ')}</strong>
              </div>
            )}
            {showCommune && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Địa bàn:</span>
                <strong className="text-slate-800 dark:text-slate-200">
                  {formatFriendlyCommuneName(cabinet.commune_name, cabinet.commune_id, 'Chưa gán địa bàn')}
                </strong>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Cập nhật lần cuối:</span>
              <span className="text-slate-800 dark:text-slate-200">
                <strong>{cabinet.updated_at ? new Date(cabinet.updated_at).toLocaleString('vi-VN') : '-'}</strong>
                {cabinet.updated_by_name && <> bởi <strong>{cabinet.updated_by_name}</strong></>}
              </span>
            </div>
          </div>

          <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200">
            Mạch điện của tủ ({cabinetFeeders.length}):
          </h3>
          {cabinetFeeders.length === 0 ? (
            <div className="p-6 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl text-center">
              <p className="text-xs text-slate-400 italic">Tủ chưa có mạch điện nào.</p>
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {cabinetFeeders.map((f) => (
                <div key={f.feeder_id} className="p-2.5 px-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold font-mono text-slate-900 dark:text-slate-100">{f.external_ref || 'Chưa cấp mã'}</span>
                    {f.feeder_name && <span className="ml-2 text-slate-500 dark:text-slate-400">{f.feeder_name}</span>}
                  </div>
                  <div className="shrink-0 flex items-center gap-2">
                    {f.node_id ? (
                      <span
                        title="Thiết bị IoT gắn trên mạch"
                        className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded"
                      >
                        <Cpu className="w-3 h-3" />
                        {f.node_id}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">Chưa gắn IoT</span>
                    )}
                    <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded">
                      {f.pole_count || 0} cột
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex justify-end gap-2">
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
