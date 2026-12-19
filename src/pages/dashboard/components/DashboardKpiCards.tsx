import React from 'react'
import { AlertTriangle, Timer, Wrench, ShieldAlert, type LucideIcon } from 'lucide-react'
import { useCountUp } from '../../../hooks/useCountUp'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../../utils/dashboard/warrantyList'
import { MAINTENANCE_SOON_DAYS } from '../../../utils/dashboard/maintenanceList'
import type { RepairSlaSummary } from '../../../utils/dashboard/repairSla'
import type { DashboardPartState } from '../../../feature/dashboard/dashboardSlice'

interface DashboardKpiCardsProps {
  /** Sự cố còn mở (detected / confirmed / in_progress) */
  openFaultKpis: {
    total: number
    detected: number
    confirmed: number
    inProgress: number
    unassigned: number
  }
  faultsPart: DashboardPartState
  warrantyPart: DashboardPartState
  /** Phiếu sửa chữa đúng hạn trong 30 đêm gần nhất; null khi đang tải hoặc tải lỗi */
  repairSla: RepairSlaSummary | null
  /** Phiếu chưa xong mọi loại và số trong đó đã quá hạn; null khi chưa tải được */
  overdueKpis: { overdue: number; open: number } | null
  overdueError: boolean
  /** Tủ điện, IoT node quá hạn hoặc đến hạn bảo dưỡng trong MAINTENANCE_SOON_DAYS ngày (cả xã) */
  maintenanceKpis: {
    overdue: number
    soon: number
    isLoaded: boolean
  }
  isSegmentFiltered?: boolean
  warrantyKpis: {
    itemsCount: number
    expiringCount: number
    expiredCount: number
  }
  onClickPendingFaults?: () => void
  onClickRepairSla?: () => void
  onClickMaintenance?: () => void
  onClickWarranty?: () => void
}

interface MeterPart {
  pct: number
  color: string
}

type Tone = 'ok' | 'bad' | 'warn'

interface KpiCardProps {
  index: number
  icon: LucideIcon
  label: string
  value: number
  display?: string
  hint: string
  tone: Tone
  parts: MeterPart[]
  title: string
  onClick?: () => void
}

const TONE: Record<Tone, { value: string; tile: string }> = {
  ok: { value: 'text-emerald-600', tile: 'bg-emerald-50 text-emerald-600' },
  bad: { value: 'text-red-600', tile: 'bg-red-50 text-red-600' },
  warn: { value: 'text-amber-600', tile: 'bg-amber-50 text-amber-600' },
}

const KpiCard: React.FC<KpiCardProps> = ({
  index,
  icon: Icon,
  label,
  value,
  display,
  hint,
  tone,
  parts,
  title,
  onClick,
}) => {
  const animated = useCountUp(value)
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      style={{ '--i': index } as React.CSSProperties}
      className="ops-rise group flex flex-col text-left bg-white rounded-[20px] shadow-ops px-5 py-[18px] cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-ops-hover active:translate-y-0"
    >
      <span
        className={`flex h-[42px] w-[42px] items-center justify-center rounded-[14px] transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 ${TONE[tone].tile}`}
      >
        <Icon className="h-5 w-5" />
      </span>
      <span className="mt-3.5 block text-[12.5px] font-semibold text-slate-500">{label}</span>
      <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
        <strong className={`text-[32px] leading-[1.15] font-extrabold tracking-tight tabular-nums ${TONE[tone].value}`}>
          {display ?? animated.toFixed(0)}
        </strong>
        <em className="not-italic text-xs font-medium text-slate-400">{hint}</em>
      </span>
      <span className="mt-auto block pt-3">
        <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          {parts.map((p, i) => (
            <span
              key={i}
              style={{ width: `${Math.max(0, Math.min(100, p.pct))}%`, backgroundColor: p.color }}
              className="ops-grow ops-shine block h-full"
            />
          ))}
        </span>
      </span>
    </button>
  )
}

