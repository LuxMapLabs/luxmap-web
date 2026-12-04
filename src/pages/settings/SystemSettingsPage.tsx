import React, { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import {
  Save,
  AlertTriangle,
  Lightbulb,
  Clock,
  User,
  Loader2,
  FileText,
  Minus,
  Plus,
  Radio,
} from 'lucide-react'
import type { RootState } from '../../redux/rootReducer'
import type { SettingItem } from '../../types/admin/settings'
import {
  fetchSettingsRequest,
  updateSettingRequest,
} from '../../feature/settings/settingsSlice'
import { fetchUsersRequest } from '../../feature/users/userSlice'
import { resolveUserDisplayName } from '../../utils/userUtils'

const DIM_SETTING_KEY = 'dim_threshold_ratio'
const IOT_SETTING_KEY = 'iot_offline_after_minutes'

const DIM_PRESETS = [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95]
const IOT_PRESETS = [15, 30, 60, 120, 360, 720, 1440]

type ValidSetting = SettingItem & {
  value: number
  min: number
  max: number
}

type DraftValidation =
  | { value: number; error: null }
  | { value: null; error: string }

const isFiniteNumber = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isValidSetting = (setting: SettingItem | undefined): setting is ValidSetting =>
  Boolean(
    setting &&
      isFiniteNumber(setting.value) &&
      isFiniteNumber(setting.min) &&
      isFiniteNumber(setting.max) &&
      setting.max >= setting.min
  )

const formatInputValue = (value: number): string => String(value)

// Bỏ sai số dấu phẩy động (0.57 * 100 = 56.99999999999999), không làm tròn số người dùng nhập.
const formatPercent = (value: number): string => `${Number((value * 100).toFixed(6))}%`

const formatMinutesDuration = (minutes: number): string => {
  if (minutes < 60) return `${minutes} phút`

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes === 0 ? `${hours} giờ` : `${hours} giờ ${remainingMinutes} phút`
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const formatFullDateTime = (dateStr?: string | null): string => {
  if (dateStr === null || dateStr === undefined) return 'Mặc định, chưa từng thay đổi'
  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) return '-'

  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${day}/${month}/${year} ${hours}:${minutes}`
}

const parseDimDraft = (
  draft: string,
  savedText: string,
  min: number,
  max: number
): DraftValidation => {
  if (draft === savedText) {
    const savedValue = Number(savedText)
    if (Number.isFinite(savedValue)) return { value: savedValue, error: null }
  }

  if (draft.trim().length === 0) {
    return { value: null, error: 'Vui lòng nhập tỷ lệ.' }
  }

  if (!/^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(draft)) {
    return { value: null, error: 'Chỉ nhập số với tối đa 2 chữ số thập phân.' }
  }

  const value = Number(draft.replace(',', '.'))
  if (!Number.isFinite(value)) {
    return { value: null, error: 'Giá trị không hợp lệ.' }
  }

  if (value < min || value > max) {
    return {
      value: null,
      error: `Giá trị hợp lệ: ${formatInputValue(min)} – ${formatInputValue(max)}.`,
    }
  }

  return { value, error: null }
}

const parseMinuteDraft = (draft: string, min: number, max: number): DraftValidation => {
  if (draft.length === 0) {
    return { value: null, error: 'Vui lòng nhập số phút.' }
  }

  if (!/^\d+$/.test(draft)) {
    return { value: null, error: 'Chỉ nhập số nguyên phút.' }
  }

  const value = Number(draft)
  if (!Number.isSafeInteger(value)) {
    return { value: null, error: 'Số phút không hợp lệ.' }
  }

  if (value < min || value > max) {
    return {
      value: null,
      error: `Thời gian hợp lệ: ${formatInputValue(min)} – ${formatInputValue(max)} phút.`,
    }
  }

  return { value, error: null }
}

const useNumericDraft = (
  setting: ValidSetting,
  validate: (draft: string, savedText: string) => DraftValidation
) => {
  const savedText = formatInputValue(setting.value)
  const [draft, setDraft] = useState(savedText)
  const [note, setNote] = useState('')

  useEffect(() => {
    setDraft(formatInputValue(setting.value))
    setNote('')
  }, [setting.value])

  const parsed = validate(draft, savedText)
  const isChanged = parsed.value !== null && parsed.value !== setting.value

  return {
    draft,
    setDraft,
    note,
    setNote,
    parsed,
    isChanged,
  }
}

const withDefaultMarker = (
  label: string,
  value: number,
  defaultValue: number | undefined
): string =>
  isFiniteNumber(defaultValue) && value === defaultValue ? `${label} (Mặc định)` : label

/**
 * =========================================================================
 * CARD 1: CẤU HÌNH NGƯỠNG ĐÈN MỜ (PRECISION PERCENTAGE SLIDER)
 * Thiết kế chuẩn LuxMap Light Mode - Typography đồng bộ hệ thống
 * =========================================================================
 */
interface DimCardProps {
  setting: ValidSetting
  isUpdating: boolean
  isSaving: boolean
  onSave: (key: string, value: number, note: string) => void
}

const DimCard: React.FC<DimCardProps> = ({ setting, isUpdating, isSaving, onSave }) => {
  const users = useSelector((state: RootState) => state.adminUsers?.users || [])
  const currentUser = useSelector((state: RootState) => state.auth?.user)
  const { min, max } = setting
  const { draft, setDraft, note, setNote, parsed, isChanged } = useNumericDraft(
    setting,
    (nextDraft, savedText) => parseDimDraft(nextDraft, savedText, min, max)
  )

  const parsedValue = parsed.value
  const baseValue = parsedValue ?? clamp(setting.value, min, max)
  const displayPercent = parsedValue === null ? '-' : formatPercent(parsedValue)
  const displayCoefficient = parsedValue === null ? '-' : formatInputValue(parsedValue)
  const progressPercent =
    max === min ? 0 : Math.min(100, Math.max(0, ((baseValue - min) / (max - min)) * 100))
  const saveDisabled = isUpdating || !isChanged || parsedValue === null
  const presets = DIM_PRESETS.filter((preset) => preset >= min && preset <= max)

  const handleStep = (delta: number) => {
    const next = clamp(Number((baseValue + delta).toFixed(2)), min, max)
    setDraft(formatInputValue(next))
  }

  const handleSliderChange = (raw: string) => {
    const next = Number(raw)
    if (Number.isFinite(next)) setDraft(formatInputValue(next))
  }

  const handleSave = () => {
    if (parsedValue === null || !isChanged) return
    onSave(DIM_SETTING_KEY, parsedValue, note.trim())
  }

  return (
    <div className="glass-tile transition-all duration-300 flex flex-col justify-between overflow-hidden relative h-full">
      {/* Vạch màu nhận diện phân hệ (Amber / Golden Glow Top Accent) */}
      <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500" />

      <div className="p-4 sm:p-5 space-y-3.5 flex-1 flex flex-col justify-between">
        <div>
          {/* 1. Header Card */}
          <div className="flex flex-wrap md:flex-nowrap items-start justify-between gap-x-4 gap-y-2 mb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-50 to-amber-100 border border-amber-200 text-amber-600 flex items-center justify-center shadow-xs shrink-0 ring-3 ring-amber-50/60">
                <Lightbulb className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight leading-tight">
                  Ngưỡng phát hiện đèn mờ
                </h3>
                <div className="flex flex-wrap md:flex-nowrap items-center gap-x-2 gap-y-1 mt-0.5">
                  <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100/90 px-2 py-0.5 rounded-md border border-slate-300 shadow-2xs">
                    dim_threshold_ratio
                  </span>
                  <span className="text-[11px] text-slate-600">• Đơn vị: tỷ lệ</span>
                </div>
              </div>
            </div>

            {/* Status Badge */}
            {isChanged ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/90 shadow-2xs shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                Chưa lưu thay đổi
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/90 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Đang áp dụng
              </span>
            )}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed mb-3">
            Cột được xét là đèn mờ khi số đo thấp hơn tỷ lệ này so với baseline của chính cột.
          </p>

          {/* 2. Khối điều khiển Tham số (Control Island) */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-gradient-to-br from-amber-50/30 via-slate-50/80 to-slate-50/50 border border-amber-100/80 space-y-3 mb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 block mb-0.5">
                  Ngưỡng tỷ lệ áp dụng
                </span>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-2xl sm:text-3xl font-extrabold font-mono tracking-tight text-slate-900">
                    {displayPercent}
                  </span>
                  <span className="text-[11px] font-mono font-semibold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200 shadow-2xs">
                    hệ số {displayCoefficient}
                  </span>
                </div>
              </div>

              {/* Stepper điều khiển chính xác đồng bộ */}
              <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white shadow-2xs self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => handleStep(-0.01)}
                  disabled={isUpdating || baseValue <= min}
                  className="px-2.5 py-1.5 max-md:px-3.5 max-md:py-2.5 max-md:active:bg-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 cursor-pointer transition-all"
                  title="Giảm 0.01 (1%)"
                  aria-label="Giảm tỷ lệ ngưỡng đèn mờ"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="text"
                  inputMode="decimal"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  disabled={isUpdating}
                  aria-label="Tỷ lệ ngưỡng đèn mờ"
                  className="w-16 py-1.5 text-xs max-md:text-base font-bold font-mono text-center outline-none bg-transparent text-slate-900 border-x border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => handleStep(0.01)}
                  disabled={isUpdating || baseValue >= max}
                  className="px-2.5 py-1.5 max-md:px-3.5 max-md:py-2.5 max-md:active:bg-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 cursor-pointer transition-all"
                  title="Tăng 0.01 (1%)"
                  aria-label="Tăng tỷ lệ ngưỡng đèn mờ"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Thanh Slider tương tác cao cấp */}
            <div className="space-y-1.5 pt-1">
              <div className="relative h-2 w-full bg-slate-200/90 rounded-full flex items-center">
                {/* Active Track Gradient */}
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-amber-500 rounded-full pointer-events-none"
                  style={{ width: `${progressPercent}%` }}
                />
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={0.01}
                  value={baseValue}
                  onChange={(event) => handleSliderChange(event.target.value)}
                  disabled={isUpdating}
                  aria-label="Thanh trượt tỷ lệ ngưỡng đèn mờ"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                />
                {/* Custom Thumb */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-4.5 h-4.5 rounded-full bg-white border-2 border-amber-500 shadow-xs pointer-events-none z-10 ring-2 ring-amber-100"
                  style={{ left: `calc(${progressPercent}% - 9px)` }}
                />
              </div>

              <div className="flex justify-between text-[11px] text-slate-600 font-mono font-medium pt-0.5">
                <span>Tối thiểu: {formatInputValue(min)} ({formatPercent(min)})</span>
                <span>Tối đa: {formatInputValue(max)} ({formatPercent(max)})</span>
              </div>
            </div>

            {/* Phím mốc chọn nhanh phổ biến (Preset Quick Pills) */}
            <div className="pt-2 border-t border-amber-100/60">
              <span className="text-[10.5px] font-semibold text-slate-600 block mb-1.5">
                Mốc chọn nhanh phổ biến:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {presets.map((preset) => {
                  const isSelected = parsedValue !== null && Math.abs(parsedValue - preset) < 0.0000001
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDraft(formatInputValue(preset))}
                      disabled={isUpdating}
                      className={`px-2 py-1 max-md:px-3 max-md:py-2 max-md:text-xs max-md:active:scale-95 rounded-lg text-[10.5px] font-mono font-semibold transition cursor-pointer border shadow-2xs ${
                        isSelected
                          ? 'bg-amber-700 text-white border-amber-700 ring-2 ring-amber-400/20'
                          : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {withDefaultMarker(formatPercent(preset), preset, setting.default_value)}
                    </button>
                  )
                })}
              </div>
            </div>

            {parsed.error && (
              <p className="text-xs text-rose-600 flex items-center gap-1 font-medium pt-0.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {parsed.error}
              </p>
            )}
          </div>

          {/* 3. Khối Tác động Kỹ thuật (Impact Alert Box) */}
          <div className="p-3.5 rounded-xl bg-amber-50/80 border-l-4 border-amber-500 text-xs text-amber-950 leading-relaxed mb-4">
            <span className="font-bold text-amber-900">Quy tắc cảnh báo: </span>
            Khi Quản lý xác nhận ảnh đèn sáng có số đo hợp lệ, hệ thống so số đo với baseline ổn định của chính cột. Nếu thấp hơn{' '}
            <strong className="font-bold underline">{displayPercent}</strong> và ảnh mới hơn lần quan sát gần nhất, cột được đánh dấu là đèn mờ. Hệ thống tạo sự cố nếu chưa có sự cố đèn mờ đang mở. Ngưỡng mới không chấm lại kết quả cũ.
          </div>
        </div>

        {/* 4. Ô Ghi chú lý do thay đổi */}
        <div className="relative">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600 pointer-events-none">
            <FileText className="w-3.5 h-3.5" />
          </div>
          <input
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={isUpdating}
            maxLength={500}
            aria-label="Lý do thay đổi Ngưỡng phát hiện đèn mờ"
            placeholder="Lý do (tuỳ chọn), lưu cùng khi đổi giá trị..."
            className="w-full pl-9 pr-3.5 py-2 text-xs max-md:text-base max-md:py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-600 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-200 transition-all shadow-2xs"
          />
        </div>
      </div>

      {/* 5. Chân Card (Footer Actions) */}
      <div className="px-5 sm:px-6 py-3.5 bg-white/40 border-t border-white/60 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-slate-500 font-medium">
          <Clock className="w-3.5 h-3.5 shrink-0 text-slate-600" />
          <span>{formatFullDateTime(setting.updated_at)}</span>
          {setting.updated_by && (
            <>
              <span>•</span>
              <span className="flex items-center gap-1 text-slate-700 font-semibold">
                <User className="w-3 h-3 text-slate-500" />
                {resolveUserDisplayName(setting.updated_by, users, currentUser)}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saveDisabled}
          className={`inline-flex items-center gap-1.5 px-4 py-2 max-md:py-2.5 max-md:active:scale-95 text-xs font-bold rounded-xl transition-all ${
            saveDisabled
              ? 'bg-slate-100 text-slate-600 border border-slate-200 cursor-not-allowed shadow-none'
              : 'text-white bg-gradient-to-r from-amber-700 via-amber-700 to-orange-700 hover:from-amber-800 hover:to-orange-800 shadow-xs hover:shadow-sm active:scale-95 cursor-pointer'
          }`}
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Đang lưu...
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              Lưu cấu hình
            </>
          )}
        </button>
      </div>
    </div>
  )
}

