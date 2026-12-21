import React from 'react'

export interface SuperiorSegmentRow {
  id: string
  name: string
  normal: number
  dim: number
  out: number
  unknown: number
}

export interface ChartPart {
  label: string
  value: number
  color: string
}

export interface ChartData {
  /** null khi phần số liệu đó chưa tải được */
  parts: ChartPart[] | null
  note?: string
}

export interface WorkOrderRow {
  label: string
  parts: ChartPart[]
}

interface SuperiorOverviewProps {
  lighting: ChartData
  /** null khi chưa tải được tình trạng chiếu sáng */
  segments: SuperiorSegmentRow[] | null
  faultStatus: ChartData
  faultType: ChartData
  faultSource: ChartData
  repair: ChartData
  workOrders: WorkOrderRow[] | null
  warranty: ChartData
  iot: ChartData
  citizen: ChartData
}

const LIGHT_COLORS = { normal: '#7CCBA2', dim: '#F2C46B', out: '#EE8B8B', unknown: '#CBD5E1' }

const CARD = 'rounded-[20px] border border-[#DCE8F3] bg-white p-5 shadow-[0_8px_24px_-14px_rgba(59,99,133,0.25)]'
const sum = (parts: ChartPart[]) => parts.reduce((total, p) => total + p.value, 0)
const describe = (parts: ChartPart[]) => parts.map((p) => `${p.label} ${p.value}`).join(', ')

const Card: React.FC<{ title: string; note?: string; children: React.ReactNode }> = ({ title, note, children }) => (
  <section aria-label={title} className={`${CARD} flex min-w-0 flex-col`}>
    <h3 className="text-[15px] font-extrabold text-slate-900">{title}</h3>
    {note && <p className="mt-0.5 text-[11px] text-slate-500">{note}</p>}
    <div className="mt-4 flex-1">{children}</div>
  </section>
)

/** Một cột trong card gộp; `note` chung đã nằm ở tiêu đề card */
const Part: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section aria-label={title} className="min-w-0 py-4 first:pt-0 last:pb-0 lg:px-6 lg:py-0 lg:first:pl-0 lg:last:pr-0">
    <h4 className="mb-3 text-xs font-bold text-slate-700">{title}</h4>
    {children}
  </section>
)

const Missing: React.FC = () => <p className="py-6 text-center text-xs text-slate-500">Chưa tải được số liệu.</p>

const Legend: React.FC<{ parts: ChartPart[]; withValue?: boolean }> = ({ parts, withValue = true }) => (
  <ul className={withValue ? 'min-w-0 flex-1 space-y-1.5' : 'flex flex-wrap gap-3'}>
    {parts.map((p) => (
      <li key={p.label} className="flex items-center gap-2 text-xs text-slate-600">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
        <span className={withValue ? 'flex-1 truncate' : ''}>{p.label}</span>
        {withValue && <strong className="tabular-nums text-slate-900">{p.value}</strong>}
      </li>
    ))}
  </ul>
)

/** Vành tròn bằng conic-gradient, ở giữa là tổng; tổng bằng 0 thì vành xám */
const Donut: React.FC<{ title: string; data: ChartData; unit: string }> = ({ title, data, unit }) => {
  const { parts } = data
  if (!parts) return <Missing />
  const total = sum(parts)
  let end = 0
  const stops = parts.map((p) => {
    const start = end
    end += total > 0 ? (p.value / total) * 100 : 0
    return `${p.color} ${start}% ${end}%`
  })
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div
        role="img"
        aria-label={`${title}: ${describe(parts)}`}
        className="relative h-28 w-28 shrink-0 rounded-full"
        style={{ background: total > 0 ? `conic-gradient(${stops.join(', ')})` : '#E4EFF8' }}
      >
        <div className="absolute inset-3.5 flex flex-col items-center justify-center rounded-full bg-white">
          <strong className="text-xl font-extrabold leading-none tabular-nums text-slate-900">{total}</strong>
          <span className="mt-0.5 text-[10px] text-slate-500">{unit}</span>
        </div>
      </div>
      <Legend parts={parts} />
    </div>
  )
}

/** Mỗi mục một thanh, dài theo giá trị lớn nhất */
const Bars: React.FC<{ parts: ChartPart[] }> = ({ parts }) => {
  const max = Math.max(1, ...parts.map((p) => p.value))
  return (
    <ul className="space-y-2">
      {parts.map((p) => (
        <li key={p.label} className="flex items-center gap-2 text-xs">
          <span className="w-24 shrink-0 truncate text-slate-600">{p.label}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#E4EFF8]">
            <span
              className="block h-full rounded-full"
              style={{ width: `${(p.value / max) * 100}%`, backgroundColor: p.color }}
            />
          </span>
          <strong className="w-8 shrink-0 text-right tabular-nums text-slate-900">{p.value}</strong>
        </li>
      ))}
    </ul>
  )
}

