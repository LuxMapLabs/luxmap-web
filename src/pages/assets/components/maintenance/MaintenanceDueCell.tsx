import React from 'react'
import type { MaintenanceStatus } from '../../../../types/common/enums'
import { MAINTENANCE_STATUS_META, formatYmdVn } from '../../../../utils/assets/assetRegister'
import { daysUntilYmd, maintenanceDueLabel } from '../../../../utils/dashboard/maintenanceList'
import { getLocalTodayYmd } from '../../../../utils/work-schedule/scheduleRules'
import { ActiveMaintenanceLink } from './ActiveMaintenanceLink'

interface MaintenanceDueCellProps {
  nextDue?: string | null
  status?: MaintenanceStatus
  activeWorkOrderId?: string | null
}

/** Ô "Bảo dưỡng" trong bảng Tủ điện và IoT: hạn kế tiếp, số ngày còn lại, phiếu đang giữ tài sản */
export const MaintenanceDueCell: React.FC<MaintenanceDueCellProps> = ({ nextDue, status, activeWorkOrderId }) => {
  const meta = MAINTENANCE_STATUS_META[status || 'unknown']
  const days = daysUntilYmd(nextDue, getLocalTodayYmd())
  return (
    <div className="flex flex-col items-start gap-1">
      {nextDue && <span className="font-semibold text-slate-800 dark:text-slate-100">{formatYmdVn(nextDue)}</span>}
      <span
        title={meta.hint}
        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${meta.className}`}
      >
        {days === null ? meta.label : maintenanceDueLabel(days)}
      </span>
      {activeWorkOrderId && <ActiveMaintenanceLink workOrderId={activeWorkOrderId} />}
    </div>
  )
}

export default MaintenanceDueCell
