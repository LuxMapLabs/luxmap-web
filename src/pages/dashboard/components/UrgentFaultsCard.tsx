import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React from 'react'
import { AlertTriangle, CalendarPlus, CheckCircle2, Clock, Info, MapPinOff, Send } from 'lucide-react'
import type { FaultItem } from '../../../types/faults/faults'
import type { PoleListItem } from '../../../types/assets/poles'
import { OpsCard } from '../../../components/ops/OpsCard'
import {
  getSeverityDisplay,
  getUrgentFaultDisplay,
  getWaitingDisplay,
} from '../../../utils/dashboard/dashboardDisplay'
import { adminReportLabel, isAdminHandledFault } from '../../../utils/faults/adminReport'

interface UrgentFaultsCardProps {
  faults: FaultItem[]
  segmentNameMap: Record<string, string>
  onCreateSchedule: (fault: FaultItem) => void
  unlocatedPoleCount: number
  unlocatedPoles?: PoleListItem[]
  polesCapped: boolean
  onFixUnlocatedPoles: (segmentId?: string, poleIds?: string[]) => void
}

// Khớp thứ tự sắp xếp `unassignedFaults` ở ManagerDashboardPage
const SORT_RULE_HINT =
  'Thứ tự ưu tiên:\n1. Mức độ nghiêm trọng: Khẩn cấp → Cao → Trung bình → Thấp\n2. Cùng mức độ: sự cố chờ lâu nhất lên trước\n\nCột thiếu GPS nằm ở mục "Chuẩn bị dữ liệu" bên dưới, không xếp chung với sự cố.'

