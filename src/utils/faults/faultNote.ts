import { IOT_ANOMALY_LABELS } from '../../constants/iot'
import { formatDateTimeVN } from '../citizen-report/citizenReviewFormat'

/** Mốc giờ ISO backend ghi vào ghi chú sự cố, VD "2026-12-12T08:35:38Z" */
const ISO_TIMESTAMP = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g
/** Mã cảnh báo IoT dạng snake_case, VD "telemetry_stale" */
const ANOMALY_CODE = /\b[a-z0-9]+(?:_[a-z0-9]+)+\b/g

/**
 * Ghi chú sự cố IoT do backend ghép (IotDiagnosticJob): mỗi sự kiện một dòng, giờ ISO UTC, mã lỗi kỹ thuật.
 * Trả về từng dòng đã đổi giờ sang giờ địa phương "HH:mm dd/MM/yyyy", mã lỗi sang nhãn tiếng Việt
 * và "feeder <id>" sang "mạch <mã mạch>".
 */
export function formatFaultNoteLines(note: string, feederCode: (feederId: string) => string = (id) => id): string[] {
  return note
    .split('\n')
    .map((line) =>
      line
        .replace(ISO_TIMESTAMP, (iso) => {
          const formatted = formatDateTimeVN(iso)
          return formatted === '-' ? iso : formatted
        })
        .replace(ANOMALY_CODE, (code) => (IOT_ANOMALY_LABELS[code] ? `“${IOT_ANOMALY_LABELS[code]}”` : code))
        .replace(/\bfeeder\s+(\S+?)(?=[:,.\s]|$)/g, (_, id: string) => `mạch ${feederCode(id)}`)
        .trim()
    )
    .filter(Boolean)
}
