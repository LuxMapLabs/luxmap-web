import type { ReportEvidencePhoto } from '../../types/reports/report'
import type { EvidenceItem, WorkOrderDetail } from '../../types/workorders/orders'

/**
 * Ảnh đưa vào báo cáo nghiệm thu: mỗi cột một ảnh sau sửa mới nhất, kèm ảnh trước nếu kỹ sư có gửi.
 * Máy chủ giữ ảnh của mọi lần nộp và trả theo giờ chụp tăng dần, nên ảnh đứng sau cùng là ảnh mới nhất.
 * Cột khai "Chưa sửa được" không lấy ảnh sau sửa (có thể còn lại từ lần nộp trước).
 * Ảnh không gắn cột (phiếu cũ, phiếu IoT) gom chung một nhóm ở cuối.
 */
export function toReportPhotos(
  evidence: EvidenceItem[],
  order: Pick<WorkOrderDetail, 'faults' | 'fixture_changes'>,
  poleCodes: Record<string, string>
): ReportEvidencePhoto[] {
  const notFixed = (order.fixture_changes ?? []).filter((c) => c.action === 'not_fixed').map((c) => c.pole_id)
  const usable = evidence.filter((e) => e.evidence_id && e.original_url)
  const latest = (kind: 'before' | 'after', poleId: string | null) =>
    usable.filter((e) => e.kind === kind && (e.pole_id || null) === poleId).pop()

  const poleIds = [...(order.faults ?? []).map((f) => f.pole_id), ...usable.map((e) => e.pole_id)].filter(
    (id, i, all): id is string => Boolean(id) && all.indexOf(id) === i
  )

  return [...poleIds, null].flatMap((poleId) =>
    (['before', 'after'] as const).flatMap((kind) => {
      const photo = latest(kind, poleId)
      if (!photo || (kind === 'after' && poleId && notFixed.includes(poleId))) return []
      return {
        id: photo.evidence_id as string,
        kind,
        url: photo.original_url as string,
        capturedAt: photo.captured_at ? new Date(photo.captured_at).toLocaleString('vi-VN') : undefined,
        locationText: poleId ? `Cột ${poleCodes[poleId] || poleId}` : undefined,
      }
    })
  )
}
