/**
 * Kỳ của báo cáo dashboard. Ngày ở đây là "đêm" theo luật backend (xem `tonightVN`), tuần tính từ thứ Hai.
 */
import type { FaultItem } from '../../types/faults/faults'
import { screeningWindow, tonightVN } from './citizenScreening'

export const REPORT_PRESETS = [
  { value: 'last30', label: '30 ngày gần nhất' },
  { value: 'thisWeek', label: 'Tuần này' },
  { value: 'lastWeek', label: 'Tuần trước' },
  { value: 'thisMonth', label: 'Tháng này' },
  { value: 'lastMonth', label: 'Tháng trước' },
  { value: 'custom', label: 'Tùy chọn' },
] as const

export type ReportPreset = (typeof REPORT_PRESETS)[number]['value']

export interface ReportPeriodChoice {
  preset: ReportPreset
  /** Chỉ dùng khi `preset = custom`, dạng YYYY-MM-DD */
  from: string
  to: string
}

export interface ReportPeriod {
  from: string
  to: string
}

export const DEFAULT_PERIOD_CHOICE: ReportPeriodChoice = { preset: 'last30', from: '', to: '' }

const DAY_MS = 24 * 60 * 60 * 1000
const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** `null` khi khoảng tùy chọn chưa nhập đủ, ngược thứ tự hoặc vượt quá đêm nay */
export function resolveReportPeriod(choice: ReportPeriodChoice, now: Date): ReportPeriod | null {
  const tonight = tonightVN(now)
  const today = Date.parse(`${tonight}T00:00:00Z`)
  const date = new Date(today)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  const monday = today - ((date.getUTCDay() + 6) % 7) * DAY_MS

  switch (choice.preset) {
    case 'last30':
      return screeningWindow(now)
    case 'thisWeek':
      return { from: isoDay(monday), to: tonight }
    case 'lastWeek':
      return { from: isoDay(monday - 7 * DAY_MS), to: isoDay(monday - DAY_MS) }
    case 'thisMonth':
      return { from: isoDay(Date.UTC(year, month, 1)), to: tonight }
    case 'lastMonth':
      return { from: isoDay(Date.UTC(year, month - 1, 1)), to: isoDay(Date.UTC(year, month, 0)) }
    case 'custom': {
      const { from, to } = choice
      return from && to && from <= to && to <= tonight ? { from, to } : null
    }
  }
}

/** Đêm phát hiện của sự cố; chuỗi rỗng khi không có giờ phát hiện */
export const faultNight = (fault: FaultItem): string =>
  fault.detected_at ? tonightVN(new Date(fault.detected_at)) : ''

export function summarizePeriodFaults(faults: FaultItem[]) {
  const count = (match: (f: FaultItem) => boolean) => faults.filter(match).length
  return {
    total: faults.length,
    lampOut: count((f) => f.fault_type === 'lamp_out'),
    lampDim: count((f) => f.fault_type === 'lamp_dim'),
    detected: count((f) => f.fault_status === 'detected'),
    confirmed: count((f) => f.fault_status === 'confirmed'),
    inProgress: count((f) => f.fault_status === 'in_progress'),
    done: count((f) => f.fault_status === 'resolved' || f.fault_status === 'verified'),
    rejected: count((f) => f.fault_status === 'rejected'),
  }
}

export type PeriodFaultSummary = ReturnType<typeof summarizePeriodFaults>
