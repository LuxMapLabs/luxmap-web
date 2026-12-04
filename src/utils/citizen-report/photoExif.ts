/**
 * Đọc vị trí GPS và giờ chụp từ EXIF của ảnh JPEG gốc (CITIZEN-PHOTO-GPS).
 * Phải đọc trên tệp gốc TRƯỚC khi convertToJpeg, vì ảnh xuất từ canvas không còn EXIF.
 * Ảnh không phải JPEG (PNG, HEIC...) hoặc không có EXIF thì trả về rỗng.
 */
export interface PhotoCaptureMeta {
  lat: number | null
  lng: number | null
  /** ISO 8601 có múi giờ; rỗng khi EXIF không có giờ chụp hoặc không có múi giờ */
  takenAt: string
}

export const EMPTY_PHOTO_CAPTURE: PhotoCaptureMeta = { lat: null, lng: null, takenAt: '' }

// APP1 nằm ở đầu tệp, đọc 128KB đầu là đủ
const EXIF_READ_BYTES = 128 * 1024

const TAG_EXIF_IFD = 0x8769
const TAG_GPS_IFD = 0x8825
const TAG_DATETIME_ORIGINAL = 0x9003
const TAG_OFFSET_TIME_ORIGINAL = 0x9011
const TAG_GPS_LAT_REF = 0x0001
const TAG_GPS_LAT = 0x0002
const TAG_GPS_LNG_REF = 0x0003
const TAG_GPS_LNG = 0x0004

// Số byte của từng kiểu dữ liệu TIFF
const TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }

interface IfdEntry {
  type: number
  count: number
  valuePos: number
}

function readIfd(view: DataView, tiffStart: number, ifdPos: number, little: boolean): Map<number, IfdEntry> {
  const entries = new Map<number, IfdEntry>()
  if (ifdPos + 2 > view.byteLength) return entries
  const count = view.getUint16(ifdPos, little)
  for (let i = 0; i < count; i++) {
    const entryPos = ifdPos + 2 + i * 12
    if (entryPos + 12 > view.byteLength) break
    const tag = view.getUint16(entryPos, little)
    const type = view.getUint16(entryPos + 2, little)
    const valueCount = view.getUint32(entryPos + 4, little)
    const size = (TYPE_SIZES[type] || 1) * valueCount
    const valuePos = size <= 4 ? entryPos + 8 : tiffStart + view.getUint32(entryPos + 8, little)
    if (valuePos + size > view.byteLength) continue
    entries.set(tag, { type, count: valueCount, valuePos })
  }
  return entries
}

function readAscii(view: DataView, entry: IfdEntry | undefined): string {
  if (!entry || entry.type !== 2) return ''
  let text = ''
  for (let i = 0; i < entry.count; i++) {
    const code = view.getUint8(entry.valuePos + i)
    if (code === 0) break
    text += String.fromCharCode(code)
  }
  return text.trim()
}

function readDegrees(view: DataView, entry: IfdEntry | undefined, little: boolean): number | null {
  if (!entry || entry.type !== 5 || entry.count < 3) return null
  let degrees = 0
  for (let i = 0; i < 3; i++) {
    const numerator = view.getUint32(entry.valuePos + i * 8, little)
    const denominator = view.getUint32(entry.valuePos + i * 8 + 4, little)
    if (denominator === 0) return null
    degrees += numerator / denominator / Math.pow(60, i)
  }
  return Number.isFinite(degrees) ? degrees : null
}

function readTakenAt(dateTime: string, offset: string): string {
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(dateTime)
  // Không có múi giờ thì để trống, BE từ chối giờ không kèm múi giờ
  if (!match || !/^[+-]\d{2}:\d{2}$/.test(offset)) return ''
  const [, y, mo, d, h, mi, s] = match
  return `${y}-${mo}-${d}T${h}:${mi}:${s}${offset}`
}

