import type { WorkOrderPoleLampReport, WorkOrderPoleLocation } from '../../types/workorders/orders'

/**
 * Tổng hợp báo cáo của phiếu cập nhật vị trí cột (drift PG-24).
 *
 * Kỹ sư báo mỗi cột theo một trong hai dạng:
 * - `pole_locations[]`: có tọa độ (cột mới đặt hoặc cột dời), nhãn Sáng/Tắt tùy chọn;
 * - `pole_lamp_reports[]`: cột đã có GPS lúc tạo phiếu, chỉ báo trạng thái đèn, giữ vị trí cũ.
 *
 * Một cột chỉ nằm ở một trong hai danh sách. Cột thiếu là cột không có ở cả hai.
 */
export function summarizePoleReports(
  poleIds: string[],
  locations: WorkOrderPoleLocation[],
  lampReports: WorkOrderPoleLampReport[]
) {
  const all = [...locations, ...lampReports]
  const reported = new Set(all.map((r) => r.pole_id).filter((id): id is string => Boolean(id)))
  return {
    reportedCount: reported.size,
    locationCount: locations.length,
    lampOnlyCount: lampReports.length,
    missingPoleIds: poleIds.filter((id) => !reported.has(id)),
    lampOffPoleIds: all
      .filter((r) => r.observed_lamp_state === 'off' && r.pole_id)
      .map((r) => r.pole_id as string),
  }
}
