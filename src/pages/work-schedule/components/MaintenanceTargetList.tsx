import React from 'react'
import { Cpu, Loader2, MapPin, Zap } from 'lucide-react'
import type { MaintenanceTarget, WorkOrderAssetItem } from '../../../types/workorders/orders'
import { MAINTENANCE_STATUS_META, formatYmdVn } from '../../../utils/assets/assetRegister'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'

interface MaintenanceTargetListProps {
  /** Danh sách từ GET /work-orders/{id}/assets, đã theo position */
  assets: WorkOrderAssetItem[]
  /** asset_targets của phiếu: dùng khi chưa tải được danh sách chi tiết */
  targets?: MaintenanceTarget[]
  isLoading: boolean
  failed: boolean
}

const KIND_LABEL: Record<'cabinet' | 'iot_node', string> = {
  cabinet: 'Tủ điện',
  iot_node: 'IoT node',
}

function formatLocation(asset: WorkOrderAssetItem): string {
  const loc = asset.location
  return loc ? `${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}` : '-'
}

function formatDateTimeVn(iso?: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('vi-VN') : '-'
}

/** Chip mã tài sản, dùng khi chỉ có asset_targets */
const TargetChips: React.FC<{ targets: MaintenanceTarget[] }> = ({ targets }) => {
  const { cabinetCode } = useAssetCodes()
  return (
  <div className="flex flex-wrap gap-2">
    {targets.map((t) => (
      <span
        key={`${t.asset_kind}-${t.asset_id}`}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-cyan-300 dark:border-cyan-800 text-cyan-950 dark:text-cyan-100 text-xs font-bold rounded-xl"
      >
        <span className="text-[10px] font-semibold text-cyan-700 dark:text-cyan-400">{KIND_LABEL[t.asset_kind]}</span>
        <span className="font-mono font-black">
          {(t.asset_kind === 'cabinet' ? cabinetCode(t.asset_id) : t.asset_id) || '-'}
        </span>
      </span>
    ))}
  </div>
  )
}

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex flex-col min-w-0">
    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{label}</span>
    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">{children}</span>
  </div>
)

const AssetRow: React.FC<{ asset: WorkOrderAssetItem }> = ({ asset }) => {
  // API chỉ trả mã nội bộ của tủ: đổi sang mã external_ref để hiển thị
  const { cabinetCode } = useAssetCodes()
  const isNode = asset.asset_kind === 'iot_node'
  const isDeleted = Boolean(asset.deleted_at)
  const meta = MAINTENANCE_STATUS_META[asset.maintenance_status || 'unknown']
  return (
    <li
      className={`p-3 rounded-xl border bg-white dark:bg-slate-900 flex flex-col gap-2 ${
        isDeleted ? 'border-slate-200 dark:border-slate-700 opacity-80' : 'border-cyan-200 dark:border-cyan-900/60'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isNode ? (
            <Cpu className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
          ) : (
            <Zap className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
          )}
          <span className="text-[10px] font-semibold text-cyan-700 dark:text-cyan-400">
            {asset.asset_kind ? KIND_LABEL[asset.asset_kind] : '-'}
          </span>
          <span className="font-mono text-xs font-black text-slate-900 dark:text-slate-100 truncate">
            {(isNode ? asset.asset_id : cabinetCode(asset.asset_id)) || '-'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isDeleted && (
            <span className="px-2 py-0.5 rounded-full border text-[10px] font-bold bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
              Đã xoá {formatDateTimeVn(asset.deleted_at)}
            </span>
          )}
          <span title={meta.hint} className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.className}`}>
            {meta.label}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5">
        {isNode && (
          <Field label="Tủ điện gắn kèm">{asset.cabinet_name || cabinetCode(asset.cabinet_id) || '-'}</Field>
        )}
        <Field label="Vị trí">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
            {formatLocation(asset)}
          </span>
        </Field>
        <Field label="Ngày lắp đặt">{formatYmdVn(asset.install_date)}</Field>
        <Field label="Chu kỳ bảo dưỡng">
          {asset.maintenance_interval_months != null ? `${asset.maintenance_interval_months} tháng` : '-'}
        </Field>
        <Field label="Bảo dưỡng gần nhất">{formatDateTimeVn(asset.last_maintained_at)}</Field>
        <Field label="Hạn kế tiếp">{formatYmdVn(asset.next_maintenance_due)}</Field>
      </div>
    </li>
  )
}

/** Danh sách tủ điện / IoT node của một phiếu bảo dưỡng, đúng thứ tự Quản lý chọn */
export const MaintenanceTargetList: React.FC<MaintenanceTargetListProps> = ({
  assets,
  targets = [],
  isLoading,
  failed,
}) => {
  if (isLoading && assets.length === 0) {
    return (
      <div className="flex items-center gap-2 text-xs text-cyan-700 dark:text-cyan-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Đang tải thông tin tài sản…
      </div>
    )
  }

  if (assets.length > 0) {
    return (
      <ul className="flex flex-col gap-2">
        {assets.map((asset) => (
          <AssetRow key={`${asset.position ?? ''}-${asset.asset_kind}-${asset.asset_id}`} asset={asset} />
        ))}
      </ul>
    )
  }

  if (failed) {
    return (
      <div className="flex flex-col gap-2">
        <div role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          Không tải được thông tin chi tiết của tài sản; đang hiện mã tài sản của phiếu.
        </div>
        {targets.length > 0 ? (
          <TargetChips targets={targets} />
        ) : (
          <span className="text-xs text-cyan-700 dark:text-cyan-400 italic">Chưa có thông tin tài sản</span>
        )}
      </div>
    )
  }

  return <span className="text-xs text-cyan-700 dark:text-cyan-400 italic">Chưa có thông tin tài sản</span>
}

export default MaintenanceTargetList
