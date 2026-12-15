import React, { useMemo } from 'react'
import { MapPin, Plus, X } from 'lucide-react'
import type { FaultItem } from '../../../types/faults/faults'
import {
  MAX_WORK_ORDER_SEGMENTS,
  NEARBY_SEGMENT_RADIUS_KM,
  formatDistanceKm,
  rankNearbySegments,
} from '../../../utils/work-schedule/nearbySegments'

interface NearbySegmentPickerProps {
  /** Sự cố chọn được cho loại phiếu này, của cả xã */
  candidates: FaultItem[]
  /** Tuyến đã chọn, tuyến chính đứng đầu */
  segmentIds: string[]
  /** Chỉ gợi ý các tuyến này (cùng xã với tuyến chính) */
  allowedSegmentIds: string[]
  segmentName: (segmentId: string) => string
  onAdd: (segmentId: string) => void
  onRemove: (segmentId: string) => void
}

/** Tuyến đã chọn (bỏ được tuyến thêm) và các tuyến gần đó còn sự cố chờ phân lịch, gần nhất trước */
export const NearbySegmentPicker: React.FC<NearbySegmentPickerProps> = ({
  candidates,
  segmentIds,
  allowedSegmentIds,
  segmentName,
  onAdd,
  onRemove,
}) => {
  const nearby = useMemo(() => {
    const allowed = new Set(allowedSegmentIds)
    return rankNearbySegments(
      candidates.filter((f) => f.segment_id && allowed.has(f.segment_id)),
      segmentIds
    )
  }, [candidates, segmentIds, allowedSegmentIds])

  if (segmentIds.length === 0) return null
  const isFull = segmentIds.length >= MAX_WORK_ORDER_SEGMENTS

  return (
    <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-white/80 border border-slate-200 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-bold text-slate-600 flex items-center gap-1">
          <MapPin className="w-3 h-3 text-teal-600" />
          Tuyến trong phiếu ({segmentIds.length}/{MAX_WORK_ORDER_SEGMENTS}):
        </span>
        {segmentIds.map((id, index) => (
          <span
            key={id}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 font-bold text-teal-800"
          >
            {segmentName(id)}
            {index === 0 ? (
              <span className="font-semibold text-teal-600">(chính)</span>
            ) : (
              <button
                type="button"
                onClick={() => onRemove(id)}
                aria-label={`Bỏ tuyến ${segmentName(id)}`}
                className="p-0.5 rounded-full text-teal-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}
      </div>

      {isFull ? (
        <span className="text-slate-500">Đã đủ {MAX_WORK_ORDER_SEGMENTS} tuyến cho một phiếu.</span>
      ) : nearby.length === 0 ? (
        <span className="text-slate-500">
          Không có tuyến nào trong vòng {NEARBY_SEGMENT_RADIUS_KM} km còn sự cố chờ phân lịch.
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-bold text-slate-600">Tuyến gần đó:</span>
          {nearby.map((s) => (
            <button
              key={s.segmentId}
              type="button"
              onClick={() => onAdd(s.segmentId)}
              title={`Thêm tuyến ${segmentName(s.segmentId)} vào phiếu`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-300 font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 transition cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              {segmentName(s.segmentId)} · cách {formatDistanceKm(s.distanceKm)} · {s.faultCount} sự
              cố
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default NearbySegmentPicker
