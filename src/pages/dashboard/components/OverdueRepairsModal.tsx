import React from 'react'
import { AlertCircle, CheckCircle2, ChevronRight, RefreshCw } from 'lucide-react'
import { Modal } from '../../../components/Modal'
import { WO_STATUS_LABELS_VN } from '../../../constants/enums'
import type { OverdueRepair, RepairSlaSummary } from '../../../utils/dashboard/repairSla'
import { formatYmdToVi } from '../../../utils/work-schedule/scheduleRules'

interface OverdueRepairsModalProps {
  isOpen: boolean
  onClose: () => void
  /** Tóm tắt 30 đêm gần nhất; null khi đang tải hoặc tải lỗi */
  sla: RepairSlaSummary | null
  rows: OverdueRepair[]
  loading: boolean
  error: boolean
  scopeName: string
  segmentNameMap: Record<string, string>
  onRetry: () => void
  onOpenOrder: (workOrderId: string) => void
}

const Figure: React.FC<{ label: string; value: string | number; className?: string }> = ({
  label,
  value,
  className = 'text-slate-900',
}) => (
  <div className="rounded-xl bg-slate-50 px-3 py-2.5">
    <strong className={`block text-xl font-extrabold leading-tight tabular-nums ${className}`}>{value}</strong>
    <span className="text-[11.5px] text-slate-500">{label}</span>
  </div>
)

export const OverdueRepairsModal: React.FC<OverdueRepairsModalProps> = ({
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
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Phiếu sửa chữa quá hạn" maxWidth="xl">
      <h4 className="mb-2 text-[13px] font-bold text-slate-900">
        {loading || error ? `Phiếu đang quá hạn, ${scopeName}` : `${rows.length} phiếu đang quá hạn, ${scopeName}`}
      </h4>
      {loading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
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
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <CheckCircle2 className="h-7 w-7 text-emerald-500" />
          <p className="font-semibold text-slate-700">Không có phiếu sửa chữa nào quá hạn</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map(({ order, lateDays }) => {
            const id = order.work_order_id as string
            const segmentName = order.segment_id ? segmentNameMap[order.segment_id] || order.segment_id : ''
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onOpenOrder(id)}
                  title="Mở phiếu trên trang Lịch làm việc"
                  className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-left transition-colors hover:border-teal-500 hover:bg-slate-50 cursor-pointer"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-slate-900">
                      {order.title || segmentName || id}
                    </span>
                    <span className="mt-0.5 block text-slate-500">
                      {[
                        segmentName,
                        order.assigned_to_name || (order.assigned_to ? '' : 'Chưa giao kỹ sư'),
                        order.assigned_to && order.wo_status ? WO_STATUS_LABELS_VN[order.wo_status] : '',
                        `Hạn\u00a0${formatYmdToVi(order.due_date ?? undefined)}`,
                        order.scheduled_date ? '' : 'Chưa xếp ngày',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">
                    Trễ {lateDays} ngày
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-teal-600" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <h4 className="mb-2 mt-5 text-[13px] font-bold text-slate-900">Phiếu đã xong trong 30 đêm gần nhất</h4>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Figure
          label="Tỷ lệ đúng hạn"
          value={onTimeRate === null ? '-' : `${Math.round(onTimeRate * 100)}%`}
          className="text-emerald-600"
        />
        <Figure label="Đúng hạn" value={sla?.onTime ?? '-'} />
        <Figure label="Trễ hạn" value={sla?.late ?? '-'} />
        <Figure label="Không gắn hạn" value={sla?.noDueDate ?? '-'} />
      </div>
    </Modal>
  )
}
