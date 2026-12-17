import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ImportPreviewData } from '../../feature/assetImport/importSlice'
import { ImportChangeList } from '../../pages/assets/components/import/ImportChangeList'

function makeData(preview: ImportPreviewData['preview']): ImportPreviewData {
  return {
    preview,
    existingPoles: [],
    existingCabinets: [],
    existingFeeders: [],
    existingSegments: [],
    segmentList: [],
    file: {
      poles: {},
      cabinets: {},
      segments: {},
      feederCabinet: {},
      poleFeeder: {},
      lampPole: {},
      poleSegment: {},
    },
    mapError: null,
  }
}

describe('ImportChangeList — thông số trụ', () => {
  it('hiển thị đầy đủ 5 trường mới theo tiếng Việt cho cột mới (NEW_POLE_CONFIRMATION)', () => {
    const conflict = {
      conflict_id: 'pole-2',
      conflict_type: 'NEW_POLE_CONFIRMATION',
      asset_type: 'pole',
      asset_code: 'CTA-001',
      existing_data: undefined,
      incoming_data: {
        external_ref: 'CTA-001',
        geom_wkt: 'POINT(106.7015 10.7768)',
        is_owned: 'true',
        material: 'reinforced_concrete',
        height_m: '8.5',
        cross_section_size_mm: '200',
        cross_section_shape: 'round',
      },
      changed_fields: [],
      available_actions: ['SKIP_BRANCH', 'MERGE_BRANCH'],
      recommended_action: 'SKIP_BRANCH',
      dependencies: [],
    }
    const data = makeData({
      import_session_id: 'sess-1',
      status: 'awaiting_decisions',
      items: [
        {
          sheet: 'Cột điện',
          row: 2,
          asset_type: 'pole',
          asset_code: 'CTA-001',
          status: 'NEW',
          conflict_id: 'pole-2',
        },
      ],
      conflicts: [conflict],
      errors: [],
    })

    render(
      <ImportChangeList
        data={data}
        conflicts={[conflict]}
        decisions={{ 'pole-2': 'MERGE_BRANCH' }}
        selected={null}
        onSelect={vi.fn()}
        onChoose={vi.fn()}
        busy={false}
        onRemoveRoute={vi.fn()}
      />
    )

    expect(screen.getByText(/\+ Thuộc đơn vị quản lý: Có/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Chất liệu trụ: Bê tông cốt thép/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Chiều cao trụ \(m\): 8\.5/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Kích thước ngang trụ \(mm\): 200/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Hình dạng tiết diện trụ: Tròn/)).toBeInTheDocument()
  })

  it('hiển thị diff giá trị cũ/mới bằng tiếng Việt khi cập nhật trụ (ATTRIBUTE_CONFLICT)', () => {
    const conflict = {
      conflict_id: 'pole-3',
      conflict_type: 'ATTRIBUTE_CONFLICT',
      asset_type: 'pole',
      asset_code: 'CTA-002',
      existing_data: {
        id: 'POLE-0002',
        is_owned: 'false',
        material: 'wood',
        height_m: '7',
        cross_section_size_mm: '150',
        cross_section_shape: 'square',
      },
      incoming_data: {
        external_ref: 'CTA-002',
        is_owned: 'true',
        material: 'steel',
        height_m: '9',
        cross_section_size_mm: '220',
        cross_section_shape: 'other',
      },
      changed_fields: [
        { field: 'is_owned', existing: 'false', incoming: 'true' },
        { field: 'material', existing: 'wood', incoming: 'steel' },
        { field: 'height_m', existing: '7', incoming: '9' },
        { field: 'cross_section_size_mm', existing: '150', incoming: '220' },
        { field: 'cross_section_shape', existing: 'square', incoming: 'other' },
      ],
      available_actions: ['KEEP_EXISTING', 'USE_IMPORTED'],
      recommended_action: 'KEEP_EXISTING',
      dependencies: [],
    }
    const data = makeData({
      import_session_id: 'sess-2',
      status: 'awaiting_decisions',
      items: [
        {
          sheet: 'Cột điện',
          row: 3,
          asset_type: 'pole',
          asset_code: 'CTA-002',
          status: 'MODIFIED',
          conflict_id: 'pole-3',
        },
      ],
      conflicts: [conflict],
      errors: [],
    })

    render(
      <ImportChangeList
        data={data}
        conflicts={[conflict]}
        decisions={{ 'pole-3': 'USE_IMPORTED' }}
        selected={null}
        onSelect={vi.fn()}
        onChoose={vi.fn()}
        busy={false}
        onRemoveRoute={vi.fn()}
      />
    )

    expect(screen.getByText(/- Thuộc đơn vị quản lý: Không/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Thuộc đơn vị quản lý: Có/)).toBeInTheDocument()
    expect(screen.getByText(/- Chất liệu trụ: Gỗ/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Chất liệu trụ: Thép/)).toBeInTheDocument()
    expect(screen.getByText(/- Chiều cao trụ \(m\): 7/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Chiều cao trụ \(m\): 9/)).toBeInTheDocument()
    expect(screen.getByText(/- Kích thước ngang trụ \(mm\): 150/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Kích thước ngang trụ \(mm\): 220/)).toBeInTheDocument()
    expect(screen.getByText(/- Hình dạng tiết diện trụ: Vuông/)).toBeInTheDocument()
    expect(screen.getByText(/\+ Hình dạng tiết diện trụ: Khác/)).toBeInTheDocument()
  })
})
