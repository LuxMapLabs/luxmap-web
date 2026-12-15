import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NearbySegmentPicker } from '../../pages/work-schedule/components/NearbySegmentPicker'
import type { FaultItem } from '../../types/faults/faults'

const candidates = Array.from(
  { length: 8 },
  (_, i) =>
    ({
      fault_id: `F${i}`,
      segment_id: `S${i}`,
      pole_id: `P${i}`,
      location: { lat: 10 + i * 0.002, lng: 106.5 },
      fault_status: 'confirmed',
      allowed_actions: [],
      needs_inspection: false,
    }) as FaultItem
)

const Harness = ({ faults = candidates }: { faults?: FaultItem[] }) => {
  const [ids, setIds] = useState(['S0'])
  return (
    <NearbySegmentPicker
      candidates={faults}
      segmentIds={ids}
      allowedSegmentIds={candidates.map((f) => f.segment_id || '')}
      segmentName={(id) => `Tuyến ${id}`}
      onAdd={(id) => setIds([...ids, id])}
      onRemove={(id) => setIds(ids.filter((s) => s !== id))}
    />
  )
}

afterEach(cleanup)

describe('NearbySegmentPicker', () => {
  it('mặc định 3 km, hiện 4 hàng, mở rộng/thu gọn; Tất cả vẫn chỉ hiện 4 hàng ban đầu', () => {
    render(<Harness />)
    expect(screen.getByRole('radio', { name: '3 km' })).toHaveProperty('checked', true)
    expect(screen.getAllByRole('button', { name: /^Thêm tuyến/ })).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm (3)' }))
    expect(screen.getAllByRole('button', { name: /^Thêm tuyến/ })).toHaveLength(7)
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn' }))
    expect(screen.getAllByRole('button', { name: /^Thêm tuyến/ })).toHaveLength(4)
    fireEvent.click(screen.getByRole('radio', { name: 'Tất cả' }))
    expect(screen.getAllByRole('button', { name: /^Thêm tuyến/ })).toHaveLength(4)
  })

  it('thêm bằng cả hàng: gợi ý biến mất, có chip bỏ được; tuyến chính không có nút bỏ', () => {
    render(<Harness />)
    expect(screen.queryByRole('button', { name: 'Bỏ tuyến Tuyến S0' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tuyến Tuyến S1' }))
    expect(screen.queryByRole('button', { name: 'Thêm tuyến Tuyến S1' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ tuyến Tuyến S1' }))
    expect(screen.getByRole('button', { name: 'Thêm tuyến Tuyến S1' })).toBeTruthy()
  })

  it('rỗng: mở rộng tới mức tiếp theo; mở picker mới reset về 3 km', () => {
    const { unmount } = render(
      <Harness
        faults={[candidates[0], { ...candidates[1], location: { lat: 10.06, lng: 106.5 } }]}
      />
    )
    expect(
      screen.getByText('Không có tuyến nào trong vòng 3 km còn sự cố chờ phân lịch.')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng bán kính' }))
    expect(screen.getByRole('radio', { name: '5 km' })).toHaveProperty('checked', true)
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng bán kính' }))
    expect(screen.getByRole('button', { name: 'Thêm tuyến Tuyến S1' })).toBeTruthy()
    unmount()
    render(<Harness />)
    expect(screen.getByRole('radio', { name: '3 km' })).toHaveProperty('checked', true)
  })
})
