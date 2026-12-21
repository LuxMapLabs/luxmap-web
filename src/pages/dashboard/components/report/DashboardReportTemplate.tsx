import React from 'react'
import luxmapMark from '../../../../assets/images/luxmap-mark.svg'
import type { FaultItem } from '../../../../types/faults/faults'
import type { CitizenScreeningSource } from '../../../../types/statistics/citizen-screening'
import { usePoleCode } from '../../../../hooks/assets/usePoleCode'
import { getUrgentFaultDisplay } from '../../../../utils/dashboard/dashboardDisplay'
import { formatNightOf, severityLabel } from '../../../../utils/citizen-report/citizenReviewFormat'
import { DATA_SOURCE_LABELS_VN, formatRate } from '../../../../utils/dashboard/citizenScreening'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../../../utils/dashboard/warrantyList'
import { MAINTENANCE_SOON_DAYS } from '../../../../utils/dashboard/maintenanceList'
import type { RepairSlaSummary } from '../../../../utils/dashboard/repairSla'
import { TASK_KIND_LABELS_VN, type OverdueOrder } from '../../../../utils/dashboard/overdueOrders'
import { formatYmdToVi } from '../../../../utils/work-schedule/scheduleRules'
import type { PeriodFaultSummary, ReportPeriod } from '../../../../utils/dashboard/reportPeriod'

export interface DashboardReportSegmentRow {
  id: string
  name: string
  poleCount: number
  normal: number
  dim: number
  out: number
  unknown: number
  /** Cột chưa có tọa độ GPS, kể cả cột đang có phiếu cập nhật vị trí */
  missingGps: number
}

export interface DashboardReportData {
  communeName: string
  scopeLabel: string
  preparedBy: string
  generatedAt: Date
  /** Kỳ báo cáo; null khi khoảng tùy chọn chưa hợp lệ */
  period: ReportPeriod | null
  /** Sự cố phát hiện trong kỳ; null khi chưa tải được */
  periodFaults: PeriodFaultSummary | null
  /** Phần chưa từng tải được: in dấu gạch và ghi rõ, không in số 0 */
  missing: { lighting: boolean; faults: boolean; unlocated: boolean; iot: boolean; warranty: boolean }
  /** Phần đang dùng số cũ vì lượt làm mới gần nhất bị lỗi */
  staleLabels: string[]
  lighting: { totalPoles: number; normal: number; dim: number; out: number; unknown: number }
  segments: DashboardReportSegmentRow[]
  /** Chỉ tính sự cố còn mở */
  faults: {
    total: number
    detected: number
    confirmed: number
    inProgress: number
    unassigned: number
    blackout: number
    dim: number
    offline: number
  }
  urgentFaults: FaultItem[]
  unlocatedPoleCount: number
  /** Danh sách cột thiếu GPS bị cắt ở giới hạn tải: các số cột thiếu GPS là mức tối thiểu */
  unlocatedPolesCapped: boolean
  /** Tủ, node không gắn theo tuyến nên luôn là số toàn xã; null khi chưa tải được */
  maintenance: { overdue: number; soon: number; isWholeCommune: boolean } | null
  /** Phiếu đã xong trong kỳ; null khi chưa tải được */
  repairSla: RepairSlaSummary | null
  /** Phiếu quá hạn, trễ lâu nhất trước; null khi chưa tải được */
  overdueOrders: { total: number; byKind: { label: string; count: number }[]; rows: OverdueOrder[] } | null
  warranty: { total: number; expired: number; expiring: number }
  iot: { total: number; normal: number; anomaly: number; stale: number; nodata: number }
  citizen: { from: string | null; to: string | null; source: CitizenScreeningSource | null } | null
  segmentNameMap: Record<string, string>
}

/** Khổ A4 ở 96 dpi. Mọi màu viết hex inline: html2canvas không đọc được màu oklch của Tailwind v4. */
export const REPORT_PAGE_WIDTH_PX = 794
const SEGMENT_ROWS_PER_BLOCK = 20
export const URGENT_FAULTS_IN_REPORT = 10
export const OVERDUE_ORDERS_IN_REPORT = 10

const C = {
  text: '#0f172a',
  muted: '#64748b',
  faint: '#94a3b8',
  border: '#e5e7eb',
  soft: '#f5f8fc',
  brand: '#0b72d9',
  normal: '#16a34a',
  dim: '#d97706',
  out: '#dc2626',
  unknown: '#cbd5e1',
}

