import { describe, it, expect } from 'vitest'
import { groupPhotosBy, groupPhotosByPole, splitPhotosByRound } from '../../utils/work-schedule/photoGroups'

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

describe('splitPhotosByRound', () => {
  const up = (id: string, uploadedAt?: string | null) => ({ id, uploadedAt })

  it('phiếu chưa từng bị trả: mọi ảnh là của lần nộp hiện tại', () => {
    const photos = [up('a', '2026-12-10T01:00:00Z')]
    expect(splitPhotosByRound(photos, null)).toEqual({ current: photos, previous: [] })
  })

  it('ảnh tải trước lần trả gần nhất là của lần nộp trước; ảnh thiếu uploaded_at giữ ở lần hiện tại', () => {
    const old = up('old', '2026-12-10T01:00:00Z')
    const fresh = up('new', '2026-12-11T01:00:00Z')
    const noTime = up('x', null)
    expect(splitPhotosByRound([old, fresh, noTime], '2026-12-10T08:00:00Z')).toEqual({
      current: [fresh, noTime],
      previous: [old],
    })
  })
})

describe('groupPhotosBy (ảnh bảo dưỡng theo tài sản)', () => {
  const ev = (id: string, assetId?: string | null) => ({ id, assetId })

  it('theo thứ tự asset_targets, ảnh không gắn tài sản để cuối', () => {
    const groups = groupPhotosBy([ev('1', 'NODE-001'), ev('2'), ev('3', 'CAB-001')], (p) => p.assetId, ['CAB-001', 'NODE-001'])
    expect(groups.map((g) => [g.id, g.photos.map((p) => p.id)])).toEqual([
      ['CAB-001', ['3']],
      ['NODE-001', ['1']],
      [null, ['2']],
    ])
  })
})
