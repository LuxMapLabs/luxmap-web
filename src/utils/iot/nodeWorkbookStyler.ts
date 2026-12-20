/**
 * Tân trang tệp Excel node IoT: dùng cho tệp mẫu nhập node và tệp BE xuất (Nodes, Details, Guide).
 * Mọi sheet dạng bảng và mọi cột (kể cả cột BE mới thêm) đều được tô, FE không cần sửa khi BE thêm cột.
 *
 * LUẬT BE (POST /iot/nodes/import) — chỉ định dạng, không đụng nội dung:
 * 1. Dòng 1 của sheet `Nodes` chứa tiêu đề tiếng Việt hoặc tên kỹ thuật, không đổi giá trị.
 * 2. Không thêm/xoá dòng, không gộp ô, không đổi kiểu dữ liệu của ô.
 * 3. Không dùng công thức (BE không nhận công thức).
 * 4. Sheet `Hướng dẫn` chỉ định dạng lại, nội dung giữ nguyên.
 */

import type { Borders, Worksheet } from 'exceljs'
import { autoColumnWidth, prepareLoadedWorkbook, normalizeSpreadsheetMlPrefix, styleHeaderCell } from '../assets/workbookStyler'

export interface IotNodeColumnDef {
  key: string
  label: string
  required: boolean
  example: string
  rule: string
}

export const IOT_NODE_SHEET = 'Nodes'
export const IOT_GUIDE_SHEET = 'Hướng dẫn'

export const IOT_NODE_COLUMNS: IotNodeColumnDef[] = [
  { key: 'server_id', label: 'Mã server', required: true, example: 'iot-server-01', rule: 'Server đã đăng ký và cấp quyền gateway.' },
  { key: 'feeder_id', label: 'Mã mạch', required: true, example: 'FDR-009', rule: 'Mạch thuộc tủ cùng xã với server; hệ thống tự suy ra tủ.' },
  { key: 'device_id', label: 'Mã thiết bị node', required: true, example: 'LUXMAP-P001', rule: 'Khớp DEVICE_ID nạp trong firmware node.' },
  { key: 'nominal_voltage', label: 'Hiệu điện thế', required: true, example: '5', rule: 'Số dương, tính theo V. Chỉ nhập số.' },
  { key: 'nominal_current_ma', label: 'Dòng điện', required: true, example: '100', rule: 'Số dương, tính theo mA. Dùng dòng chuẩn của cả mạch khi đủ tải.' },
  { key: 'nominal_power_mw', label: 'Công suất', required: true, example: '500', rule: 'Số dương, tính theo mW. Chỉ nhập số.' },
  { key: 'radius_km', label: 'Bán kính thiết bị', required: false, example: '0.2', rule: 'Từ 0 đến 1000 km. Để trống là 0.' },
  { key: 'warranty_expiry', label: 'Ngày hết hạn bảo hành', required: false, example: '2028-12-31', rule: 'Nhập ngày Excel hoặc theo dạng YYYY-MM-DD.' },
]

const NAVY = 'FF1F3864'
const LINE = 'FFCBD5E1'
const FONT_NAME = 'Arial'

const BOX_BORDER: Partial<Borders> = {
  top: { style: 'thin', color: { argb: LINE } },
  left: { style: 'thin', color: { argb: LINE } },
  bottom: { style: 'thin', color: { argb: LINE } },
  right: { style: 'thin', color: { argb: LINE } },
}

/**
 * Tô một sheet dạng bảng (dòng 1 là tiêu đề). Mọi cột có tiêu đề đều được tô, kể cả cột BE mới thêm:
 * - sheet `Nodes` (có columns): cột FE biết dùng màu bắt buộc/tuỳ chọn + ghi chú, cột lạ tô như tuỳ chọn;
 * - sheet khác (Details, Guide...): mọi tiêu đề tô nền xanh đậm.
 */
function styleTableSheet(ws: Worksheet, columns?: IotNodeColumnDef[]): void {
  const meta = new Map((columns ?? []).flatMap((column) =>
    [column.key, column.label].map((header) => [header.normalize('NFC').toLowerCase(), column] as const),
  ))
  ws.properties.tabColor = { argb: NAVY }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  ws.getRow(1).height = 30

  let lastCol = 0
  ws.getRow(1).eachCell((cell, col) => {
    lastCol = Math.max(lastCol, col)
    const def = meta.get(String(cell.value ?? '').trim().normalize('NFC').toLowerCase())
    if (def) {
      const note = [`${def.label} (${def.required ? 'bắt buộc' : 'tuỳ chọn'})`, def.rule, `Ví dụ: ${def.example}`].join('\n')
      styleHeaderCell(cell, def.required, note)
      ws.getColumn(col).width = Math.min(Math.max(def.key.length + 6, def.label.length + 4, 16), 30)
    } else {
      styleHeaderCell(cell, !columns)
      ws.getColumn(col).width = autoColumnWidth(ws, col)
    }
  })

  // Dòng dữ liệu (có ô giá trị): chỉ đổi font, căn lề, viền; không đổi giá trị hay kiểu ô.
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r)
    let hasValue = false
    for (let c = 1; c <= lastCol; c++) {
      const v = row.getCell(c).value
      if (v !== null && v !== undefined && v !== '') hasValue = true
    }
    if (!hasValue) continue
    row.height = 22
    for (let c = 1; c <= lastCol; c++) {
      const cell = row.getCell(c)
      cell.font = { name: FONT_NAME, size: 11 }
      cell.alignment = { vertical: 'middle', indent: 1, horizontal: typeof cell.value === 'number' ? 'right' : 'left' }
      cell.border = BOX_BORDER
    }
  }
}

export async function styleIotNodeWorkbook(input: ArrayBuffer): Promise<ArrayBuffer> {
  const clean = await normalizeSpreadsheetMlPrefix(input)
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(clean)
  prepareLoadedWorkbook(wb)

  for (const ws of wb.worksheets) {
    if (ws.name === IOT_GUIDE_SHEET) continue
    styleTableSheet(ws, ws.name === IOT_NODE_SHEET ? IOT_NODE_COLUMNS : undefined)
  }

  const guide = wb.getWorksheet(IOT_GUIDE_SHEET)
  if (guide) {
    guide.getColumn(1).width = 120
    guide.views = [{ showGridLines: false }]
    guide.eachRow((row, n) => {
      const cell = row.getCell(1)
      cell.alignment = { wrapText: true, vertical: 'top', indent: 1 }
      cell.font = n === 1 ? { name: FONT_NAME, size: 14, bold: true, color: { argb: NAVY } } : { name: FONT_NAME, size: 11 }
      row.height = n === 1 ? 30 : 34
    })
  }

  const out = await wb.xlsx.writeBuffer()
  const bytes = new Uint8Array(out as ArrayBuffer)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}
