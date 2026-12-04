import { describe, it, expect } from 'vitest'
import {
  parseJpegExif,
  appendPhotoCaptureFields,
  EMPTY_PHOTO_CAPTURE,
} from '../../utils/citizen-report/photoExif'

interface ExifOptions {
  latRef?: string
  lngRef?: string
  dateTime?: string
  offset?: string
  withGps?: boolean
}

// Dựng một tệp JPEG tối giản có APP1 EXIF (little-endian) để kiểm thử bộ đọc
function buildJpeg({ latRef = 'N', lngRef = 'E', dateTime, offset, withGps = true }: ExifOptions): ArrayBuffer {
  const tiff = new DataView(new ArrayBuffer(256))
  const ascii = (pos: number, text: string) => {
    for (let i = 0; i < text.length; i++) tiff.setUint8(pos + i, text.charCodeAt(i))
    tiff.setUint8(pos + text.length, 0)
  }
  const entry = (pos: number, tag: number, type: number, count: number, value: number) => {
    tiff.setUint16(pos, tag, true)
    tiff.setUint16(pos + 2, type, true)
    tiff.setUint32(pos + 4, count, true)
    tiff.setUint32(pos + 8, value, true)
  }
  const rationals = (pos: number, values: Array<[number, number]>) => {
    values.forEach(([num, den], i) => {
      tiff.setUint32(pos + i * 8, num, true)
      tiff.setUint32(pos + i * 8 + 4, den, true)
    })
  }

  tiff.setUint16(0, 0x4949)
  tiff.setUint16(2, 42, true)
  tiff.setUint32(4, 8, true)

  // IFD0 (8): con trỏ Exif IFD (140) và GPS IFD (38)
  tiff.setUint16(8, withGps ? 2 : 1, true)
  entry(10, 0x8769, 4, 1, 140)
  if (withGps) entry(22, 0x8825, 4, 1, 38)

  // GPS IFD (38): 10°48'30" và 106°39'36"
  tiff.setUint16(38, 4, true)
  entry(40, 0x0001, 2, 2, 0)
  ascii(48, latRef)
  entry(52, 0x0002, 5, 3, 92)
  entry(64, 0x0003, 2, 2, 0)
  ascii(72, lngRef)
  entry(76, 0x0004, 5, 3, 116)
  rationals(92, [[10, 1], [48, 1], [3000, 100]])
  rationals(116, [[106, 1], [39, 1], [36, 1]])

  // Exif IFD (140): DateTimeOriginal + OffsetTimeOriginal
  const exifEntries = (dateTime ? 1 : 0) + (offset ? 1 : 0)
  tiff.setUint16(140, exifEntries, true)
  let entryPos = 142
  if (dateTime) {
    entry(entryPos, 0x9003, 2, 20, 170)
    ascii(170, dateTime)
    entryPos += 12
  }
  if (offset) {
    entry(entryPos, 0x9011, 2, 7, 200)
    ascii(200, offset)
  }

  const bytes = new Uint8Array(4 + 2 + 6 + 256 + 2)
  bytes.set([0xff, 0xd8, 0xff, 0xe1], 0)
  new DataView(bytes.buffer).setUint16(4, 2 + 6 + 256)
  bytes.set([0x45, 0x78, 0x69, 0x66, 0, 0], 6)
  bytes.set(new Uint8Array(tiff.buffer), 12)
  bytes.set([0xff, 0xd9], 268)
  return bytes.buffer
}

describe('photoExif - đọc vị trí và giờ chụp', () => {
  it('đọc GPS và giờ chụp có múi giờ', () => {
    const meta = parseJpegExif(buildJpeg({ dateTime: '2026:12:04 19:30:05', offset: '+07:00' }))
    expect(meta.lat).toBeCloseTo(10.808333, 5)
    expect(meta.lng).toBeCloseTo(106.66, 5)
    expect(meta.takenAt).toBe('2026-12-04T19:30:05+07:00')
  })

  it('đổi dấu theo bán cầu Nam / Tây', () => {
    const meta = parseJpegExif(buildJpeg({ latRef: 'S', lngRef: 'W' }))
    expect(meta.lat).toBeLessThan(0)
    expect(meta.lng).toBeLessThan(0)
  })

  it('để trống giờ chụp khi EXIF không có múi giờ', () => {
    const meta = parseJpegExif(buildJpeg({ dateTime: '2026:12:04 19:30:05' }))
    expect(meta.takenAt).toBe('')
  })

  it('không có GPS IFD thì lat/lng là null', () => {
    const meta = parseJpegExif(buildJpeg({ withGps: false, dateTime: '2026:12:04 19:30:05', offset: '-05:00' }))
    expect(meta.lat).toBeNull()
    expect(meta.lng).toBeNull()
    expect(meta.takenAt).toBe('2026-12-04T19:30:05-05:00')
  })

  it('tệp không phải JPEG hoặc bị cắt trả về rỗng', () => {
    expect(parseJpegExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toEqual(EMPTY_PHOTO_CAPTURE)
    expect(parseJpegExif(buildJpeg({}).slice(0, 40))).toEqual(EMPTY_PHOTO_CAPTURE)
  })
})

describe('photoExif - multipart photo_lat / photo_lng / photo_taken_at', () => {
  it('mỗi ảnh một giá trị theo thứ tự, ảnh thiếu để trống, dấu chấm thập phân', () => {
    const formData = new FormData()
    appendPhotoCaptureFields(formData, [
      { lat: 10.8083333, lng: 106.66, takenAt: '' },
      EMPTY_PHOTO_CAPTURE,
      { lat: null, lng: null, takenAt: '2026-12-04T19:30:05+07:00' },
    ])
    expect(formData.getAll('photo_lat')).toEqual(['10.8083333', '', ''])
    expect(formData.getAll('photo_lng')).toEqual(['106.6600000', '', ''])
    expect(formData.getAll('photo_taken_at')).toEqual(['', '', '2026-12-04T19:30:05+07:00'])
  })

  it('bỏ hẳn khoá khi không ảnh nào có giá trị', () => {
    const formData = new FormData()
    appendPhotoCaptureFields(formData, [EMPTY_PHOTO_CAPTURE, EMPTY_PHOTO_CAPTURE])
    expect(formData.has('photo_lat')).toBe(false)
    expect(formData.has('photo_lng')).toBe(false)
    expect(formData.has('photo_taken_at')).toBe(false)
  })

  it('thiếu một trong hai toạ độ thì gửi rỗng cả cặp', () => {
    const formData = new FormData()
    appendPhotoCaptureFields(formData, [
      { lat: 10.5, lng: null, takenAt: '' },
      { lat: 10.5, lng: 106.5, takenAt: '' },
    ])
    expect(formData.getAll('photo_lat')).toEqual(['', '10.5000000'])
    expect(formData.getAll('photo_lng')).toEqual(['', '106.5000000'])
  })
})
