import type { PoleFeature, SegmentInfo } from '../../pages/gis-map/GisMapPage'
import { escapeHtml } from '../escapeHtml'
import { FEEDER_HEALTH_UI, POLE_LAMP_UI, feederHealthUi, feederLampLabel, poleFeatureLampState } from './poleLampState'

interface PoleTooltipParams {
  pole: PoleFeature
}

export function getPoleTooltipHtml({ pole }: PoleTooltipParams): string {
  const p = pole.properties || {}
  const lamp = poleFeatureLampState(p)
  const statusText = POLE_LAMP_UI[lamp].label
  const statusCol = POLE_LAMP_UI[lamp].badge
  const powerText = p.power_state === 'on' ? 'Đang bật' : p.power_state === 'off' ? 'Đang tắt' : 'Chưa rõ'

  // Ưu tiên hiển thị external_ref theo đúng chỉ đạo người dùng
  const displayPoleCode = p.external_ref || p.pole_code || p.pole_id
  const displayCabinet = p.cabinet_external_ref || p.cabinet_name || (p.cabinet_id ? `Tủ ${p.cabinet_id}` : 'Chưa gán')
  const displayFeeder = p.feeder_external_ref || p.feeder_name || (p.feeder_id ? `Lộ ${p.feeder_id}` : 'Chưa gán')

  return `
    <div class="bg-white/98 dark:bg-slate-900/98 text-slate-800 dark:text-slate-100 p-2.5 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 backdrop-blur-md min-w-52 font-sans text-xs">
      <div class="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800 font-mono font-bold gap-2">
        <span class="text-slate-900 dark:text-white font-bold">${escapeHtml(displayPoleCode)}</span>
        <span class="text-[10px] px-1.5 py-0.2 rounded border font-sans font-semibold ${statusCol}">${statusText}</span>
      </div>
      <div class="pt-1 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
        <div>Tủ cấp nguồn: <strong class="text-emerald-700 dark:text-emerald-400 font-semibold">${escapeHtml(displayCabinet)}</strong></div>
        <div>Lộ điện (Feeder): <strong class="text-slate-700 dark:text-slate-200 font-mono">${escapeHtml(displayFeeder)}</strong></div>
        ${p.lamp_watt ? `<div>Công suất tải: <strong class="text-slate-700 dark:text-slate-200 font-mono">${escapeHtml(p.lamp_watt)}W</strong></div>` : ''}
        ${p.atlas || p.atlas_note ? `<div class="text-slate-600 dark:text-slate-400 text-[10.5px]">📍 Vị trí: <strong class="text-slate-800 dark:text-slate-200">${escapeHtml(p.atlas || p.atlas_note)}</strong></div>` : ''}
        <div>Trạng thái mạch: <strong class="text-slate-700 dark:text-slate-200">${powerText}</strong></div>
        ${lamp === 'off' ? `<div class="text-slate-500 dark:text-slate-400 text-[10px] pt-0.5">Mạch đang tắt nên đèn tắt; lần quan sát gần nhất đèn bình thường.</div>` : ''}
      </div>
    </div>
  `
}

interface CabinetTooltipParams {
  cabinet: any
}

export function getCabinetTooltipHtml({ cabinet }: CabinetTooltipParams): string {
  const p = cabinet.properties || {}


  const roleBadge = '<span class="text-indigo-700 dark:text-indigo-300 font-bold bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-1.5 py-0.5 rounded text-[10px]">Tủ Điều Khiển</span>'




  const displayCabinetCode = p.external_ref || p.cabinet_code || p.cabinet_id

  return `
    <div class="bg-white/98 dark:bg-slate-900/98 text-slate-800 dark:text-slate-100 p-2.5 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 backdrop-blur-md min-w-52 font-sans">
      <div class="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800 gap-2">
        <span class="font-mono font-bold text-xs text-indigo-700 dark:text-indigo-400">${escapeHtml(displayCabinetCode)}</span>
        <div class="flex items-center gap-1">${roleBadge}</div>
      </div>
      <div class="pt-1.5 space-y-0.5 text-[11px]">
        <div class="font-bold text-slate-900 dark:text-white">${escapeHtml(p.cabinet_name)}</div>
        <div class="text-slate-600 dark:text-slate-400 text-[10.5px]">📍 Atlas: <strong class="text-slate-800 dark:text-slate-200">${escapeHtml(p.atlas || p.landmark_note || '')}</strong></div>
        <div class="text-indigo-600 dark:text-indigo-400 font-semibold pt-0.5">
          Tuyến điện: ${escapeHtml(p.feeder_external_ref || p.feeder_ids?.join(', ') || 'Chưa có')} • Quản lý: ${escapeHtml(p.total_poles_managed ?? p.pole_count ?? 0)} cột
        </div>
      </div>
    </div>
  `
}

