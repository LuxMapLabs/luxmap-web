import React, { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  DEFAULT_MAP_CENTER,
  GOOGLE_HYBRID_STYLE,
  MAP_MAX_ZOOM,
  toBoundaryGeoJSON,
} from '../../../../utils/gis-map/mapUtils'
import {
  createCabinetMarkerElement,
  getCabinetSvgString,
  poleSphereSvg,
} from '../../../../utils/gis-map/markerUtils'
import { escapeHtml } from '../../../../utils/escapeHtml'
import { POLE_LAMP_UI } from '../../../../utils/gis-map/poleLampState'
import type { LngLat } from '../../../../utils/assets/importPositions'
import {
  assetKey,
  type AssetPoint,
  type Change,
  type DiffLine,
  type DiffLines,
} from './importModel'
import type { Geometry } from '../../../../types/common/base'

// Cùng bảng màu khối cầu với trang GIS; "giữ dữ liệu cũ" thêm màu xanh dương
const STYLE: Record<
  Change,
  {
    sphere: Parameters<typeof poleSphereSvg>[0]['sphere']
    line: string
    symbol: string
    label: string
  }
> = {
  new: { sphere: POLE_LAMP_UI.on.sphere, line: '#10b981', symbol: '+', label: 'Thêm mới' },
  changed: { sphere: POLE_LAMP_UI.dim.sphere, line: '#f59e0b', symbol: '~', label: 'Cập nhật' },
  kept: {
    sphere: { highlight: '#bae6fd', body: '#0ea5e9', deep: '#0369a1', shadow: '#082f49' },
    line: '#0ea5e9',
    symbol: '=',
    label: 'Giữ dữ liệu cũ',
  },
  unchanged: { sphere: POLE_LAMP_UI.off.sphere, line: '#64748b', symbol: '', label: 'Không đổi' },
}

const FEEDER_COLOR = '#7c3aed'
const IN_FILE_COLOR = '#facc15'
const IN_FILE_RING = `0 0 0 2.5px ${IN_FILE_COLOR}, 0 0 8px 3px rgba(250,204,21,0.7)`
const CHANGES = Object.keys(STYLE) as Change[]

function poleElement(
  point: AssetPoint,
  side: number,
  selected: boolean,
  onSelect: (key: string) => void
) {
  const { sphere, symbol, label } = STYLE[point.change]
  const size = point.change === 'unchanged' ? 17 : 24
  const element = document.createElement('div')
  element.style.zIndex = selected ? '35' : point.inFile ? '18' : '15'
  const button = document.createElement('button')
  button.type = 'button'
  button.title = `${point.code} · ${label}`
  button.setAttribute('aria-label', button.title)
  button.className = `gis-marker-wrap gis-marker-visible ${selected ? 'is-selected' : ''}`
  button.style.cssText = `display:block;position:relative;width:${size}px;height:${size}px;padding:0;border:0;background:none;cursor:pointer;`
  button.innerHTML = `
    <span style="position:absolute;inset:-4px;border-radius:9999px;background:${selected ? 'rgba(56,189,248,0.95)' : 'rgba(255,255,255,0.25)'};filter:blur(2.5px);"></span>
    ${point.inFile ? `<span style="position:absolute;inset:-1px;border-radius:9999px;box-shadow:${IN_FILE_RING};"></span>` : ''}
    ${poleSphereSvg({ id: `import-${side}-${escapeHtml(point.code)}`, size, sphere })}
    <span style="position:absolute;inset:0;z-index:3;display:flex;align-items:center;justify-content:center;color:#fff;font:800 14px/1 sans-serif;text-shadow:0 1px 2px rgba(0,0,0,0.6);">${symbol}</span>`
  button.addEventListener('click', () => onSelect(assetKey('pole', point.code)))
  element.appendChild(button)
  return element
}

/** Icon tủ của trang GIS, thêm nhãn màu khi tủ mới hoặc đổi. */
function cabinetElement(point: AssetPoint, selected: boolean, onSelect: (key: string) => void) {
  const noop = () => {}
  const element = createCabinetMarkerElement({
    cabinet: { properties: { cabinet_id: point.code }, geometry: { coordinates: [0, 0] } },
    isSelected: selected,
    onClick: () => onSelect(assetKey('cabinet', point.code)),
    onHover: noop,
    onLeave: noop,
  })
  const wrap = element.firstElementChild as HTMLElement
  const { sphere, symbol, label } = STYLE[point.change]
  wrap.title = `Tủ ${point.code} · ${label}`
  if (point.inFile) {
    wrap.insertAdjacentHTML(
      'beforeend',
      `<span style="position:absolute;inset:-1px;border-radius:9px;box-shadow:${IN_FILE_RING};pointer-events:none;"></span>`
    )
  }
  if (symbol) {
    wrap.insertAdjacentHTML(
      'beforeend',
      `<span style="position:absolute;top:-8px;right:-8px;z-index:4;width:16px;height:16px;border-radius:9999px;border:1.5px solid #fff;background:${sphere.body};color:#fff;font:800 11px/13px sans-serif;text-align:center;">${symbol}</span>`
    )
  }
  return element
}

