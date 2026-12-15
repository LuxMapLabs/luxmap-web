import { describe, expect, it } from 'vitest'
import { formatFaultNoteLines } from '../../utils/faults/faultNote'
import { formatDateTimeVN } from '../../utils/citizen-report/citizenReviewFormat'

describe('formatFaultNoteLines', () => {
  it('ghi chú IoT của backend: mỗi sự kiện một dòng, giờ địa phương, nhãn lỗi tiếng Việt, mạch theo mã', () => {
    const note = [
      'IoT NODE-040, feeder FDR-014: telemetry_stale.',
      'Thiết bị đã tự phục hồi lúc 2026-12-12T08:35:38Z.',
      'Tái phát lỗi telemetry_stale lúc 2026-12-12T08:43:08Z.',
    ].join('\n')
    const lines = formatFaultNoteLines(note, (id) => (id === 'FDR-014' ? 'FDR-CAB-TL8-A' : id))
    expect(lines).toEqual([
      'IoT NODE-040, mạch FDR-CAB-TL8-A: “Mẫu điện quá hạn (giây)”.',
      `Thiết bị đã tự phục hồi lúc ${formatDateTimeVN('2026-12-12T08:35:38Z')}.`,
      `Tái phát lỗi “Mẫu điện quá hạn (giây)” lúc ${formatDateTimeVN('2026-12-12T08:43:08Z')}.`,
    ])
    expect(lines.join(' ')).not.toMatch(/\d{4}-\d{2}-\d{2}T/)
  })

  it('ghi chú thường giữ nguyên, bỏ dòng trống; mã lạ không đổi', () => {
    expect(formatFaultNoteLines('Đèn tắt cả tuyến\n\nunknown_code')).toEqual(['Đèn tắt cả tuyến', 'unknown_code'])
  })
})
