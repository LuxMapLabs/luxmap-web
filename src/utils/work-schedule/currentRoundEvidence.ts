import type { EvidenceItem, WorkOrderPoleLampReport, WorkOrderPoleLocation } from '../../types/workorders/orders'

const timeOf = (value?: string | null): number => (value ? Date.parse(value) : NaN)

/**
 * Ảnh hiện trường đi kèm tọa độ hiện tại của từng cột trong phiếu cập nhật GPS.
 *
 * Backend giữ mọi ảnh của phiếu qua các lần nộp (ảnh trước khi bị yêu cầu làm lại vẫn được tính),
 * và mobile ghi cùng một `captured_at` cho tọa độ của cột lẫn ảnh chụp kèm. Vì vậy ảnh của báo cáo
 * hiện tại là ảnh cùng `pole_id` và cùng `captured_at` với tọa độ đang có của cột đó; cột không đo lại
 * giữ ảnh lần trước. Không khớp được thì lấy ảnh tải lên muộn nhất của cột.
 *
 * Trả về theo thứ tự của `poleLocations`; cột không có ảnh nào thì bỏ qua.
 */
export function pickCurrentPoleEvidence(
  evidence: EvidenceItem[],
  // Báo cáo chỉ trạng thái đèn (PG-24) cũng có ảnh cùng `captured_at`, nên nhận cả hai dạng
  poleLocations: Array<WorkOrderPoleLocation | WorkOrderPoleLampReport>
): Map<string, EvidenceItem> {
  const result = new Map<string, EvidenceItem>()
  for (const location of poleLocations) {
    const poleId = location.pole_id
    if (!poleId || result.has(poleId)) continue
    const ofPole = evidence.filter((ev) => ev.pole_id === poleId)
    if (ofPole.length === 0) continue
    const capturedAt = timeOf(location.captured_at)
    const exact = Number.isNaN(capturedAt)
      ? undefined
      : ofPole.filter((ev) => timeOf(ev.captured_at) === capturedAt).pop()
    const latestUploaded = ofPole.reduce((best, ev) =>
      (timeOf(ev.uploaded_at) || 0) >= (timeOf(best.uploaded_at) || 0) ? ev : best
    )
    result.set(poleId, exact ?? latestUploaded)
  }
  return result
}
