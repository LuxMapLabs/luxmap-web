import * as maplibregl from 'maplibre-gl'
import { edgeMidpoints, insertVertex, moveVertex, removeVertex, type BendEdge, type LngLat } from './lineEdit'

export interface BendHandleCallbacks {
  /** Đang kéo: hình tạm của cạnh `key` (hai đầu + điểm uốn), để vẽ lại đường ngay. */
  onDrag: (key: string, points: LngLat[]) => void
  /** Thả tay / xoá điểm uốn: danh sách điểm uốn mới của cạnh `key` (không gồm hai đầu). */
  onChange: (key: string, bends: LngLat[]) => void
}

const stopClick = (el: HTMLElement) => el.addEventListener('click', (ev) => ev.stopPropagation())

// Điểm uốn đã đặt: chấm trắng viền xanh, kéo để dời, nhấp đúp để xoá
const createBendDot = () => {
  const el = document.createElement('div')
  el.title = 'Điểm uốn: kéo để chỉnh đường · nhấp đúp để xoá'
  el.dataset.handle = 'bend'
  el.style.cssText =
    'width:12px;height:12px;border-radius:50%;background:#ffffff;border:3px solid #16a34a;box-shadow:0 1px 4px rgba(0,0,0,0.55);cursor:grab'
  return el
}

// Chấm mờ giữa cạnh: kéo ra để thêm điểm uốn
const createMidDot = () => {
  const el = document.createElement('div')
  el.title = 'Kéo để uốn đoạn tuyến'
  el.dataset.handle = 'bend-mid'
  el.style.cssText =
    'width:10px;height:10px;border-radius:50%;background:rgba(255,255,255,0.6);border:2px solid #16a34a;opacity:0.85;cursor:grab'
  return el
}

/**
 * Vẽ tay nắm uốn trên các cạnh vừa vẽ lại: chấm mờ giữa mỗi đoạn (kéo ra để thêm điểm uốn) và chấm trắng
 * ở mỗi điểm uốn (kéo để dời, nhấp đúp để xoá). Đỉnh hai đầu cạnh (cột, mốc) không kéo ở đây.
 * Trả danh sách marker để gỡ khi vẽ lại.
 */
export const drawBendHandles = (
  map: maplibregl.Map,
  edges: BendEdge[],
  { onDrag, onChange }: BendHandleCallbacks
): maplibregl.Marker[] => {
  const markers: maplibregl.Marker[] = []
  const bendsOf = (points: LngLat[]) => points.slice(1, -1)

  edges.forEach(({ key, points }) => {
    points.forEach((coord, j) => {
      if (j === 0 || j === points.length - 1) return
      const el = createBendDot()
      stopClick(el)
      el.addEventListener('dblclick', (ev) => {
        ev.stopPropagation()
        ev.preventDefault()
        onChange(key, bendsOf(removeVertex(points, j)))
      })
      const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(coord).addTo(map)
      marker.on('drag', () => {
        const at = marker.getLngLat()
        onDrag(key, moveVertex(points, j, [at.lng, at.lat]))
      })
      marker.on('dragend', () => {
        const at = marker.getLngLat()
        onChange(key, bendsOf(moveVertex(points, j, [at.lng, at.lat])))
      })
      markers.push(marker)
    })

    edgeMidpoints(points).forEach((mid, i) => {
      const el = createMidDot()
      stopClick(el)
      const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(mid).addTo(map)
      marker.on('drag', () => {
        const at = marker.getLngLat()
        onDrag(key, insertVertex(points, i + 1, [at.lng, at.lat]))
      })
      marker.on('dragend', () => {
        const at = marker.getLngLat()
        onChange(key, bendsOf(insertVertex(points, i + 1, [at.lng, at.lat])))
      })
      markers.push(marker)
    })
  })

  return markers
}