const toGeoJson = (lines: DiffLine[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: lines.map(({ kind, change, line }) => ({
    type: 'Feature',
    properties: {
      kind,
      color: kind === 'feeder' && change === 'unchanged' ? FEEDER_COLOR : STYLE[change].line,
    },
    geometry: { type: 'LineString', coordinates: line },
  })),
})

/** Viền ranh giới xã, cùng kiểu nét đứt với bản đồ vẽ tuyến. */
function addCommuneLayer(map: maplibregl.Map) {
  map.addSource('import-commune', { type: 'geojson', data: toGeoJson([]) })
  map.addLayer({
    id: 'import-commune-line',
    type: 'line',
    source: 'import-commune',
    paint: { 'line-color': '#38bdf8', 'line-width': 2.5, 'line-dasharray': [3, 2] },
  })
}

// Hai lớp viền + mặt đường giống trang GIS
function addLineLayers(map: maplibregl.Map) {
  map.addSource('import-lines', { type: 'geojson', data: toGeoJson([]) })
  const layout = { 'line-join': 'round', 'line-cap': 'round' } as const
  const add = (
    id: string,
    kind: DiffLine['kind'],
    color: string | maplibregl.ExpressionSpecification,
    width: number,
    opacity: number
  ) =>
    map.addLayer({
      id,
      type: 'line',
      source: 'import-lines',
      filter: ['==', ['get', 'kind'], kind],
      layout,
      paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity },
    })
  add('import-road-bg', 'road', '#0f172a', 12, 0.55)
  add('import-road', 'road', ['get', 'color'], 8, 0.9)
  add('import-feeder-bg', 'feeder', '#ffffff', 5, 0.8)
  add('import-feeder', 'feeder', ['get', 'color'], 3, 1)
}

interface ImportDiffMapsProps {
  points: AssetPoint[]
  cabinets: AssetPoint[]
  lines: DiffLines
  selected: string | null
  focus: LngLat[] | null
  focusRequest: number
  notice: string | null
  boundary: Geometry | null
  onSelect: (key: string) => void
}

