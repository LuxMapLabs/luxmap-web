import React from 'react'
import { X } from 'lucide-react'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import {
  faultStatusLabel,
  faultTypeLabel,
  formatDateTimeVN,
  severityLabel,
} from '../../../utils/citizen-report/citizenReviewFormat'
import type { FaultItem } from '../../../types/faults/faults'

/** Cột có nhiều sự cố cùng tình trạng: chọn một để mở. */
export const CitizenPoleFaultPicker: React.FC<{
  faults: FaultItem[]
  onPick: (fault: FaultItem) => void
  onClose: () => void
}> = ({ faults, onPick, onClose }) => {
  const code = usePoleCode()
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
      <div role="dialog" aria-label="Chọn sự cố" className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-extrabold text-sm text-slate-900">
            Cột {code(faults[0]?.pole_id)} có {faults.length} sự cố
          </h4>
          <button type="button" aria-label="Đóng" onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <ul className="space-y-1.5 max-h-80 overflow-y-auto">
          {faults.map((f) => (
            <li key={f.fault_id}>
              <button
                type="button"
                onClick={() => onPick(f)}
                className="w-full text-left rounded-xl border border-slate-200 px-3 py-2 text-xs hover:bg-[#eef6fd]"
              >
                <span className="font-semibold text-slate-800">
                  {faultTypeLabel(f.fault_type)} · {severityLabel(f.severity)}
                </span>
                <span className="block text-[11px] text-slate-500">
                  {f.fault_id} · {faultStatusLabel(f.fault_status)} · {formatDateTimeVN(f.detected_at)}
                  {f.work_order_id ? ` · ${f.work_order_id}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
