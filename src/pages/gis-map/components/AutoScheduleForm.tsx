import React, { useRef, useState } from 'react'
import { Clock, Loader2 } from 'lucide-react'
import { DEFAULT_AUTO_SCHEDULE, isClock, type IotAutoType } from '../../../utils/iot/iotCommand'
import type { IotAutoSchedule } from '../../../types/iot/nodes'

const DAY_MINUTES = 1440
const STEP = 5
const SIZE = 240
const C = SIZE / 2
const R = 88
const RING = 14

const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5))
/** Giờ hợp lệ trong form: HH:mm hoặc 24:00 (mốc cuối ngày, trùng 00:00 trên đồng hồ). */
const isTime = (value: string) => isClock(value) || value === '24:00'
const wrap = (minutes: number) => ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES
const toClock = (minutes: number) => {
  const m = wrap(minutes)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
const span = (from: number, to: number) => wrap(to - from)
/** "6:30" → "06:30" để người gõ thiếu số 0 vẫn được nhận. */
const padClock = (value: string) => (/^\d:\d\d$/.test(value) ? `0${value}` : value)
/** Góc mới gần góc cũ nhất, để núm và cung quay đường ngắn qua mốc 0h thay vì vòng ngược cả đồng hồ. */
const nearestTurn = (prevDeg: number, minutes: number) => {
  const target = (minutes / DAY_MINUTES) * 360
  const delta = ((((target - prevDeg) % 360) + 540) % 360) - 180
  return prevDeg + delta
}

const point = (minutes: number, radius: number) => {
  const a = (minutes / DAY_MINUTES) * 2 * Math.PI + Math.PI / 2
  return { x: C + radius * Math.cos(a), y: C + radius * Math.sin(a) }
}

type Handle = 'start' | 'end'

/**
 * Đồng hồ 24 giờ, 12h ở đỉnh, 0h ở đáy, chạy theo chiều kim đồng hồ. Cung đậm là khung giờ chạy AUTO.
 * Kéo hai núm, bấm lên vòng hoặc dùng phím mũi tên để đổi giờ.
 */
const SensorWindowDial: React.FC<{
  start: number
  end: number
  onChange: (handle: Handle, minutes: number) => void
}> = ({ start, end, onChange }) => {
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragging, setDragging] = useState<Handle | null>(null)
  const [turns, setTurns] = useState({
    start: (start / DAY_MINUTES) * 360,
    end: (end / DAY_MINUTES) * 360,
  })
  const [seen, setSeen] = useState({ start, end })

  // Giờ đổi (kéo hoặc gõ): xoay núm và cung theo đường ngắn nhất
  if (seen.start !== start || seen.end !== end) {
    setSeen({ start, end })
    setTurns((prev) => ({ start: nearestTurn(prev.start, start), end: nearestTurn(prev.end, end) }))
  }

  const move = (handle: Handle, minutes: number) => {
    // Kéo một núm chạm núm kia là khung đủ 24 giờ
    onChange(handle, wrap(Math.round(minutes / STEP) * STEP))
  }

  const minutesAt = (e: React.PointerEvent) => {
    const box = svgRef.current!.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * SIZE - C
    const y = ((e.clientY - box.top) / box.height) * SIZE - C
    const turn = (Math.atan2(y, x) - Math.PI / 2 + 4 * Math.PI) % (2 * Math.PI)
    return (turn / (2 * Math.PI)) * DAY_MINUTES
  }

  const grab = (e: React.PointerEvent, handle: Handle) => {
    e.preventDefault()
    svgRef.current?.setPointerCapture(e.pointerId)
    setDragging(handle)
  }

  // Bấm lên vòng: núm gần nhất trượt tới đó, giữ chuột thì kéo tiếp được
  const onRingDown = (e: React.PointerEvent) => {
    const at = minutesAt(e)
    const dist = (m: number) => Math.min(span(m, at), span(at, m))
    const handle: Handle = dist(start) <= dist(end) ? 'start' : 'end'
    grab(e, handle)
    move(handle, at)
  }

  const onKeyDown = (handle: Handle, value: number) => (e: React.KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowUp: STEP,
      ArrowRight: STEP,
      ArrowDown: -STEP,
      ArrowLeft: -STEP,
      PageUp: 60,
      PageDown: -60,
    }
    const delta = steps[e.key]
    if (delta === undefined) return
    e.preventDefault()
    move(handle, value + delta)
  }

  // Hai núm trùng nhau = cả vòng: cảm biến chạy đủ 24 giờ
  const fullDay = start === end
  const windowLength = fullDay ? DAY_MINUTES : span(start, end)

  const knob = (handle: Handle, value: number) => {
    const deg = turns[handle]
    return (
      <g
        className="dial-anim"
        style={{
          transform: `rotate(${deg}deg)`,
          transformOrigin: `${C}px ${C}px`,
          transformBox: 'view-box',
        }}
      >
        <g
          role="slider"
          tabIndex={0}
          aria-label={handle === 'start' ? 'Kéo giờ bắt đầu AUTO' : 'Kéo giờ kết thúc AUTO'}
          aria-valuemin={0}
          aria-valuemax={DAY_MINUTES - 1}
          aria-valuenow={value}
          aria-valuetext={toClock(value)}
          onPointerDown={(e) => grab(e, handle)}
          onKeyDown={onKeyDown(handle, value)}
          className={`dial-knob outline-none cursor-grab ${dragging === handle ? 'is-active cursor-grabbing' : ''}`}
          style={{ animationDelay: handle === 'start' ? '240ms' : '320ms' }}
        >
          <circle cx={C} cy={C + R} r={21} className="dial-halo fill-sky-500/25" />
          <circle
            cx={C}
            cy={C + R}
            r={13}
            strokeWidth={2.5}
            className="fill-white dark:fill-slate-900 stroke-sky-500 drop-shadow-sm"
          />
          <text
            x={C}
            y={C + R}
            textAnchor="middle"
            dominantBaseline="central"
            className="dial-anim fill-sky-700 dark:fill-sky-300 text-[9px] font-bold"
            style={{
              transform: `rotate(${-deg}deg)`,
              transformOrigin: `${C}px ${C + R}px`,
              transformBox: 'view-box',
            }}
          >
            {handle === 'start' ? 'Từ' : 'Đến'}
          </text>
        </g>
      </g>
    )
  }

  return (
    <div>
      <div className="relative w-56 h-56 mx-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className={`w-full h-full touch-none select-none overflow-visible ${dragging ? 'dial-dragging' : ''}`}
          onPointerMove={(e) => dragging && move(dragging, minutesAt(e))}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
        >
          {/* Vòng nền: 24 giờ */}
          <circle
            cx={C}
            cy={C}
            r={R}
            fill="none"
            strokeWidth={RING}
            className="stroke-slate-100 dark:stroke-slate-800/80"
          />
          {/* Khung giờ chạy AUTO */}
          <circle
            cx={C}
            cy={C}
            r={R}
            fill="none"
            strokeWidth={RING}
            strokeLinecap="round"
            pathLength={DAY_MINUTES}
            strokeDasharray={`${windowLength} ${DAY_MINUTES}`}
            className="dial-anim dial-draw stroke-sky-500 dark:stroke-sky-500"
            style={{
              transform: `rotate(${turns.start + 90}deg)`,
              transformOrigin: `${C}px ${C}px`,
              transformBox: 'view-box',
            }}
          />
          {/* Vùng bấm rộng hơn vòng cho dễ trúng */}
          <circle
            cx={C}
            cy={C}
            r={R}
            fill="none"
            stroke="transparent"
            strokeWidth={RING + 20}
            className="cursor-pointer"
            onPointerDown={onRingDown}
          />

          {/* Mặt đồng hồ: vạch giờ và mốc 0 / 6 / 12 / 18 */}
          {Array.from({ length: 24 }, (_, h) => {
            const major = h % 6 === 0
            const a = point(h * 60, R - RING / 2 - 6)
            const b = point(h * 60, R - RING / 2 - (major ? 13 : 10))
            return (
              <line
                key={h}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth={major ? 2 : 1.5}
                strokeLinecap="round"
                className={
                  major
                    ? 'stroke-slate-400 dark:stroke-slate-500'
                    : 'stroke-slate-300 dark:stroke-slate-600'
                }
              />
            )
          })}
          {[0, 6, 12, 18].map((h) => {
            const p = point(h * 60, R - RING / 2 - 23)
            return (
              <text
                key={h}
                x={p.x}
                y={p.y}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-slate-500 dark:fill-slate-400 text-[11px] font-semibold tabular-nums"
              >
                {h}
              </text>
            )
          })}

          {knob('start', start)}
          {knob('end', end)}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center tabular-nums leading-tight">
          <span className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {toClock(start)}
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">đến</span>
          <span className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {fullDay && end === 0 ? '24:00' : toClock(end)}
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * Form lệnh AUTO (POST /iot/nodes/{id}/command): gửi kiểu `scheduled`, riêng khung đủ 24 giờ gửi `full_time`.
 * Trong khung "Từ – Đến" node chạy AUTO theo cảm biến.
 * "Từ" gửi thành `day_start`, "Đến" gửi thành `night_start`.
 */
export const AutoScheduleForm: React.FC<{
  initial?: IotAutoSchedule | null
  sending: boolean
  onSubmit: (auto: {
    type: IotAutoType
    schedule?: { day_start: string; night_start: string }
  }) => void
  onCancel?: () => void
}> = ({ initial, sending, onSubmit, onCancel }) => {
  const [from, setFrom] = useState(initial?.day_start || DEFAULT_AUTO_SCHEDULE.day_start)
  const [to, setTo] = useState(initial?.night_start || DEFAULT_AUTO_SCHEDULE.night_start)
  const [error, setError] = useState<string | null>(null)

  // Đồng hồ chỉ nhận giờ hợp lệ: đang gõ dở thì giữ giờ hợp lệ gần nhất
  const [dial, setDial] = useState(() => ({
    start: wrap(toMinutes(isTime(from) ? from : DEFAULT_AUTO_SCHEDULE.day_start)),
    end: wrap(toMinutes(isTime(to) ? to : DEFAULT_AUTO_SCHEDULE.night_start)),
  }))

  const typeClock = (handle: Handle, raw: string) => {
    if (handle === 'start') setFrom(raw)
    else setTo(raw)
    const value = padClock(raw)
    if (isTime(value)) setDial((prev) => ({ ...prev, [handle]: wrap(toMinutes(value)) }))
  }

  const tidy = (handle: Handle) => {
    if (handle === 'start' && isTime(padClock(from))) setFrom(padClock(from))
    if (handle === 'end' && isTime(padClock(to))) setTo(padClock(to))
  }

  const onDialChange = (handle: Handle, minutes: number) => {
    setError(null)
    const next = { ...dial, [handle]: minutes }
    setDial(next)
    setFrom(toClock(next.start))
    // Hai núm trùng nhau ở mốc 0 là trọn ngày: ô Đến ghi 24:00 thay vì 00:00
    setTo(next.start === next.end && next.end === 0 ? '24:00' : toClock(next.end))
  }

  // Báo ngay khi gõ xong một giờ không hợp lệ (vd. 25:00), không đợi bấm gửi
  const outOfRange = (value: string) => value.length >= 4 && !isTime(padClock(value))
  const badStart = outOfRange(from)
  const badEnd = outOfRange(to)
  const message = badStart || badEnd ? 'Giờ chỉ nhận từ 00:00 đến 24:00.' : error

  const submit = () => {
    const dayStart = padClock(from)
    const nightStart = padClock(to)
    if (!isTime(dayStart) || !isTime(nightStart)) {
      setError('Nhập giờ theo dạng HH:mm, ví dụ 06:00.')
      return
    }
    setError(null)
    const start = wrap(toMinutes(dayStart))
    const end = wrap(toMinutes(nightStart))
    // Đủ 24 giờ thì gửi full_time: bridge không nhận 24:00 hay hai giờ trùng nhau ở kiểu scheduled
    if (start === end) onSubmit({ type: 'full_time' })
    else
      onSubmit({
        type: 'scheduled',
        schedule: { day_start: toClock(start), night_start: toClock(end) },
      })
  }

  const field = (handle: Handle, label: string, value: string) => (
    <label
      className={`flex-1 min-w-0 flex items-center gap-2 rounded-xl border bg-white dark:bg-slate-900 px-3 min-h-11 cursor-text transition-[border-color,box-shadow] focus-within:border-indigo-400 focus-within:ring-3 focus-within:ring-indigo-500/15 ${
        error || (handle === 'start' ? badStart : badEnd)
          ? 'border-rose-300 dark:border-rose-800'
          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
      }`}
    >
      <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        placeholder="HH:mm"
        maxLength={5}
        aria-label={handle === 'start' ? 'Giờ bắt đầu AUTO' : 'Giờ kết thúc AUTO'}
        aria-invalid={Boolean(error) || (handle === 'start' ? badStart : badEnd)}
        value={value}
        onChange={(e) => typeClock(handle, e.target.value)}
        onBlur={() => tidy(handle)}
        className="w-full min-w-0 bg-transparent text-slate-900 dark:text-slate-100 text-base font-semibold tabular-nums outline-none text-right"
      />
    </label>
  )

  return (
    <div className="space-y-3">
      <SensorWindowDial start={dial.start} end={dial.end} onChange={onDialChange} />

      <div role="group" aria-label="Khung giờ chạy AUTO" className="flex items-center gap-2">
        {field('start', 'Từ', from)}
        {field('end', 'Đến', to)}
      </div>

      {message && (
        <p
          role="alert"
          className="text-xs font-semibold text-rose-700 dark:text-rose-300 animate-in fade-in slide-in-from-top-1"
        >
          {message}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={sending}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            Huỷ
          </button>
        )}
        <button
          type="button"
          disabled={sending}
          onClick={submit}
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold cursor-pointer ${
            onCancel ? '' : 'col-span-2'
          }`}
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
          {sending ? 'Đang gửi…' : 'Xác nhận AUTO'}
        </button>
      </div>
    </div>
  )
}

export default AutoScheduleForm
