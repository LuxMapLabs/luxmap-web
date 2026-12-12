import { describe, it, expect } from 'vitest'
import { groupPhotosByPole } from '../../utils/work-schedule/photoGroups'

const photo = (id: string, poleId?: string | null) => ({ id, poleId })

describe('groupPhotosByPole', () => {
  it('gom ảnh theo cột theo thứ tự cho trước, ảnh không gắn cột để cuối', () => {
    const groups = groupPhotosByPole(
      [photo('a', 'POLE-2'), photo('b', null), photo('c', 'POLE-1'), photo('d', 'POLE-2')],
      ['POLE-1', 'POLE-2']
    )
    expect(groups.map((g) => [g.poleId, g.photos.map((p) => p.id)])).toEqual([
      ['POLE-1', ['c']],
      ['POLE-2', ['a', 'd']],
      [null, ['b']],
    ])
  })

  it('cột có ảnh mà không nằm trong danh sách vẫn có nhóm riêng, cột không ảnh thì bỏ qua', () => {
    const groups = groupPhotosByPole([photo('a', 'POLE-9')], ['POLE-1', undefined, null])
    expect(groups.map((g) => g.poleId)).toEqual(['POLE-9'])
  })

  it('ảnh cũ chưa gắn cột (phiếu kiểm tra trước khi mobile cập nhật) nằm chung nhóm "Chưa gắn cột"', () => {
    const groups = groupPhotosByPole([photo('a'), photo('b', '')], ['POLE-1'])
    expect(groups).toEqual([{ key: 'unassigned', poleId: null, photos: [photo('a'), photo('b', '')] }])
  })
})
