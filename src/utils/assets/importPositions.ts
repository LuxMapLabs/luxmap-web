import { assetHeaderKey, normalizeSpreadsheetMlPrefix } from './workbookStyler'

export type LngLat = [number, number]

export function parsePointWkt(wkt: string | null | undefined): LngLat | null {
  const match = /^\s*POINT\s*\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)\s*$/i.exec(wkt ?? '')
  return match ? [Number(match[1]), Number(match[2])] : null
}

export function parseLineWkt(wkt: string | null | undefined): LngLat[] | null {
  const match = /^\s*LINESTRING\s*\((.*)\)\s*$/i.exec(wkt ?? '')
  if (!match) return null
  const line = match[1].split(',').map((pair) => pair.trim().split(/\s+/).map(Number) as LngLat)
  return line.length > 1 && line.every(([lng, lat]) => Number.isFinite(lng + lat)) ? line : null
}

export interface FileData {
  poles: Record<string, LngLat>
  cabinets: Record<string, LngLat>
  segments: Record<string, LngLat[]>
  /** mã mạch → mã tủ, mã cột → mã mạch, mã đèn → mã cột */
  feederCabinet: Record<string, string>
  poleFeeder: Record<string, string>
  lampPole: Record<string, string>
  poleSegment: Record<string, string>
}

/** Đọc hình học và liên kết trong tệp: API xem trước không trả cho dòng không có xung đột. */
/** exceljs sập khi đọc ghi chú ô do phần mềm khác Excel lưu; ở đây chỉ cần giá trị ô nên bỏ ghi chú. */
export async function readableByExcelJs(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const clean = await normalizeSpreadsheetMlPrefix(buffer)
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(clean)
  const rels = Object.keys(zip.files).filter((path) =>
    /^xl\/worksheets\/_rels\/.+\.rels$/.test(path)
  )
  for (const path of rels) {
    const xml = await zip.file(path)!.async('string')
    zip.file(path, xml.replace(/<Relationship\b[^>]*(comments|vmlDrawing)[^>]*\/>/g, ''))
    const sheetPath = path.replace('_rels/', '').replace(/\.rels$/, '')
    const sheet = await zip.file(sheetPath)?.async('string')
    if (sheet) zip.file(sheetPath, sheet.replace(/<legacyDrawing\b[^>]*\/>/g, ''))
  }
  return rels.length ? zip.generateAsync({ type: 'arraybuffer' }) : clean
}

export async function readFileData(buffer: ArrayBuffer): Promise<FileData> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await readableByExcelJs(buffer))

  const read = <T>(
    sheetName: string,
    codeHeader: string,
    valueHeader: string,
    parse: (text: string) => T | null
  ) => {
    const result: Record<string, T> = {}
    const sheet = workbook.getWorksheet(sheetName)
    if (!sheet) return result
    let codeColumn = 0
    let valueColumn = 0
    sheet.getRow(1).eachCell((cell, column) => {
      const header = assetHeaderKey(sheetName, cell.text).toLowerCase()
      if (header === codeHeader) codeColumn = column
      if (header === valueHeader) valueColumn = column
    })
    if (!codeColumn || !valueColumn) return result
    sheet.eachRow((row, number) => {
      if (number === 1) return
      const code = row.getCell(codeColumn).text.trim()
      const value = parse(row.getCell(valueColumn).text.trim())
      if (code && value) result[code] = value
    })
    return result
  }
  const text = (value: string) => value || null

  return {
    poles: read('Cột điện', 'external_ref', 'geom_wkt', parsePointWkt),
    cabinets: read('Tủ điện', 'external_ref', 'geom_wkt', parsePointWkt),
    segments: read('Tuyến đường', 'external_ref', 'geom_wkt', parseLineWkt),
    feederCabinet: read('Mạch điện', 'external_ref', 'cabinet_external_ref', text),
    poleFeeder: read('Cột điện', 'external_ref', 'feeder_external_ref', text),
    lampPole: read('Bóng đèn', 'lamp_code', 'pole_external_ref', text),
    poleSegment: read('Cột điện', 'external_ref', 'segment_external_ref', text),
  }
}

/** Bản sao của tệp không còn dòng tuyến này. Chỉ xoá nội dung ô để số dòng các dòng khác giữ nguyên. */
export async function removeRouteRow(buffer: ArrayBuffer, code: string): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await readableByExcelJs(buffer))
  const sheet = workbook.getWorksheet('Tuyến đường')
  let codeColumn = 0
  sheet?.getRow(1).eachCell((cell, column) => {
    if (assetHeaderKey('Tuyến đường', cell.text).toLowerCase() === 'external_ref') codeColumn = column
  })
  sheet?.eachRow((row, number) => {
    if (number === 1 || !codeColumn || row.getCell(codeColumn).text.trim() !== code) return
    row.eachCell((cell) => {
      cell.value = null
    })
  })
  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer
}