interface FeederTooltipParams {
  featureProps: any
  info?: SegmentInfo
}

export function getFeederTooltipHtml({ featureProps: p }: FeederTooltipParams): string {
  // Cùng nguồn với màu đường (useFeederLinesLayer): sức khỏe = power_state, bật/tắt = lamp_state, đều do API trả
  const health = feederHealthUi(p.power_state)
  const statusText = health?.label ?? '-'
  const badgeClasses = health?.badge ?? FEEDER_HEALTH_UI.unknown.badge
  const dotColor = (health ?? FEEDER_HEALTH_UI.unknown).color
  const lampText = feederLampLabel(p.lamp_state)

  // Tủ cấp nguồn: Tuyệt đối không dùng mã cột (POLE-xxx) làm tên tủ điện
  let cabName = p.cabinet_external_ref || p.cabinet_name || p.cabinet_code
  if (!cabName && p.cabinet_id && !p.cabinet_id.startsWith('POLE')) {
    cabName = p.cabinet_id
  }
  if (!cabName && p.from_id && p.from_id.startsWith('CAB')) {
    cabName = p.from_id
  }
  if (!cabName) {
    cabName = 'Chưa liên kết tủ'
  }

  const feederCode = p.external_ref || p.feeder_id || '-'
  const feederDisplay = p.feeder_name || feederCode
  const segName = p.segment_name || p.segment_id || 'Tuyến đường'
  const branch = p.branch != null ? `Nhánh ${p.branch}` : undefined
  const order = p.order != null ? `Cạnh thứ ${p.order}` : undefined
  const fromId = p.from_code || p.from_id
  const toPoleId = p.to_pole_code || p.to_pole_id

  return `
    <div class="bg-white/98 dark:bg-slate-900/98 text-slate-800 dark:text-slate-100 p-3 rounded-2xl shadow-xl border border-slate-200/90 dark:border-slate-700 backdrop-blur-md min-w-60 font-sans">
      <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-slate-800 gap-2">
        <span class="font-bold text-xs text-slate-800 dark:text-slate-200 flex items-center gap-1.5 truncate">
          <span class="w-2 h-2 rounded-full ring-1 ring-slate-300 ${p.power_state === 'incident' ? 'animate-pulse' : ''} shrink-0" style="background:${dotColor}"></span>
          ${escapeHtml(feederDisplay)}
        </span>
        <span class="${badgeClasses} px-2 py-0.5 rounded-full font-bold text-[10px] shrink-0 border">
          ${statusText}
        </span>
      </div>
      <div class="pt-2 space-y-1.5 text-[11.5px]">
        <div>Mã mạch: <strong class="text-slate-900 dark:text-white font-semibold">${escapeHtml(feederCode)}</strong></div>
        <div>Trạng thái: <strong class="text-slate-900 dark:text-white font-semibold">${lampText}</strong></div>
        <div>Tủ cấp nguồn: <strong class="text-slate-900 dark:text-white font-semibold">${escapeHtml(cabName)}</strong></div>
        ${fromId && toPoleId ? `<div class="font-mono text-[11px] text-slate-600 dark:text-slate-300">Liên kết: <strong class="text-blue-600 dark:text-blue-400">${escapeHtml(fromId)}</strong> ➔ <strong class="text-emerald-600 dark:text-emerald-400">${escapeHtml(toPoleId)}</strong></div>` : ''}
        ${branch || order ? `<div class="text-[11px] text-slate-500 dark:text-slate-400">${escapeHtml([branch, order].filter(Boolean).join(' • '))}</div>` : ''}
        <div>Tuyến đường: <strong class="text-slate-700 dark:text-slate-300 font-medium">${escapeHtml(segName)}</strong></div>
      </div>
    </div>
  `
}

export function getRoadSegmentTooltipHtml({ featureProps: p }: { featureProps: any }): string {
  const name = p.segment_name || p.name || 'Tuyến đường'
  const lengthM = p.length_m || 0
  const poleCount = p.pole_count || 0
  const hasFault = p.has_active_segment_fault

  return `
    <div class="bg-white/98 dark:bg-slate-900/98 text-slate-800 dark:text-slate-100 p-2.5 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 backdrop-blur-md min-w-48 font-sans">
      <div class="font-bold text-xs text-sky-700 dark:text-sky-400 pb-1 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <span>${escapeHtml(name)}</span>
        ${hasFault ? '<span class="text-[9px] bg-rose-50 text-rose-600 px-1 py-0.2 rounded border border-rose-200">Sự cố</span>' : ''}
      </div>
      <div class="pt-1 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
        <div>Chiều dài: <strong class="text-slate-800 dark:text-slate-200">${escapeHtml(lengthM)}m</strong></div>
        <div>Số cột đèn: <strong class="text-slate-800 dark:text-slate-200">${escapeHtml(poleCount)} cột</strong></div>
      </div>
    </div>
  `
}
