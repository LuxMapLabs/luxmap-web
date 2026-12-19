import React from 'react'
import { AlertCircle, CheckCircle2, ChevronRight, RefreshCw } from 'lucide-react'
import { Modal } from '../../../components/Modal'
import { WO_STATUS_LABELS_VN } from '../../../constants/enums'
import type { RepairSlaSummary } from '../../../utils/dashboard/repairSla'
import { TASK_KIND_LABELS_VN, type OverdueOrder } from '../../../utils/dashboard/overdueOrders'
import { formatYmdToVi } from '../../../utils/work-schedule/scheduleRules'

interface OverdueOrdersModalProps {
  isOpen: boolean
  onClose: () => void
  /** Tóm tắt 30 đêm gần nhất; null khi đang tải hoặc tải lỗi */
  sla: RepairSlaSummary | null
  rows: OverdueOrder[]
  loading: boolean
  error: boolean
  scopeName: string
  segmentNameMap: Record<string, string>
  onRetry: () => void
  onOpenOrder: (workOrderId: string) => void
}

/** Trễ càng lâu màu càng đậm */
const lateTone = (days: number) =>
  days > 60 ? 'bg-red-600 text-white' : days > 30 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'

const Figure: React.FC<{ label: string; value: string | number; unit?: string; hint?: string; className?: string }> = ({
  label,
  value,
  unit,
  hint,
  className = 'text-slate-900',
}) => (
  <div className="min-w-0 px-4 py-3">
    <span className="block text-[11.5px] font-medium text-slate-500">{label}</span>
    <strong className={`mt-0.5 block text-2xl font-extrabold leading-tight tabular-nums ${className}`}>
      {value}
      {unit && <span className="ml-1 text-xs font-semibold text-slate-500">{unit}</span>}
    </strong>
    {hint && <span className="mt-0.5 block text-[11px] text-slate-500">{hint}</span>}
  </div>
)

export const OverdueOrdersModal: React.FC<OverdueOrdersModalProps> = ({
  isOpen,
  onClose,
  sla,
  rows,
  loading,
  error,
  scopeName,
  segmentNameMap,
  onRetry,
  onOpenOrder,
}) => {
  const onTimeRate = sla?.onTimeRate ?? null
  const isReady = !loading && !error
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Phiếu quá hạn" maxWidth="2xl">
      {/* Số tổng hợp đứng yên, chỉ danh sách bên dưới cuộn */}
      <div className="sticky -top-4 z-10 -mx-5 -mt-4 border-b border-slate-100 bg-white px-5 pb-3 pt-4">
        <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-2xl bg-slate-50 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Figure
            label="Đang quá hạn"
            value={isReady ? rows.length : '-'}
            unit="phiếu"
            hint={`Phạm vi: ${scopeName}`}
            className={isReady && rows.length > 0 ? 'text-red-600' : undefined}
          />
          <Figure
            label="Trễ lâu nhất"
            value={isReady && rows.length > 0 ? Math.max(...rows.map((r) => r.lateDays)) : '-'}
            unit="ngày"
          />
          <Figure
            label="Sửa chữa đúng hạn, 30 đêm gần nhất"
            value={onTimeRate === null ? '-' : `${Math.round(onTimeRate * 100)}%`}
            hint={sla ? `${sla.onTime} đúng hạn · ${sla.late} trễ · ${sla.noDueDate} không gắn hạn` : undefined}
            className={onTimeRate === null ? undefined : 'text-emerald-600'}
          />
        </div>
      </div>

      {loading ? (
        <div className="mt-3 space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <AlertCircle className="h-7 w-7 text-red-500" />
          <p className="font-semibold text-slate-700">Không tải được danh sách phiếu quá hạn</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tải lại phiếu
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <CheckCircle2 className="h-7 w-7 text-emerald-500" />
          <p className="font-semibold text-slate-700">Không có phiếu nào quá hạn</p>
        </div>
      ) : (
        <ul className="-mx-2 divide-y divide-slate-100">
          {rows.map(({ order, lateDays }) => {
            const id = order.work_order_id as string
            const segmentName = order.segment_id ? segmentNameMap[order.segment_id] || order.segment_id : ''
            const title = order.title || segmentName || id
            const dueText = `Hạn ${formatYmdToVi((order.due_date || order.scheduled_date) ?? undefined)}`
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onOpenOrder(id)}
                  title="Mở phiếu trên trang Lịch làm việc"
                  aria-label={`${title}, trễ ${lateDays} ngày, ${dueText}`}
                  className="group flex w-full items-center gap-3.5 rounded-xl px-2 py-3 text-left transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <span
                    className={`flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-xl tabular-nums ${lateTone(lateDays)}`}
                  >
                    <strong className="text-lg font-extrabold leading-none">{lateDays}</strong>
                    <span className="mt-0.5 text-[10px] font-semibold leading-none">ngày trễ</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-bold text-slate-900" title={title}>
                        {title}
                      </span>
                      <span className="mt-0.5 block truncate text-slate-500">
                        {[TASK_KIND_LABELS_VN[order.task_kind ?? ''], segmentName, order.assigned_to_name].filter(Boolean).join(' · ') || '-'}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-col sm:items-end">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          order.assigned_to ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {order.assigned_to
                          ? (order.wo_status && WO_STATUS_LABELS_VN[order.wo_status]) || '-'
                          : 'Chưa giao kỹ sư'}
                      </span>
                      <span className="text-[11.5px] text-slate-500 tabular-nums">
                        {dueText}
                        {!order.scheduled_date && ' · Chưa xếp ngày'}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-teal-600" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
