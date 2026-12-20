import { readFile } from 'node:fs/promises'
import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { styleIotNodeWorkbook } from '../../utils/iot/nodeWorkbookStyler'

const buildWorkbook = async (): Promise<ArrayBuffer> => {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Nodes')
  ws.addRow(['server_id', 'feeder_id', 'device_id', 'nominal_voltage', 'nominal_current_ma', 'nominal_power_mw', 'radius_km'])
  ws.addRow(['iot-server-01', 'FDR-009', 'LUXMAP-P001', 5, 100, 500, 0.2])
  const guide = wb.addWorksheet('Hướng dẫn')
  guide.addRow(['Tiêu đề'])
  guide.addRow(['Nội dung giữ nguyên'])
  const out = await wb.xlsx.writeBuffer()
  const bytes = new Uint8Array(out as ArrayBuffer)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

describe('styleIotNodeWorkbook', () => {
  it('preserves the Vietnamese import template and styles its required fields', async () => {
    const file = await readFile('public/templates/iot-template.xlsx')
    const input = Uint8Array.from(file).buffer
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await styleIotNodeWorkbook(input))

    expect(wb.worksheets.map((sheet) => sheet.name)).toEqual(['Hướng dẫn', 'Nodes'])
    expect(wb.views?.[0]?.activeTab ?? 0).toBe(0)
    const nodes = wb.getWorksheet('Nodes')!
    expect(nodes.getRow(1).values).toEqual([
      undefined, 'Mã server', 'Mã mạch', 'Mã thiết bị node', 'Hiệu điện thế',
      'Dòng điện', 'Công suất', 'Bán kính thiết bị', 'Ngày hết hạn bảo hành',
    ])
    expect(nodes.getCell('A1').fill).toMatchObject({ fgColor: { argb: 'FF1F3864' } })
    expect(nodes.getCell('H1').fill).toMatchObject({ fgColor: { argb: 'FFE8EDF5' } })
    expect(nodes.getRow(2).actualCellCount).toBe(0)
    expect(wb.getWorksheet('Hướng dẫn')!.getCell('A12').value).toContain('YYYY-MM-DD')
  })

  it('styles headers, freezes row 1 and keeps every value', async () => {
    const styled = await styleIotNodeWorkbook(await buildWorkbook())
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(styled)

    const ws = wb.getWorksheet('Nodes')!
    expect(ws.getRow(1).values).toEqual([undefined, 'server_id', 'feeder_id', 'device_id', 'nominal_voltage', 'nominal_current_ma', 'nominal_power_mw', 'radius_km'])
    expect(ws.getRow(2).values).toEqual([undefined, 'iot-server-01', 'FDR-009', 'LUXMAP-P001', 5, 100, 500, 0.2])
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })

    const required = ws.getCell('A1')
    const optional = ws.getCell('G1')
    expect(required.font?.bold).toBe(true)
    expect(required.fill).toMatchObject({ fgColor: { argb: 'FF1F3864' } })
    expect(optional.fill).toMatchObject({ fgColor: { argb: 'FFE8EDF5' } })
    expect(String(required.note && typeof required.note !== 'string' ? JSON.stringify(required.note) : required.note)).toContain('bắt buộc')
    expect(String(JSON.stringify(optional.note))).toContain('tuỳ chọn')
  })

  it('styles a column the backend adds later and every other table sheet', async () => {
    const wb = new ExcelJS.Workbook()
    const nodes = wb.addWorksheet('Nodes')
    nodes.addRow(['server_id', 'cot_moi_cua_be'])
    nodes.addRow(['iot-server-01', 'gia tri'])
    const details = wb.addWorksheet('Details')
    details.addRow(['node_id', 'source_status'])
    details.addRow(['NODE-001', 'configured'])
    const out = await wb.xlsx.writeBuffer()
    const bytes = new Uint8Array(out as ArrayBuffer)

    const styled = await styleIotNodeWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    const back = new ExcelJS.Workbook()
    await back.xlsx.load(styled)

    const newCol = back.getWorksheet('Nodes')!.getCell('B1')
    expect(newCol.value).toBe('cot_moi_cua_be')
    expect(newCol.fill).toMatchObject({ fgColor: { argb: 'FFE8EDF5' } })
    expect(newCol.font?.bold).toBe(true)
    expect(back.getWorksheet('Nodes')!.getCell('B2').value).toBe('gia tri')

    const sheet = back.getWorksheet('Details')!
    expect(sheet.getCell('B1').fill).toMatchObject({ fgColor: { argb: 'FF1F3864' } })
    expect(sheet.getCell('B2').value).toBe('configured')
    expect(sheet.getCell('B2').border?.top?.style).toBe('thin')
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
  })

  it('keeps the guide sheet content', async () => {
    const styled = await styleIotNodeWorkbook(await buildWorkbook())
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(styled)
    const guide = wb.getWorksheet('Hướng dẫn')!
    expect(guide.getCell('A1').value).toBe('Tiêu đề')
    expect(guide.getCell('A2').value).toBe('Nội dung giữ nguyên')
  })

  it('leaves a workbook without a Nodes sheet readable', async () => {
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('Khác').addRow(['a'])
    const out = await wb.xlsx.writeBuffer()
    const bytes = new Uint8Array(out as ArrayBuffer)
    const styled = await styleIotNodeWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    const back = new ExcelJS.Workbook()
    await back.xlsx.load(styled)
    expect(back.getWorksheet('Khác')!.getCell('A1').value).toBe('a')
  })
})
