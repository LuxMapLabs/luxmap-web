import React from 'react'
import type { FaultItem } from '../../../../types/faults/faults'
import type { CitizenScreeningSource } from '../../../../types/statistics/citizen-screening'
import { usePoleCode } from '../../../../hooks/assets/usePoleCode'
import { getUrgentFaultDisplay } from '../../../../utils/dashboard/dashboardDisplay'
import { formatNightOf, severityLabel } from '../../../../utils/citizen-report/citizenReviewFormat'
import { DATA_SOURCE_LABELS_VN, formatRate } from '../../../../utils/dashboard/citizenScreening'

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
  border: '#e2e8f0',
  soft: '#f8fafc',
  head: '#f1f5f9',
  brand: '#0f766e',
  normal: '#10b981',
  dim: '#f59e0b',
  out: '#ef4444',
  unknown: '#cbd5e1',
}

const LIGHTING_PARTS = [
  { key: 'normal', label: 'Bình thường', color: C.normal },
  { key: 'dim', label: 'Sáng yếu', color: C.dim },
  { key: 'out', label: 'Mất sáng', color: C.out },
  { key: 'unknown', label: 'Chưa quét', color: C.unknown },
] as const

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

const block: React.CSSProperties = { padding: '4px 0', background: '#ffffff' }
const sectionTitle: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 700,
  color: C.text,
  margin: '0 0 8px',
  paddingBottom: 4,
  borderBottom: `2px solid ${C.brand}`,
}
const th: React.CSSProperties = {
  background: C.head,
  color: C.text,
  fontWeight: 700,
  fontSize: 11,
  textAlign: 'left',
  padding: '6px 8px',
  border: `1px solid ${C.border}`,
}
const td: React.CSSProperties = {
  fontSize: 11,
  color: C.text,
  padding: '5px 8px',
  border: `1px solid ${C.border}`,
  verticalAlign: 'top',
}
const num: React.CSSProperties = { ...td, textAlign: 'right' }

const Kpi: React.FC<{ label: string; value: React.ReactNode; sub?: string; color?: string }> = ({
  label,
  value,
  sub,
  color = C.text,
}) => (
  <div
    style={{
      flex: 1,
      minWidth: 0,
      border: `1px solid ${C.border}`,
      background: C.soft,
      borderRadius: 8,
      padding: '8px 10px',
    }}
  >
    <div style={{ fontSize: 10, color: C.muted, fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 800, color, lineHeight: 1.2, marginTop: 2 }}>{value}</div>
    {sub && <div style={{ fontSize: 10, color: C.muted, marginTop: 1 }}>{sub}</div>}
  </div>
)

const KpiRow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>{children}</div>
)

