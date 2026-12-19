import React, { useState } from 'react'
import { Activity, Minus } from 'lucide-react'
import { FEEDER_HEALTH_UI, FEEDER_OFF_LINE, POLE_LAMP_UI, type PoleLampState } from '../../../utils/gis-map/poleLampState'

// Thứ tự chú giải cột: 'on' và 'normal' cùng màu nên gộp một dòng
const LEGEND_POLES: { status: PoleLampState; label: string }[] = [
  { status: 'normal', label: POLE_LAMP_UI.on.label },
  { status: 'off', label: POLE_LAMP_UI.off.label },
  { status: 'dim', label: POLE_LAMP_UI.dim.label },
  { status: 'out', label: POLE_LAMP_UI.out.label },
  { status: 'unknown', label: POLE_LAMP_UI.unknown.label },
]

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="col-span-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{children}</div>
)

// 'normal' tách hai dòng theo bật/tắt; cảnh báo / sự cố / chưa có IoT theo sức khỏe backend trả
const LEGEND_LINES: { label: string; color: string }[] = [
  { label: 'Đang bật', color: FEEDER_HEALTH_UI.normal.color },
  { label: 'Đang tắt', color: FEEDER_OFF_LINE.color },
  FEEDER_HEALTH_UI.warning,
  FEEDER_HEALTH_UI.incident,
  FEEDER_HEALTH_UI.repairing,
  FEEDER_HEALTH_UI.unknown,
]

interface PoleLegendIconProps {
  status: PoleLampState
  size?: number
}

