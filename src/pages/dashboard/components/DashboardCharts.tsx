import React, { useState } from 'react'
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { OpsCard } from '../../../components/ops/OpsCard'

interface BarChartItem {
  id: string
  name: string
  fullName: string
  normal: number
  dim: number
  out: number
  unknown: number
}

interface DonutChartItem {
  name: string
  value: number
  color: string
}

interface LightingStatusCardProps {
  barChartData: BarChartItem[]
  donutChartData: DonutChartItem[]
  selectedSegment: string
  segmentNameMap: Record<string, string>
  totalPoles: number
  /** Tuyến đang mở danh sách cột chưa quét; null = đang đóng hết */
  openUnknownSegmentId: string | null
  onToggleUnknown: (segmentId: string) => void
  /** Nội dung danh sách của tuyến đang mở */
  unknownPanel: React.ReactNode
  /** Cột thiếu GPS chưa gán tuyến: backend không cho lập phiếu GPS, phải gán tuyến trước */
  unassignedUnlocatedCount: number
}

const SEGMENT_PARTS: { key: 'normal' | 'dim' | 'out' | 'unknown'; label: string; color: string }[] = [
  { key: 'normal', label: 'Bình thường', color: '#10b981' },
  { key: 'dim', label: 'Sáng yếu', color: '#f59e0b' },
  { key: 'out', label: 'Mất sáng', color: '#ef4444' },
  { key: 'unknown', label: 'Chưa quét', color: '#cbd5e1' },
]

/** Số tuyến hiện sẵn; nhiều hơn thì bấm "Xem thêm" để thẻ không dài theo số tuyến */
const VISIBLE_SEGMENTS = 8

