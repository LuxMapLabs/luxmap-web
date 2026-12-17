import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { useShowCommune } from '../../../../../hooks/useShowCommune'
import React from 'react'
import { createPortal } from 'react-dom'
import { X, MapPin, Lightbulb, AlertTriangle, Bookmark, QrCode, Boxes, ChevronRight, Wrench, Ruler } from 'lucide-react'
import { StatusBadge } from '../../../../../components/StatusBadge'
import type { PoleListItem } from '../../../../../types/assets/poles'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import type { FeederListItem } from '../../../../../types/assets/feeders'
import type { FixtureStatus } from '../../../../../types/common/enums'
import { formatFriendlyCommuneName } from '../../../../../utils/assets/communeUtils'
import { findByIdOrRef, cabinetOfPole } from '../../../../../utils/assets/findByIdOrRef'
import { POLE_MAINTENANCE_SOURCE_LABEL, formatYmdVn } from '../../../../../utils/assets/assetRegister'
import {
  formatPoleHeight,
  formatPoleMaterial,
  formatPoleOwnership,
  formatPoleShape,
  getPoleShapeMeasurementLabel,
} from '../../../../../utils/assets/polePhysical'

interface PoleDetailModalProps {
  isOpen: boolean
  pole: PoleListItem | null
  segments?: SegmentListItem[]
  cabinets?: CabinetListItem[]
  feeders?: FeederListItem[]
  fixtureStatus?: FixtureStatus
  onClose: () => void
  onViewQr?: (pole: PoleListItem) => void
  /** Mở popup chi tiết bộ đèn (bảo hành, tuổi thọ, sửa...) */
  onViewFixture?: (pole: PoleListItem) => void
  /** Khối lịch sử bảo dưỡng (đọc store), do tab truyền vào để popup chỉ nhận props */
  maintenanceHistory?: React.ReactNode
}

