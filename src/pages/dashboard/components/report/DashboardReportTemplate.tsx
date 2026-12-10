import React from 'react'
import type { FaultItem } from '../../../../types/faults/faults'
import type { CitizenScreeningSource } from '../../../../types/statistics/citizen-screening'
import { usePoleCode } from '../../../../hooks/assets/usePoleCode'
import { getUrgentFaultDisplay } from '../../../../utils/dashboard/dashboardDisplay'
import { formatNightOf, severityLabel } from '../../../../utils/citizen-report/citizenReviewFormat'
import { DATA_SOURCE_LABELS_VN, formatRate } from '../../../../utils/dashboard/citizenScreening'
import { WARRANTY_EXPIRING_WITHIN_DAYS } from '../../../../utils/dashboard/warrantyList'

export interface DashboardReportSegmentRow {
  id: string
  name: string
  poleCount: number
  normal: number
  dim: number
  out: number
  unknown: number
}

export interface DashboardReportData {
  communeName: string
  scopeLabel: string
  preparedBy: string
  generatedAt: Date
  lighting: { totalPoles: number; normal: number; dim: number; out: number; unknown: number }
  segments: DashboardReportSegmentRow[]
  faults: { total: number; blackout: number; dim: number; offline: number; unassigned: number }
  urgentFaults: FaultItem[]
  unlocatedPoleCount: number
  warranty: { total: number; expired: number; expiring: number }
  iot: { total: number; normal: number; anomaly: number; stale: number; nodata: number }
  citizen: { from: string | null; to: string | null; source: CitizenScreeningSource | null } | null
  segmentNameMap: Record<string, string>
}

/** Khổ A4 ở 96 dpi. Mọi màu viết hex inline: html2canvas không đọc được màu oklch của Tailwind v4. */
export const REPORT_PAGE_WIDTH_PX = 794
const SEGMENT_ROWS_PER_BLOCK = 20
export const URGENT_FAULTS_IN_REPORT = 10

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