/** Thanh xếp chồng; `scale` là tổng ứng với toàn bộ bề ngang */
const Stacked: React.FC<{ label: string; parts: ChartPart[]; scale: number }> = ({ label, parts, scale }) => (
  <div
    role="img"
    aria-label={`${label}: ${describe(parts)}`}
    title={describe(parts)}
    className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-[#E4EFF8]"
  >
    {parts.map((p) => (
      <span key={p.label} style={{ width: `${scale > 0 ? (p.value / scale) * 100 : 0}%`, backgroundColor: p.color }} />
    ))}
  </div>
)

export const SuperiorOverview: React.FC<SuperiorOverviewProps> = ({
  lighting,
  segments,
  faultStatus,
  faultType,
  faultSource,
  repair,
  workOrders,
  warranty,
  iot,
  citizen,
}) => {
  const workScale = Math.max(1, ...(workOrders ?? []).map((row) => sum(row.parts)))
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card title="Tình trạng chiếu sáng" note={lighting.note}>
          <Donut title="Tình trạng chiếu sáng" data={lighting} unit="cột" />
        </Card>

        <Card title="Chiếu sáng theo tuyến">
          {segments === null ? (
            <Missing />
          ) : segments.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Chưa có tuyến nào.</p>
          ) : (
            <ul className="max-h-[260px] space-y-3 overflow-y-auto pr-1 custom-scrollbar">
              {segments.map((seg) => {
                const parts: ChartPart[] = [
                  { label: 'Bình thường', value: seg.normal, color: LIGHT_COLORS.normal },
                  ...(seg.dim > 0 ? [{ label: 'Sáng yếu', value: seg.dim, color: LIGHT_COLORS.dim }] : []),
                  { label: 'Mất sáng', value: seg.out, color: LIGHT_COLORS.out },
                  { label: 'Chưa quét', value: seg.unknown, color: LIGHT_COLORS.unknown },
                ]
                return (
                  <li key={seg.id}>
                    <div className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="truncate font-bold text-slate-800">{seg.name}</span>
                      <span className="shrink-0 tabular-nums text-slate-500">
                        {seg.normal}/{sum(parts)} cột bình thường
                      </span>
                    </div>
                    <Stacked label={seg.name} parts={parts} scale={sum(parts)} />
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Phân tích sự cố đang mở">
        <div className="grid grid-cols-1 divide-y divide-[#E4EFF8] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <Part title="Theo trạng thái">
            <Donut title="Sự cố theo trạng thái" data={faultStatus} unit="sự cố" />
          </Part>
          <Part title="Theo loại">{faultType.parts ? <Bars parts={faultType.parts} /> : <Missing />}</Part>
          <Part title="Theo nguồn phát hiện">
            {faultSource.parts ? <Bars parts={faultSource.parts} /> : <Missing />}
          </Part>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card title="Sửa chữa theo hạn" note={repair.note}>
          <Donut title="Sửa chữa theo hạn" data={repair} unit="phiếu" />
        </Card>
        <Card title="Phiếu công tác" note="Theo loại việc, trong 30 ngày gần nhất">
          {workOrders === null ? (
            <Missing />
          ) : (
            <>
              <ul className="space-y-3">
                {workOrders.map((row) => (
                  <li key={row.label}>
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-bold text-slate-800">{row.label}</span>
                      <span className="tabular-nums text-slate-500">{sum(row.parts)} phiếu</span>
                    </div>
                    <Stacked label={row.label} parts={row.parts} scale={workScale} />
                  </li>
                ))}
              </ul>
              <div className="mt-3">
                <Legend parts={workOrders[0]?.parts ?? []} withValue={false} />
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Bảo hành bóng đèn" note={warranty.note}>
          <Donut title="Bảo hành bóng đèn" data={warranty} unit="bóng" />
        </Card>
        <Card title="Thiết bị IoT" note={iot.note}>
          <Donut title="Thiết bị IoT" data={iot} unit="thiết bị" />
        </Card>
        <Card title="Phản ánh của người dân" note={citizen.note}>
          <Donut title="Phản ánh của người dân" data={citizen} unit="phản ánh" />
        </Card>
      </div>
    </div>
  )
}