export const PoleDetailModal: React.FC<PoleDetailModalProps> = ({
  isOpen,
  pole,
  segments = [],
  cabinets = [],
  feeders = [],
  fixtureStatus,
  onClose,
  onViewQr,
  onViewFixture,
  maintenanceHistory,
}) => {
  const showCommune = useShowCommune()
  if (!isOpen || !pole) return null

  const seg = findByIdOrRef(segments, (s) => s.segment_id, pole.segment_id)
  const segmentName = seg?.segment_name || (seg?.external_ref ? `Tuyến ${seg.external_ref}` : 'Chưa gắn tuyến')

  const cab = cabinetOfPole(cabinets, pole)
  const cabCode = cab?.external_ref
  const cabName = cab?.cabinet_name || pole.cabinet_name
  const feeder = findByIdOrRef(feeders, (f) => f.feeder_id, pole.feeder_id)
  const feederCode = pole.feeder_id ? feeder?.external_ref || 'Chưa cấp mã' : ''

  const watt = pole.active_fixture?.lamp_watt || 0
  const lampCount = pole.active_fixture?.lamp_count || 0
  const totalWatt = watt && lampCount ? `${watt * lampCount} W` : '-'

  // Xác định trạng thái đo sáng trắc quang
  let displayFixtureStatus: FixtureStatus = fixtureStatus || 'unknown'
  let displayFixtureLabel: string | undefined = undefined

  if (!pole.active_fixture) {
    // Màu trung tính: chưa gắn bộ đèn không phải đèn hỏng
    displayFixtureStatus = 'unknown'
    displayFixtureLabel = 'Chưa gắn bộ đèn'
  } else if (!fixtureStatus) {
    displayFixtureStatus = 'unknown'
  }

  const gpsText = pole.location
    ? `${pole.location.lat.toFixed(6)}, ${pole.location.lng.toFixed(6)}`
    : 'Chưa có GPS'

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 z-10 overflow-hidden animate-in zoom-in-95">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-linear-to-r from-teal-700 to-teal-600 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center font-bold">
              <Boxes className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-white text-base">{pole.pole_id}</h3>
                <StatusBadge type="fixture" status={displayFixtureStatus} label={displayFixtureLabel} size="sm" />
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    pole.is_owned
                      ? 'bg-teal-50 text-teal-800 border-teal-200/80'
                      : 'bg-amber-50 text-amber-800 border-amber-200/80'
                  }`}
                >
                  {formatPoleOwnership(pole.is_owned ?? false)}
                </span>
              </div>
              <p className="text-xs text-slate-200 dark:text-slate-400 mt-0.5">
                {segmentName}
                {showCommune && ` — ${formatFriendlyCommuneName(pole.commune_name, pole.commune_id, 'Chưa gán địa bàn')}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Info Cards */}
        <div className="p-6 space-y-4 max-h-[75dvh] md:max-h-[75vh] max-md:max-h-[65dvh] overflow-y-auto">
          <div className="flex justify-between items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>Mã khảo sát:</span>
            <span className="font-mono flex items-center gap-2">{pole.external_ref || '-'}
              {pole.external_ref && <button type="button" aria-label="Sao chép mã khảo sát" onClick={() => navigator.clipboard?.writeText(pole.external_ref || '').then(() => toast.success('Đã sao chép mã khảo sát'), () => toast.error('Không thể sao chép mã khảo sát'))}><Copy className="w-3.5 h-3.5" /></button>}
            </span>
          </div>
          {/* Bộ đèn đang gắn: chỉ tóm tắt, chi tiết xem ở popup bộ đèn */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex flex-col gap-1 min-w-0 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Lightbulb className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white">Bộ đèn:</span>
                {pole.active_fixture ? (
                  <>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                      {pole.active_fixture.fixture_id || '-'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">{lampCount ? `${lampCount} bóng` : '-'}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-amber-600 dark:text-amber-400">{totalWatt}</span>
                  </>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">Chưa gắn</span>
                )}
              </div>
              {pole.active_fixture && (
                <div className="pl-6 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5">
                  <span>
                    Hãng: <strong className="text-slate-800 dark:text-slate-100">{pole.active_fixture.manufacturer || '—'}</strong>
                  </span>
                  <span>
                    Model: <strong className="text-slate-800 dark:text-slate-100">{pole.active_fixture.lamp_model || '—'}</strong>
                  </span>
                  <span>
                    Mã đèn:{' '}
                    <strong className="font-mono text-slate-800 dark:text-slate-100">{pole.active_fixture.lamp_code || '—'}</strong>
                  </span>
                </div>
              )}
            </div>
            {pole.active_fixture && onViewFixture && (
              <button
                type="button"
                onClick={() => onViewFixture(pole)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-xs font-semibold hover:bg-teal-50 dark:hover:bg-teal-950/40 transition cursor-pointer"
              >
                Xem bộ đèn
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Vị trí & Tuyến đường */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-xs">
                <MapPin className="w-4 h-4 text-blue-500" />
                <span>Vị trí lắp đặt & Nguồn cấp</span>
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                GPS: {gpsText}
              </span>
            </div>
            <div className="text-slate-600 dark:text-slate-300 text-xs space-y-1">
              <div>
                <strong className="text-slate-800 dark:text-slate-200">Tuyến đường:</strong> {segmentName}
                {showCommune && ` (${formatFriendlyCommuneName(pole.commune_name, pole.commune_id, 'Chưa gán địa bàn')})`}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-slate-800 dark:text-slate-200">Tủ điện:</strong>
                {cabCode || cabName ? (
                  <>
                    {cabCode && <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{cabCode}</span>}
                    {cabName && <span className="text-slate-500">{cabCode ? `(${cabName})` : cabName}</span>}
                  </>
                ) : (
                  <span className="text-slate-400">Chưa gắn tủ</span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-slate-800 dark:text-slate-200">Mạch điện:</strong>
                {feederCode ? (
                  <>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{feederCode}</span>
                    {feeder?.feeder_name && <span className="text-slate-500">({feeder.feeder_name})</span>}
                  </>
                ) : (
                  <span className="text-slate-400">Chưa gắn mạch</span>
                )}
              </div>
              {pole.near_sensitive_poi && (
                <div className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1 pt-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Khu vực nhạy cảm (gần trường học / bệnh viện / ngã tư)</span>
                </div>
              )}
            </div>
          </div>

          {/* Kết cấu & kích thước trụ */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Ruler className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Kết cấu & kích thước trụ</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-slate-600 dark:text-slate-300">
              <div className="min-w-0">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Chất liệu trụ</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-slate-800 dark:text-slate-100 break-words">
                    {formatPoleMaterial(pole.material, pole.material_other)}
                  </strong>
                  {pole.material === 'other' && pole.material_other?.trim() && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      Khác
                    </span>
                  )}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Chiều cao trụ</span>
                <strong className="text-slate-800 dark:text-slate-100 tabular-nums">
                  {formatPoleHeight(pole.height_m)}
                </strong>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Tiết diện trụ</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-slate-800 dark:text-slate-100 break-words">
                    {formatPoleShape(pole.cross_section_shape, pole.cross_section_shape_other)}
                  </strong>
                  {pole.cross_section_shape === 'other' && pole.cross_section_shape_other?.trim() && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      Khác
                    </span>
                  )}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Kích thước ngang</span>
                <strong className="text-slate-800 dark:text-slate-100 tabular-nums">
                  {pole.cross_section_size_mm != null ? `${pole.cross_section_size_mm} mm` : '-'}
                </strong>
                {pole.cross_section_size_mm != null &&
                  getPoleShapeMeasurementLabel(pole.cross_section_shape) && (
                    <span className="ml-1 text-[11px] text-slate-500 dark:text-slate-400">
                      ({getPoleShapeMeasurementLabel(pole.cross_section_shape)})
                    </span>
                  )}
              </div>
            </div>
          </div>

          {/* Sổ tài sản của thân cột & mốc bảo dưỡng gần nhất (sửa chữa hoặc ghi sổ, lấy mốc muộn hơn) */}
          <div className="p-4 bg-cyan-50/40 dark:bg-cyan-950/10 rounded-2xl border border-cyan-200/70 dark:border-cyan-900/50 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span>Quản lý & bảo dưỡng</span>
              </span>
            </div>
            <div className="text-slate-600 dark:text-slate-300 space-y-1">
              <div>
                <strong className="text-slate-800 dark:text-slate-200">Ngày dựng cột:</strong> {formatYmdVn(pole.install_date)}
              </div>
              <div>
                <strong className="text-slate-800 dark:text-slate-200">Đơn vị quản lý:</strong> {pole.managing_unit || '-'}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-slate-800 dark:text-slate-200">Bảo dưỡng gần nhất:</strong>
                {pole.last_maintained_at ? (
                  <>
                    <span>{new Date(pole.last_maintained_at).toLocaleDateString('vi-VN')}</span>
                    {pole.last_maintenance_source && (
                      <span className="px-2 py-0.5 rounded-full bg-cyan-100 dark:bg-cyan-900/40 text-cyan-800 dark:text-cyan-200 text-[10px] font-bold">
                        {POLE_MAINTENANCE_SOURCE_LABEL[pole.last_maintenance_source]}
                      </span>
                    )}
                    {pole.last_maintenance_work_order_id && (
                      <span className="font-mono text-[11px] text-slate-500">
                        Phiếu {pole.last_maintenance_work_order_id}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-slate-400">Chưa có</span>
                )}
              </div>
            </div>
          </div>

          {maintenanceHistory}

          {/* Ghi chú hiện trường */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Bookmark className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Ghi chú hiện trường:</span>
              </span>
              {pole.updated_at && (
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                  Cập nhật: {new Date(pole.updated_at).toLocaleDateString('vi-VN')}
                </span>
              )}
            </div>
            {pole.note ? (
              <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {pole.note}
              </p>
            ) : (
              <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                Chưa có ghi chú cho vị trí cột này.
              </p>
            )}
            {/* Chỉ hiện tên, không hiện mã nội bộ của tài khoản */}
            {pole.updated_by_name && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-700">
                Người cập nhật: <strong className="text-slate-700 dark:text-slate-300">{pole.updated_by_name}</strong>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex justify-between items-center gap-2">
          {onViewQr ? (
            <button
              type="button"
              onClick={() => {
                onClose()
                onViewQr(pole)
              }}
              className="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <QrCode className="w-4 h-4" />
              <span>Xem / Tải mã QR</span>
            </button>
          ) : <div />}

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
