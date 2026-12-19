import React from 'react'
import { AlertTriangle, Clock, Lightbulb, Wrench } from 'lucide-react'

export interface SuperiorKpi {
  label: string
  /** null khi phần số liệu đó chưa tải được: hiện '-', không hiện 0 */
  value: string | null
  note: string
}

const ICONS = [
  { Icon: Lightbulb, tone: 'bg-[#E8F6EE] text-emerald-600' },
  { Icon: AlertTriangle, tone: 'bg-[#FDECEC] text-rose-500' },
  { Icon: Clock, tone: 'bg-[#E4EFF8] text-[#4A7AA3]' },
  { Icon: Wrench, tone: 'bg-[#FDF0E4] text-[#D9895A]' },
]

/** Bốn con số tổng quan, theo thứ tự: chiếu sáng, sự cố, sửa chữa, bảo dưỡng và bảo hành */
export const SuperiorKpiGrid: React.FC<{ items: SuperiorKpi[] }> = ({ items }) => (
  <section aria-label="Chỉ số tổng quan" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
    {items.map((item, i) => {
      const { Icon, tone } = ICONS[i % ICONS.length]
      return (
        <article
          key={item.label}
          aria-label={item.label}
          style={{ '--i': i } as React.CSSProperties}
          className="ops-rise flex flex-col rounded-[20px] border border-[#DCE8F3] bg-white p-5 shadow-[0_8px_24px_-14px_rgba(59,99,133,0.25)]"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-slate-500">{item.label}</span>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
              <Icon className="h-[18px] w-[18px]" />
            </span>
          </div>
          <strong className="mt-2 text-[34px] leading-none font-extrabold tracking-tight tabular-nums text-slate-900">
            {item.value ?? '-'}
          </strong>
          <span className="mt-2 text-[12px] text-slate-500">{item.note}</span>
        </article>
      )
    })}
  </section>
)
