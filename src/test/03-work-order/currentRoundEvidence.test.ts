import { describe, it, expect } from 'vitest'
import type { EvidenceItem, WorkOrderPoleLocation } from '../../types/workorders/orders'
import { pickCurrentPoleEvidence } from '../../utils/work-schedule/currentRoundEvidence'

const ev = (id: string, poleId: string, capturedAt: string, uploadedAt: string): EvidenceItem => ({
  evidence_id: id,
  pole_id: poleId,
  kind: 'observation',
  captured_at: capturedAt,
  uploaded_at: uploadedAt,
  uploaded_by: 'USR-0003',
  thumbnail_url: null,
  original_url: null,
})

const loc = (poleId: string, capturedAt: string | null): WorkOrderPoleLocation => ({
  pole_id: poleId,
  lat: 10,
  lng: 106,
  captured_at: capturedAt,
})

// Lần 1 nộp lúc 20h, bị yêu cầu làm lại, lần 2 nộp lúc 21h
const round1 = [
  ev('EVD-0001', 'POLE-0007', '2026-12-06T13:00:00.123456Z', '2026-12-06T13:05:00Z'),
  ev('EVD-0002', 'POLE-0010', '2026-12-06T13:01:00.5Z', '2026-12-06T13:05:01Z'),
]
const round2 = [
  ev('EVD-0003', 'POLE-0007', '2026-12-06T14:00:00Z', '2026-12-06T14:10:00Z'),
  ev('EVD-0004', 'POLE-0010', '2026-12-06T14:01:00Z', '2026-12-06T14:10:01Z'),
]

describe('pickCurrentPoleEvidence', () => {
  it('chỉ giữ ảnh của lần nộp lại khi cả hai cột được đo lại', () => {
    const picked = pickCurrentPoleEvidence(
      [...round1, ...round2],
      [loc('POLE-0007', '2026-12-06T14:00:00Z'), loc('POLE-0010', '2026-12-06T14:01:00Z')]
    )
    expect([...picked.values()].map((e) => e.evidence_id)).toEqual(['EVD-0003', 'EVD-0004'])
  })

  it('cột không đo lại giữ ảnh của lần trước', () => {
    const picked = pickCurrentPoleEvidence(
      [...round1, ...round2.slice(0, 1)],
      [loc('POLE-0007', '2026-12-06T14:00:00Z'), loc('POLE-0010', '2026-12-06T13:01:00.500Z')]
    )
    expect(picked.get('POLE-0007')?.evidence_id).toBe('EVD-0003')
    expect(picked.get('POLE-0010')?.evidence_id).toBe('EVD-0002')
  })

  it('ảnh mới chụp sớm hơn ảnh cũ (chọn từ thư viện) vẫn được chọn theo tọa độ hiện tại', () => {
    const fromGallery = [
      ev('EVD-0005', 'POLE-0007', '2026-12-01T12:00:00Z', '2026-12-06T14:10:00Z'),
      ev('EVD-0006', 'POLE-0010', '2026-12-01T12:01:00Z', '2026-12-06T14:10:01Z'),
    ]
    // API xếp theo captured_at nên ảnh mới đứng trước ảnh cũ
    const picked = pickCurrentPoleEvidence(
      [...fromGallery, ...round1],
      [loc('POLE-0007', '2026-12-01T12:00:00Z'), loc('POLE-0010', '2026-12-01T12:01:00Z')]
    )
    expect([...picked.values()].map((e) => e.evidence_id)).toEqual(['EVD-0005', 'EVD-0006'])
  })

  it('không khớp thời điểm chụp thì lấy ảnh tải lên muộn nhất của cột', () => {
    const picked = pickCurrentPoleEvidence(
      [...round2.slice(0, 1), ...round1.slice(0, 1)],
      [loc('POLE-0007', null), loc('POLE-0010', '2026-12-06T14:01:00Z')]
    )
    expect(picked.get('POLE-0007')?.evidence_id).toBe('EVD-0003')
    expect(picked.has('POLE-0010')).toBe(false)
  })

  it('bỏ ảnh của cột không có trong báo cáo hiện tại', () => {
    const picked = pickCurrentPoleEvidence([...round1, ...round2], [loc('POLE-0007', '2026-12-06T14:00:00Z')])
    expect([...picked.keys()]).toEqual(['POLE-0007'])
  })
})