export const ImportDiffMaps: React.FC<ImportDiffMapsProps> = ({
  points,
  cabinets,
  lines,
  selected,
  focus,
  focusRequest,
  notice,
  boundary,
  onSelect,
}) => {
  const beforeRef = useRef<HTMLDivElement>(null)
  const afterRef = useRef<HTMLDivElement>(null)
  const [maps, setMaps] = useState<[maplibregl.Map, maplibregl.Map] | null>(null)
  const [styled, setStyled] = useState(0)
  const fittedRef = useRef(false)

  useEffect(() => {
    if (!beforeRef.current || !afterRef.current) return
    const create = (container: HTMLDivElement) => {
      const map = new maplibregl.Map({
        container,
        style: GOOGLE_HYBRID_STYLE,
        center: DEFAULT_MAP_CENTER,
        zoom: 13,
        maxZoom: MAP_MAX_ZOOM,
        attributionControl: { compact: true },
      })
      map.once('style.load', () => {
        addCommuneLayer(map)
        addLineLayers(map)
        setStyled((count) => count + 1)
      })
      return map
    }
    const before = create(beforeRef.current)
    const after = create(afterRef.current)
    after.addControl(new maplibregl.NavigationControl(), 'bottom-right')
    // Kéo hoặc phóng một bên thì bên kia theo
    let syncing = false
    const follow = (source: maplibregl.Map, target: maplibregl.Map) => () => {
      if (syncing) return
      syncing = true
      target.jumpTo({
        center: source.getCenter(),
        zoom: source.getZoom(),
        bearing: source.getBearing(),
        pitch: source.getPitch(),
      })
      syncing = false
    }
    before.on('move', follow(before, after))
    after.on('move', follow(after, before))
    setMaps([before, after])
    return () => {
      before.remove()
      after.remove()
      fittedRef.current = false
      setStyled(0)
    }
  }, [])

  useEffect(() => {
    if (!maps) return
    maps.forEach((map, side) => {
      const source = map.getSource('import-lines') as maplibregl.GeoJSONSource | undefined
      source?.setData(toGeoJson(side === 0 ? lines.before : lines.after))
    })
  }, [maps, lines, styled])

  useEffect(() => {
    if (!maps) return
    const outline = toBoundaryGeoJSON(boundary)
    maps.forEach((map) => {
      const source = map.getSource('import-commune') as maplibregl.GeoJSONSource | undefined
      source?.setData(outline ?? toGeoJson([]))
    })
  }, [maps, boundary, styled])

  useEffect(() => {
    if (!maps) return
    const markers: maplibregl.Marker[] = []
    const all: LngLat[] = []
    maps.forEach((map, side) => {
      const add = (element: HTMLElement, position: LngLat) => {
        all.push(position)
        markers.push(new maplibregl.Marker({ element }).setLngLat(position).addTo(map))
      }
      for (const cabinet of cabinets) {
        const position = side === 0 ? cabinet.before : cabinet.after
        const isSelected = selected === assetKey('cabinet', cabinet.code)
        if (position) add(cabinetElement(cabinet, isSelected, onSelect), position)
      }
      for (const point of points) {
        const position = side === 0 ? point.before : point.after
        const isSelected = selected === assetKey('pole', point.code)
        if (position) add(poleElement(point, side, isSelected, onSelect), position)
      }
    })
    // Tuyến mới có thể nằm ngoài vùng các cột đang có
    for (const { line } of lines.after) all.push(...line)
    if (!fittedRef.current && all.length > 0) {
      const bounds = all.reduce(
        (box, position) => box.extend(position),
        new maplibregl.LngLatBounds(all[0], all[0])
      )
      maps[0].fitBounds(bounds, { padding: 70, maxZoom: MAP_MAX_ZOOM, duration: 0 })
      fittedRef.current = true
    }
    return () => markers.forEach((marker) => marker.remove())
  }, [maps, points, cabinets, lines, selected, onSelect])

  const focusRef = useRef(focus)
  useEffect(() => {
    focusRef.current = focus
  }, [focus])

  // Chỉ zoom khi người dùng bấm, đổi lựa chọn "Thêm/Không thêm" thì khung nhìn giữ nguyên
  useEffect(() => {
    const target = focusRef.current
    if (!maps || !focusRequest || !target?.length) return
    const bounds = target.reduce(
      (box, position) => box.extend(position),
      new maplibregl.LngLatBounds(target[0], target[0])
    )
    maps[0].fitBounds(bounds, { padding: 70, maxZoom: MAP_MAX_ZOOM, duration: 600 })
  }, [maps, focusRequest])

  const missing = points.filter((p) => p.change !== 'unchanged' && !p.after).length
  const card =
    'rounded-xl border border-slate-200/80 bg-white/95 text-slate-700 shadow-lg dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200'

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="relative grid min-h-0 flex-1 grid-rows-2 gap-2 md:grid-cols-2 md:grid-rows-1">
        <div
          role="status"
          className={`pointer-events-none absolute inset-x-3 bottom-10 z-50 mx-auto w-fit px-3 py-2 text-xs font-semibold ${notice ? card : ''}`}
        >
          {notice}
        </div>
        {(['Hiện tại', 'Sau khi nhập'] as const).map((title, side) => (
          <div key={title} className="relative min-h-0 overflow-hidden rounded-2xl bg-slate-800">
            <div ref={side === 0 ? beforeRef : afterRef} className="h-full w-full" />
            <div
              className={`pointer-events-none absolute top-3 left-3 px-3 py-1.5 text-xs font-bold ${card}`}
            >
              {title}
            </div>
          </div>
        ))}
      </div>
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 text-xs ${card}`}>
        {CHANGES.map((change) => (
          <span key={change} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="relative inline-flex h-4 w-4 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
              style={{
                background: `radial-gradient(circle at 32% 28%, ${STYLE[change].sphere.highlight}, ${STYLE[change].sphere.body} 35%, ${STYLE[change].sphere.deep} 80%)`,
              }}
            >
              {STYLE[change].symbol}
            </span>
            {STYLE[change].label}
          </span>
        ))}
        {[...points, ...cabinets].some((point) => point.inFile) && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-3.5 w-3.5 rounded-full border-2"
              style={{ borderColor: IN_FILE_COLOR }}
            />
            Có trong tệp
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: getCabinetSvgString({ size: 16 }) }}
          />
          Tủ điện
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-1.5 w-4 rounded-full bg-slate-500" />
          Tuyến đường
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-1 w-4 rounded-full bg-violet-600" />
          Mạch điện
        </span>
        {boundary && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-sky-400" />
            Ranh giới xã
          </span>
        )}
        {missing > 0 && <span>{missing} cột chưa có tọa độ nên không hiện.</span>}
      </div>
    </div>
  )
}