export const DashboardKpiCards: React.FC<DashboardKpiCardsProps> = ({
  openFaultKpis,
  faultsPart,
  warrantyPart,
  repairSla,
  overdueKpis,
  overdueError,
  maintenanceKpis,
  isSegmentFiltered = false,
  warrantyKpis,
  onClickPendingFaults,
  onClickRepairSla,
  onClickMaintenance,
  onClickWarranty,
}) => {
  const warrantyTotal = warrantyKpis.expiredCount + warrantyKpis.expiringCount
  const pctOf = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0)
  const pendingHint = (part: DashboardPartState) => (part.failedCount > 0 ? 'Không tải được' : 'Đang tải')
  const faultTotal = openFaultKpis.total
  const maintenanceTotal = maintenanceKpis.overdue + maintenanceKpis.soon
  const maintenanceHint = maintenanceKpis.isLoaded
    ? `${maintenanceKpis.overdue} quá hạn${isSegmentFiltered ? ' · toàn xã' : ''}`
    : 'Đang tải'
  const onTimeRate = repairSla?.onTimeRate ?? null
  const overdue = overdueKpis?.overdue ?? 0
  const overdueHint = !overdueKpis
    ? overdueError
      ? 'Không tải được'
      : 'Đang tải'
    : onTimeRate === null
      ? `trên ${overdueKpis.open} phiếu chưa xong`
      : `sửa chữa đúng hạn: ${Math.round(onTimeRate * 100)}%`
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <KpiCard
        index={0}
        icon={AlertTriangle}
        label="Sự cố đang mở"
        value={faultTotal}
        display={faultsPart.isLoaded ? undefined : '-'}
        hint={
          !faultsPart.isLoaded
            ? pendingHint(faultsPart)
            : faultTotal > 0
              ? `${openFaultKpis.unassigned} chưa phân lịch`
              : 'không có sự cố'
        }
        tone={faultTotal > 0 ? 'bad' : 'ok'}
        parts={[
          { pct: pctOf(openFaultKpis.detected, faultTotal), color: '#94a3b8' },
          { pct: pctOf(openFaultKpis.confirmed, faultTotal), color: '#e5484d' },
          { pct: pctOf(openFaultKpis.inProgress, faultTotal), color: '#f5a524' },
        ]}
        title={`Chờ xác nhận ${openFaultKpis.detected} · Đã xác nhận ${openFaultKpis.confirmed} · Đang sửa ${openFaultKpis.inProgress}. Bấm để xem bảng giám sát sự cố`}
        onClick={onClickPendingFaults}
      />
      <KpiCard
        index={1}
        icon={Timer}
        label="Phiếu quá hạn"
        value={overdue}
        display={overdueKpis ? undefined : '-'}
        hint={overdueHint}
        tone={overdue > 0 ? 'bad' : 'ok'}
        parts={[
          { pct: pctOf(overdue, overdueKpis?.open ?? 0), color: '#e5484d' },
          { pct: pctOf((overdueKpis?.open ?? 0) - overdue, overdueKpis?.open ?? 0), color: '#12a37f' },
        ]}
        title={[
          overdueKpis && `Đang quá hạn ${overdue} trên ${overdueKpis.open} phiếu chưa xong (mọi loại).`,
          repairSla &&
            `Phiếu sửa chữa đã xong trong 30 đêm gần nhất: ${repairSla.onTime} đúng hạn, ${repairSla.late} trễ hạn, ${repairSla.noDueDate} không gắn hạn.`,
          'Bấm để xem các phiếu quá hạn',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={onClickRepairSla}
      />
      <KpiCard
        index={2}
        icon={Wrench}
        label={`Bảo dưỡng cần xử lý (≤ ${MAINTENANCE_SOON_DAYS} ngày)`}
        value={maintenanceTotal}
        display={maintenanceKpis.isLoaded ? undefined : '-'}
        hint={maintenanceHint}
        tone={maintenanceKpis.overdue > 0 ? 'bad' : 'warn'}
        parts={[
          { pct: pctOf(maintenanceKpis.overdue, maintenanceTotal), color: '#e5484d' },
          { pct: pctOf(maintenanceKpis.soon, maintenanceTotal), color: '#f5a524' },
        ]}
        title="Cuộn xuống bảng bảo dưỡng tủ điện, IoT node"
        onClick={onClickMaintenance}
      />
      <KpiCard
        index={3}
        icon={ShieldAlert}
        label={`Bảo hành cần xử lý (≤ ${WARRANTY_EXPIRING_WITHIN_DAYS} ngày)`}
        value={warrantyKpis.itemsCount}
        display={warrantyPart.isLoaded ? undefined : '-'}
        hint={warrantyPart.isLoaded ? `${warrantyKpis.expiredCount} quá hạn` : pendingHint(warrantyPart)}
        tone="warn"
        parts={
          warrantyTotal > 0
            ? [
                { pct: (warrantyKpis.expiredCount / warrantyTotal) * 100, color: '#e5484d' },
                { pct: (warrantyKpis.expiringCount / warrantyTotal) * 100, color: '#f5a524' },
              ]
            : []
        }
        title="Cuộn xuống bảng theo dõi bảo hành"
        onClick={onClickWarranty}
      />
    </div>
  )
}
