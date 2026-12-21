import { useId } from 'react'
import { AlertTriangle, Info, MapPin, Trash2, User, Zap } from 'lucide-react'
import { DatePicker } from '../../../components/DatePicker'
import { OpsSelect, type OpsSelectOption } from '../../../components/ops/OpsSelect'
import type { DispatchProposal } from '../../../types/workorders/orders'
import { parseDate } from '../../../utils/dateUtils'
import {
  DISPATCH_DAILY_QUOTA,
  DISPATCH_KIND_META,
  dispatchUnassignedReasonLabel,
  type DispatchTaskKind,
} from '../../../utils/work-schedule/autoDispatch'

export type ProposalEdit = Pick<DispatchProposal, 'scheduled_date' | 'due_date' | 'assigned_to' | 'assigned_to_name' | 'note'>

interface AutoDispatchProposalRowProps {
  proposal: DispatchProposal
  label: string
  index: number
  cabinetCode: string
  selected: boolean
  busy: boolean
  recoveredCount: number
  dailyLoad: number
  minDate: Date
  getEngineerOptions: () => OpsSelectOption[]
  poleCode: (id: string) => string
  onToggle: () => void
  onRemove: () => void
  onViewFaults: () => void
  onDateChange: (date: Date | null) => void
  onAssigneeChange: (id: string) => void
  onUpdate: (patch: ProposalEdit) => void
}

const severityLabels = {
  critical: '🚨 Nghiêm trọng',
  high: '⚠️ Ưu tiên cao',
  medium: 'ℹ️ Tiêu chuẩn',
  low: 'ℹ️ Tiêu chuẩn',
}

