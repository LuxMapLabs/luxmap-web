import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React from 'react'
import { X, AlertTriangle, Trash2, ArrowRight } from 'lucide-react'

import { WO_STATUS_LABELS_VN } from '../../../constants/enums'
import type { FaultItem } from '../../../types/faults/faults'
import type { WorkOrderItem } from '../../../types/workorders/orders'
import type { SurveyPoleConflict } from '../../../utils/work-schedule/surveyPreview'
import { checkScheduleModificationAllowed, getPhaseOverdueInfo } from '../../../utils/work-schedule/scheduleRules'

/** Phần của phiếu đủ để biết trạng thái và hạn */
type ConflictOrder = Pick<WorkOrderItem, 'work_order_id' | 'wo_status' | 'scheduled_date' | 'due_date' | 'created_at'>

/** Phiếu đang giữ cột có hủy được không, cùng luật với nút Hủy lịch trong chi tiết sự vụ */
function conflictOrderState(order: ConflictOrder | undefined): { canCancel: boolean; note?: string } {
  if (!order?.wo_status) {
    return { canCancel: false, note: 'Chưa tải được trạng thái phiếu này nên chưa thể hủy. Hãy đóng sự vụ rồi mở lại.' }
  }
  if (order.wo_status === 'done') {
    return { canCancel: false, note: 'Phiếu đã có báo cáo nên không hủy được. Cần duyệt hoặc yêu cầu làm lại phiếu này.' }
  }
  const overdue = getPhaseOverdueInfo({
    date: order.scheduled_date || order.created_at || undefined,
    dueDate: order.due_date || undefined,
    rawStatus: order.wo_status,
  })
  const { canModify } = checkScheduleModificationAllowed(undefined, undefined, false, order.wo_status, overdue.isOverdue)
  if (order.wo_status === 'in_progress') {
    return canModify
      ? { canCancel: true, note: `Phiếu đã quá hạn ${overdue.overdueDays} ngày mà chưa có báo cáo.` }
      : { canCancel: false, note: 'Kỹ sư đang thực hiện nên không hủy được. Cột này do phiếu đó xử lý.' }
  }
  return { canCancel: canModify, note: canModify ? undefined : 'Phiếu đã đóng, không cần hủy.' }
}

interface SurveyConflictModalProps {
  isOpen: boolean
  conflicts: SurveyPoleConflict[]
  /** Sự cố đang mở trên các tuyến khảo sát, để biết phiếu kia còn giữ cột nào khác */
  faults: FaultItem[]
  /** Phiếu đang giữ cột và lịch đang có trên trang, để biết trạng thái phiếu kia; trùng mã thì lấy phần tử đầu */
  workOrders: ConflictOrder[]
  freePoleIds: string[]
  isProcessing: boolean
  onClose: () => void
  onRequestCancelOtherOrder: (workOrderId: string, poleId: string) => void
  onProceedWithFreePoles?: () => void
}

/**
 * Popup cảnh báo và xử lý khi có cột đèn trong báo cáo khảo sát
 * đang nằm trong một phiếu công tác khác chưa đóng.
 */
export const SurveyConflictModal: React.FC<SurveyConflictModalProps> = ({
  isOpen,
  conflicts,
  faults,
  workOrders,
  freePoleIds,
  isProcessing,
  onClose,
  onRequestCancelOtherOrder,
  onProceedWithFreePoles,
}) => {
  const code = usePoleCode()
  if (!isOpen || conflicts.length === 0) return null

  const hasFreePoles = freePoleIds.length > 0
  const otherPolesOf = (workOrderId: string, poleId: string) =>
    Array.from(
      new Set(faults.filter((f) => f.work_order_id === workOrderId && f.pole_id && f.pole_id !== poleId).map((f) => f.pole_id))
    )

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[88dvh] md:max-h-[88vh] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-amber-200 bg-amber-50/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-extrabold text-amber-950 text-sm sm:text-base">
                Phát Hiện Cột Đèn Đang Nằm Trong Phiếu Khác
              </h3>
              <p className="text-xs text-amber-800/90 font-medium">
                {hasFreePoles
                  ? `Có ${conflicts.length} cột đang bận và ${freePoleIds.length} cột sẵn sàng tạo lịch kiểm tra.`
                  : 'Tất cả cột ghi nhận sự cố đều đang nằm trong phiếu công tác chưa đóng.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="w-8 h-8 rounded-full flex items-center justify-center text-amber-600 hover:text-amber-900 hover:bg-amber-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-3">
          <p className="text-xs text-slate-600 leading-relaxed">
            Muốn đưa một cột vào lịch kiểm tra mới thì phải hủy hết các phiếu đang giữ cột đó. Chỉ hủy được phiếu{' '}
            <strong>kỹ sư chưa bắt đầu</strong> hoặc <strong>đã quá hạn</strong>.
          </p>

          <div className="flex flex-col gap-2">
            {conflicts.map((c) => (
              <div
                key={c.poleId}
                className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col gap-2 text-xs"
              >
                <span className="self-start px-2 py-0.5 rounded-md bg-white border border-slate-300 font-mono font-black text-slate-900">
                  {code(c.poleId)}
                </span>
                {c.workOrderIds.map((workOrderId) => {
                  const order = workOrders.find((wo) => wo.work_order_id === workOrderId)
                  const status = order?.wo_status
                  const { canCancel, note } = conflictOrderState(order)
                  const otherPoles = otherPolesOf(workOrderId, c.poleId)
                  return (
                    <div
                      key={workOrderId}
                      className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 flex-wrap"
                    >
                      <div className="flex flex-col gap-0.5 text-slate-600 flex-1 min-w-[200px]">
                        <span>
                          Đang ở phiếu <strong className="font-mono text-slate-900">{workOrderId}</strong>
                          {status ? ` · ${WO_STATUS_LABELS_VN[status] ?? status}` : ''}
                        </span>
                        {note && <span>{note}</span>}
                        {canCancel && otherPoles.length > 0 && (
                          <span className="text-amber-800 font-semibold">
                            Hủy là hủy cả phiếu, gồm cả cột {otherPoles.map((id) => code(id)).join(', ')}
                          </span>
                        )}
                      </div>
                      {canCancel && (
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => onRequestCancelOtherOrder(workOrderId, c.poleId)}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] transition cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hủy phiếu {workOrderId}</span>
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition cursor-pointer"
          >
            Đóng
          </button>

          {hasFreePoles && onProceedWithFreePoles && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={onProceedWithFreePoles}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <span>Bỏ qua cột bận, tạo lịch cho {freePoleIds.length} cột còn lại</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
