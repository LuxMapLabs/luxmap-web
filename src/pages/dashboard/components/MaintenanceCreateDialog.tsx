import React, { useEffect, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import type { WorkOrderAssignee } from '../../../types/workorders/orders'
import { createWorkOrderRequest } from '../../../feature/work-schedule/workScheduleSlice'
import { CreateManualModal } from '../../work-schedule/components/CreateManualModal'
import type { MaintenancePrefill } from './MaintenanceTableCard'

// Phiếu bảo dưỡng tự tải kỹ sư theo xã của thiết bị đã chọn, không dùng danh sách truyền vào
const NO_ASSIGNEES: WorkOrderAssignee[] = []

interface MaintenanceCreateDialogProps {
  prefill: MaintenancePrefill
  onClose: () => void
}

/** Tạo lịch bảo dưỡng ngay trên Dashboard, dùng lại form Tạo sự vụ và khoá ở loại Bảo dưỡng */
export const MaintenanceCreateDialog: React.FC<MaintenanceCreateDialogProps> = ({ prefill, onClose }) => {
  const dispatch = useDispatch()
  const isSubmitting = useSelector((state: RootState) => state.workSchedule.isSubmitting)
  const actionError = useSelector((state: RootState) => state.workSchedule.actionError)

  // Chỉ đóng khi máy chủ báo tạo xong; lỗi thì giữ form cùng nội dung đã nhập
  const pendingCloseRef = useRef(false)
  useEffect(() => {
    if (!pendingCloseRef.current || isSubmitting) return
    pendingCloseRef.current = false
    if (!actionError) onClose()
  }, [isSubmitting, actionError, onClose])

  return (
    <CreateManualModal
      isOpen
      isPhaseLocked
      assignees={NO_ASSIGNEES}
      initialPhase="maintenance"
      initialTitle={prefill.title}
      initialMaintenanceTargets={prefill.targets}
      onClose={onClose}
      onSubmit={(payload) => {
        pendingCloseRef.current = true
        dispatch(
          createWorkOrderRequest({
            // Backend tự suy xã từ thiết bị; gửi kèm tuyến, cột hay sự cố sẽ bị từ chối
            request: {
              task_kind: 'maintenance',
              title: payload.title,
              scheduled_date: payload.date,
              due_date: payload.date,
              assigned_to: payload.assigneeId || undefined,
              note: payload.notes?.trim() || undefined,
              materials_note: payload.materialsNote?.trim() || undefined,
              asset_targets: payload.maintenanceTargets || [],
            },
          })
        )
      }}
    />
  )
}