// Thẻ gộp: biểu đồ tròn cơ cấu toàn mạng + thanh phân bố theo từng tuyến
export const LightingStatusCard: React.FC<LightingStatusCardProps> = ({
  barChartData,
  donutChartData,
  selectedSegment,
  segmentNameMap,
  totalPoles,
  openUnknownSegmentId,
  onToggleUnknown,
  unknownPanel,
  unassignedUnlocatedCount,
}) => {
  const hasData = totalPoles > 0
  // Phần đang trỏ vào: số liệu hiện ở giữa vòng tròn thay vì tooltip nổi đè lên
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  // Mặc định hiện tỷ lệ của phần đầu tiên ("Bình thường")
  const centerItem: DonutChartItem | undefined = donutChartData[hoveredIndex ?? 0]
  const pctOfTotal = (value: number) => `${((value / totalPoles) * 100).toFixed(0)}%`
  const [showAll, setShowAll] = useState(false)
  // Tuyến cần chú ý lên trước: mất sáng, rồi sáng yếu, rồi chưa quét
  const sortedSegments = [...barChartData].sort((a, b) => b.out - a.out || b.dim - a.dim || b.unknown - a.unknown)
  const hiddenSegments = sortedSegments.length - VISIBLE_SEGMENTS

  return (
    <OpsCard
      index={2}
      className="h-full"
      title="Tình trạng chiếu sáng"
      description={
        selectedSegment === 'all'
          ? 'Lần ghi nhận gần nhất của từng cột (khảo sát đêm và nghiệm thu sửa chữa), toàn mạng lưới và từng tuyến'
          : `Lần ghi nhận gần nhất của từng cột trên ${segmentNameMap[selectedSegment] || selectedSegment}`
      }
      actions={
        <span className="text-xs font-semibold text-slate-600 bg-[#f8fafc] px-3 py-1 rounded-lg border border-[#e2e8f0]">
          <strong className="text-slate-900 tabular-nums">{totalPoles}</strong> cột đèn
        </span>
      }
    >
      {hasData ? (
        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-8 items-center">
          <div>
            <div className="relative h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={76}
                    paddingAngle={3}
                    dataKey="value"
                    stroke="none"
                    cornerRadius={4}
                    animationDuration={1100}
                    onMouseEnter={(_, index) => setHoveredIndex(index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                  >
                    {donutChartData.map((entry, index) => (
                      <Cell key={`donut-cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-bold text-slate-800 leading-none tabular-nums">
                  {centerItem ? pctOfTotal(centerItem.value) : '-'}
                </span>
                <span className="text-[11px] font-medium text-slate-500 mt-1">
                  {hoveredIndex === null ? 'sáng bình thường' : centerItem?.name.toLowerCase()}
                </span>
              </div>
            </div>
            <ul className="mt-2 space-y-1.5">
              {donutChartData.map((item) => (
                <li key={item.name} className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                  <span className="ml-auto font-semibold text-slate-800 tabular-nums">
                    {item.value}{' '}
                    <span className="font-normal text-slate-500">
                      ({pctOfTotal(item.value)})
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <ul className="space-y-4">
              {(showAll ? sortedSegments : sortedSegments.slice(0, VISIBLE_SEGMENTS)).map((seg, idx) => {
                const total = seg.normal + seg.dim + seg.out + seg.unknown
                const isUnknownOpen = seg.unknown > 0 && openUnknownSegmentId === seg.id
                return (
                  <li key={seg.id} className="group cursor-default">
                    <div className="flex items-baseline justify-between gap-3 mb-1.5">
                      <span className="text-sm font-semibold text-slate-800 truncate transition-colors group-hover:text-teal-700">
                        {seg.fullName}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">
                        {total} cột
                        {seg.out > 0 && <span className="text-red-600 font-semibold"> · {seg.out} mất sáng</span>}
                        {seg.dim > 0 && <span className="text-amber-600 font-semibold"> · {seg.dim} sáng yếu</span>}
                        {seg.unknown > 0 && (
                          <>
                            {' · '}
                            <button
                              type="button"
                              aria-expanded={isUnknownOpen}
                              title="Xem các cột chưa quét và tạo lịch cập nhật"
                              onClick={() => onToggleUnknown(seg.id)}
                              className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-slate-300 px-2 py-0.5 font-semibold text-slate-600 transition-colors hover:border-teal-500 hover:text-teal-700 cursor-pointer"
                            >
                              {seg.unknown} chưa quét
                              <ChevronDown className={`h-3 w-3 transition-transform ${isUnknownOpen ? 'rotate-180' : ''}`} />
                            </button>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#eaeff4] transition-all duration-200 group-hover:h-3.5">
                      {SEGMENT_PARTS.map((part) => {
                        const n = seg[part.key]
                        if (n <= 0 || total <= 0) return null
                        return (
                          <span
                            key={part.key}
                            title={`${part.label}: ${n} cột`}
                            style={{
                              width: `${(n / total) * 100}%`,
                              backgroundColor: part.color,
                              '--i': idx + 2,
                            } as React.CSSProperties}
                            className="ops-grow ops-shine block h-full"
                          />
                        )
                      })}
                    </div>
                    {isUnknownOpen && unknownPanel}
                  </li>
                )
              })}
            </ul>
            {hiddenSegments > 0 && (
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
                className="mt-4 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-teal-700 transition-colors hover:bg-slate-100 cursor-pointer"
              >
                {showAll ? 'Thu gọn' : `Xem thêm ${hiddenSegments} tuyến`}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAll ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="py-10 text-center text-xs text-slate-500">Chưa có dữ liệu cột đèn trên phạm vi đang chọn</p>
      )}
      {unassignedUnlocatedCount > 0 && (
        <p className="mt-5 border-t border-slate-100 pt-3 text-xs text-slate-500">
          <strong className="font-semibold text-slate-700">{unassignedUnlocatedCount} cột thiếu GPS chưa gán tuyến</strong>, cần
          gán tuyến trước khi lập lịch.{' '}
          <Link to="/assets" state={{ category: 'poles' }} className="font-semibold text-teal-700 hover:underline">
            Mở Quản lý tài sản
          </Link>
        </p>
      )}
    </OpsCard>
  )
}
