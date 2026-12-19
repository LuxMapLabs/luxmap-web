import { describe, it, expect } from 'vitest'
import { escapeHtml } from '../../utils/escapeHtml'
import {
  getCabinetTooltipHtml,
  getFeederTooltipHtml,
  getPoleTooltipHtml,
  getRoadSegmentTooltipHtml,
} from '../../utils/gis-map/tooltipUtils'
import type { PoleFeature } from '../../pages/gis-map/GisMapPage'

const code = '<img src=x onerror="alert(1)">'
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

describe('Popup bản đồ không chạy mã HTML trong dữ liệu người dùng nhập', () => {
  it.each([
    [
      'cột',
      getPoleTooltipHtml({
        pole: { properties: { external_ref: code, cabinet_name: code, feeder_name: code, atlas: code } } as unknown as PoleFeature,
      }),
    ],
    [
      'tủ',
      getCabinetTooltipHtml({
        cabinet: { properties: { external_ref: code, cabinet_name: code, atlas: code, feeder_ids: [code] } },
      }),
    ],
    [
      'mạch',
      getFeederTooltipHtml({
        featureProps: { feeder_name: code, external_ref: code, cabinet_name: code, segment_name: code, from_code: code, to_pole_code: code, branch: code },
      }),
    ],
    ['tuyến', getRoadSegmentTooltipHtml({ featureProps: { segment_name: code } })],
  ])('popup %s hiện mã thành chữ', (_name, html) => {
    const doc = parse(html)
    expect(doc.querySelector('img')).toBeNull()
    expect(doc.body.textContent).toContain(code)
  })

  it('chữ thường giữ nguyên, giá trị trống thành chuỗi rỗng', () => {
    expect(parse(escapeHtml(`Tủ "A" & B's`)).body.textContent).toBe(`Tủ "A" & B's`)
    expect(escapeHtml(null)).toBe('')
    expect(escapeHtml(0)).toBe('0')
  })
})
