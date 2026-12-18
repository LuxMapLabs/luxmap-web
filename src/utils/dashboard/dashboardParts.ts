import type { DashboardPart, DashboardPartState } from '../../feature/dashboard/dashboardSlice'

type Parts = Record<DashboardPart, DashboardPartState>

/** Lỗi một nhịp 5 giây là chuyện thường; lỗi liên tiếp từng này lượt mới báo lên màn hình */
const FAILURES_TO_WARN = 3

const PART_LABELS: Record<DashboardPart, string> = {
  segments: 'tuyến đường',
  fixtures: 'tình trạng chiếu sáng',
  faults: 'sự cố',
  unlocated: 'cột chưa có GPS',
  iot: 'thiết bị IoT',
  feeders: 'mạch điện của tuyến',
  warranty: 'bảo hành',
}

const labelsOf = (parts: Parts, match: (part: DashboardPartState) => boolean): string[] =>
  (Object.keys(PART_LABELS) as DashboardPart[]).filter((key) => match(parts[key])).map((key) => PART_LABELS[key])

/** Phần chưa từng tải được: trên màn hình đang trống chứ không phải bằng 0 */
export const missingPartLabels = (parts: Parts) => labelsOf(parts, (p) => !p.isLoaded && p.failedCount > 0)

/** Phần đang hiện số cũ vì (các) lượt tải gần nhất bị lỗi */
export const stalePartLabels = (parts: Parts, minFailures = 1) =>
  labelsOf(parts, (p) => p.isLoaded && p.failedCount >= minFailures)

export const longStalePartLabels = (parts: Parts) => stalePartLabels(parts, FAILURES_TO_WARN)