const PoleLegendIcon: React.FC<PoleLegendIconProps> = ({ status, size = 15 }) => {
  const { highlight: cHighlight, body: cBody, deep: cDeep, shadow: cShadow } = POLE_LAMP_UI[status].sphere

  return (
    <div
      className="shrink-0 flex items-center justify-center rounded-full"
      style={{ width: size, height: size, filter: 'drop-shadow(0 1.5px 2px rgba(0,0,0,0.35))' }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <defs>
          <radialGradient id={`leg-sphere-${status}`} cx="32%" cy="28%" r="75%">
            <stop offset="0%" stopColor={cHighlight} />
            <stop offset="35%" stopColor={cBody} />
            <stop offset="75%" stopColor={cDeep} />
            <stop offset="100%" stopColor={cShadow} />
          </radialGradient>
          <linearGradient id={`leg-rim-${status}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id={`leg-gloss-${status}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        <circle cx="12" cy="12" r="9.5" fill={`url(#leg-sphere-${status})`} stroke={`url(#leg-rim-${status})`} strokeWidth="1.3" />
        <ellipse cx="12" cy="7" rx="5" ry="2.2" fill={`url(#leg-gloss-${status})`} />

      </svg>
    </div>
  )
}

interface CabinetLegendIconProps {
  color?: string
  size?: number
  isRoot?: boolean
  isFault?: boolean
}

const CabinetLegendIcon: React.FC<CabinetLegendIconProps> = ({
  size = 16,
  isRoot = false,
  isFault = false,
}) => {
  const typeKey = isFault ? 'fault' : isRoot ? 'root' : 'norm'
  let cHighlight = '#818cf8'
  let cBody = '#4f46e5'
  let cDeep = '#4338ca'
  let cShadow = '#312e81'

  if (isFault) {
    cHighlight = '#fda4af'
    cBody = '#e11d48'
    cDeep = '#be123c'
    cShadow = '#4c0519'
  } else if (isRoot) {
    cHighlight = '#fde047'
    cBody = '#d97706'
    cDeep = '#b45309'
    cShadow = '#451a03'
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      style={{ filter: 'drop-shadow(0 1.5px 3px rgba(0,0,0,0.35))' }}
    >
      <defs>
        <linearGradient id={`leg-cab-body-${typeKey}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={cHighlight} />
          <stop offset="28%" stopColor={cBody} />
          <stop offset="72%" stopColor={cDeep} />
          <stop offset="100%" stopColor={cShadow} />
        </linearGradient>
        <linearGradient id={`leg-cab-rim-${typeKey}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id={`leg-cab-gloss-${typeKey}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.05" />
        </linearGradient>
      </defs>

      <rect
        x="3"
        y="2.5"
        width="18"
        height="19"
        rx="4"
        fill={`url(#leg-cab-body-${typeKey})`}
        stroke={`url(#leg-cab-rim-${typeKey})`}
        strokeWidth="1.2"
      />
      <rect x="4.5" y="3.8" width="15" height="4.2" rx="2" fill={`url(#leg-cab-gloss-${typeKey})`} />
      <line x1="3.5" y1="9.5" x2="20.5" y2="9.5" stroke="rgba(255,255,255,0.4)" strokeWidth="0.9" />
      <line x1="3.5" y1="10.4" x2="20.5" y2="10.4" stroke="rgba(0,0,0,0.3)" strokeWidth="0.8" />
            <path
        d="M12.5 11L8.5 15.5H11.8L10.5 20L15.5 14.5H12.2L13 11Z"
        fill="#ffffff"
        style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.3))' }}
      />
      {isRoot && (
        <>
          <circle
            cx="17.8"
            cy="5.5"
            r="3.2"
            fill="#f59e0b"
            stroke="#ffffff"
            strokeWidth="1"
            style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.4))' }}
          />
          <path
            d="M17.8 3.8L18.4 5H19.7L18.7 5.9L19.1 7.2L17.8 6.4L16.5 7.2L16.6 5.9L15.9 5H17.2L17.8 3.8Z"
            fill="#ffffff"
          />
        </>
      )}
    </svg>
  )
}

interface GisMapLegendProps {
  /** Chỉ chú giải màu "Đèn mờ" khi bản đồ đang có cột như vậy */
  hasDimPoles: boolean
}

export const GisMapLegend: React.FC<GisMapLegendProps> = ({ hasDimPoles }) => {
  // Màn hình hẹp thu gọn sẵn để không che bản đồ
  const [isExpanded, setIsExpanded] = useState(
    () => typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 768px)').matches
  )

  // Nút mở dạng icon khi đang thu nhỏ / ẩn
  if (!isExpanded) {
    return (
      <button
        type="button"
        onClick={() => setIsExpanded(true)}
        className="absolute bottom-4 left-4 z-30 h-9 px-2.5 rounded-xl bg-white/95 hover:bg-slate-50 text-blue-600 hover:text-blue-700 backdrop-blur-md shadow-lg border border-slate-200 flex items-center gap-1.5 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer pointer-events-auto group select-none"
        title="Mở chú giải bản đồ"
      >
        <Activity className="w-4 h-4 text-blue-600 group-hover:text-blue-700 transition-colors" />
        <span className="text-[11px] font-semibold text-slate-700 hidden group-hover:inline transition-all duration-200 pr-0.5">
          Chú giải
        </span>
      </button>
    )
  }

  return (
    <div className="absolute bottom-4 left-4 z-30 max-md:max-h-[70%] max-md:overflow-y-auto bg-white/95 backdrop-blur-md shadow-lg border border-slate-200 rounded-2xl p-3 text-[11.5px] text-slate-600 space-y-2 pointer-events-auto min-w-52 select-none transition-all duration-200">
      <div className="font-bold text-slate-800 text-xs flex items-center justify-between border-b border-slate-200 pb-1.5">
        <div className="flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-blue-600" />
          <span>Chú giải bản đồ</span>
        </div>
        {/* Nút thu nhỏ / ẩn chú thích */}
        <button
          type="button"
          onClick={() => setIsExpanded(false)}
          className="w-5 h-5 -mr-0.5 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Thu nhỏ chú thích"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
        <SectionTitle>Cột đèn</SectionTitle>
        {LEGEND_POLES.filter((item) => item.status !== 'dim' || hasDimPoles).map((item) => (
          <div key={item.status} className="flex items-center gap-2">
            <PoleLegendIcon status={item.status} size={14} />
            <span className="font-medium text-slate-700">{item.label}</span>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-full bg-violet-600 text-[8px] text-white flex items-center justify-center font-bold shrink-0 border border-white shadow-2xs">
            !
          </span>
          <span className="font-medium text-slate-700">Gần trường, cầu</span>
        </div>

        <div className="col-span-2 border-t border-slate-200 mt-1" />
        <SectionTitle>Mạch điện</SectionTitle>
        {LEGEND_LINES.map((item) => (
          <div key={item.label} className="flex items-center gap-2">
            <span
              className="w-4 h-[3px] rounded-full shrink-0 ring-1 ring-slate-400/70"
              style={{ background: item.color }}
            />
            <span className="font-medium text-slate-700">{item.label}</span>
          </div>
        ))}
        <div className="col-span-2 w-0 min-w-full text-[10.5px] text-slate-500 leading-snug">
          Xanh / trắng: mạch bình thường. Cảnh báo / Sự cố giữ nguyên màu dù mạch bật hay tắt. Đang sửa: kỹ sư đang sửa mạch theo phiếu.
        </div>

        <div className="col-span-2 border-t border-slate-200 mt-1" />
        <div className="flex items-center gap-2">
          <CabinetLegendIcon color="#4f46e5" size={15} isRoot={false} />
          <span className="font-medium text-slate-700">Tủ điện</span>
        </div>
        <div className="flex items-center gap-2">
          {/* Cùng màu lớp đường giao thông (#64748b), dày hơn nét mạch "Chưa rõ" */}
          <span className="w-4 h-1.5 rounded-sm bg-slate-500 shrink-0" />
          <span className="font-medium text-slate-700">Tuyến đường</span>
        </div>
      </div>
    </div>
  )
}