// Faults the manager still has to act on: schedule them or report them to the Admin
export const UrgentFaultsCard: React.FC<UrgentFaultsCardProps> = ({
  faults,
  segmentNameMap,
  onCreateSchedule,
  unlocatedPoleCount,
  unlocatedPoles = [],
  polesCapped,
  onFixUnlocatedPoles,
}) => {
  const code = usePoleCode()
  // Mốc thời gian chung cho cả danh sách trong một lần render
  const now = Date.now()
  const unlocatedGroups = React.useMemo(() => {
    if (unlocatedPoleCount <= 0) return []
    if (unlocatedPoles.length === 0) {
      return [
        {
          key: '__all__',
          segmentId: undefined as string | undefined,
          segmentLabel: 'Cần cập nhật vị trí GPS trên tuyến',
          count: unlocatedPoleCount,
          poleIds: [] as string[],
          primaryText: `${unlocatedPoleCount}${polesCapped ? '+' : ''} cột chưa có GPS`,
        },
      ]
    }

    const bySeg = new Map<string, PoleListItem[]>()
    for (const pole of unlocatedPoles) {
      const segKey = pole.segment_id || '__unassigned__'
      const list = bySeg.get(segKey) || []
      list.push(pole)
      bySeg.set(segKey, list)
    }

    return Array.from(bySeg.entries()).map(([segKey, polesInSeg], idx, arr) => {
      const segId = segKey === '__unassigned__' ? undefined : segKey
      const segmentLabel = segId
        ? segmentNameMap[segId] || segId
        : 'Cần cập nhật vị trí GPS trên tuyến'
      const poleIds = polesInSeg
        .map((p) => p.pole_id)
        .filter((id): id is string => Boolean(id))
      const count = polesInSeg.length
      const showPlus = polesCapped && arr.length === 1 && idx === 0
      const singlePoleCode =
        count === 1 && !showPlus ? polesInSeg[0].external_ref || polesInSeg[0].pole_id : null
      const primaryText = singlePoleCode
        ? `1 cột chưa có GPS • ${singlePoleCode}`
        : `${count}${showPlus ? '+' : ''} cột chưa có GPS`

      return {
        key: segKey,
        segmentId: segId,
        segmentLabel,
        count,
        poleIds,
        primaryText,
      }
    })
  }, [unlocatedPoleCount, unlocatedPoles, segmentNameMap, polesCapped])

  const totalCount = faults.length + unlocatedGroups.length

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
        totalCount > 0 ? (
          <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">{totalCount}</span>
        ) : undefined
      }
    >
      {faults.length === 0 && unlocatedGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <CheckCircle2 className="h-9 w-9 text-emerald-500" />
          <p className="text-sm font-bold text-slate-700">Không có sự cố cần xử lý</p>
          <p className="text-xs text-slate-400">Mọi sự cố đã được giao việc hoặc đã báo Admin</p>
        </div>
      ) : (
        // Cuộn trong thẻ: xl cao theo hàng, màn hẹp giới hạn max-h; -mx-1 px-1 chừa chỗ cho hiệu ứng rê chuột
        <ul className="-mx-1 max-h-[28rem] min-h-0 flex-1 space-y-2.5 overflow-y-auto overflow-x-hidden px-1 pr-2 xl:max-h-none">
          {faults.map((fault, idx) => {
            const { primaryText, secondaryText, typeLabel, typeBadgeClass } = getUrgentFaultDisplay(
              fault,
              segmentNameMap,
              code
            )
            const severity = getSeverityDisplay(fault.severity)
            const waiting = getWaitingDisplay(fault.detected_at, now)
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
                  className="group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-slate-50 p-3 pl-4 text-left transition-all duration-200 hover:translate-x-1 hover:bg-white hover:shadow-ops-hover cursor-pointer"
                >
                  {/* Vạch màu theo mức độ nghiêm trọng */}
                  <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${severity.bar}`} />
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ${severity.icon}`}
                  >
                    <AlertTriangle className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-slate-900">{primaryText}</span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${severity.badge}`}
                        title="Mức độ nghiêm trọng"
                      >
                        {severity.label}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeBadgeClass}`}
                      >
                        {typeLabel}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          isAdminFault
                            ? 'bg-sky-50 text-sky-700 border-sky-200/70'
                            : isConfirmed
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
                            : 'bg-blue-50 text-blue-700 border-blue-200/70'
                        }`}
                      >
                        {isAdminFault ? adminReportLabel(fault) : isConfirmed ? 'Chờ sửa chữa' : 'Chờ kiểm tra'}
                      </span>
                      {fault.recovered_at && (
                        <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200/70">
                          Đã tự phục hồi
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-400">
                      <span className="truncate" title={secondaryText}>
                        {secondaryText}
                      </span>
                      {waiting && (
                        <>
                          <span aria-hidden className="shrink-0">·</span>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 ${
                              waiting.isLong ? 'font-bold text-red-600' : ''
                            }`}
                            title={`Phát hiện lúc ${new Date(fault.detected_at as string).toLocaleString('vi-VN')}`}
                          >
                            <Clock className="h-3 w-3" />
                            {waiting.text}
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                  {isAdminFault ? (
                    <Send className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-sky-600" />
                  ) : (
                    <CalendarPlus className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-teal-600" />
                  )}
                </button>
              </li>
            )
          })}
          {unlocatedGroups.length > 0 && (
            <li
              style={{ '--i': Math.min(4 + faults.length, 12) } as React.CSSProperties}
              className={`ops-rise flex items-center gap-2 px-1 ${faults.length > 0 ? 'pt-2' : ''}`}
            >
              <span className="shrink-0 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                Chuẩn bị dữ liệu
              </span>
              <span aria-hidden className="h-px flex-1 bg-slate-200" />
            </li>
          )}
          {unlocatedGroups.map((group, idx) => (
            <li
              key={`unlocated-poles-${group.key}`}
              style={{ '--i': Math.min(5 + faults.length + idx, 12) } as React.CSSProperties}
              className="ops-rise"
            >
              <button
                type="button"
                onClick={() => onFixUnlocatedPoles(group.segmentId, group.poleIds)}
                className="group flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left transition-all duration-200 hover:translate-x-1 hover:bg-white hover:shadow-ops-hover cursor-pointer"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-sky-50 text-sky-600">
                  <MapPinOff className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-bold text-slate-900" title={group.primaryText}>
                      {group.primaryText}
                    </span>
                    <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold bg-sky-50 text-sky-700 border-sky-200/70">
                      Thiếu GPS
                    </span>
                  </span>
                  <span className="block truncate text-xs text-slate-400 mt-0.5" title={group.segmentLabel}>
                    {group.segmentLabel}
                  </span>
                </span>
                <CalendarPlus className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-teal-600" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </OpsCard>
  )
}
