import React, { useId, useMemo, useState } from 'react'
import { MapPin, X } from 'lucide-react'
import type { SegmentListItem, TopologyPole } from '../../../types/assets/segments'
import type { FaultItem } from '../../../types/faults/faults'
import {
  DEFAULT_NEARBY_RADIUS_KM,
  formatDistanceKm,
  rankNearbySegments,
  rankNearbySegmentsByPoles,
  formatSegmentLength,
} from '../../../utils/work-schedule/nearbySegments'

interface NearbySegmentPickerProps {
  /** Sự cố chọn được cho loại phiếu này, của cả xã */
  candidates?: FaultItem[]
  /** Khảo sát dùng vị trí cột và thông tin tuyến, không dùng sự cố. */
  survey?: { poles: TopologyPole[]; segments: SegmentListItem[] }
  /** Tuyến đã chọn, tuyến chính đứng đầu */
  segmentIds: string[]
  /** Chỉ gợi ý các tuyến này (cùng xã với tuyến chính) */
  allowedSegmentIds: string[]
  segmentName: (segmentId: string) => string
  onAdd: (segmentId: string) => void
  onRemove: (segmentId: string) => void
}

const RADIUS_OPTIONS = [1, 3, 5, 10, null] as const

/** Tuyến đã chọn và gợi ý gần nhất; khảo sát đo theo cột, kiểm tra/sửa chữa đo theo sự cố. */
export const NearbySegmentPicker: React.FC<NearbySegmentPickerProps> = ({
  candidates,
  survey,
  segmentIds,
  allowedSegmentIds,
  segmentName,
  onAdd,
  onRemove,
}) => {
  const [radiusKm, setRadiusKm] = useState<number | null>(DEFAULT_NEARBY_RADIUS_KM)
  const [expanded, setExpanded] = useState(false)
  const radiusId = useId()
  const nearby = useMemo(() => {
    const allowed = new Set(allowedSegmentIds)
    if (survey) return rankNearbySegmentsByPoles(
      survey.poles,
      survey.segments.filter((s) => s.segment_id && allowed.has(s.segment_id)),
      segmentIds,
      radiusKm
    )
    return rankNearbySegments(
      (candidates ?? []).filter((f) => f.segment_id && allowed.has(f.segment_id)),
      segmentIds,
      radiusKm
    )
  }, [candidates, survey, segmentIds, allowedSegmentIds, radiusKm])

  if (segmentIds.length === 0) return null
  const selectedSegments = survey?.segments.filter((s) => s.segment_id && segmentIds.includes(s.segment_id)) ?? []
  const poleTotal = selectedSegments.reduce((sum, s) => sum + s.pole_count, 0)
  const lengths = selectedSegments.flatMap((s) => s.length_m === null ? [] : [s.length_m])
  const visible = expanded ? nearby : nearby.slice(0, 4)
  const chooseRadius = (radius: number | null) => {
    setRadiusKm(radius)
    setExpanded(false)
  }
  const focus =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B72D9] focus-visible:ring-offset-2'

  return (
    <div className="space-y-4 rounded-xl bg-white/60 px-3 py-3.5 text-xs backdrop-blur-sm">
      <section aria-label="Tuyến trong phiếu" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 font-bold text-slate-800">
            <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-[#0B72D9]" />
            Tuyến trong phiếu
          </h4>
          <span className="text-[11px] font-medium text-slate-500" aria-live="polite">
            {segmentIds.length} tuyến
            {survey && selectedSegments.length > 0 && ` · ${poleTotal} cột`}
            {survey && lengths.length > 0 && ` · ${formatSegmentLength(lengths.reduce((sum, length) => sum + length, 0))}`}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {segmentIds.map((id, index) => (
            <span
              key={id}
              className="inline-flex max-w-full items-center gap-2 rounded-lg bg-blue-50 px-2.5 py-1.5 text-[#0B72D9] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
            >
              <span title={segmentName(id)} className="truncate font-semibold">
                {segmentName(id)}
              </span>
              {index === 0 ? (
                <span className="shrink-0 text-[10px] font-medium">chính</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onRemove(id)}
                  aria-label={`Bỏ tuyến ${segmentName(id)}`}
                  className={`shrink-0 cursor-pointer rounded p-1 hover:bg-blue-100 ${focus}`}
                >
                  <X aria-hidden="true" className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      </section>

      <section aria-label="Gợi ý tuyến lân cận" className="border-t border-slate-200/70 pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2">
          <h4 className="font-bold text-slate-800">Gợi ý tuyến lân cận ({nearby.length})</h4>
          <div
            role="radiogroup"
            aria-label="Bán kính gợi ý"
            className="flex flex-wrap gap-0.5 rounded-lg bg-slate-100/80 p-0.5"
          >
            {RADIUS_OPTIONS.map((radius) => (
              <label key={radius ?? 'all'} className="relative cursor-pointer">
                <input
                  type="radio"
                  name={radiusId}
                  value={radius ?? 'all'}
                  checked={radiusKm === radius}
                  onChange={() => chooseRadius(radius)}
                  className="peer sr-only"
                />
                <span className="block rounded-md px-2 py-1.5 text-[11px] font-semibold text-slate-500 peer-checked:bg-white peer-checked:text-[#0B72D9] peer-checked:shadow-xs peer-focus-visible:ring-2 peer-focus-visible:ring-[#0B72D9] motion-safe:transition-colors motion-safe:duration-150">
                  {radius === null ? 'Tất cả' : `${radius} km`}
                </span>
              </label>
            ))}
          </div>
        </div>
        {nearby.length === 0 ? (
          <div className="py-3 text-[11px] leading-relaxed text-slate-500">
            <p>
              {radiusKm === null
                ? (survey ? 'Không còn tuyến nào có vị trí trong dữ liệu hiện có.' : 'Không còn tuyến nào có vị trí và sự cố chờ phân lịch trong dữ liệu hiện có.')
                : `Không có tuyến nào trong vòng ${radiusKm} km${survey ? '.' : ' còn sự cố chờ phân lịch.'}`}
            </p>
            {radiusKm !== null && (
              <button
                type="button"
                onClick={() =>
                  chooseRadius(
                    RADIUS_OPTIONS[RADIUS_OPTIONS.findIndex((radius) => radius === radiusKm) + 1]
                  )
                }
                className={`mt-2 cursor-pointer rounded py-1 font-semibold text-[#0B72D9] hover:underline ${focus}`}
              >
                Mở rộng bán kính
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-200/60">
            {visible.map((s) => (
              <li
                key={s.segmentId}
                className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
              >
                <button
                  type="button"
                  onClick={() => onAdd(s.segmentId)}
                  aria-label={`Thêm tuyến ${segmentName(s.segmentId)}`}
                  title={`Thêm tuyến ${segmentName(s.segmentId)} vào phiếu`}
                  className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-3 text-left hover:bg-blue-50/80 @min-[420px]:grid-cols-[minmax(0,1fr)_auto_auto_auto] motion-safe:transition-colors motion-safe:duration-150 cursor-pointer ${focus}`}
                >
                  <span
                    title={segmentName(s.segmentId)}
                    className="min-w-0 truncate font-semibold text-slate-800"
                  >
                    {segmentName(s.segmentId)}
                  </span>
                  <span className={`row-start-2 w-fit whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-bold @min-[420px]:row-start-auto ${survey ? 'bg-blue-50 text-[#0B72D9]' : 'bg-amber-100/80 text-amber-900'}`}>
                    {'poleCount' in s
                      ? `${s.poleCount} cột${s.lengthM === null ? '' : ` · ${formatSegmentLength(s.lengthM)}`}`
                      : `${s.faultCount} sự cố`}
                  </span>
                  <span className="col-start-2 row-start-2 whitespace-nowrap text-right text-[11px] tabular-nums text-slate-500 @min-[420px]:col-start-auto @min-[420px]:row-start-auto">
                    {formatDistanceKm(s.distanceKm)}
                  </span>
                  <span className="col-start-2 row-start-1 rounded-md bg-blue-50 px-2.5 py-1.5 text-center text-[11px] font-bold text-[#0B72D9] @min-[420px]:col-start-auto @min-[420px]:row-start-auto">
                    Thêm
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {nearby.length > 4 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className={`mt-2 cursor-pointer rounded px-2 py-1.5 text-[11px] font-semibold text-[#0B72D9] hover:bg-blue-50 ${focus}`}
          >
            {expanded ? 'Thu gọn' : `Xem thêm (${nearby.length - 4})`}
          </button>
        )}
      </section>
    </div>
  )
}

export default NearbySegmentPicker
