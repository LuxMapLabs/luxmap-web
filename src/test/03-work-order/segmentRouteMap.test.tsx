import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'

const { container, loads, zoom } = vi.hoisted(() => ({
  container: document.createElement('div'),
  loads: [] as Array<() => void>,
  zoom: { enable: vi.fn(), disable: vi.fn() },
}))

vi.mock('maplibre-gl', () => {
  class Marker {
    element: HTMLElement
    constructor(options: { element: HTMLElement }) {
      this.element = options.element
    }
    getElement() {
      return this.element
    }
    setDraggable() {
      return this
    }
    setLngLat() {
      return this
    }
    on() {
      return this
    }
    // Như bản đồ thật: marker nằm trong khung bản đồ nên sự kiện nổi lên tới khung
    addTo() {
      container.appendChild(this.element)
      return this
    }
    remove() {
      this.element.remove()
      return this
    }
  }
  class LngLatBounds {
    extend() {
      return this
    }
  }
  function Map() {
    const known: Record<string, unknown> = {
      doubleClickZoom: zoom,
      scrollZoom: { enable: vi.fn(), disable: vi.fn() },
      getSource: () => ({ setData: vi.fn() }),
      on: (event: string, cb: () => void) => {
        if (event === 'load') loads.push(cb)
      },
    }
    return new Proxy(known, { get: (target, key: string) => target[key] ?? (() => undefined) })
  }
  return { Map, Marker, LngLatBounds, default: {} }
})

import { SegmentRouteMap } from '../../components/SegmentRouteMap'
import assetReducer from '../../feature/assets/assetSlice'
import mapReducer from '../../feature/map/mapSlice'

describe('SegmentRouteMap của Xem GIS', () => {
  beforeEach(() => {
    loads.length = 0
    container.replaceChildren()
    vi.clearAllMocks()
  })

  it('nhấp đúp bản đồ vẫn phóng to; nhấp đúp điểm uốn chỉ xoá, không lan ra bản đồ', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    const onRemoveVertex = vi.fn()
    const onMapDoubleClick = vi.fn()
    container.addEventListener('dblclick', onMapDoubleClick)
    render(
      <Provider store={configureStore({ reducer: { assets: assetReducer, map: mapReducer } })}>
        <SegmentRouteMap
          coordinates={[[106.49, 10.97], [106.492, 10.971], [106.494, 10.972]]}
          onMoveVertex={vi.fn()}
          onInsertVertex={vi.fn()}
          onRemoveVertex={onRemoveVertex}
        />
      </Provider>
    )
    act(() => loads.forEach((load) => load()))
    expect(zoom.disable).not.toHaveBeenCalled()

    const bend = container.querySelectorAll('[title*="nhấp đúp để xoá"]')[1]
    bend.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(onRemoveVertex).toHaveBeenCalledWith(1)
    expect(onMapDoubleClick).not.toHaveBeenCalled()

    container.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(onMapDoubleClick).toHaveBeenCalledTimes(1)
  })

  it('màu ghim theo trạng thái đèn; lỗi vị trí chỉ đổi viền và thêm dấu cảnh báo', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    const store = configureStore({ reducer: { assets: assetReducer, map: mapReducer } })
    const ui = (invalid: string[]) => (
      <Provider store={store}>
        <SegmentRouteMap
          coordinates={[[106.49, 10.97], [106.494, 10.972]]}
          poles={[
            { id: 'A', coord: [106.491, 10.97], status: 'out' },
            { id: 'B', coord: [106.492, 10.97], status: 'normal' },
            { id: 'C', coord: [106.493, 10.97], variant: 'segment' },
          ]}
          editablePoleIds={['A', 'B']}
          labeledPoleIds={['A', 'B']}
          invalidPoleIds={invalid}
        />
      </Provider>
    )
    const { rerender } = render(ui([]))
    act(() => loads.forEach((load) => load()))
    const badges = () => [...container.querySelectorAll<HTMLElement>('.draggable-pole-badge')]
    const [red, green] = badges().map((b) => b.style.background)
    expect(badges().map((b) => b.textContent?.trim())).toEqual(['✥ A', '✥ B'])
    expect(red).not.toBe(green)

    const border = badges()[1].style.border
    rerender(ui(['B', 'C']))
    expect(badges().map((b) => b.textContent?.trim())).toEqual(['✥ A', '⚠ ✥ B'])
    expect(badges().map((b) => b.style.background)).toEqual([red, green])
    expect(badges()[1].style.border).not.toBe(border)
  })
})
