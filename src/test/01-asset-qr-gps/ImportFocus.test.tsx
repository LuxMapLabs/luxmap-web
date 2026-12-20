import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ImportPreviewData } from '../../feature/assetImport/importSlice'
import { ImportChangeList } from '../../pages/assets/components/import/ImportChangeList'
import { ImportDiffMaps } from '../../pages/assets/components/import/ImportDiffMaps'
import {
  buildCabinetPoints,
  buildFeederLines,
  buildPolePoints,
  focusPositions,
} from '../../pages/assets/components/import/importModel'

const fitBounds = vi.fn()

vi.mock('maplibre-gl', () => {
  class Bounds {
    points: number[][] = []
    constructor(first: number[]) {
      this.points.push(first)
    }
    extend(point: number[]) {
      this.points.push(point)
      return this
    }
  }
  class Map {
    fitBounds = fitBounds
    on = vi.fn()
    once = vi.fn()
    addControl = vi.fn()
    remove = vi.fn()
    getSource = vi.fn()
  }
  class Marker {
    setLngLat = () => this
    addTo = () => this
    remove = vi.fn()
  }
  return { Map, Marker, NavigationControl: class {}, LngLatBounds: Bounds }
})

const newItem = (asset_type: string, asset_code: string) => ({
  asset_type,
  asset_code,
  status: 'NEW',
  conflict_id: `${asset_type}-${asset_code}`,
})

const data: ImportPreviewData = {
  preview: {
    items: [
      newItem('segment', 'SEG'),
      newItem('cabinet', 'TU'),
      newItem('feeder', 'MACH'),
      newItem('pole', 'P1'),
      newItem('pole', 'P2'),
      newItem('pole', 'P3'),
      newItem('fixture', 'D3'),
    ],
    conflicts: [],
    errors: [],
  },
  existingPoles: [],
  existingCabinets: [],
  existingFeeders: [],
  existingSegments: [],
  segmentList: [],
  file: {
    poles: { P1: [106.1, 10.1], P2: [106.2, 10.2] },
    cabinets: { TU: [106.0, 10.0] },
    segments: {
      SEG: [
        [106.1, 10.1],
        [106.3, 10.3],
      ],
    },
    feederCabinet: { MACH: 'TU' },
    poleFeeder: { P1: 'MACH', P2: 'MACH', P3: 'MACH' },
    lampPole: { D3: 'P3' },
    poleSegment: {},
  },
  mapError: null,
}

function focusOf(key: string, source = data, decisions = {}) {
  const poles = buildPolePoints(source, decisions)
  const cabinets = buildCabinetPoints(source, decisions)
  const lines = buildFeederLines(source, decisions, poles, cabinets)
  return focusPositions(source, key, poles, cabinets, lines)
}

describe('focusPositions', () => {
  it('cột, tủ, tuyến trả đúng toạ độ của mình', () => {
    expect(focusOf('pole:P1')).toEqual([[106.1, 10.1]])
    expect(focusOf('cabinet:TU')).toEqual([[106.0, 10.0]])
    expect(focusOf('segment:SEG')).toEqual(data.file.segments.SEG)
  })

  it('mạch ôm cả tủ và các cột của mạch', () => {
    expect(focusOf('feeder:MACH')).toEqual([
      [106.0, 10.0],
      [106.1, 10.1],
      [106.2, 10.2],
    ])
  })

  it('mạch không có toạ độ tủ vẫn ôm các cột', () => {
    const noCabinet = { ...data, file: { ...data.file, cabinets: {} } }
    expect(focusOf('feeder:MACH', noCabinet)).toEqual([
      [106.1, 10.1],
      [106.2, 10.2],
    ])
  })

  it('cột chọn "Không thêm" vẫn zoom tới vị trí trong tệp', () => {
    expect(focusOf('pole:P1', data, { 'pole-P1': 'SKIP_BRANCH' })).toEqual([[106.1, 10.1]])
  })

  it('cột không có toạ độ và đèn trên cột đó trả rỗng', () => {
    expect(focusOf('pole:P3')).toEqual([])
    expect(focusOf('fixture:D3')).toEqual([])
  })
})

describe('ImportDiffMaps — zoom theo lần bấm', () => {
  const props = {
    points: [],
    cabinets: [],
    lines: { before: [], after: [] },
    selected: null,
    boundary: null,
    notice: null,
    onSelect: vi.fn(),
  }

  beforeEach(() => fitBounds.mockClear())

  it('zoom mỗi lần bấm, không zoom lại khi chỉ đổi dữ liệu', () => {
    const { rerender } = render(<ImportDiffMaps {...props} focus={null} focusRequest={0} />)
    expect(fitBounds).not.toHaveBeenCalled()

    rerender(<ImportDiffMaps {...props} focus={[[106, 10]]} focusRequest={1} />)
    expect(fitBounds).toHaveBeenCalledTimes(1)

    rerender(<ImportDiffMaps {...props} focus={[[106, 10]]} focusRequest={1} />)
    expect(fitBounds).toHaveBeenCalledTimes(1)

    rerender(<ImportDiffMaps {...props} focus={[[106, 10]]} focusRequest={2} />)
    expect(fitBounds).toHaveBeenCalledTimes(2)
  })

  it('không có toạ độ thì không zoom và hiện thông báo', () => {
    render(
      <ImportDiffMaps
        {...props}
        focus={[]}
        focusRequest={1}
        notice="Cột điện P3 chưa có tọa độ nên bản đồ không zoom tới được."
      />
    )
    expect(fitBounds).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Cột điện P3 chưa có tọa độ')
  })
})

describe('ImportChangeList — bấm thẻ', () => {
  it('thẻ là group có tên, bấm tiêu đề chỉ chọn một lần', () => {
    const onSelect = vi.fn()
    const conflict = {
      conflict_id: 'cabinet-TU',
      conflict_type: 'NEW_CABINET_CONFIRMATION',
      asset_type: 'cabinet',
      asset_code: 'TU',
      available_actions: ['SKIP_BRANCH', 'MERGE_BRANCH'],
    }
    render(
      <ImportChangeList
        data={data}
        conflicts={[conflict]}
        decisions={{ 'cabinet-TU': 'MERGE_BRANCH' }}
        selected="cabinet:TU"
        onSelect={onSelect}
        onChoose={vi.fn()}
        busy={false}
        onRemoveRoute={vi.fn()}
      />
    )

    expect(screen.getByRole('group', { name: 'Tủ điện TU' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tủ điện TU' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('cabinet:TU')
  })
})