/** Câu tóm tắt cho người đọc báo cáo; chỉ diễn đạt lại số đã có, không suy thêm */
const buildHighlights = (data: DashboardReportData, segmentLabel: (s: DashboardReportSegmentRow) => string) => {
  const { lighting, faults, warranty, iot, urgentFaults } = data
  const items: { color: string; text: string }[] = []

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
      text: `${faults.unassigned}/${faults.total} sự cố đang theo dõi chưa phân lịch xử lý${severeText}.`,
    })
  }
  if (lighting.unknown > 0) {
    items.push({ color: C.faint, text: `${lighting.unknown} cột chưa quét, chưa kết luận được tình trạng.` })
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
const StatList: React.FC<{ title: string; rows: StatRow[] }> = ({ title, rows }) => (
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
          padding: '5px 0',
          borderBottom: `1px solid ${C.border}`,
          fontSize: 11,
        }}
      >
        <span style={{ color: row.strong ? C.text : C.muted, fontWeight: row.strong ? 700 : 400 }}>
          {row.label}
          {row.sub && <span style={{ color: C.muted, fontWeight: 400 }}> ({row.sub})</span>}
        </span>
        <span style={{ fontWeight: 700, color: row.color ?? C.text, fontSize: row.strong ? 13 : 11 }}>
          {row.value}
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
    const { lighting, faults, warranty, iot, citizen } = data
    const source = citizen?.source ?? null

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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: C.brand }}>LuxMap</span>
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
              ['Người lập', data.preparedBy || '-'],
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', gap: 5 }}>
                <span style={{ color: C.muted }}>{label}:</span>
                <span style={{ fontWeight: 700 }}>{value}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', background: C.soft, borderRadius: 10, padding: '14px 18px', gap: 20 }}>
            <div style={{ width: 180, borderRight: `1px solid ${C.unknown}` }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: C.brand, lineHeight: 1.15 }}>
                {pct(lighting.normal, lighting.totalPoles)}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>cột sáng bình thường</div>
              <div style={{ fontSize: 11, color: C.muted }}>
                {lighting.normal} trên {lighting.totalPoles} cột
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
                {LIGHTING_PARTS.map((part) => (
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
            <Empty>Chưa có dữ liệu cột đèn trên phạm vi đang chọn.</Empty>
          )}
        </div>

        {/* 2. Bảng theo tuyến, chia khối 20 dòng để không cắt giữa trang */}
        {segmentChunks.length === 0 ? (
          <div data-pdf-block style={block}>
            <h2 style={sectionTitle}>2. Tình trạng theo tuyến</h2>
            <Empty>Chưa có tuyến nào trên phạm vi đang chọn.</Empty>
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
                    <th style={{ ...th, width: 110 }}>Phân bố</th>
                    <th style={thNum}>Bình thường</th>
                    <th style={thNum}>Sáng yếu</th>
                    <th style={thNum}>Mất sáng</th>
                    <th style={thNum}>Chưa quét</th>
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
                      <td style={countCell(seg.dim, C.dim)}>{seg.dim}</td>
                      <td style={countCell(seg.out, C.out)}>{seg.out}</td>
                      <td style={countCell(seg.unknown)}>{seg.unknown}</td>
                      <td style={{ ...num, fontWeight: 700 }}>{pct(seg.normal, seg.poleCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}

        {/* 3. Sự cố, bảo hành, IoT */}
        <div data-pdf-block style={block}>
          <h2 style={sectionTitle}>3. Sự cố và vận hành</h2>
          <div style={{ display: 'flex', gap: 24 }}>
            <StatList
              title="Sự cố"
              rows={[
                { label: 'Đang theo dõi', value: faults.total, strong: true },
                { label: 'Mất sáng', value: faults.blackout, color: alertColor(faults.blackout, C.out) },
                { label: 'Sáng yếu', value: faults.dim, color: alertColor(faults.dim, C.dim) },
                { label: 'Thiết bị IoT', value: faults.offline },
                { label: 'Chưa phân lịch', value: faults.unassigned },
                { label: 'Cột chưa có GPS', value: data.unlocatedPoleCount },
              ]}
            />
            <StatList
              title="Bảo hành bóng đèn"
              rows={[
                { label: 'Cần theo dõi', value: warranty.total, strong: true },
                { label: 'Đã hết hạn', value: warranty.expired, color: alertColor(warranty.expired, C.out) },
                { label: `Sắp hết (≤ ${WARRANTY_EXPIRING_WITHIN_DAYS} ngày)`, value: warranty.expiring, color: alertColor(warranty.expiring, C.dim) },
              ]}
            />
            <StatList
              title="Thiết bị IoT tại tủ điện"
              rows={[
                { label: 'Tổng thiết bị', value: iot.total, strong: true },
                { label: 'Bình thường', value: iot.normal },
                { label: 'Có cảnh báo', value: iot.anomaly, color: alertColor(iot.anomaly, C.out) },
                { label: 'Quá hạn', value: iot.stale, color: alertColor(iot.stale, C.dim) },
                { label: 'Chưa có dữ liệu', value: iot.nodata },
              ]}
            />
          </div>
        </div>

        {/* 4. Sự cố cần xử lý ngay */}
        <div data-pdf-block style={block}>
          <h2 style={sectionTitle}>
            4. Sự cố chưa phân lịch
            {faults.unassigned > URGENT_FAULTS_IN_REPORT
              ? ` (${URGENT_FAULTS_IN_REPORT} sự cố ưu tiên nhất / ${faults.unassigned})`
              : ''}
          </h2>
          {data.urgentFaults.length === 0 ? (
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

        {/* 5. Báo cáo QR của người dân */}
        <div data-pdf-block style={block}>
          <h2 style={sectionTitle}>5. Báo cáo QR của người dân</h2>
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
              </div>
            </>
          )}
          <p style={{ fontSize: 10, color: C.muted, marginTop: 12 }}>
            Số liệu lấy từ dashboard LuxMap tại thời điểm xuất báo cáo.
          </p>
        </div>
      </div>
    )
  }
)

DashboardReportTemplate.displayName = 'DashboardReportTemplate'
