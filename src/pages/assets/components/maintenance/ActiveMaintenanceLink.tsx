import React from 'react'
import { Link } from 'react-router-dom'
import { workOrderPath } from '../../../../utils/assets/maintenanceWorkOrder'

/** "Đang có phiếu WO-…": bấm để mở phiếu bảo dưỡng đang giữ tài sản trên Lịch làm việc */
export const ActiveMaintenanceLink: React.FC<{ workOrderId: string }> = ({ workOrderId }) => (
  <Link
    to={workOrderPath(workOrderId)}
    className="text-[11px] font-bold text-cyan-700 dark:text-cyan-300 underline hover:text-cyan-900 dark:hover:text-cyan-100"
  >
    Đang có phiếu {workOrderId}
  </Link>
)

export default ActiveMaintenanceLink
