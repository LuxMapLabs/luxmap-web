import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { Link } from 'react-router-dom'
import { CalendarPlus, ChevronDown, Loader2 } from 'lucide-react'
import { OpsCard } from '../../../components/ops/OpsCard'
import type { SegmentFaultPlan } from '../../../utils/faults/faultyPoles'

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

type LampFaultType = 'lamp_out' | 'lamp_dim'

interface LightingStatusCardProps {
  barChartData: BarChartItem[]
  donutChartData: DonutChartItem[]
  selectedSegment: string
  segmentNameMap: Record<string, string>
  totalPoles: number
  /** Tuyến đang tải cột chưa quét để mở form tạo lịch */
  loadingUnknownSegmentId: string | null
  onScheduleUnknown: (segmentId: string) => void
  /** segment_id → việc cần làm với cột mất sáng / sáng yếu; null khi chưa tải được sự cố thì chỉ hiện số cột */
  faultPlans: Record<string, Record<LampFaultType, SegmentFaultPlan>> | null
  onFaultAction: (segmentId: string, faultType: LampFaultType, action: SegmentFaultPlan['action']) => void
  /** Cột thiếu GPS chưa gán tuyến: backend không cho lập phiếu GPS, phải gán tuyến trước */
  unassignedUnlocatedCount: number
}

const SEGMENT_PARTS: { key: 'normal' | 'dim' | 'out' | 'unknown'; label: string; color: string }[] = [
  { key: 'normal', label: 'Bình thường', color: '#10b981' },
  { key: 'dim', label: 'Sáng yếu', color: '#f59e0b' },
  { key: 'out', label: 'Mất sáng', color: '#ef4444' },
  { key: 'unknown', label: 'Chưa quét', color: '#cbd5e1' },
]

const FAULT_TONES = {
  out: { chip: 'border-red-200 bg-red-50 text-red-700', button: 'border-red-200 hover:bg-red-100' },
  dim: { chip: 'border-amber-200 bg-amber-50 text-amber-800', button: 'border-amber-200 hover:bg-amber-100' },
}

const actionLabel = (action: SegmentFaultPlan['action']): string => {
  if (action.kind === 'schedule') return `Tạo lịch ${action.poleCount} cột`
  if (action.kind === 'survey') return 'Tạo phiếu khảo sát'
  return action.workOrderIds.length > 1 ? `Xem ${action.workOrderIds.length} phiếu` : 'Xem phiếu'
}

const actionTitle = (action: SegmentFaultPlan['action']): string => {
  if (action.kind === 'schedule') return `Tạo phiếu ${action.isRepair ? 'sửa chữa' : 'kiểm tra'} cho ${action.poleCount} cột`
  if (action.kind === 'survey') return 'Có cột chưa ghi nhận sự cố, cần khảo sát để xác định cột hỏng'
  return 'Các cột này đều đã có phiếu'
}

const ORDER_MENU_WIDTH = 160

/** Nút mở phiếu: một phiếu thì mở ngay, nhiều phiếu thì hiện menu để chọn */
const OrdersButton: React.FC<{
  workOrderIds: string[]
  onOpen: (workOrderId: string) => void
  title: string
  className: string
  children: React.ReactNode
}> = ({ workOrderIds, onOpen, title, className, children }) => {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const many = workOrderIds.length > 1

  useEffect(() => {
    if (!position) return
    const close = () => setPosition(null)
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) close()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [position])

  const handleClick = () => {
    if (!many) return onOpen(workOrderIds[0])
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect || position) return setPosition(null)
    setPosition({ top: rect.bottom + 4, left: Math.max(8, Math.min(rect.left, window.innerWidth - ORDER_MENU_WIDTH - 8)) })
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title={title}
        aria-haspopup={many ? 'menu' : undefined}
        aria-expanded={many ? position !== null : undefined}
        onClick={handleClick}
        className={className}
      >
        {children}
      </button>
      {position &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: 'fixed', top: position.top, left: position.left, width: ORDER_MENU_WIDTH }}
            className="z-60 rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
          >
            {workOrderIds.map((id) => (
              <button
                key={id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setPosition(null)
                  onOpen(id)
                }}
                className="block w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Phiếu {id}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  )
}

/** Số cột mất sáng / sáng yếu và nút xử lý; tách riêng vì số cột lập lịch được có thể khác số cột đang đếm */
const FaultChip: React.FC<{
  tone: keyof typeof FAULT_TONES
  label: string
  plan?: SegmentFaultPlan
  onAction: (action: SegmentFaultPlan['action']) => void
}> = ({ tone, label, plan, onAction }) => {
  const openOrder = (workOrderId: string) => onAction({ kind: 'view', workOrderIds: [workOrderId] })
  const buttonClass = `inline-flex items-center gap-1 whitespace-nowrap border-l bg-white px-2.5 py-1 transition-colors cursor-pointer ${FAULT_TONES[tone].button}`

  return (
    <span className={`inline-flex items-stretch overflow-hidden rounded-full border font-semibold ${FAULT_TONES[tone].chip}`}>
      <span className="px-2.5 py-1">
        {label}
        {plan && plan.details.length > 0 && (
          <span className="font-normal">
            {' ('}
            {plan.details.map((detail, i) => (
              <React.Fragment key={detail}>
                {i > 0 && ', '}
                {/* Đã có nút "Xem phiếu" bên cạnh thì không làm thêm link trùng */}
                {plan.action.kind !== 'view' && detail.endsWith('đã có phiếu') && plan.scheduledOrderIds.length > 0 ? (
                  <OrdersButton
                    workOrderIds={plan.scheduledOrderIds}
                    onOpen={openOrder}
                    title="Xem phiếu đã tạo"
                    className="underline underline-offset-2 cursor-pointer hover:font-semibold"
                  >
                    {detail}
                  </OrdersButton>
                ) : (
                  detail
                )}
              </React.Fragment>
            ))}
            )
          </span>
        )}
      </span>
      {plan &&
        (plan.action.kind === 'view' ? (
          <OrdersButton
            workOrderIds={plan.action.workOrderIds}
            onOpen={openOrder}
            title={actionTitle(plan.action)}
            className={buttonClass}
          >
            {actionLabel(plan.action)}
          </OrdersButton>
        ) : (
          <button type="button" title={actionTitle(plan.action)} onClick={() => onAction(plan.action)} className={buttonClass}>
            {actionLabel(plan.action)}
            <CalendarPlus className="h-3 w-3" />
          </button>
        ))}
    </span>
  )
}

