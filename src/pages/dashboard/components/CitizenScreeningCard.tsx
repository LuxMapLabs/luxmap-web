import { MOBILE_CARD_TABLE } from '../../../utils/ui/mobileTable'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { OpsCard } from '../../../components/ops/OpsCard'
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import type {
  CitizenScreeningOutcome,
  CitizenScreeningPole,
  CitizenScreeningSource,
  CitizenScreeningStatistics,
  CitizenScreeningVerdictCounts,
} from '../../../types/statistics/citizen-screening'
import type { CitizenPoleState } from '../../../types/common/enums'
import { formatNightOf } from '../../../utils/citizen-report/citizenReviewFormat'
import {
  DATA_SOURCE_LABELS_VN,
  SCREENING_NIGHTS,
  defaultSourceOf,
  fillNights,
  nextTopPoleSort,
  sortTopPoles,
  sourceOf,
  type TopPoleSort,
  type TopPoleSortKey,
} from '../../../utils/dashboard/citizenScreening'

interface CitizenScreeningCardProps {
  stats: CitizenScreeningStatistics | null
  loading: boolean
  selectedSegment: string
  segmentNameMap: Record<string, string>
  onOpenPole: (pole: CitizenScreeningPole) => void
}

// Thứ tự và màu của năm kết luận CV — dùng chung cho biểu đồ đêm, thanh cơ cấu và chú thích
const VERDICTS: { key: keyof CitizenScreeningVerdictCounts; label: string; hint: string; color: string }[] = [
  { key: 'cv_off', label: 'CV thấy đèn tắt', hint: 'CV thấy đèn tắt trên ảnh, chỉ là gợi ý', color: '#ef4444' },
  { key: 'cv_on', label: 'CV thấy đèn sáng', hint: 'CV thấy đèn sáng trên ảnh, chỉ là gợi ý', color: '#10b981' },
  { key: 'inconclusive', label: 'Không kết luận', hint: 'Ảnh ban ngày, không thấy bóng, hoặc ảnh mâu thuẫn', color: '#f59e0b' },
  { key: 'not_analyzed', label: 'Chưa phân tích', hint: 'CV chưa chạy xong hoặc không chạy được', color: '#94a3b8' },
  { key: 'no_photo', label: 'Không có ảnh', hint: 'Người dân không gửi ảnh', color: '#e2e8f0' },
]

const Kpi: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }> = ({
  label,
  value,
  sub,
  tone = 'text-slate-900',
}) => (
  <div className="rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] px-4 py-3 min-w-0">
    <p className="text-[11px] font-semibold text-slate-500 truncate max-md:whitespace-normal">{label}</p>
    <p className={`text-2xl font-extrabold tabular-nums leading-tight mt-1 ${tone}`}>{value}</p>
    {sub && <p className="text-[11px] text-slate-500 mt-0.5 truncate max-md:whitespace-normal">{sub}</p>}
  </div>
)

// Trạng thái hiện tại của sự cố đứng sau báo cáo đã nhận hoặc gộp (drift ST-15)
const OUTCOMES: { key: keyof CitizenScreeningOutcome; label: string; hint: string; color: string }[] = [
  { key: 'waiting', label: 'Chờ sửa', hint: 'Sự cố chưa được bắt đầu xử lý', color: '#f59e0b' },
  { key: 'in_progress', label: 'Đang sửa', hint: 'Sự cố đang được xử lý', color: '#0B72D9' },
  { key: 'resolved', label: 'Đã sửa', hint: 'Sự cố đã khắc phục hoặc đã nghiệm thu', color: '#10b981' },
  { key: 'fault_rejected', label: 'Sự cố bị bác', hint: 'Đã nhận báo cáo, sau đó sự cố bị từ chối', color: '#94a3b8' },
]

// Việc còn dang dở nhất của từng cột bị báo (drift ST-16); backend xếp ưu tiên, FE chỉ đặt nhãn
const POLE_STATES: Record<CitizenPoleState, { label: string; hint: string; className: string }> = {
  awaiting_review: { label: 'Chờ duyệt', hint: 'Còn báo cáo Quản lý chưa quyết', className: 'bg-[#eef6fd] text-[#0B72D9]' },
  no_work_order: { label: 'Chưa có phiếu', hint: 'Đã nhận sự cố nhưng chưa gắn vào phiếu nào', className: 'bg-red-50 text-red-700' },
  has_work_order: { label: 'Đã có phiếu', hint: 'Đã gắn phiếu công việc, chưa bắt đầu sửa', className: 'bg-amber-50 text-amber-700' },
  in_repair: { label: 'Đang sửa', hint: 'Sự cố đang được xử lý', className: 'bg-indigo-50 text-indigo-700' },
  repaired: { label: 'Đã sửa', hint: 'Sự cố đã khắc phục hoặc đã nghiệm thu', className: 'bg-emerald-50 text-emerald-700' },
  no_fault: { label: 'Không có sự cố', hint: 'Báo cáo bị từ chối, hoặc sự cố bị bác', className: 'bg-slate-100 text-slate-600' },
}