const LIGHTING_PARTS = [
  { key: 'normal', label: 'Bình thường', color: C.normal },
  { key: 'dim', label: 'Sáng yếu', color: C.dim },
  { key: 'out', label: 'Mất sáng', color: C.out },
  { key: 'unknown', label: 'Chưa quét', color: C.unknown },
] as const

type LightingCounts = Record<(typeof LIGHTING_PARTS)[number]['key'], number>

const SEVERITY_COLORS: Record<string, string> = { critical: C.out, high: C.out, medium: C.dim, low: C.muted }

const dateTimeVN = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const pct = (part: number, total: number): string =>
  total > 0 ? `${((part / total) * 100).toFixed(1).replace(/\.0$/, '')}%` : '-'

const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

const MISSING_LABELS: [keyof DashboardReportData['missing'], string][] = [
  ['lighting', 'tình trạng chiếu sáng'],
  ['faults', 'sự cố'],
  ['unlocated', 'cột chưa có GPS'],
  ['iot', 'thiết bị IoT'],
  ['warranty', 'bảo hành'],
]

/** Câu tóm tắt cho người đọc báo cáo; chỉ diễn đạt lại số đã có, không suy thêm */
const buildHighlights = (data: DashboardReportData, segmentLabel: (s: DashboardReportSegmentRow) => string) => {
  const { lighting, faults, warranty, iot, urgentFaults, overdueOrders, maintenance } = data
  const items: { color: string; text: string }[] = []

  const missingLabels = MISSING_LABELS.filter(([key]) => data.missing[key]).map(([, label]) => label)
  if (missingLabels.length > 0) {
    items.push({ color: C.out, text: `Chưa tải được số liệu: ${missingLabels.join(', ')}. Báo cáo này chưa đầy đủ.` })
  }
  if (lighting.out > 0) {
    const worst = data.segments.filter((s) => s.out > 0).sort((a, b) => b.out - a.out)
    const names = worst.slice(0, 3).map((s) => `${segmentLabel(s)} (${s.out})`)
    const where = names.length ? `, tại ${names.join(', ')}${worst.length > 3 ? '…' : ''}` : ''
    items.push({ color: C.out, text: `${lighting.out} cột mất sáng${where}.` })
  }
  if (lighting.dim > 0) items.push({ color: C.dim, text: `${lighting.dim} cột sáng yếu.` })
  if (faults.unassigned > 0) {
    const severe = urgentFaults.filter((f) => f.severity === 'critical' || f.severity === 'high').length
    // urgentFaults đã xếp theo mức độ và bị cắt ở 10: đầy cả 10 thì còn có thể nhiều hơn
    const atLeast = severe === URGENT_FAULTS_IN_REPORT && faults.unassigned > severe ? 'ít nhất ' : ''
    const severeText = severe > 0 ? `, trong đó ${atLeast}${severe} sự cố mức cao trở lên` : ''
    items.push({
      color: C.out,
      text: `${faults.unassigned}/${faults.total} sự cố đang mở chưa phân lịch xử lý${severeText}.`,
    })
  }
  if (overdueOrders && overdueOrders.total > 0) {
    const kinds = overdueOrders.byKind.map((k) => `${k.count} ${k.label.toLowerCase()}`).join(', ')
    items.push({
      color: C.out,
      text: `${overdueOrders.total} phiếu quá hạn (${kinds}), trễ lâu nhất ${overdueOrders.rows[0].lateDays} ngày.`,
    })
  }
  if (lighting.unknown > 0) {
    items.push({ color: C.faint, text: `${lighting.unknown} cột chưa quét, chưa kết luận được tình trạng.` })
  }
  if (data.unlocatedPoleCount > 0) {
    const atLeast = data.unlocatedPolesCapped ? 'Ít nhất ' : ''
    items.push({ color: C.faint, text: `${atLeast}${data.unlocatedPoleCount} cột chưa có tọa độ GPS.` })
  }
  if (maintenance && maintenance.overdue > 0) {
    const scope = maintenance.isWholeCommune ? ' (tính toàn xã)' : ''
    items.push({ color: C.dim, text: `${maintenance.overdue} thiết bị (tủ điện hoặc bộ điều khiển IoT) quá hạn bảo dưỡng${scope}.` })
  }
  if (warranty.expired > 0) items.push({ color: C.dim, text: `${warranty.expired} bóng đèn đã hết bảo hành.` })
  if (iot.anomaly + iot.stale > 0) {
    items.push({
      color: C.dim,
      text: `${iot.anomaly + iot.stale}/${iot.total} thiết bị IoT có cảnh báo hoặc quá hạn gửi dữ liệu.`,
    })
  }
  return items
}