/** Chỉ tô màu số cảnh báo khi khác 0, để số 0 không làm rối mắt */
const alertColor = (value: number, color: string): string => (value > 0 ? color : C.text)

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
    <div style={{ fontSize: 12, fontWeight: 700, color: C.text, margin: '2px 0 4px' }}>{title}</div>
    {rows.map((row, index) => (
      <div
        key={row.label}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 8,
          padding: '4px 0',
          borderTop: index === 0 ? `1.5px solid ${C.text}` : `1px solid ${C.border}`,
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
    const segmentChunks = chunk(data.segments, SEGMENT_ROWS_PER_BLOCK)
    const source = citizen?.source ?? null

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
        {/* 1. Đầu trang + tình trạng chiếu sáng */}
        <div data-pdf-block style={block}>
          <div style={{ borderBottom: `3px solid ${C.brand}`, paddingBottom: 10, marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.brand, letterSpacing: 1 }}>LUXMAP</div>
            <h1 style={{ fontSize: 20, fontWeight: 800, margin: '2px 0 6px', color: C.text }}>
              BÁO CÁO TÌNH TRẠNG CHIẾU SÁNG
            </h1>
            <table style={{ fontSize: 11, color: C.text, borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <td style={{ padding: '1px 12px 1px 0', color: C.muted }}>Địa bàn</td>
                  <td style={{ padding: '1px 0', fontWeight: 600 }}>{data.communeName || '-'}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1px 12px 1px 0', color: C.muted }}>Phạm vi</td>
                  <td style={{ padding: '1px 0', fontWeight: 600 }}>{data.scopeLabel}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1px 12px 1px 0', color: C.muted }}>Người lập</td>
                  <td style={{ padding: '1px 0', fontWeight: 600 }}>{data.preparedBy || '-'}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1px 12px 1px 0', color: C.muted }}>Thời điểm xuất</td>
                  <td style={{ padding: '1px 0', fontWeight: 600 }}>
                    {dateTimeVN.format(data.generatedAt)} (giờ Việt Nam)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h2 style={sectionTitle}>1. Tình trạng chiếu sáng</h2>
          <KpiRow>
            <Kpi label="Tổng số cột" value={lighting.totalPoles} />
            {LIGHTING_PARTS.map((part) => (
              <Kpi
                key={part.key}
                label={part.label}
                value={lighting[part.key]}
                sub={pct(lighting[part.key], lighting.totalPoles)}
                color={part.key === 'unknown' ? C.muted : alertColor(lighting[part.key], part.color)}
              />
            ))}
          </KpiRow>
          {lighting.totalPoles > 0 ? (
            <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', background: C.head }}>
              {LIGHTING_PARTS.map((part) =>
                lighting[part.key] > 0 ? (
                  <div
                    key={part.key}
                    style={{
                      width: `${(lighting[part.key] / lighting.totalPoles) * 100}%`,
                      background: part.color,
                    }}
                  />
                ) : null
              )}
            </div>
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
                    <th style={{ ...th, textAlign: 'right' }}>Số cột</th>
                    <th style={{ ...th, textAlign: 'right' }}>Bình thường</th>
                    <th style={{ ...th, textAlign: 'right' }}>Sáng yếu</th>
                    <th style={{ ...th, textAlign: 'right' }}>Mất sáng</th>
                    <th style={{ ...th, textAlign: 'right' }}>Chưa quét</th>
                    <th style={{ ...th, textAlign: 'right' }}>Tỉ lệ bình thường</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((seg) => (
                    <tr key={seg.id}>
                      <td style={td}>{seg.name || '-'}</td>
                      <td style={num}>{seg.poleCount}</td>
                      <td style={num}>{seg.normal}</td>
                      <td style={num}>{seg.dim}</td>
                      <td style={{ ...num, color: seg.out > 0 ? C.out : C.text }}>{seg.out}</td>
                      <td style={num}>{seg.unknown}</td>
                      <td style={num}>{pct(seg.normal, seg.poleCount)}</td>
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
          <div style={{ display: 'flex', gap: 20 }}>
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
                { label: 'Sắp hết (≤ 30 ngày)', value: warranty.expiring, color: alertColor(warranty.expiring, C.dim) },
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
                  <th style={{ ...th, width: 28, textAlign: 'right' }}>#</th>
                  <th style={th}>Vị trí</th>
                  <th style={th}>Tuyến / ghi chú</th>
                  <th style={th}>Loại</th>
                  <th style={th}>Mức độ</th>
                  <th style={th}>Phát hiện</th>
                </tr>
              </thead>
              <tbody>
                {data.urgentFaults.map((fault, index) => {
                  const display = getUrgentFaultDisplay(fault, data.segmentNameMap, code)
                  return (
                    <tr key={fault.fault_id || index}>
                      <td style={num}>{index + 1}</td>
                      <td style={td}>{display.primaryText}</td>
                      <td style={td}>{display.secondaryText}</td>
                      <td style={td}>{display.typeLabel}</td>
                      <td style={td}>{severityLabel(fault.severity)}</td>
                      <td style={td}>{formatNightOf(fault.detected_at)}</td>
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
              <div style={{ display: 'flex', gap: 20 }}>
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
