import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React from 'react'
import { CalendarPlus, CheckCircle2, Info, Send } from 'lucide-react'
import type { FaultItem } from '../../../types/faults/faults'
import { OpsCard } from '../../../components/ops/OpsCard'
import {
  getSeverityDisplay,
  getUrgentFaultDisplay,
  getWaitingDisplay,
  waitingSince,
} from '../../../utils/dashboard/dashboardDisplay'
import { adminReportLabel, isAdminHandledFault } from '../../../utils/faults/adminReport'

interface UrgentFaultsCardProps {
  faults: FaultItem[]
  /** Đã tải được danh sách sự cố ít nhất một lần */
  isLoaded: boolean
  segmentNameMap: Record<string, string>
  onCreateSchedule: (fault: FaultItem) => void
}

// Khớp thứ tự sắp xếp `unassignedFaults` ở ManagerDashboardPage
const SORT_RULE_HINT =
  'Thứ tự ưu tiên:\n1. Mức độ nghiêm trọng: Khẩn cấp → Cao → Trung bình → Thấp\n2. Cùng mức độ: sự cố chờ lâu nhất lên trước'

// Faults the manager still has to act on: schedule them or report them to the Admin
export const UrgentFaultsCard: React.FC<UrgentFaultsCardProps> = ({
  faults,
  isLoaded,
  segmentNameMap,
  onCreateSchedule,
}) => {
  const code = usePoleCode()
  // Mốc thời gian chung cho cả danh sách trong một lần render
  const now = Date.now()
  return (
    <OpsCard
      index={3}
      className="flex h-full flex-col xl:absolute xl:inset-0"
      bodyClassName="flex min-h-0 flex-1 flex-col"
      title="Cần xử lý ngay"
      description={
        faults.length > 0 ? (
          <span className="inline-flex items-center gap-1 cursor-help" title={SORT_RULE_HINT}>
            Sắp theo mức độ nghiêm trọng, rồi chờ lâu nhất
            <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </span>
        ) : (
          'Sự cố chờ bạn phân lịch hoặc báo Admin'
        )
      }
      actions={
        faults.length > 0 ? (
          <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">{faults.length}</span>
        ) : undefined
      }
    >
      {!isLoaded ? (
        <p className="py-10 text-center text-xs text-slate-500">Chưa có số liệu sự cố</p>
      ) : faults.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <CheckCircle2 className="h-9 w-9 text-emerald-500" />
          <p className="text-sm font-bold text-slate-700">Không có sự cố cần xử lý</p>
          <p className="text-xs text-slate-400">Mọi sự cố đã được giao việc hoặc đã báo Admin</p>
        </div>
      ) : (
        // Cuộn trong thẻ: xl cao theo hàng, màn hẹp giới hạn max-h; -mx-1 px-1 chừa chỗ cho hiệu ứng rê chuột
        <ul className="-mx-1 max-h-[28rem] min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden px-1 pr-2 xl:max-h-none">
          {faults.map((fault, idx) => {
            const { primaryText, secondaryText, typeLabel, typeBadgeClass } = getUrgentFaultDisplay(
              fault,
              segmentNameMap,
              code
            )
            const severity = getSeverityDisplay(fault.severity)
            const waiting = getWaitingDisplay(waitingSince(fault), now)
            const isConfirmed = fault.fault_status === 'confirmed' && !fault.needs_inspection
            // Lỗi phần cứng / mất kết nối IoT: bấm mở chi tiết để liên hệ Admin, không tạo lịch
            const isAdminFault = isAdminHandledFault(fault)
            return (
              <li
                key={fault.fault_id || idx}
                // Trần độ trễ hiện dần: danh sách không còn giới hạn 4 mục nên mục cuối không phải chờ vài giây
                style={{ '--i': Math.min(idx + 4, 12) } as React.CSSProperties}
                className="ops-rise"
              >
                <button
                  type="button"
                  onClick={() => onCreateSchedule(fault)}
                  title={
                    isAdminFault
                      ? 'Sự cố do Admin sửa: xem chi tiết và liên hệ Admin'
                      : isConfirmed
                      ? 'Tạo lịch sửa chữa ngay'
                      : 'Tạo lịch kiểm tra ngay'
                  }
                  className="group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-slate-50 py-2.5 pl-4 pr-3 text-left transition-all duration-200 hover:translate-x-1 hover:bg-white hover:shadow-ops-hover cursor-pointer"
                >
                  {/* Vạch màu theo mức độ nghiêm trọng */}
                  <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${severity.bar}`} />
                  <span className="min-w-0 flex-1">
                    {/* Thẻ hẹp thì nhãn xuống dòng, không bị bóp còn một chữ cái */}
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="max-w-full truncate text-[13px] font-bold text-slate-900">{primaryText}</span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${severity.badge}`}
                        title="Mức độ nghiêm trọng"
                      >
                        {severity.label}
                      </span>
                      <span
                        title={typeLabel}
                        className={`max-w-full truncate rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeBadgeClass}`}
                      >
                        {typeLabel}
                      </span>
                    </span>
                    <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1 text-xs text-slate-500">
                      <span
                        className={`shrink-0 font-semibold ${
                          isAdminFault ? 'text-sky-700' : isConfirmed ? 'text-emerald-700' : 'text-blue-700'
                        }`}
                      >
                        {isAdminFault ? adminReportLabel(fault) : isConfirmed ? 'Chờ sửa chữa' : 'Chờ kiểm tra'}
                      </span>
                      <span className="max-w-full truncate" title={secondaryText}>
                        · {secondaryText}
                      </span>
                      {fault.recovered_at && <span className="shrink-0 text-emerald-700">· Đã tự phục hồi</span>}
                    </span>
                  </span>
                  {waiting && (
                    <span
                      className={`shrink-0 text-xs ${waiting.isLong ? 'font-bold text-red-600' : 'text-slate-500'}`}
                      title={`${fault.confirmed_at ? 'Duyệt' : 'Phát hiện'} lúc ${new Date(waitingSince(fault) as string).toLocaleString('vi-VN')}`}
                    >
                      {waiting.text}
                    </span>
                  )}
                  {isAdminFault ? (
                    <Send className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-sky-600" />
                  ) : (
                    <CalendarPlus className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-teal-600" />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </OpsCard>
  )
}