// Cột của bảng "Cột bị báo nhiều nhất"; `first` là chiều của lần bấm đầu
const TOP_POLE_COLUMNS: { key: TopPoleSortKey; label: string; first: 'ascending' | 'descending'; right?: boolean; hint?: string }[] = [
  { key: 'pole', label: 'Cột', first: 'ascending' },
  { key: 'segment', label: 'Tuyến', first: 'ascending' },
  { key: 'state', label: 'Tình trạng', first: 'ascending' },
  { key: 'reports', label: 'Báo cáo', first: 'descending', right: true },
  { key: 'submissions', label: 'Lượt gửi', first: 'descending', right: true },
  { key: 'contradicted', label: 'Lệch CV', first: 'descending', right: true, hint: 'Dân báo tắt, CV thấy sáng' },
  { key: 'last_night', label: 'Đêm gần nhất', first: 'descending', right: true },
]

// Bấm một dòng thì làm gì, theo tình trạng của cột
const POLE_ACTIONS: Record<CitizenPoleState, string> = {
  awaiting_review: 'Mở hàng chờ duyệt của cột này',
  no_work_order: 'Xem sự cố để tạo phiếu hoặc từ chối',
  has_work_order: 'Mở phiếu công việc',
  in_repair: 'Mở phiếu công việc',
  repaired: 'Xem sự cố đã sửa',
  no_fault: 'Xem báo cáo đã quyết của cột này',
}