export function AutoDispatchProposalRow({
  proposal,
  label,
  index,
  cabinetCode,
  selected,
  busy,
  recoveredCount,
  dailyLoad,
  minDate,
  getEngineerOptions,
  poleCode,
  onToggle,
  onRemove,
  onViewFaults,
  onDateChange,
  onAssigneeChange,
  onUpdate,
}: AutoDispatchProposalRowProps) {
  const isGps = proposal.task_kind === 'pole_gps_update'
  const engineerOptions = getEngineerOptions()
  const severity = proposal.max_severity
  const overQuota = dailyLoad > DISPATCH_DAILY_QUOTA
  const date = parseDate(proposal.scheduled_date || '')
  const poleCount = proposal.pole_ids?.length || proposal.pole_count || 0
  const accent = isGps ? 'border-l-violet-400'
    : severity === 'critical' ? 'border-l-rose-500'
    : severity === 'high' ? 'border-l-amber-400' : 'border-l-sky-400'
  const severityColor = severity === 'critical' ? 'border-rose-200 bg-rose-50 text-rose-700'
    : severity === 'high' ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-blue-200 bg-blue-50 text-blue-700'
  const kindMeta = DISPATCH_KIND_META[(proposal.task_kind || 'inspection') as DispatchTaskKind]
  const checkboxId = useId()
  const faultCount = proposal.fault_ids?.length ?? 0
  const isIotOnly = !(proposal.pole_ids?.length) && Boolean(proposal.cabinet_id && !proposal.segment_id) && faultCount > 0
  const faultChip = isIotOnly ? `Sự cố IoT • ${faultCount} lỗi` : `${poleCount} cột • ${faultCount} lỗi`

  return (
    <article className={`rounded-xl border border-l-4 ${accent} ${selected ? 'border-teal-200 bg-white' : 'border-slate-200 bg-slate-50'}`}>
      <fieldset disabled={busy} className="min-w-0">
        <div className="flex flex-col gap-2.5 px-4 pt-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <input
                id={checkboxId}
                type="checkbox"
                checked={selected}
                onChange={onToggle}
                aria-label={`Chọn ca ${label}`}
                className="size-4 shrink-0 cursor-pointer rounded accent-teal-600"
              />
              <span className="text-[11px] font-bold tabular-nums text-slate-400">#{index}</span>
              {kindMeta && (
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${kindMeta.badgeClass}`}>
                  {kindMeta.label}
                </span>
              )}
              <label htmlFor={checkboxId} className="cursor-pointer text-sm font-bold text-slate-900">
                {label}
              </label>
              {proposal.segment_name || proposal.segment_id ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                  <MapPin className="size-3 text-slate-500" aria-hidden />
                  {proposal.segment_name || proposal.segment_id}
                </span>
              ) : cabinetCode ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  <Zap className="size-3 text-indigo-500" aria-hidden />
                  Tủ {cabinetCode}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Loại bỏ ca ${label}`}
              title="Loại bỏ ca"
              className="shrink-0 cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {severity && (
              <span className={`rounded-full border px-2.5 py-0.5 font-bold ${severityColor}`}>{severityLabels[severity]}</span>
            )}
            {isGps ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 font-bold text-violet-700">
                <MapPin className="size-3.5" aria-hidden />
                {poleCount} cột cần định vị
              </span>
            ) : (
              <button
                type="button"
                onClick={onViewFaults}
                aria-label={`Xem ${faultCount} lỗi của ca ${label}`}
                title="Bấm để xem chi tiết danh sách lỗi trong ca này"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-100 px-2.5 py-1 font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
              >
                {faultChip}
                <Info className="size-3.5 text-slate-400" aria-hidden />
              </button>
            )}
            {overQuota && (
              <span
                className="inline-flex items-center gap-1 font-semibold text-amber-700"
                role="img"
                aria-label={`${dailyLoad} ca đề xuất trong ngày, vượt gợi ý ${DISPATCH_DAILY_QUOTA} ca`}
              >
                <AlertTriangle className="size-3.5" aria-hidden />
                Vượt gợi ý {DISPATCH_DAILY_QUOTA} ca/ngày
              </span>
            )}
          </div>
        </div>

        {recoveredCount > 0 && (
          <p className="px-4 pt-2 text-[11px] font-semibold text-emerald-700">
            {recoveredCount} sự cố đã tự phục hồi
          </p>
        )}

        <div className={`space-y-3 px-4 pb-4 pt-3 ${busy ? 'pointer-events-none' : ''}`}>
          {(proposal.pole_ids?.length ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500">Các cột</span>
              {proposal.pole_ids?.map((poleId) => (
                <span key={poleId} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                  {poleCode(poleId)}
                </span>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePicker
              label="Ngày thực hiện"
              value={date}
              onChange={onDateChange}
              minDate={minDate}
              clearable={false}
              className="py-1!"
              fullWidth
              placeholder="Chọn ngày thực hiện"
            />
            <div>
              <p className="mb-1.5 text-xs font-bold text-slate-700">Kỹ sư phụ trách</p>
              <OpsSelect
                value={proposal.assigned_to || ''}
                onChange={onAssigneeChange}
                options={engineerOptions}
                icon={engineerOptions.find((option) => option.value === (proposal.assigned_to || ''))?.icon || <User className="size-3.5" />}
                ariaLabel="Kỹ sư phụ trách"
                triggerClassName="w-full min-h-[42px]!"
                portal
                showTriggerBadge={false}
              />
              {!proposal.assigned_to && (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                  {dispatchUnassignedReasonLabel(proposal.unassigned_reason)}
                </p>
              )}
              {overQuota && (
                <p className="mt-1 text-[11px] font-medium text-amber-700">
                  Kỹ sư có {dailyLoad} ca đề xuất trong ngày, vượt mức gợi ý {DISPATCH_DAILY_QUOTA} ca.
                </p>
              )}
            </div>
          </div>
          <label className="block text-xs font-bold text-slate-700">
            Ghi chú cho kỹ sư
            <textarea
              rows={2}
              value={proposal.note || ''}
              placeholder="Ghi chú cho kỹ sư..."
              onChange={(event) => onUpdate({ note: event.target.value })}
              className="mt-1.5 block min-h-12 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium leading-relaxed outline-none focus:border-teal-500 focus:bg-white"
            />
          </label>
        </div>
      </fieldset>
    </article>
  )
}