/** Số cột chưa quét của một tuyến, bấm để tạo lịch cho các cột đó */
const ScheduleChip: React.FC<{
  title: string
  loading?: boolean
  onClick: () => void
  children: React.ReactNode
}> = ({ title, loading = false, onClick, children }) => (
  <button
    type="button"
    title={title}
    disabled={loading}
    aria-busy={loading}
    onClick={onClick}
    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-600 transition-colors cursor-pointer hover:border-slate-400 hover:bg-slate-100 disabled:cursor-wait disabled:opacity-70"
  >
    {children}
    {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <CalendarPlus className="h-3 w-3" />}
  </button>
)

/** Số tuyến hiện sẵn; nhiều hơn thì bấm "Xem thêm" để thẻ không dài theo số tuyến */
const VISIBLE_SEGMENTS = 8

// Thẻ gộp: biểu đồ tròn cơ cấu toàn mạng + thanh phân bố theo từng tuyến
export const LightingStatusCard: React.FC<LightingStatusCardProps> = ({
  barChartData,
  donutChartData,
  selectedSegment,
  segmentNameMap,
  totalPoles,
  loadingUnknownSegmentId,
  onScheduleUnknown,
  faultPlans,
  onFaultAction,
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

          {/* min-w-0: để cột lưới không nở theo tên tuyến dài rồi tràn khỏi thẻ */}
          <div className="min-w-0">
            <ul className="space-y-4">
              {(showAll ? sortedSegments : sortedSegments.slice(0, VISIBLE_SEGMENTS)).map((seg, idx) => {
                const total = seg.normal + seg.dim + seg.out + seg.unknown
                return (
                  <li key={seg.id} className="group cursor-default">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-1.5">
                      <span className="max-w-full text-sm font-semibold text-slate-800 truncate transition-colors group-hover:text-teal-700">
                        {seg.fullName}
                      </span>
                      <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 text-xs text-slate-500 tabular-nums">
                        <span className="mr-0.5 shrink-0">{total} cột</span>
                        {seg.out > 0 && (
                          <FaultChip
                            tone="out"
                            label={`${seg.out} mất sáng`}
                            plan={faultPlans?.[seg.id]?.lamp_out}
                            onAction={(action) => onFaultAction(seg.id, 'lamp_out', action)}
                          />
                        )}
                        {seg.dim > 0 && (
                          <FaultChip
                            tone="dim"
                            label={`${seg.dim} sáng yếu`}
                            plan={faultPlans?.[seg.id]?.lamp_dim}
                            onAction={(action) => onFaultAction(seg.id, 'lamp_dim', action)}
                          />
                        )}
                        {seg.unknown > 0 && (
                          <ScheduleChip
                            title="Tạo lịch cập nhật cho các cột chưa quét"
                            loading={loadingUnknownSegmentId === seg.id}
                            onClick={() => onScheduleUnknown(seg.id)}
                          >
                            {seg.unknown} chưa quét
                          </ScheduleChip>
                        )}
                      </div>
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