// Báo cáo Quản lý đã quyết, tách khỏi các ô "đang chờ" ở trên
const DecidedStrip: React.FC<{ source: CitizenScreeningSource; onOpenTaken: () => void }> = ({ source, onOpenTaken }) => {
  const { accepted, merged, rejected } = source.by_status
  const decided = accepted + merged + rejected
  const taken = accepted + merged
  if (decided === 0) return null

  return (
    <div className="rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-xs font-bold text-slate-700">Đã xử lý {decided} báo cáo</p>
        <p className="text-[11px] text-slate-500">
          {accepted} nhận · {merged} gộp · {rejected} từ chối
        </p>
        {taken > 0 && (
          <button type="button" onClick={onOpenTaken} className="ml-auto text-[11px] font-semibold text-[#0B72D9] hover:underline">
            Xem báo cáo đã nhận
          </button>
        )}
      </div>
      {/* Backend cũ chưa trả outcome thì chỉ hiện dòng trên */}
      {taken > 0 && source.outcome && (
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
          <li className="text-[11px] text-slate-500">Sự cố của {taken} báo cáo đã nhận hoặc gộp:</li>
          {OUTCOMES.map((o) => (
            <li key={o.key} className="flex items-center gap-1.5" title={o.hint}>
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: o.color }} />
              {o.label}
              <span className="font-semibold text-slate-800 tabular-nums">{source.outcome[o.key]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Khối số liệu báo cáo QR của người dân và kết quả CV nhận diện đèn ON/OFF trên ảnh họ gửi (drift ST-14)
export const CitizenScreeningCard: React.FC<CitizenScreeningCardProps> = ({
  stats,
  loading,
  selectedSegment,
  segmentNameMap,
  onOpenPole,
}) => {
  const navigate = useNavigate()
  const code = usePoleCode()
  const [dataSource, setDataSource] = useState<string | null>(null)
  const [poleSort, setPoleSort] = useState<TopPoleSort>(null)

  // Giữ nguồn đang xem khi tải lại; nguồn đó biến mất thì quay về nguồn mặc định
  useEffect(() => {
    if (!stats?.sources.some((s) => s.data_source === dataSource)) setDataSource(defaultSourceOf(stats))
  }, [stats, dataSource])

  const source = sourceOf(stats, dataSource)
  const nights = useMemo(
    () => (stats?.from && stats?.to ? fillNights(source?.by_night ?? [], stats.from, stats.to) : []),
    [source, stats?.from, stats?.to]
  )
  const chartData = useMemo(() => nights.map((n) => ({ ...n, label: formatNightOf(n.night_of).slice(0, 5) })), [nights])

  const scope =
    selectedSegment === 'all' ? 'toàn địa bàn' : segmentNameMap[selectedSegment] || selectedSegment
  const versions = source?.artifact_versions ?? []
  const segmentLabel = (segmentId: string | null) =>
    segmentId ? segmentNameMap[segmentId] || segmentId : 'Chưa phân tuyến'
  const topPoles = sortTopPoles(
    source?.top_poles ?? [],
    poleSort,
    (p) => code(p.pole_id),
    (p) => segmentLabel(p.segment_id)
  )

  return (
    <OpsCard
      index={3}
      title="Báo cáo QR của người dân · sàng lọc bằng CV"
      description={`${SCREENING_NIGHTS} đêm gần nhất, ${scope} — CV nhận diện đèn ON/OFF trên ảnh người dân gửi, chỉ là gợi ý cho Quản lý`}
      actions={
        <>
          {stats?.sources.length === 1 && (
            <span className="text-xs font-semibold text-slate-600 bg-[#f8fafc] px-3 py-1 rounded-lg border border-[#e2e8f0]">
              Nguồn: {DATA_SOURCE_LABELS_VN[stats.sources[0].data_source] ?? stats.sources[0].data_source}
            </span>
          )}
          {stats && stats.sources.length > 1 && (
            <select
              aria-label="Nguồn dữ liệu"
              value={dataSource ?? ''}
              onChange={(e) => setDataSource(e.target.value)}
              className="text-xs font-semibold text-slate-700 bg-[#f8fafc] px-2 py-1 rounded-lg border border-[#e2e8f0]"
            >
              {stats.sources.map((s) => (
                <option key={s.data_source} value={s.data_source}>
                  {DATA_SOURCE_LABELS_VN[s.data_source] ?? s.data_source}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => navigate('/citizen-reports?status=pending')}
            className="text-xs font-semibold text-[#0B72D9] bg-[#eef6fd] hover:bg-[#dcecfb] px-3 py-1 rounded-lg transition-colors"
          >
            Mở hàng chờ duyệt
          </button>
        </>
      }
    >
      {!stats ? (
        <p className="py-10 text-center text-xs text-slate-500">
          {loading ? 'Đang tải số liệu báo cáo QR…' : 'Không tải được số liệu báo cáo QR từ máy chủ.'}
        </p>
      ) : !source ? (
        <p className="py-10 text-center text-xs text-slate-500">
          Chưa có báo cáo QR nào của người dân trong {SCREENING_NIGHTS} đêm gần nhất ({scope}).
        </p>
      ) : (
        <div className="space-y-5">
          {/* KPI */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <Kpi
              label="Báo cáo nhận được"
              value={source.reports}
              sub={`${source.submissions} lượt gửi · ${source.far_from_pole} gửi từ xa cột`}
            />
            <Kpi
              label="Đang chờ duyệt"
              value={source.by_status.pending}
              sub="Chờ Quản lý quyết định"
              tone="text-[#0B72D9]"
            />
            {/* Hai thẻ CV chỉ tính báo cáo đang chờ duyệt: việc Quản lý cần làm bây giờ */}
            <Kpi
              label="CV thấy đèn tắt"
              value={source.pending.by_verdict.cv_off}
              sub={`trong ${source.by_status.pending} báo cáo đang chờ · ${source.pending.by_verdict.no_photo} không có ảnh`}
              tone="text-red-600"
            />
            <Kpi
              label="Dân báo tắt, CV thấy sáng"
              value={source.pending.contradicted}
              sub="Đang chờ duyệt, nên xem kỹ ảnh"
              tone="text-amber-600"
            />
          </div>

          <DecidedStrip source={source} onOpenTaken={() => navigate('/citizen-reports?status=accepted,merged')} />

          <div className="grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-5">
            {/* Xu hướng theo đêm */}
            <div>
              <p className="text-xs font-bold text-slate-700 mb-2">Báo cáo theo đêm, tô theo kết luận CV</p>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#eef2f6" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} />
                    <Tooltip
                      cursor={{ fill: 'rgba(11,114,217,0.06)' }}
                      contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #e2e8f0' }}
                      labelFormatter={(_, payload) => `Đêm ${formatNightOf(payload?.[0]?.payload?.night_of)}`}
                    />
                    {VERDICTS.map((v) => (
                      <Bar key={v.key} dataKey={v.key} name={v.label} stackId="verdict" fill={v.color} maxBarSize={18} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Cơ cấu kết luận CV */}
            <div>
              <p className="text-xs font-bold text-slate-700 mb-2">
                Kết luận CV trên {source.reports} báo cáo <span className="font-normal text-slate-500">(gồm cả đã quyết)</span>
              </p>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#eaeff4] mb-3">
                {VERDICTS.map((v) => {
                  const n = source.by_verdict[v.key]
                  return n > 0 ? (
                    <span
                      key={v.key}
                      title={`${v.label}: ${n}`}
                      style={{ width: `${(n / source.reports) * 100}%`, backgroundColor: v.color }}
                      className="block h-full"
                    />
                  ) : null
                })}
              </div>
              <ul className="space-y-1.5">
                {VERDICTS.map((v) => {
                  const n = source.by_verdict[v.key]
                  return (
                    <li key={v.key} className="flex items-center gap-2 text-xs text-slate-600" title={v.hint}>
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: v.color }} />
                      <span className="truncate">{v.label}</span>
                      <span className="ml-auto font-semibold text-slate-800 tabular-nums">
                        {n} <span className="font-normal text-slate-500">({((n / source.reports) * 100).toFixed(0)}%)</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
              {source.by_verdict.not_analyzed > 0 && (
                <p className="text-[11px] text-slate-500 mt-2">
                  Báo cáo có ảnh nhưng CV chưa chạy xong hoặc không chạy được nằm ở "Chưa phân tích".
                </p>
              )}
              {versions.length > 1 && (
                <p className="text-[11px] text-amber-700 mt-1">
                  ⚠ Số liệu gộp {versions.length} phiên bản model: {versions.map((v) => `${v.artifact_version} (${v.photos} ảnh)`).join(', ')}
                </p>
              )}
            </div>
          </div>

          <div>
            {/* Cột bị báo nhiều nhất */}
            <div>
              <p className="text-xs font-bold text-slate-700 mb-2">
                Cột bị báo nhiều nhất <span className="font-normal text-slate-500">(tối đa 10)</span>
              </p>
              <table className={`w-full text-xs ${MOBILE_CARD_TABLE}`}>
                <thead>
                  <tr className="text-slate-500 text-left">
                    {TOP_POLE_COLUMNS.map((col) => {
                      const active = poleSort?.key === col.key ? poleSort : null
                      const reverse = col.first === 'ascending' ? 'descending' : 'ascending'
                      const direction = active ? (active.reversed ? reverse : col.first) : undefined
                      const Icon = direction === 'ascending' ? ChevronUp : direction ? ChevronDown : ChevronsUpDown
                      return (
                        <th
                          key={col.key}
                          aria-sort={direction}
                          title={col.hint}
                          className={`py-1.5 font-semibold ${col.right ? 'text-right' : ''}`}
                        >
                          <button
                            type="button"
                            onClick={() => setPoleSort(nextTopPoleSort(poleSort, col.key))}
                            className={`inline-flex items-center gap-1 rounded font-semibold hover:text-[#0B72D9] ${active ? 'text-[#0B72D9]' : ''}`}
                          >
                            {col.label}
                            <Icon aria-hidden className={`h-3 w-3 shrink-0 ${active ? '' : 'opacity-40'}`} />
                          </button>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody className="text-slate-700 tabular-nums">
                  {topPoles.map((p) => (
                    <tr
                      key={p.pole_id}
                      // Backend cũ chưa trả state thì dòng không bấm được
                      onClick={POLE_ACTIONS[p.state] ? () => onOpenPole(p) : undefined}
                      title={POLE_ACTIONS[p.state]}
                      className={`border-t border-[#eef2f6] ${POLE_ACTIONS[p.state] ? 'cursor-pointer hover:bg-[#f8fafc]' : ''}`}
                    >
                      <td className="py-1.5 font-semibold text-slate-800">
                        {POLE_ACTIONS[p.state] ? (
                          // Nút cho bàn phím; click nổi lên dòng nên không gắn onClick riêng
                          <button type="button" className="font-semibold text-[#0B72D9] hover:underline">
                            {code(p.pole_id)}
                          </button>
                        ) : (
                          code(p.pole_id)
                        )}
                      </td>
                      <td className="py-1.5 truncate max-w-[140px]">
                        {segmentLabel(p.segment_id)}
                      </td>
                      <td data-label="Tình trạng" className="py-1.5">
                        {/* Backend cũ chưa trả state thì hiện '-' */}
                        {POLE_STATES[p.state] ? (
                          <span
                            title={POLE_STATES[p.state].hint}
                            className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${POLE_STATES[p.state].className}`}
                          >
                            {POLE_STATES[p.state].label}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td data-label="Báo cáo" className="py-1.5 text-right font-semibold">{p.reports}</td>
                      <td data-label="Lượt gửi" className="py-1.5 text-right">{p.submissions}</td>
                      <td data-label="Lệch CV (báo tắt, CV thấy sáng)" className={`py-1.5 text-right ${p.contradicted > 0 ? 'font-semibold text-amber-600' : ''}`}>
                        {p.contradicted}
                      </td>
                      <td data-label="Đêm gần nhất" className="py-1.5 text-right">{formatNightOf(p.last_night_of)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </OpsCard>
  )
}
