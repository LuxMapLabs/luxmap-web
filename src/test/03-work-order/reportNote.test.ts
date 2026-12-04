import { describe, it, expect } from 'vitest'
import { parseReportNote } from '../../utils/work-schedule/reportNote'

const NOTE =
  'Đã khảo sát 6/10 cột: sáng 4, tắt 2, không rõ 0. ' +
  'Bỏ qua 2 cột: POLE-0003 (Không tiếp cận được); POLE-0009 (Không tiếp cận được). ' +
  'Chốt lại ở bước kiểm tra 2 cột: POLE-0004 (Tắt → Sáng), POLE-0002 (Sáng → Tắt). ' +
  'Dùng file từ thư viện 2 cột: POLE-0004 (chụp 03/10/2026 22:42); POLE-0001 (không có thời điểm chụp, không có vị trí).'

describe('parseReportNote', () => {
  it('tách mỗi câu thành một khối và danh sách cột thành từng dòng', () => {
    const blocks = parseReportNote(NOTE)
    expect(blocks).toEqual([
      { head: 'Đã khảo sát 6/10 cột: sáng 4, tắt 2, không rõ 0', items: [] },
      {
        head: 'Bỏ qua 2 cột:',
        items: ['POLE-0003 (Không tiếp cận được)', 'POLE-0009 (Không tiếp cận được)'],
      },
      { head: 'Chốt lại ở bước kiểm tra 2 cột:', items: ['POLE-0004 (Tắt → Sáng)', 'POLE-0002 (Sáng → Tắt)'] },
      {
        head: 'Dùng file từ thư viện 2 cột:',
        items: ['POLE-0004 (chụp 03/10/2026 22:42)', 'POLE-0001 (không có thời điểm chụp, không có vị trí)'],
      },
    ])
  })

  it('đổi mã cột sang mã hiển thị khi có bảng tra', () => {
    const blocks = parseReportNote('Bỏ qua 1 cột: POLE-0003 (Không tiếp cận được); POLE-0009 (Hỏng).', (id) =>
      id === 'POLE-0003' ? 'LB-003' : id
    )
    expect(blocks[0].items).toEqual(['LB-003 (Không tiếp cận được)', 'POLE-0009 (Hỏng)'])
  })

  it('giữ nguyên ghi chú ngắn và dòng xuống hàng sẵn có', () => {
    expect(parseReportNote('Đã thay bóng 1.2 MB')).toEqual([{ head: 'Đã thay bóng 1.2 MB', items: [] }])
    expect(parseReportNote('Dòng 1\nDòng 2')).toEqual([
      { head: 'Dòng 1', items: [] },
      { head: 'Dòng 2', items: [] },
    ])
    expect(parseReportNote('')).toEqual([])
  })
})
