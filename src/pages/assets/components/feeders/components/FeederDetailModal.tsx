import { useShowCommune } from '../../../../../hooks/useShowCommune'
import React from 'react'
import { X, Cable, Cpu } from 'lucide-react'
import type { FeederListItem } from '../../../../../types/assets/feeders'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import type { PoleListItem } from '../../../../../types/assets/poles'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'
import { formatFriendlyCommuneName } from '../../../../../utils/assets/communeUtils'

export interface FeederDetailModalProps {
  isOpen: boolean
  feeder: FeederListItem | null
  poles: PoleListItem[]
  /** Để hiện mã tủ (external_ref) của tủ cấp nguồn */
  cabinets?: CabinetListItem[]
  segments?: SegmentListItem[]
  onClose: () => void
}

export const FeederDetailModal: React.FC<FeederDetailModalProps> = ({
  isOpen,
  feeder,
  poles,
  cabinets = [],
  segments = [],
  onClose,
}) => {
  const showCommune = useShowCommune()
  if (!isOpen || !feeder) return null

  // Lọc các cột đèn đang đấu nối vào mạch điện này
  const connectedPoles = poles
    .filter((p) => p.feeder_id && p.feeder_id === feeder.feeder_id)
    .sort((a, b) => (a.external_ref || '').localeCompare(b.external_ref || '', undefined, { numeric: true }))

  const cabinetRef = findByIdOrRef(cabinets, (c) => c.cabinet_id, feeder.cabinet?.cabinet_id)?.external_ref
  const cardClass = 'p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 min-w-0'
  const cardLabelClass = 'text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] md:max-h-[90vh] animate-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between p-5 bg-linear-to-r from-teal-700 to-teal-600 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center">
              <Cable className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs bg-white/25 px-2 py-0.5 rounded-md font-bold">
                  {feeder.external_ref || 'Chưa cấp mã'}
                </span>
              </div>
              <h2 className="font-extrabold text-base mt-0.5">
                {feeder.feeder_name || 'Chi tiết mạch điện'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-white/80 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-3 flex-1 min-h-0">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className={cardClass}>
              <div className={cardLabelClass}>Tủ cấp nguồn</div>
              <div className="text-sm font-black text-slate-900 dark:text-slate-100 mt-1 truncate">
                {feeder.cabinet?.cabinet_name || '-'}
              </div>
              {cabinetRef && (
                <div className="text-[10px] text-slate-400 font-mono mt-0.5">Mã tủ: {cabinetRef}</div>
              )}
            </div>
            <div className={cardClass}>
              <div className={cardLabelClass}>Thiết bị IoT</div>
              {feeder.node_id ? (
                <div className="text-sm font-black text-indigo-700 dark:text-indigo-300 mt-1 font-mono flex items-center gap-1 truncate">
                  <Cpu className="w-3.5 h-3.5 shrink-0" />
                  {feeder.node_id}
                </div>
              ) : (
                <div className="text-sm text-slate-400 italic mt-1">Chưa gắn IoT</div>
              )}
            </div>
            <div className={cardClass}>
              <div className={cardLabelClass}>Số cột đèn</div>
              <div className="text-sm font-black text-slate-900 dark:text-slate-100 mt-1">{feeder.pole_count} cột</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Cập nhật lần cuối:{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {feeder.updated_at ? new Date(feeder.updated_at).toLocaleString('vi-VN') : '-'}
              </strong>
              {feeder.updated_by_name && <> bởi <strong className="text-slate-700 dark:text-slate-200">{feeder.updated_by_name}</strong></>}
            </span>
            {showCommune && (
              <span>
                Địa bàn:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {formatFriendlyCommuneName(feeder.commune_name, feeder.commune_id, 'Chưa gán địa bàn')}
                </strong>
              </span>
            )}
          </div>

          {/* Danh sách các cột đèn thuộc mạch này */}
          <div className="space-y-2">
            <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200 flex items-center justify-between">
              <span>Danh sách cột đèn đang đấu nối ({connectedPoles.length}):</span>
            </h3>

            {connectedPoles.length === 0 ? (
              <div className="p-6 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl text-center">
                <p className="text-xs text-slate-400 italic">
                  Chưa có cột đèn nào đấu nối vào mạch điện này. Khi thêm hoặc sửa cột đèn, hãy chọn mạch này để cấp nguồn.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                {connectedPoles.map((p) => (
                  <div
                    key={p.pole_id}
                    className="p-2.5 px-3 flex items-center justify-between text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold font-mono text-slate-900 dark:text-slate-100">
                        {p.external_ref || 'Chưa cấp mã'}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      {p.segment_id && (
                        <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded">
                          Tuyến: {findByIdOrRef(segments, (s) => s.segment_id, p.segment_id)?.external_ref || '-'}
                        </span>
                      )}
                      {p.location && (
                        <span className="font-mono text-[10px] text-slate-400">
                          {p.location.lat.toFixed(5)}, {p.location.lng.toFixed(5)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 px-6 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-semibold rounded-xl text-xs hover:bg-blue-50 transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  )
}
