import React from 'react'
import { Hourglass } from 'lucide-react'
import { formatHours, getFixtureLifetime, type LifetimeState } from '../../../../../utils/assets/fixtureLifetime'
import { formatDateTimeVN, formatDateVN } from '../../../../../utils/citizen-report/citizenReviewFormat'

interface FixtureLifetimeProps {
  ratedHours?: number | null
  onHours?: number | null
  remainingHours?: number | null
  trackedFrom?: string | null
  updatedAt?: string | null
  /** `full`: khối riêng ở chi tiết bộ đèn. `compact`: một dòng kèm thanh mảnh. */
  variant?: 'full' | 'compact'
}

const BAR_COLOR: Record<LifetimeState, string> = {
  ok: 'bg-emerald-500',
  low: 'bg-amber-500',
  over: 'bg-rose-500',
  no_rated: 'bg-slate-300',
  no_runtime: 'bg-slate-300',
}

const TEXT_COLOR: Record<LifetimeState, string> = {
  ok: 'text-slate-900 dark:text-slate-100',
  low: 'text-amber-700 dark:text-amber-400',
  over: 'text-rose-600 dark:text-rose-400',
  no_rated: 'text-slate-500 dark:text-slate-400',
  no_runtime: 'text-slate-500 dark:text-slate-400',
}

const LifetimeBar: React.FC<{ ratio: number; state: LifetimeState; thin?: boolean }> = ({ ratio, state, thin }) => (
  <div
    role="progressbar"
    aria-label="Giờ đã chạy so với tuổi thọ định mức"
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(ratio * 100)}
    className={`w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700 ${thin ? 'h-1' : 'h-2'}`}
  >
    <div className={`h-full rounded-full ${BAR_COLOR[state]}`} style={{ width: `${ratio * 100}%` }} />
  </div>
)

/** Tuổi thọ bộ đèn: giờ mạch được cấp điện so với tuổi thọ định mức. Thiếu dữ liệu thì nói rõ, không tự điền số. */
export const FixtureLifetime: React.FC<FixtureLifetimeProps> = ({
  ratedHours,
  onHours,
  remainingHours,
  trackedFrom,
  updatedAt,
  variant = 'full',
}) => {
  const { state, rated, used, remaining, usedRatio } = getFixtureLifetime(ratedHours, onHours, remainingHours)

  if (variant === 'compact') {
    if (remaining === null || rated === null || usedRatio === null) {
      return <span className="text-slate-400">-</span>
    }
    return (
      <div className="min-w-0 space-y-1">
        <div className={`font-semibold ${TEXT_COLOR[state]}`}>
          {remaining < 0
            ? `Quá tuổi thọ ${formatHours(-remaining)} giờ`
            : `Còn ${formatHours(remaining)} giờ (${Math.round((remaining / rated) * 100)}%)`}
        </div>
        <LifetimeBar ratio={usedRatio} state={state} thin />
      </div>
    )
  }

  return (
    <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 space-y-2">
      <div className="font-bold text-slate-800 dark:text-slate-200 text-xs flex items-center gap-1.5">
        <Hourglass className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <span>Tuổi thọ</span>
      </div>

      {remaining !== null && rated !== null && used !== null && usedRatio !== null ? (
        <div className="space-y-1.5">
          <p className={`text-sm font-bold ${TEXT_COLOR[state]}`}>
            {remaining < 0
              ? `Đã quá tuổi thọ ${formatHours(-remaining)} giờ`
              : `Còn khoảng ${formatHours(remaining)} giờ`}
          </p>
          <LifetimeBar ratio={usedRatio} state={state} />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Đã chạy {formatHours(used)} / {formatHours(rated)} giờ
          </p>
        </div>
      ) : (
        <div className="space-y-1 text-slate-600 dark:text-slate-300">
          {rated === null ? (
            <p>Chưa nhập tuổi thọ định mức.</p>
          ) : (
            <p>Tuổi thọ định mức: {formatHours(rated)} giờ.</p>
          )}
          {used === null ? (
            <p>Mạch của bộ đèn này chưa có dữ liệu IoT.</p>
          ) : (
            <p>Mạch đã được cấp điện {formatHours(used)} giờ.</p>
          )}
        </div>
      )}

      {used !== null && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Tính theo giờ mạch được cấp điện
          {trackedFrom ? `, từ ${formatDateVN(trackedFrom)}` : ''}.
          {updatedAt ? ` Cập nhật lúc ${formatDateTimeVN(updatedAt)}.` : ''}
        </p>
      )}
    </div>
  )
}
