import { useShowCommune } from '../../../../../hooks/useShowCommune'
import React, { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useSelector } from 'react-redux'
import { X, Route } from 'lucide-react'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import type { RootState } from '../../../../../redux/rootReducer'
import { formatFriendlyCommuneName } from '../../../../../utils/assets/communeUtils'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'

interface SegmentDetailModalProps {
  segment: SegmentListItem | null
  onClose: () => void
}

// Popup tuyến: gồm dữ liệu của bảng (chiều dài, số cột) và phần bảng không hiện (mật độ, danh sách cột)
export const SegmentDetailModal: React.FC<SegmentDetailModalProps> = ({
  segment,
  onClose,
}) => {
  const showCommune = useShowCommune()
  const allPoles = useSelector((state: RootState) => state.assets.poles)
  const feeders = useSelector((state: RootState) => state.assets.feeders)

  const segmentPoles = useMemo(() => {
    if (!segment?.segment_id) return []
    return allPoles
      .filter((p) => p.segment_id === segment.segment_id)
      .sort((a, b) =>
        (a.external_ref || '').localeCompare(b.external_ref || '', undefined, { numeric: true })
      )
  }, [allPoles, segment?.segment_id])

  if (!segment) return null

  // length_m là null khi tuyến chưa có hình: coi như chưa có chiều dài
  const lengthM = segment.length_m ?? 0
  const hasLength = segment.has_geometry && lengthM > 0
  const density =
    segment.pole_count > 0 && hasLength ? `~${Math.round(lengthM / segment.pole_count)} m/cột` : '-'
  const lengthLabel = hasLength ? `${(lengthM / 1000).toFixed(2)} km` : '-'
  const lengthSub = hasLength ? `${Math.round(lengthM)} m` : 'Chưa có hình tuyến'
  const cardClass = 'p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60'
  const cardLabelClass = 'text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase'
  const cardValueClass = 'text-base font-black text-slate-900 dark:text-slate-100 mt-1'
  const updatedAt = segment.updated_at ? new Date(segment.updated_at).toLocaleDateString('vi-VN') : '-'

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90dvh] md:max-h-[90vh] animate-in zoom-in-95">
        {/* Header */}
        <div className="p-5 bg-linear-to-r from-teal-700 to-teal-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Route className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs bg-white/25 px-2 py-0.5 rounded-md font-bold">
                  {segment.external_ref}
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-900/40 text-blue-100">
                  {segment.road_class === 'inter_commune'
                    ? 'Đường liên xã'
                    : segment.road_class === 'inter_village'
                    ? 'Đường liên thôn'
                    : 'Đường nhánh'}
                </span>
              </div>
              <h3 className="font-extrabold text-base mt-0.5">{segment.segment_name}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-3 text-xs text-slate-800 dark:text-slate-200 flex-1 min-h-0 overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div className={cardClass}>
              <div className={cardLabelClass}>Chiều dài</div>
              <div className={cardValueClass}>{lengthLabel}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{lengthSub}</div>
            </div>
            <div className={cardClass}>
              <div className={cardLabelClass}>Số cột đèn</div>
              <div className={cardValueClass}>{segment.pole_count} cột</div>
            </div>
            <div className={cardClass}>
              <div className={cardLabelClass}>Mật độ trung bình</div>
              <div className={cardValueClass}>{density}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Cập nhật lần cuối: <strong className="text-slate-700 dark:text-slate-200">{updatedAt}</strong>
            </span>
            {showCommune && (
              <span>
                Địa bàn:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {formatFriendlyCommuneName(segment.commune_name, segment.commune_id, 'Chưa gán địa bàn')}
                </strong>
              </span>
            )}
          </div>

          <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200">
            Danh sách cột trên tuyến ({segmentPoles.length}):
          </h3>

          {segmentPoles.length === 0 ? (
            <div className="p-6 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl text-center">
              <p className="text-xs text-slate-400 italic">Tuyến chưa có cột đèn nào.</p>
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {segmentPoles.map((p) => (
                <div
                  key={p.pole_id}
                  className="p-2.5 px-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className="font-bold font-mono text-slate-900 dark:text-slate-100">
                    {p.external_ref || 'Chưa cấp mã'}
                  </span>
                  <div className="flex items-center gap-3">
                    {p.feeder_id && (
                      <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded">
                        Mạch: {findByIdOrRef(feeders, (f) => f.feeder_id, p.feeder_id)?.external_ref || 'Chưa cấp mã'}
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-400">
                      {p.location ? `${p.location.lat.toFixed(5)}, ${p.location.lng.toFixed(5)}` : 'Chưa có GPS'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer luôn hiện, không cuộn theo nội dung */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-semibold rounded-xl text-xs hover:bg-blue-50 transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
export default SegmentDetailModal
