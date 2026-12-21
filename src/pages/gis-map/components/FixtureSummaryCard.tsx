import React from 'react'
import { ChevronRight } from 'lucide-react'
import type { ActiveFixture } from '../../../types/assets/fixtures'
import { lampCodeLabel } from '../../../utils/assets/fixtureLabel'
import { isNoWarranty } from '../../../utils/assets/fixtureWarranty'
import { formatDate } from '../../../utils/dateUtils'

type SummaryFixture = Partial<
  Pick<
    ActiveFixture,
    'lamp_code' | 'lamp_watt' | 'install_date' | 'warranty_expiry' | 'warranty_status' | 'manufacturer'
  >
>

interface Props {
  fixture: SummaryFixture
  /** Cột có hai bộ đèn (dữ liệu cũ) thì ghi công suất để phân biệt */
  showWatt: boolean
  onOpen: () => void
  disabled?: boolean
}

// Trạng thái bảo hành lấy theo backend; chỉ gắn nhãn khi cần chú ý
const WARRANTY_BADGE = {
  expiring: { label: 'Sắp hết hạn', className: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
  expired: { label: 'Hết hạn', className: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' },
} as const

/** Thông số bộ đèn trên khung cột; phần đầy đủ nằm trong popup chi tiết. */
export const FixtureSummaryCard: React.FC<Props> = ({ fixture, showWatt, onOpen, disabled }) => {
  const noWarranty = isNoWarranty(fixture)
  const status = fixture.warranty_status
  const badge = !noWarranty && (status === 'expired' || status === 'expiring') ? WARRANTY_BADGE[status] : null

  const rows: [string, React.ReactNode][] = [
    ['Mã đèn', <span className="font-mono">{lampCodeLabel(fixture.lamp_code)}</span>],
    ...(showWatt && fixture.lamp_watt ? [['Công suất', `${fixture.lamp_watt} W`] as [string, string]] : []),
    ['Ngày lắp', formatDate(fixture.install_date) || '—'],
    [
      'Bảo hành đến',
      noWarranty ? (
        'Không bảo hành'
      ) : (
        <>
          {badge && (
            <span className={`mr-1.5 px-1.5 py-px rounded text-[10.5px] font-semibold ${badge.className}`}>
              {badge.label}
            </span>
          )}
          {formatDate(fixture.warranty_expiry) || '—'}
        </>
      ),
    ],
    ['Hãng sản xuất', fixture.manufacturer || '—'],
  ]

  return (
    <div className="text-[11.5px]">
      <dl className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="text-right font-semibold text-slate-900 dark:text-white tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        aria-label={`Xem chi tiết bộ đèn ${lampCodeLabel(fixture.lamp_code)}`}
        className="mt-1 w-full min-h-9 flex items-center justify-center gap-1 rounded-lg font-semibold text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Xem chi tiết
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
