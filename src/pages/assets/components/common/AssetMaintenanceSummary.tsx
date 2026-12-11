import React from 'react'
import { Wrench } from 'lucide-react'
import type { MaintenanceStatus } from '../../../../types/common/enums'
import { MAINTENANCE_STATUS_META, formatYmdVn } from '../../../../utils/assets/assetRegister'
import { ActiveMaintenanceLink } from '../maintenance/ActiveMaintenanceLink'

interface AssetMaintenanceSummaryProps {
  installDate?: string | null
  managingUnit?: string | null
  ratedCapacityKva?: number | null
  /** Chỉ tủ điện có công suất và đơn vị quản lý */
  showCapacity?: boolean
  showManagingUnit?: boolean
  intervalMonths?: number | null
  lastMaintainedAt?: string | null
  nextMaintenanceDue?: string | null
  status?: MaintenanceStatus
  /** Phiếu bảo dưỡng đang giữ tài sản */
  activeWorkOrderId?: string | null
  /** Nút "Sửa" ở góc khối (chi tiết IoT node) */
  action?: React.ReactNode
}

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-slate-500 dark:text-slate-400">{label}</span>
    <strong className="text-slate-800 dark:text-slate-200 text-right">{children}</strong>
  </div>
)

/** Khối sổ tài sản + bảo dưỡng trong popup chi tiết tủ điện / IoT node */
export const AssetMaintenanceSummary: React.FC<AssetMaintenanceSummaryProps> = ({
  installDate,
  managingUnit,
  ratedCapacityKva,
  showCapacity = false,
  showManagingUnit = false,
  intervalMonths,
  lastMaintainedAt,
  nextMaintenanceDue,
  status,
  activeWorkOrderId,
  action,
}) => {
  const meta = MAINTENANCE_STATUS_META[status || 'unknown']
  return (
    <div className="p-4 bg-cyan-50/40 dark:bg-cyan-950/10 border border-cyan-200/70 dark:border-cyan-900/50 rounded-2xl space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Wrench className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
          Bảo dưỡng
        </span>
        <div className="flex items-center gap-2">
          <span title={meta.hint} className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.className}`}>
            {meta.label}
          </span>
          {action}
        </div>
      </div>
      <Row label="Ngày lắp đặt:">{formatYmdVn(installDate)}</Row>
      {showManagingUnit && <Row label="Đơn vị quản lý:">{managingUnit || '-'}</Row>}
      {showCapacity && <Row label="Công suất định mức:">{ratedCapacityKva != null ? `${ratedCapacityKva} kVA` : '-'}</Row>}
      <Row label="Chu kỳ bảo dưỡng:">{intervalMonths != null ? `${intervalMonths} tháng` : '-'}</Row>
      <Row label="Bảo dưỡng gần nhất:">
        {lastMaintainedAt ? new Date(lastMaintainedAt).toLocaleDateString('vi-VN') : '-'}
      </Row>
      <Row label="Hạn kế tiếp:">{formatYmdVn(nextMaintenanceDue)}</Row>
      {activeWorkOrderId && <ActiveMaintenanceLink workOrderId={activeWorkOrderId} />}
    </div>
  )
}