/** Câu chốt ở đầu báo cáo; chỉ ghép lại số đã có. null khi chưa có cột nào để nói */
const buildConclusion = ({ missing, lighting, faults, overdueOrders }: DashboardReportData): string | null => {
  if (missing.lighting || missing.faults || !overdueOrders) return 'Chưa đủ số liệu để kết luận.'
  if (lighting.totalPoles === 0) return null

  const lamps = [
    lighting.out > 0 && `${lighting.out} cột mất sáng`,
    lighting.dim > 0 && `${lighting.dim} cột sáng yếu`,
    lighting.unknown > 0 && `${lighting.unknown} cột chưa quét`,
  ].filter(Boolean)
  const backlog = [
    overdueOrders.total > 0 && `${overdueOrders.total} phiếu quá hạn`,
    faults.unassigned > 0 && `${faults.unassigned} sự cố chưa phân lịch xử lý`,
  ].filter(Boolean)

  const lampText = lamps.length ? `${lamps.join(', ')}.` : `Cả ${lighting.totalPoles} cột sáng bình thường.`
  const backlogText = backlog.length
    ? `Còn tồn đọng ${backlog.join(' và ')}.`
    : 'Không có phiếu quá hạn hay sự cố chờ phân lịch.'
  return `${lampText} ${backlogText}`
}

const block: React.CSSProperties = { padding: '2px 0 14px', background: '#ffffff' }
const sectionTitle: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 700,
  color: C.text,
  margin: '0 0 8px',
}
const th: React.CSSProperties = {
  color: C.muted,
  fontWeight: 600,
  fontSize: 10,
  textAlign: 'left',
  padding: '0 8px 6px',
  borderBottom: `1.5px solid ${C.text}`,
  verticalAlign: 'bottom',
}
const td: React.CSSProperties = {
  fontSize: 11,
  color: C.text,
  padding: '6px 8px',
  borderBottom: `1px solid ${C.border}`,
  verticalAlign: 'middle',
}
const thNum: React.CSSProperties = { ...th, textAlign: 'right' }
const num: React.CSSProperties = { ...td, textAlign: 'right' }

/** Chỉ tô màu số cảnh báo khi khác 0, để số 0 không làm rối mắt */
const alertColor = (value: number, color: string): string => (value > 0 ? color : C.text)

/** Ô số trong bảng: 0 làm mờ, khác 0 mà là cảnh báo thì tô màu và in đậm */
const countCell = (value: number, color?: string): React.CSSProperties => ({
  ...num,
  color: value === 0 ? C.faint : (color ?? C.text),
  fontWeight: value > 0 && color ? 700 : 400,
})

const LightingBar: React.FC<{ counts: LightingCounts; total: number; height: number }> = ({
  counts,
  total,
  height,
}) => (
  <div style={{ display: 'flex', height, borderRadius: height / 2, overflow: 'hidden', background: C.border }}>
    {total > 0 &&
      LIGHTING_PARTS.map((part) =>
        counts[part.key] > 0 ? (
          <div key={part.key} style={{ width: `${(counts[part.key] / total) * 100}%`, background: part.color }} />
        ) : null
      )}
  </div>
)

interface StatRow {
  label: string
  value: React.ReactNode
  color?: string
  sub?: string
  strong?: boolean
}

/** Một nhóm số liệu dạng danh sách nhãn - số, dễ đọc khi in hơn dãy ô nhỏ */
const StatList: React.FC<{ title: string; rows: StatRow[]; missing?: boolean }> = ({ title, rows, missing = false }) => (
  <div style={{ flex: 1, minWidth: 0 }}>
    <div
      style={{ fontSize: 11, fontWeight: 700, color: C.brand, paddingBottom: 5, borderBottom: `1.5px solid ${C.text}` }}
    >
      {title}
    </div>
    {rows.map((row) => (
      <div
        key={row.label}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 8,
          padding: '5px 4px 5px 0', // html2canvas cắt mất nửa chữ số nếu sát mép khối
          borderBottom: `1px solid ${C.border}`,
          fontSize: 11,
        }}
      >
        <span style={{ color: row.strong ? C.text : C.muted, fontWeight: row.strong ? 700 : 400 }}>
          {row.label}
          {row.sub && <span style={{ color: C.muted, fontWeight: 400 }}> ({row.sub})</span>}
        </span>
        <span style={{ fontWeight: 700, color: (!missing && row.color) || C.text, fontSize: row.strong ? 13 : 11 }}>
          {missing ? '-' : row.value}
        </span>
      </div>
    ))}
  </div>
)

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p style={{ fontSize: 11, color: C.muted, margin: '4px 0 8px' }}>{children}</p>
)

