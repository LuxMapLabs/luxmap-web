import { mapAPI } from './mapAPI'
import type { FaultyPole } from '../../utils/faults/faultyPoles'

/** bbox là tham số bắt buộc của /map/poles; không cần giới hạn vùng nên lấy khung ôm trọn Việt Nam */
export const VIETNAM_BBOX = '102,8,118,24'

/**
 * Cột đang mất sáng hoặc sáng yếu, của một tuyến hoặc cả địa bàn. Không gửi data_source để lấy cùng nguồn mặc định với
 * statistics/fixture-status, số cột mới khớp. Cột chưa có GPS không nằm trong kết quả của /map/poles.
 */
export async function fetchFaultyPoles(segmentId?: string): Promise<FaultyPole[]> {
  const res = await mapAPI.getPoles({ bbox: VIETNAM_BBOX, status: 'out,dim', segment_id: segmentId })
  return (res.features || []).flatMap(({ properties: p }) =>
    p.pole_id && p.segment_id && (p.fixture_status === 'out' || p.fixture_status === 'dim')
      ? [{ poleId: p.pole_id, segmentId: p.segment_id, status: p.fixture_status }]
      : []
  )
}