/**
 * =========================================================================
 * CARD 2: CẤU HÌNH TIMEOUT IOT (STEPPER & PRECISION TIMELINE SLIDER)
 * Thiết kế chuẩn LuxMap Light Mode - Typography đồng bộ hệ thống
 * =========================================================================
 */
interface IotCardProps {
  setting: ValidSetting
  isUpdating: boolean
  isSaving: boolean
  onSave: (key: string, value: number, note: string) => void
}

const IotCard: React.FC<IotCardProps> = ({ setting, isUpdating, isSaving, onSave }) => {
  const users = useSelector((state: RootState) => state.adminUsers?.users || [])
  const currentUser = useSelector((state: RootState) => state.auth?.user)
  const { min, max } = setting
  const { draft, setDraft, note, setNote, parsed, isChanged } = useNumericDraft(
    setting,
    (nextDraft) => parseMinuteDraft(nextDraft, min, max)
  )

  const parsedValue = parsed.value
  const baseValue = parsedValue ?? clamp(setting.value, min, max)
  const displayMinutes = parsedValue === null ? '-' : `${formatInputValue(parsedValue)} phút`
  const durationDisplay = parsedValue === null ? null : formatMinutesDuration(parsedValue)
  const progressPercent =
    max === min ? 0 : Math.min(100, Math.max(0, ((baseValue - min) / (max - min)) * 100))
  const saveDisabled = isUpdating || !isChanged || parsedValue === null
  const presets = IOT_PRESETS.filter((preset) => preset >= min && preset <= max)

  const handleStep = (delta: number) => {
    const next = clamp(Math.round(baseValue + delta), min, max)
    setDraft(formatInputValue(next))
  }

  const handleSliderChange = (raw: string) => {
    const next = Number(raw)
    if (Number.isFinite(next)) setDraft(formatInputValue(next))
  }

  const handleSave = () => {
    if (parsedValue === null || !isChanged) return
    onSave(IOT_SETTING_KEY, parsedValue, note.trim())
  }

  return (
    <div className="glass-tile transition-all duration-300 flex flex-col justify-between overflow-hidden relative h-full">
      {/* Vạch màu nhận diện phân hệ (Electric Sapphire / Cyan Glow Top Accent) */}
      <div className="h-1.5 w-full bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400" />

      <div className="p-4 sm:p-5 space-y-3.5 flex-1 flex flex-col justify-between">
        <div>
          {/* 1. Header Card */}
          <div className="flex flex-wrap md:flex-nowrap items-start justify-between gap-x-4 gap-y-2 mb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-50 to-blue-100 border border-blue-200 text-blue-600 flex items-center justify-center shadow-xs shrink-0 ring-3 ring-blue-50/60">
                <Radio className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight leading-tight">
                  Thời gian chờ mất kết nối IoT
                </h3>
                <div className="flex flex-wrap md:flex-nowrap items-center gap-x-2 gap-y-1 mt-0.5">
                  <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100/90 px-2 py-0.5 rounded-md border border-slate-300 shadow-2xs">
                    iot_offline_after_minutes
                  </span>
                  <span className="text-[11px] text-slate-600">• Đơn vị: phút</span>
                </div>
              </div>
            </div>

            {/* Status Badge */}
            {isChanged ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/90 shadow-2xs shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                Chưa lưu thay đổi
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/90 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Đang áp dụng
              </span>
            )}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed mb-3">
            Thời gian im lặng tối đa của thiết bị ở tủ điện không qua Bridge.
          </p>

          {/* 2. Khối điều khiển Tham số (Control Island) */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-gradient-to-br from-blue-50/30 via-slate-50/80 to-slate-50/50 border border-blue-100/80 space-y-3 mb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 block mb-0.5">
                  Thời gian chờ ngoại tuyến
                </span>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-2xl sm:text-3xl font-extrabold font-mono tracking-tight text-slate-900">
                    {displayMinutes}
                  </span>
                  {durationDisplay && parsedValue !== null && parsedValue >= 60 && (
                    <span className="text-[11px] font-mono font-semibold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200 shadow-2xs">
                      {durationDisplay}
                    </span>
                  )}
                </div>
              </div>

              {/* Stepper điều khiển chính xác */}
              <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white shadow-2xs self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => handleStep(-5)}
                  disabled={isUpdating || baseValue <= min}
                  className="px-2.5 py-1.5 max-md:px-3.5 max-md:py-2.5 max-md:active:bg-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 cursor-pointer transition-all"
                  title="Giảm 5 phút"
                  aria-label="Giảm thời gian chờ ngoại tuyến 5 phút"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  disabled={isUpdating}
                  aria-label="Thời gian chờ ngoại tuyến (phút)"
                  className="w-16 py-1.5 text-xs max-md:text-base font-bold font-mono text-center outline-none bg-transparent text-slate-900 border-x border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => handleStep(5)}
                  disabled={isUpdating || baseValue >= max}
                  className="px-2.5 py-1.5 max-md:px-3.5 max-md:py-2.5 max-md:active:bg-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 cursor-pointer transition-all"
                  title="Tăng 5 phút"
                  aria-label="Tăng thời gian chờ ngoại tuyến 5 phút"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Thanh Slider tương tác cao cấp đồng bộ */}
            <div className="space-y-1.5 pt-1">
              <div className="relative h-2 w-full bg-slate-200/90 rounded-full flex items-center">
                {/* Active Track Gradient */}
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full pointer-events-none"
                  style={{ width: `${progressPercent}%` }}
                />
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={5}
                  value={baseValue}
                  onChange={(event) => handleSliderChange(event.target.value)}
                  disabled={isUpdating}
                  aria-label="Thanh trượt thời gian chờ ngoại tuyến"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                />
                {/* Custom Thumb */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-4.5 h-4.5 rounded-full bg-white border-2 border-blue-600 shadow-xs pointer-events-none z-10 ring-2 ring-blue-100"
                  style={{ left: `calc(${progressPercent}% - 9px)` }}
                />
              </div>

              <div className="flex justify-between text-[11px] text-slate-600 font-mono font-medium pt-0.5">
                <span>Tối thiểu: {formatMinutesDuration(min)}</span>
                <span>Tối đa: {formatMinutesDuration(max)}</span>
              </div>
            </div>

            {/* Phím mốc chọn nhanh phổ biến (Preset Quick Pills) */}
            <div className="pt-2 border-t border-blue-100/60">
              <span className="text-[10.5px] font-semibold text-slate-600 block mb-1.5">
                Mốc chọn nhanh phổ biến:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {presets.map((preset) => {
                  const isSelected = parsedValue !== null && parsedValue === preset
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDraft(formatInputValue(preset))}
                      disabled={isUpdating}
                      className={`px-2 py-1 max-md:px-3 max-md:py-2 max-md:text-xs max-md:active:scale-95 rounded-lg text-[10.5px] font-mono font-semibold transition cursor-pointer border shadow-2xs ${
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-500/20'
                          : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {withDefaultMarker(
                        formatMinutesDuration(preset),
                        preset,
                        setting.default_value
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {parsed.error && (
              <p className="text-xs text-rose-600 flex items-center gap-1 font-medium pt-0.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {parsed.error}
              </p>
            )}
          </div>

          {/* 3. Khối Tác động Kỹ thuật (Impact Alert Box) */}
          <div className="p-3.5 rounded-xl bg-blue-50/80 border-l-4 border-blue-500 text-xs text-blue-950 leading-relaxed mb-4">
            <span className="font-bold text-blue-900">Quy tắc giám sát: </span>
            Thiết bị ở tủ điện không qua Bridge, đã từng báo về nhưng im lặng quá{' '}
            <strong className="font-bold underline">{durationDisplay || '-'}</strong>, được hiển thị ngoại tuyến. Hệ thống tạo sự cố và báo cho Quản lý, trừ khi mọi lộ do thiết bị điều khiển đang sửa. Thiết bị Bridge dùng ngưỡng riêng của từng nguồn.
          </div>
        </div>

        {/* 4. Ô Ghi chú lý do thay đổi */}
        <div className="relative">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600 pointer-events-none">
            <FileText className="w-3.5 h-3.5" />
          </div>
          <input
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={isUpdating}
            maxLength={500}
            aria-label="Lý do thay đổi Thời gian chờ mất kết nối IoT"
            placeholder="Lý do (tuỳ chọn), lưu cùng khi đổi giá trị..."
            className="w-full pl-9 pr-3.5 py-2 text-xs max-md:text-base max-md:py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-600 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-200 transition-all shadow-2xs"
          />
        </div>
      </div>

      {/* 5. Chân Card (Footer Actions) */}
      <div className="px-5 sm:px-6 py-3.5 bg-white/40 border-t border-white/60 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-slate-500 font-medium">
          <Clock className="w-3.5 h-3.5 shrink-0 text-slate-600" />
          <span>{formatFullDateTime(setting.updated_at)}</span>
          {setting.updated_by && (
            <>
              <span>•</span>
              <span className="flex items-center gap-1 text-slate-700 font-semibold">
                <User className="w-3 h-3 text-slate-500" />
                {resolveUserDisplayName(setting.updated_by, users, currentUser)}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saveDisabled}
          className={`inline-flex items-center gap-1.5 px-4 py-2 max-md:py-2.5 max-md:active:scale-95 text-xs font-bold rounded-xl transition-all ${
            saveDisabled
              ? 'bg-slate-100 text-slate-600 border border-slate-200 cursor-not-allowed shadow-none'
              : 'text-white bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 shadow-xs hover:shadow-sm active:scale-95 cursor-pointer'
          }`}
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Đang lưu...
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              Lưu cấu hình
            </>
          )}
        </button>
      </div>
    </div>
  )
}

interface EmptySettingCardProps {
  title: string
  description: string
  accentClassName: string
}

const EmptySettingCard: React.FC<EmptySettingCardProps> = ({
  title,
  description,
  accentClassName,
}) => (
  <div className="glass-tile transition-all duration-300 flex flex-col overflow-hidden relative h-full">
    <div className={`h-1.5 w-full ${accentClassName}`} />
    <div className="p-6 flex-1 flex flex-col items-center justify-center text-center gap-2">
      <AlertTriangle className="w-6 h-6 text-amber-600" />
      <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">{title}</h3>
      <p className="text-xs text-slate-600 leading-relaxed max-w-sm">{description}</p>
      <p className="text-xs font-semibold text-rose-700">
        Không có dữ liệu cấu hình hợp lệ để hiển thị.
      </p>
    </div>
  </div>
)

/**
 * =========================================================================
 * TRANG CHÍNH: CẤU HÌNH HỆ THỐNG (SYSTEM SETTINGS)
 * Trải rộng khớp màn hình - Typography đồng bộ hệ thống LuxMap
 * =========================================================================
 */
export const SystemSettingsPage: React.FC = () => {
  const dispatch = useDispatch()
  const { items, hasLoaded, isUpdating, updatingKey, error } = useSelector(
    (state: RootState) => state.settings
  )
  const users = useSelector((state: RootState) => state.adminUsers?.users || [])

  useEffect(() => {
    dispatch(fetchSettingsRequest())
    if (users.length === 0) {
      dispatch(fetchUsersRequest({ page: 1, page_size: 100 }))
    }
  }, [dispatch, users.length])

  const handleSaveSetting = (key: string, value: number, note: string) => {
    dispatch(
      updateSettingRequest({
        key,
        data: {
          value,
          note: note || undefined,
        },
      })
    )
  }

  const dimSetting = items.find((item) => item.key === DIM_SETTING_KEY)
  const iotSetting = items.find((item) => item.key === IOT_SETTING_KEY)
  const showSkeleton = !hasLoaded && !error

  return (
    <div className="admin-glass-root h-full w-full overflow-y-auto custom-scrollbar p-4 sm:p-6 md:p-8 text-slate-800 select-none">
      <div className="glass-slab w-full max-w-[1600px] mx-auto p-5 md:p-6 space-y-6">
        {/* Thông báo lỗi nếu có */}
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs text-rose-700 shadow-2xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => dispatch(fetchSettingsRequest())}
              className="font-bold hover:underline ml-3 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {!hasLoaded && error ? null : showSkeleton ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
            {[1, 2].map((idx) => (
              <div key={idx} className="glass-tile h-[440px] animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
            {isValidSetting(dimSetting) ? (
              <DimCard
                setting={dimSetting}
                isUpdating={isUpdating}
                isSaving={isUpdating && updatingKey === DIM_SETTING_KEY}
                onSave={handleSaveSetting}
              />
            ) : (
              <EmptySettingCard
                title="Ngưỡng phát hiện đèn mờ"
                description="Cột được xét là đèn mờ khi số đo thấp hơn tỷ lệ này so với baseline của chính cột."
                accentClassName="bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500"
              />
            )}

            {isValidSetting(iotSetting) ? (
              <IotCard
                setting={iotSetting}
                isUpdating={isUpdating}
                isSaving={isUpdating && updatingKey === IOT_SETTING_KEY}
                onSave={handleSaveSetting}
              />
            ) : (
              <EmptySettingCard
                title="Thời gian chờ mất kết nối IoT"
                description="Thời gian im lặng tối đa của thiết bị ở tủ điện không qua Bridge."
                accentClassName="bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400"
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default SystemSettingsPage
