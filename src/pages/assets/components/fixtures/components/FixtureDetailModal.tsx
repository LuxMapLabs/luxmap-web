import { lampCodeLabel } from '../../../../../utils/assets/fixtureLabel'
import React from 'react'
import { createPortal } from 'react-dom'
import { X, Lightbulb, Zap, Calendar, ShieldCheck, ShieldAlert, Pencil } from 'lucide-react'
import type { ManagedFixture } from '../../../../../hooks/assets/useAssetData'
import { FixtureLifetime } from './FixtureLifetime'
import { isNoWarranty } from '../../../../../utils/assets/fixtureWarranty'

export interface FixtureDetailModalProps {
  isOpen: boolean
  /** Không hiện nguồn dữ liệu nên nơi gọi không cần có data_source (chi tiết cột trên bản đồ không trả) */
  fixture: Omit<ManagedFixture, 'data_source'> | null
  onClose: () => void
  /** Có thì hiện nút Sửa bộ đèn ở chân popup (bộ đang dùng) */
  onEdit?: () => void
}

export const FixtureDetailModal: React.FC<FixtureDetailModalProps> = ({
  isOpen,
  fixture,
  onClose,
  onEdit,
}) => {
  if (!isOpen || !fixture) return null

  // Thiếu dữ liệu thì hiện '-', không tự điền số
  const lampCount = fixture.lamp_count || 0
  const lampWatt = fixture.lamp_watt || 0
  const totalWatt = lampCount && lampWatt ? `${lampCount * lampWatt} W` : '-'
  const fixtureCode = lampCodeLabel(fixture.lamp_code)

  // Bảo hành theo warranty_status của backend (một định nghĩa duy nhất); unknown = chưa ghi nhận, không phải còn hạn
  const warrantyStatus = fixture.warranty_status ?? 'unknown'
  const noWarranty = isNoWarranty(fixture)

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 z-10 overflow-hidden animate-in zoom-in-95">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-linear-to-r from-teal-700 to-teal-600 text-white">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center font-bold">
              <Lightbulb className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs bg-white/25 px-2 py-0.5 rounded-md font-bold">
                  {fixtureCode}
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-900/40 text-emerald-100 border border-emerald-400/30">
                  Đang hoạt động
                </span>
              </div>
              <h3 className="font-extrabold text-base mt-0.5">
                {fixture.fixture_type === 'led_road_lamp' ? 'Đèn LED Chiếu Sáng Đường Phố' : fixture.fixture_type}
              </h3>
              {fixture.pole_external_ref && (
                <p className="text-xs text-teal-50/90 mt-0.5">
                  Cột <span className="font-mono font-bold">{fixture.pole_external_ref}</span>
                </p>
              )}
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

        {/* Modal Content */}
        <div className="p-6 space-y-4 text-xs text-slate-700 dark:text-slate-300 max-h-[75dvh] md:max-h-[75vh] max-md:max-h-[65dvh] overflow-y-auto">
          {/* Grid Thông số Kỹ thuật Nổi bật */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase flex items-center gap-1">
                <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                <span>Số bóng / bộ</span>
              </div>
              <div className="text-base font-black text-slate-900 dark:text-slate-100 mt-1">
                {lampCount ? `${lampCount} bóng` : '-'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                {lampWatt ? `${lampWatt} W / bóng` : '-'}
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-blue-500" />
                <span>Tổng công suất</span>
              </div>
              <div className="text-base font-black text-slate-900 dark:text-slate-100 mt-1">
                {totalWatt}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                Nguồn: {fixture.power_source === 'grid' ? 'Điện lưới' : '-'}
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 col-span-2 sm:col-span-1">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Bảo hành</span>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                {noWarranty ? (
                  <span className="text-slate-600 dark:text-slate-300 font-bold">Không bảo hành</span>
                ) : warrantyStatus === 'expired' ? (
                  <span className="text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-500" /> Hết hạn
                  </span>
                ) : warrantyStatus === 'expiring' ? (
                  <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-500" /> Sắp hết hạn
                  </span>
                ) : warrantyStatus === 'active' ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">Còn hạn</span>
                ) : (
                  <span className="text-slate-400 font-normal">Chưa ghi nhận</span>
                )}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                {fixture.warranty_expiry || '—'}
              </div>
            </div>
          </div>

          {/* Hãng, model, mã đèn trên tem (kỹ sư khai khi thay / lắp mới, hoặc nhập tay) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: 'Hãng sản xuất', value: fixture.manufacturer, mono: false },
              { label: 'Model', value: fixture.lamp_model, mono: false },
            ].map((field) => (
              <div
                key={field.label}
                className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60"
              >
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">{field.label}</div>
                <div
                  className={`text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 break-words ${field.mono ? 'font-mono' : ''}`}
                >
                  {field.value || '—'}
                </div>
              </div>
            ))}
          </div>

          <FixtureLifetime
            ratedHours={fixture.rated_lifetime_hours}
            onHours={fixture.total_on_hours}
            remainingHours={fixture.remaining_lifetime_hours}
            trackedFrom={fixture.runtime_tracked_from}
            updatedAt={fixture.runtime_updated_at}
          />

          {/* Vòng đời & Thời gian vận hành */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200 text-xs flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>Vòng Đời Vận Hành</span>
            </div>

            <div className="space-y-1.5 text-slate-600 dark:text-slate-300">
              <div className="flex items-center justify-between">
                <span>Ngày bắt đầu lắp đặt:</span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {fixture.install_date || 'Chưa ghi nhận'}
                </strong>
              </div>

              <div className="flex items-center justify-between">
                <span>Hạn kết thúc bảo hành:</span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {noWarranty ? 'Không bảo hành' : fixture.warranty_expiry || 'Chưa ghi nhận'}
                </strong>
              </div>

              {fixture.note && (
                <div className="flex items-start justify-between gap-3">
                  <span className="shrink-0">Ghi chú:</span>
                  <span className="text-right text-slate-900 dark:text-slate-100">{fixture.note}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-end gap-2">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              title="Chỉ sửa thông tin nhập sai. Thay đèn thực tế do kỹ sư báo qua ca sửa chữa."
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-teal-200 text-teal-700 font-semibold rounded-xl text-xs hover:bg-teal-50 transition cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              Sửa thông tin
            </button>
          )}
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

export default FixtureDetailModal