/** Phân tích EXIF từ dữ liệu nhị phân của một tệp JPEG */
export function parseJpegExif(buffer: ArrayBuffer): PhotoCaptureMeta {
  try {
    const view = new DataView(buffer)
    if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return EMPTY_PHOTO_CAPTURE

    let pos = 2
    while (pos + 4 <= view.byteLength && view.getUint8(pos) === 0xff) {
      const marker = view.getUint8(pos + 1)
      if (marker === 0xda || marker === 0xd9) break
      const length = view.getUint16(pos + 2)
      const isExif =
        marker === 0xe1 &&
        pos + 10 <= view.byteLength &&
        view.getUint32(pos + 4) === 0x45786966 && // "Exif"
        view.getUint16(pos + 8) === 0
      if (isExif) return parseTiff(view, pos + 10)
      pos += 2 + length
    }
  } catch {
    // Tệp hỏng hoặc bị cắt: coi như không có EXIF
  }
  return EMPTY_PHOTO_CAPTURE
}

function parseTiff(view: DataView, tiffStart: number): PhotoCaptureMeta {
  const byteOrder = view.getUint16(tiffStart)
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return EMPTY_PHOTO_CAPTURE
  const little = byteOrder === 0x4949
  if (view.getUint16(tiffStart + 2, little) !== 42) return EMPTY_PHOTO_CAPTURE

  const ifd0 = readIfd(view, tiffStart, tiffStart + view.getUint32(tiffStart + 4, little), little)
  const pointer = (tag: number): number | null => {
    const entry = ifd0.get(tag)
    return entry ? tiffStart + view.getUint32(entry.valuePos, little) : null
  }

  let lat: number | null = null
  let lng: number | null = null
  const gpsPos = pointer(TAG_GPS_IFD)
  if (gpsPos !== null) {
    const gps = readIfd(view, tiffStart, gpsPos, little)
    const latAbs = readDegrees(view, gps.get(TAG_GPS_LAT), little)
    const lngAbs = readDegrees(view, gps.get(TAG_GPS_LNG), little)
    const latRef = readAscii(view, gps.get(TAG_GPS_LAT_REF)).toUpperCase()
    const lngRef = readAscii(view, gps.get(TAG_GPS_LNG_REF)).toUpperCase()
    const isValid =
      latAbs !== null &&
      lngAbs !== null &&
      latAbs <= 90 &&
      lngAbs <= 180 &&
      // 0,0 là giá trị máy ghi khi chưa bắt được GPS
      !(latAbs === 0 && lngAbs === 0)
    if (isValid) {
      lat = latRef === 'S' ? -latAbs : latAbs
      lng = lngRef === 'W' ? -lngAbs : lngAbs
    }
  }

  let takenAt = ''
  const exifPos = pointer(TAG_EXIF_IFD)
  if (exifPos !== null) {
    const exif = readIfd(view, tiffStart, exifPos, little)
    takenAt = readTakenAt(
      readAscii(view, exif.get(TAG_DATETIME_ORIGINAL)),
      readAscii(view, exif.get(TAG_OFFSET_TIME_ORIGINAL))
    )
  }

  return { lat, lng, takenAt }
}

function readBlobBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** Đọc vị trí và giờ chụp từ tệp ảnh gốc; lỗi bất kỳ trả về rỗng để không chặn việc gửi phản ánh */
export async function readPhotoCapture(file: File): Promise<PhotoCaptureMeta> {
  try {
    const buffer = await readBlobBuffer(file.slice(0, EXIF_READ_BYTES))
    return parseJpegExif(buffer)
  } catch {
    return EMPTY_PHOTO_CAPTURE
  }
}

/**
 * Thêm photo_lat / photo_lng / photo_taken_at vào multipart, mỗi khoá một giá trị cho từng ảnh theo đúng thứ tự,
 * để trống khi ảnh thiếu. Không ảnh nào có giá trị thì bỏ hẳn khoá đó.
 */
export function appendPhotoCaptureFields(formData: FormData, captures: PhotoCaptureMeta[]): void {
  // toFixed luôn dùng dấu chấm và không ra dạng 1e-7; lat/lng luôn đi theo cặp
  const positions = captures.map((c) =>
    typeof c.lat === 'number' && Number.isFinite(c.lat) && typeof c.lng === 'number' && Number.isFinite(c.lng)
      ? { lat: c.lat.toFixed(7), lng: c.lng.toFixed(7) }
      : { lat: '', lng: '' }
  )
  if (positions.some((p) => p.lat)) {
    positions.forEach((p) => {
      formData.append('photo_lat', p.lat)
      formData.append('photo_lng', p.lng)
    })
  }
  if (captures.some((c) => c.takenAt)) {
    captures.forEach((c) => formData.append('photo_taken_at', c.takenAt || ''))
  }
}