/**
 * Mẫu báo cáo A4 dựng từ số liệu dashboard Quản lý. Mỗi `data-pdf-block` được chụp riêng
 * (xem `renderBlocksToPdfBlob`), nên một khối không bao giờ bị cắt giữa hai trang.
 */
export const DashboardReportTemplate = React.forwardRef<HTMLDivElement, { data: DashboardReportData }>(
  ({ data }, ref) => {
    const code = usePoleCode()
    const { lighting, faults, warranty, iot, citizen, maintenance, repairSla, overdueOrders } = data
    const source = citizen?.source ?? null
    const { periodFaults } = data
    const periodText = data.period
      ? `${formatNightOf(data.period.from)} đến ${formatNightOf(data.period.to)}`
      : '-'

    // Tuyến trùng tên thì ghi thêm mã để người đọc phân biệt được
    const duplicated = new Set(
      data.segments.map((s) => s.name).filter((name, i, names) => names.indexOf(name) !== i)
    )
    const segmentLabel = (s: DashboardReportSegmentRow) =>
      duplicated.has(s.name) ? `${s.name} (${s.id})` : s.name || '-'
    // Tuyến có vấn đề lên đầu
    const segmentChunks = chunk(
      [...data.segments].sort((a, b) => b.out - a.out || b.dim - a.dim || b.unknown - a.unknown),
      SEGMENT_ROWS_PER_BLOCK
    )
    const highlights = buildHighlights(data, segmentLabel)
    const conclusion = buildConclusion(data)
    // Cột phụ toàn số 0 thì ẩn; vẫn giữ khi chưa tải được hoặc danh sách bị cắt, vì lúc đó 0 chưa chắc là 0
    const showUnknown = data.segments.some((s) => s.unknown > 0)
    const showMissingGps =
      data.missing.unlocated || data.unlocatedPolesCapped || data.segments.some((s) => s.missingGps > 0)

    return (
      <div
        ref={ref}
        style={{
          width: REPORT_PAGE_WIDTH_PX,
          boxSizing: 'border-box',
          padding: '0 24px',
          background: '#ffffff',
          color: C.text,
          fontFamily: "'Segoe UI', Arial, sans-serif",
          lineHeight: 1.4,
        }}
      >
        {/* 1. Đầu trang + tóm tắt + tình trạng chiếu sáng */}
        <div data-pdf-block style={block}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <img src={luxmapMark} alt="" width={23} height={26} />
              <span style={{ fontSize: 15, fontWeight: 800, color: C.brand }}>LuxMap</span>
            </span>
            <span style={{ fontSize: 10, color: C.muted }}>
              Xuất lúc {dateTimeVN.format(data.generatedAt)} (giờ Việt Nam)
            </span>
          </div>
          <div style={{ height: 3, background: C.brand, margin: '8px 0 14px' }} />
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 4px', color: C.text }}>
            BÁO CÁO TÌNH TRẠNG CHIẾU SÁNG
          </h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 11, marginBottom: 14 }}>
            {[
              ['Địa bàn', data.communeName || '-'],
              ['Phạm vi', data.scopeLabel],
              ['Kỳ báo cáo', periodText],
              ['Người lập', data.preparedBy || '-'],
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', gap: 5 }}>
                <span style={{ color: C.muted }}>{label}:</span>
                <span style={{ fontWeight: 700 }}>{value}</span>
              </div>
            ))}
          </div>

          <p style={{ fontSize: 10, color: C.muted, margin: '-6px 0 12px' }}>
            Sự cố phát hiện, phiếu sửa chữa đã xong và báo cáo QR tính theo kỳ báo cáo. Các số còn lại là số tại thời
            điểm xuất.
          </p>

          {conclusion && (
            <div
              style={{ borderLeft: `4px solid ${C.brand}`, padding: '2px 0 2px 10px', fontSize: 13, marginBottom: 12 }}
            >
              <span style={{ fontWeight: 700 }}>Kết luận: </span>
              {conclusion}
            </div>
          )}

          <div style={{ display: 'flex', background: C.soft, borderRadius: 10, padding: '14px 18px', gap: 20 }}>
            <div style={{ width: 180, borderRight: `1px solid ${C.unknown}` }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: C.brand, lineHeight: 1.15 }}>
                {pct(lighting.normal, lighting.totalPoles)}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>cột sáng bình thường</div>
              <div style={{ fontSize: 11, color: C.muted }}>
                {data.missing.lighting ? 'Chưa tải được số liệu' : `${lighting.normal} trên ${lighting.totalPoles} cột`}
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Điểm cần chú ý</div>
              {highlights.length === 0 ? (
                <div style={{ fontSize: 11, color: C.muted }}>Không có mục nào cần chú ý.</div>
              ) : (
                highlights.map((item) => (
                  <div key={item.text} style={{ display: 'flex', gap: 8, fontSize: 11, marginBottom: 4 }}>
                    <div
                      style={{ width: 6, height: 6, borderRadius: 3, background: item.color, marginTop: 5, flexShrink: 0 }}
                    />
                    <div>{item.text}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <h2 style={{ ...sectionTitle, margin: '18px 0 8px' }}>1. Tình trạng chiếu sáng</h2>
          {lighting.totalPoles > 0 ? (
            <>
              <LightingBar counts={lighting} total={lighting.totalPoles} height={14} />
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 11 }}>
                {LIGHTING_PARTS.filter((part) => part.key !== 'dim' || lighting.dim > 0).map((part) => (
                  <div key={part.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ width: 9, height: 9, borderRadius: 2, background: part.color }} />
                    <span style={{ color: C.muted }}>{part.label}</span>
                    <span style={{ fontWeight: 700 }}>{lighting[part.key]}</span>
                    <span style={{ color: C.muted }}>({pct(lighting[part.key], lighting.totalPoles)})</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <Empty>
              {data.missing.lighting
                ? 'Chưa tải được tình trạng chiếu sáng tại thời điểm xuất.'
                : 'Chưa có dữ liệu cột đèn trên phạm vi đang chọn.'}
            </Empty>
          )}
        </div>

        {/* 2. Bảng theo tuyến, chia khối 20 dòng để không cắt giữa trang */}
        {data.missing.lighting || segmentChunks.length === 0 ? (
          <div data-pdf-block style={block}>
            <h2 style={sectionTitle}>2. Tình trạng theo tuyến</h2>
            <Empty>
              {data.missing.lighting
                ? 'Chưa tải được số liệu theo tuyến tại thời điểm xuất.'
                : 'Chưa có tuyến nào trên phạm vi đang chọn.'}
            </Empty>
          </div>
        ) : (
          segmentChunks.map((rows, chunkIndex) => (
            <div data-pdf-block style={block} key={`segments-${chunkIndex}`}>
              <h2 style={sectionTitle}>
                2. Tình trạng theo tuyến{chunkIndex > 0 ? ' (tiếp)' : ''}
              </h2>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>Tuyến</th>
                    <th style={thNum}>Số cột</th>
                    <th style={{ ...th, width: 90 }}>Phân bố</th>
                    <th style={thNum}>Bình thường</th>
                    {lighting.dim > 0 && <th style={thNum}>Sáng yếu</th>}
                    <th style={thNum}>Mất sáng</th>
                    {showUnknown && <th style={thNum}>Chưa quét</th>}
                    {showMissingGps && <th style={thNum}>Chưa có GPS</th>}
                    <th style={thNum}>Tỉ lệ bình thường</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((seg) => (
                    <tr key={seg.id}>
                      <td style={td}>{segmentLabel(seg)}</td>
                      <td style={num}>{seg.poleCount}</td>
                      <td style={td}>
                        <LightingBar counts={seg} total={seg.poleCount} height={7} />
                      </td>
                      <td style={countCell(seg.normal)}>{seg.normal}</td>
                      {lighting.dim > 0 && <td style={countCell(seg.dim, C.dim)}>{seg.dim}</td>}
                      <td style={countCell(seg.out, C.out)}>{seg.out}</td>
                      {showUnknown && <td style={countCell(seg.unknown)}>{seg.unknown}</td>}
                      {showMissingGps && (
                        <td style={countCell(seg.missingGps)}>{data.missing.unlocated ? '-' : seg.missingGps}</td>
                      )}
                      <td style={{ ...num, fontWeight: 700 }}>{pct(seg.normal, seg.poleCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.unlocatedPolesCapped && (
                <p style={{ fontSize: 10, color: C.muted, margin: '6px 0 0' }}>
                  Hệ thống chỉ đọc được một phần danh sách cột thiếu GPS, nên số cột chưa có GPS thực tế có thể cao hơn.
                </p>
              )}
            </div>
          ))
        )}

        {/* 3. Sự cố, IoT, bảo dưỡng, bảo hành */}
        <div data-pdf-block style={block}>
          <h2 style={sectionTitle}>3. Sự cố và vận hành</h2>
          <div style={{ display: 'flex', gap: 24 }}>
            <StatList
              title="Sự cố"
              missing={data.missing.faults}
              rows={[
                { label: 'Đang mở', value: faults.total, strong: true },
                { label: 'Chờ xác nhận', value: faults.detected },
                { label: 'Đã xác nhận', value: faults.confirmed },
                { label: 'Đang sửa', value: faults.inProgress },
                { label: 'Chưa phân lịch', value: faults.unassigned, color: alertColor(faults.unassigned, C.out) },
              ]}
            />
            <StatList
              title="Sự cố đang mở theo loại"
              missing={data.missing.faults}
              rows={[
                { label: 'Mất sáng', value: faults.blackout, color: alertColor(faults.blackout, C.out) },
                ...(faults.dim > 0 ? [{ label: 'Sáng yếu', value: faults.dim, color: C.dim }] : []),
                { label: 'Thiết bị IoT', value: faults.offline },
              ]}
            />
            <StatList
              title="Thiết bị IoT tại tủ điện"
              missing={data.missing.iot}
              rows={[
                { label: 'Tổng thiết bị', value: iot.total, strong: true },
                { label: 'Bình thường', value: iot.normal },
                { label: 'Có cảnh báo', value: iot.anomaly, color: alertColor(iot.anomaly, C.out) },
                { label: 'Quá hạn', value: iot.stale, color: alertColor(iot.stale, C.dim) },
                { label: 'Chưa có dữ liệu', value: iot.nodata },
              ]}
            />
          </div>
          <div style={{ display: 'flex', gap: 24, marginTop: 16 }}>
            <StatList
              title={`Bảo dưỡng tủ điện, bộ điều khiển IoT${maintenance?.isWholeCommune ? ' (toàn xã)' : ''}`}
              rows={[
                { label: 'Cần xử lý', value: maintenance ? maintenance.overdue + maintenance.soon : '-', strong: true },
                {
                  label: 'Quá hạn',
                  value: maintenance?.overdue ?? '-',
                  color: alertColor(maintenance?.overdue ?? 0, C.out),
                },
                {
                  label: `Sắp đến hạn (≤ ${MAINTENANCE_SOON_DAYS} ngày)`,
                  value: maintenance?.soon ?? '-',
                  color: alertColor(maintenance?.soon ?? 0, C.dim),
                },
              ]}
            />
            <StatList
              title="Bảo hành bóng đèn"
              missing={data.missing.warranty}
              rows={[
                { label: 'Cần theo dõi', value: warranty.total, strong: true },
                { label: 'Đã hết hạn', value: warranty.expired, color: alertColor(warranty.expired, C.out) },
                { label: `Sắp hết (≤ ${WARRANTY_EXPIRING_WITHIN_DAYS} ngày)`, value: warranty.expiring, color: alertColor(warranty.expiring, C.dim) },
              ]}
            />
          </div>
          <div style={{ display: 'flex', gap: 24, marginTop: 16 }}>
            <StatList
              title="Sự cố phát hiện trong kỳ"
              missing={!periodFaults}
              rows={[
                { label: 'Tổng', value: periodFaults?.total, strong: true },
                { label: 'Mất sáng', value: periodFaults?.lampOut },
                ...(periodFaults?.lampDim ? [{ label: 'Sáng yếu', value: periodFaults.lampDim }] : []),
              ]}
            />
            <StatList
              title="Trạng thái hiện tại của các sự cố đó"
              missing={!periodFaults}
              rows={[
                { label: 'Chờ xác nhận', value: periodFaults?.detected },
                { label: 'Đã xác nhận', value: periodFaults?.confirmed },
                { label: 'Đang sửa', value: periodFaults?.inProgress },
                { label: 'Đã xử lý', value: periodFaults?.done },
                { label: 'Bị bác', value: periodFaults?.rejected },
              ]}
            />
          </div>
          {!periodFaults && <Empty>Chưa tải được sự cố trong kỳ tại thời điểm xuất.</Empty>}
          {!maintenance && <Empty>Chưa tải được số liệu bảo dưỡng tại thời điểm xuất.</Empty>}
        </div>

        {/* 4. Sự cố cần xử lý ngay */}
        <div data-pdf-block style={block}>
          <h2 style={sectionTitle}>
            4. Sự cố chưa phân lịch
            {faults.unassigned > URGENT_FAULTS_IN_REPORT
              ? ` (${URGENT_FAULTS_IN_REPORT} sự cố ưu tiên nhất / ${faults.unassigned})`
              : ''}
          </h2>
          {data.missing.faults ? (
            <Empty>Chưa tải được danh sách sự cố tại thời điểm xuất.</Empty>
          ) : data.urgentFaults.length === 0 ? (
            <Empty>Không có sự cố nào đang chờ phân lịch.</Empty>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...thNum, width: 24 }}>#</th>
                  <th style={th}>Mức độ</th>
                  <th style={th}>Loại sự cố</th>
                  <th style={th}>Vị trí</th>
                  <th style={thNum}>Phát hiện</th>
                </tr>
              </thead>
              <tbody>
                {data.urgentFaults.map((fault, index) => {
                  const display = getUrgentFaultDisplay(fault, data.segmentNameMap, code)
                  // Không dùng ghi chú sự cố: ghi chú IoT là nhật ký kỹ thuật dài, không dành cho cấp trên
                  const place =
                    (fault.segment_id && (data.segmentNameMap[fault.segment_id] || fault.segment_id)) ||
                    (fault.feeder_id ? `Mạch ${fault.feeder_id}` : '')
                  return (
                    <tr key={fault.fault_id || index}>
                      <td style={{ ...num, color: C.muted }}>{index + 1}</td>
                      <td style={{ ...td, fontWeight: 700, color: SEVERITY_COLORS[fault.severity ?? ''] ?? C.text }}>
                        {severityLabel(fault.severity)}
                      </td>
                      <td style={td}>{display.typeLabel}</td>
                      <td style={td}>
                        <div style={{ fontWeight: 700 }}>{display.primaryText}</div>
                        {place && <div style={{ fontSize: 10, color: C.muted }}>{place}</div>}
                      </td>
                      <td style={num}>{formatNightOf(fault.detected_at)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* 5. Phiếu quá hạn */}
        <div data-pdf-block style={block}>
          <h2 style={sectionTitle}>
            5. Phiếu quá hạn
            {overdueOrders && overdueOrders.total > overdueOrders.rows.length
              ? ` (${overdueOrders.rows.length} phiếu trễ lâu nhất / ${overdueOrders.total})`
              : ''}
          </h2>
          {!overdueOrders ? (
            <Empty>Chưa tải được danh sách phiếu quá hạn tại thời điểm xuất.</Empty>
          ) : overdueOrders.total === 0 ? (
            <Empty>Không có phiếu nào quá hạn.</Empty>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...thNum, width: 24 }}>#</th>
                  <th style={th}>Phiếu</th>
                  <th style={th}>Kỹ sư</th>
                  <th style={thNum}>Hạn hoàn thành</th>
                  <th style={thNum}>Trễ</th>
                </tr>
              </thead>
              <tbody>
                {overdueOrders.rows.map(({ order, lateDays }, index) => {
                  const segmentName = order.segment_id ? data.segmentNameMap[order.segment_id] || order.segment_id : ''
                  return (
                    <tr key={order.work_order_id || index}>
                      <td style={{ ...num, color: C.muted }}>{index + 1}</td>
                      <td style={td}>
                        <div style={{ fontWeight: 700 }}>{order.title || order.work_order_id || '-'}</div>
                        <div style={{ fontSize: 10, color: C.muted }}>
                          {[TASK_KIND_LABELS_VN[order.task_kind ?? ''], segmentName].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td style={td}>{order.assigned_to_name || (order.assigned_to ? '-' : 'Chưa giao')}</td>
                      <td style={num}>{formatYmdToVi((order.due_date || order.scheduled_date) ?? undefined)}</td>
                      <td style={{ ...num, fontWeight: 700, color: C.out, whiteSpace: 'nowrap' }}>{lateDays} ngày</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <p style={{ fontSize: 11, color: C.muted, margin: '8px 0 0' }}>
            {!repairSla
              ? 'Chưa tải được tỷ lệ đúng hạn tại thời điểm xuất.'
              : repairSla.completed === 0
                ? 'Chưa có phiếu nào hoàn thành trong kỳ báo cáo.'
                : `Phiếu mọi loại đã xong trong kỳ báo cáo: ${repairSla.onTime} đúng hạn, ${repairSla.late} trễ hạn, ${repairSla.noDueDate} không gắn hạn. Tỷ lệ đúng hạn: ${pct(repairSla.onTime, repairSla.onTime + repairSla.late)}.`}
          </p>
        </div>

        {/* 6. Báo cáo QR của người dân */}
        <div data-pdf-block style={block}>
          <h2 style={sectionTitle}>6. Báo cáo QR của người dân</h2>
          {!citizen ? (
            <Empty>Chưa tải được số liệu báo cáo QR tại thời điểm xuất.</Empty>
          ) : !source ? (
            <Empty>
              Không có báo cáo QR nào từ {formatNightOf(citizen.from)} đến {formatNightOf(citizen.to)}.
            </Empty>
          ) : (
            <>
              <p style={{ fontSize: 11, color: C.muted, margin: '0 0 6px' }}>
                Từ {formatNightOf(citizen.from)} đến {formatNightOf(citizen.to)} · Nguồn dữ liệu:{' '}
                {DATA_SOURCE_LABELS_VN[source.data_source] || source.data_source}. Kết luận CV chỉ là gợi ý cho Quản lý.
              </p>
              <div style={{ display: 'flex', gap: 24 }}>
                <StatList
                  title="Tình trạng duyệt"
                  rows={[
                    {
                      label: 'Báo cáo nhận được',
                      value: source.reports,
                      sub: `${source.submissions} lượt gửi`,
                      strong: true,
                    },
                    { label: 'Chờ duyệt', value: source.by_status.pending },
                    { label: 'Đã chấp nhận', value: source.by_status.accepted },
                    { label: 'Đã gộp', value: source.by_status.merged },
                    { label: 'Từ chối', value: source.by_status.rejected },
                  ]}
                />
                <StatList
                  title="Kết luận CV trên ảnh"
                  rows={[
                    {
                      label: 'CV khớp kết luận',
                      value: formatRate(source.agreement.decided > 0 ? source.agreement.agreement_rate : null),
                      sub: `${source.agreement.decided} báo cáo đã quyết`,
                      strong: true,
                    },
                    { label: 'CV thấy đèn tắt', value: source.by_verdict.cv_off },
                    { label: 'CV thấy đèn sáng', value: source.by_verdict.cv_on },
                    { label: 'Không kết luận', value: source.by_verdict.inconclusive },
                    { label: 'Chưa phân tích', value: source.by_verdict.not_analyzed },
                    { label: 'Không có ảnh', value: source.by_verdict.no_photo },
                  ]}
                />
                {/* Backend cũ chưa trả outcome thì bỏ cột này */}
                {source.outcome && (
                  <StatList
                    title="Kết quả xử lý"
                    rows={[
                      {
                        label: 'Đã nhận hoặc gộp',
                        value: source.by_status.accepted + source.by_status.merged,
                        strong: true,
                      },
                      { label: 'Chờ sửa', value: source.outcome.waiting },
                      { label: 'Đang sửa', value: source.outcome.in_progress },
                      { label: 'Đã sửa', value: source.outcome.resolved },
                      { label: 'Sự cố bị bác', value: source.outcome.fault_rejected },
                    ]}
                  />
                )}
              </div>
            </>
          )}
          <p style={{ fontSize: 10, color: C.muted, marginTop: 12 }}>
            Số liệu lấy từ dashboard LuxMap tại thời điểm xuất báo cáo.
            {data.staleLabels.length > 0 &&
              ` Lần làm mới gần nhất bị lỗi nên đang dùng số tải trước đó: ${data.staleLabels.join(', ')}.`}
          </p>
        </div>
      </div>
    )
  }
)

DashboardReportTemplate.displayName = 'DashboardReportTemplate'
