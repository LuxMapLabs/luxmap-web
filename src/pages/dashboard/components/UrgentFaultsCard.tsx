import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React from 'react'
import { AlertTriangle, CalendarPlus, CheckCircle2, MapPinOff } from 'lucide-react'
import type { FaultItem } from '../../../types/faults/faults'
import type { PoleListItem } from '../../../types/assets/poles'
import { OpsCard } from '../../../components/ops/OpsCard'

interface UrgentFaultsCardProps {
  faults: FaultItem[]
  segmentNameMap: Record<string, string>
  onCreateSchedule: (fault: FaultItem) => void
  unlocatedPoleCount: number
  unlocatedPoles?: PoleListItem[]
  polesCapped: boolean
  onFixUnlocatedPoles: (segmentId?: string, poleIds?: string[]) => void
}

const MAX_ITEMS = 4

// Unassigned faults card allowing quick schedule creation
function getUrgentFaultDisplay(
  fault: FaultItem,
  segmentNameMap: Record<string, string>,
  code: (poleId?: string | null) => string
) {
  const faultTypeStr = String(fault.fault_type || '').toLowerCase()
  const isOffline = faultTypeStr.includes('offline') || faultTypeStr.includes('node')
  const isVoltageAnomaly = faultTypeStr === 'voltage_anomaly'
  const isCurrentAnomaly = faultTypeStr === 'current_anomaly'
  const isIotHardware = faultTypeStr === 'iot_hardware_fault'
  const isBlackout =
    !isOffline &&
    !isVoltageAnomaly &&
    !isCurrentAnomaly &&
    !isIotHardware &&
    (faultTypeStr.includes('out') ||
      faultTypeStr.includes('blackout') ||
      faultTypeStr.includes('segment_outage'))

  const noteText = (fault.note || fault.review_note || '').trim()
  const iotMatch = noteText.match(/Thiết bị\s+(NODE-[\w-]+)\s+ở tủ\s+(CAB-[\w-]+)/i)
  const iotIdentity = [fault.origin_node_id, fault.cabinet_id].filter(Boolean).join(' • ')

  const primaryText = fault.pole_id
    ? code(fault.pole_id)
    : iotIdentity
    ? iotIdentity
    : iotMatch
    ? `${iotMatch[1]} • ${iotMatch[2]}`
    : fault.fault_id || '-'

  const hasValidSegment = Boolean(fault.segment_id && segmentNameMap[fault.segment_id])
  const secondaryText = hasValidSegment
    ? segmentNameMap[fault.segment_id!]
    : fault.segment_id || noteText || [fault.feeder_id, fault.cabinet_id].filter(Boolean).join(' · ') || '-'

  const typeLabel = isOffline
    ? 'Mất kết nối IoT'
    : isVoltageAnomaly
    ? 'Bất thường điện áp'
    : isCurrentAnomaly
    ? 'Bất thường dòng điện'
    : isIotHardware
    ? 'Lỗi phần cứng IoT'
    : isBlackout
    ? 'Mất sáng'
    : 'Sáng yếu'
  const typeBadgeClass = isOffline
    ? 'bg-purple-50 text-purple-700 border-purple-200/70'
    : isVoltageAnomaly || isCurrentAnomaly
    ? 'bg-orange-50 text-orange-700 border-orange-200/70'
    : isIotHardware
    ? 'bg-sky-50 text-sky-700 border-sky-200/70'
    : isBlackout
    ? 'bg-red-50 text-red-700 border-red-200/70'
    : 'bg-amber-50 text-amber-700 border-amber-200/70'

  return { primaryText, secondaryText, typeLabel, typeBadgeClass }
}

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

  const visibleUnlocatedGroups = unlocatedGroups.slice(0, MAX_ITEMS)
  const totalCount = faults.length + unlocatedGroups.length
  const maxFaultItems = Math.max(0, MAX_ITEMS - visibleUnlocatedGroups.length)
  const visibleFaults = faults.slice(0, maxFaultItems)
  const remainingUnlocated = unlocatedGroups.length - visibleUnlocatedGroups.length
  const remainingFaults = faults.length - visibleFaults.length

  return (
    <OpsCard
      index={3}
      className="h-full"
      title="Cần xử lý ngay"
      description="Sự cố chưa có lịch công tác"
      actions={
        totalCount > 0 ? (
          <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">{totalCount}</span>
        ) : undefined
      }
    >
      {faults.length === 0 && unlocatedGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <CheckCircle2 className="h-9 w-9 text-emerald-500" />
          <p className="text-sm font-bold text-slate-700">Không có sự cố chờ phân lịch</p>
          <p className="text-xs text-slate-400">Mọi sự cố đã được giao việc</p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {visibleUnlocatedGroups.map((group, idx) => (
            <li
              key={`unlocated-poles-${group.key}`}
              style={{ '--i': 4 + idx } as React.CSSProperties}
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
          {visibleFaults.map((fault, idx) => {
            const { primaryText, secondaryText, typeLabel, typeBadgeClass } = getUrgentFaultDisplay(
              fault,
              segmentNameMap,
              code
            )
            const isConfirmed = fault.fault_status === 'confirmed'
            return (
              <li
                key={fault.fault_id || idx}
                style={{ '--i': idx + 4 + visibleUnlocatedGroups.length } as React.CSSProperties}
                className="ops-rise"
              >
                <button
                  type="button"
                  onClick={() => onCreateSchedule(fault)}
                  title={isConfirmed ? 'Tạo lịch sửa chữa ngay' : 'Tạo lịch kiểm tra ngay'}
                  className="group flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left transition-all duration-200 hover:translate-x-1 hover:bg-white hover:shadow-ops-hover cursor-pointer"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-red-50 text-red-600">
                    <AlertTriangle className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-slate-900">{primaryText}</span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeBadgeClass}`}
                      >
                        {typeLabel}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          isConfirmed
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
                            : 'bg-blue-50 text-blue-700 border-blue-200/70'
                        }`}
                      >
                        {isConfirmed ? 'Chờ sửa chữa' : 'Chờ kiểm tra'}
                      </span>
                      {fault.recovered_at && (
                        <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200/70">
                          Đã tự phục hồi
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-slate-400 mt-0.5" title={secondaryText}>
                      {secondaryText}
                    </span>
                  </span>
                  <CalendarPlus className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-teal-600" />
                </button>
              </li>
            )
          })}
          {(remainingFaults > 0 || remainingUnlocated > 0) && (
            <li className="pt-1 text-center text-xs text-slate-400">
              và {remainingFaults + remainingUnlocated} mục khác cần xử lý
            </li>
          )}
        </ul>
      )}
    </OpsCard>
  )
}
