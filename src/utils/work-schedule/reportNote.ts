/**
 * Tách ghi chú báo cáo của Kỹ sư (app ghép thành một đoạn liền) thành từng dòng dễ đọc.
 *
 * Ví dụ đầu vào: "Đã khảo sát 6/10 cột: sáng 4, tắt 2. Bỏ qua 2 cột: POLE-0003 (Không tiếp cận được); POLE-0009 (...)."
 * - Mỗi câu (kết thúc bằng ". ") thành một khối riêng.
 * - Câu có dạng "Tiêu đề: a (x); b (y)" mà các phần tử có ngoặc giải thích thì tách thành danh sách.
 * Dấu phân cách nằm trong ngoặc (vd "(không có thời điểm chụp, không có vị trí)") không bị tách.
 */
export interface ReportNoteBlock {
  head: string
  items: string[]
}

// Tách chuỗi theo dấu phân cách, bỏ qua các dấu nằm trong ngoặc tròn
const splitOutsideParens = (text: string, isBreak: (s: string, i: number) => number): string[] => {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (depth === 0) {
      const len = isBreak(text, i)
      if (len > 0) {
        parts.push(text.slice(start, i))
        start = i + len
        i = start - 1
      }
    }
  }
  parts.push(text.slice(start))
  return parts.map((p) => p.trim()).filter(Boolean)
}

// Hết câu: dấu chấm theo sau là khoảng trắng (không cắt số thập phân "1.2 MB" hay ngày "03/10/2026")
const sentenceBreak = (s: string, i: number) => (s[i] === '.' && /\s/.test(s[i + 1] ?? '') ? 1 : 0)
const charBreak = (c: string) => (s: string, i: number) => (s[i] === c ? 1 : 0)

// Vị trí dấu ": " đầu tiên ngoài ngoặc (giờ "22:42" không có khoảng trắng sau nên không tính)
const headColonIndex = (text: string): number => {
  let depth = 0
  for (let i = 0; i < text.length - 1; i++) {
    const ch = text[i]
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (depth === 0 && ch === ':' && /\s/.test(text[i + 1])) return i
  }
  return -1
}

const toBlock = (sentence: string): ReportNoteBlock => {
  const clean = sentence.replace(/\.$/, '').trim()
  const colon = headColonIndex(clean)
  if (colon < 0) return { head: clean, items: [] }

  const rest = clean.slice(colon + 1).trim()
  let items = splitOutsideParens(rest, charBreak(';'))
  if (items.length < 2) items = splitOutsideParens(rest, charBreak(','))
  // Chỉ xuống dòng khi phần tử có giải thích trong ngoặc; danh sách ngắn kiểu "sáng 4, tắt 2" giữ nguyên một dòng
  if (items.length < 2 || !items.some((it) => it.includes('('))) return { head: clean, items: [] }

  return { head: clean.slice(0, colon + 1), items }
}

export const parseReportNote = (
  note: string | null | undefined,
  poleCode?: (poleId: string) => string
): ReportNoteBlock[] => {
  const text = (note || '').trim()
  if (!text) return []
  const withCodes = poleCode ? text.replace(/POLE-\d{4,}/g, (id) => poleCode(id)) : text

  return withCodes
    .split(/\n+/)
    .flatMap((line) => splitOutsideParens(line, sentenceBreak))
    .map(toBlock)
    .filter((b) => b.head || b.items.length > 0)
}
