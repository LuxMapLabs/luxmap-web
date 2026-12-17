import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  RotateCcw,
  Check,
} from 'lucide-react'
import {
  formatDate,
  generateCalendarMonth,
  isDateDisabled,
  startOfDay,
  WEEKDAYS_VN,
  MONTHS_VN,
} from '../utils/dateUtils'
import {
  computePopupPosition,
  POPUP_FALLBACK_HEIGHT,
  POPUP_WIDTH,
  type PopupPosition,
} from '../utils/popupPosition'

export interface DatePickerProps {
  id?: string
  value?: Date | null
  onChange?: (date: Date | null) => void
  minDate?: Date | null
  maxDate?: Date | null
  disabledDates?: Date[]
  placeholder?: string
  label?: string
  helperText?: string
  error?: string
  fullWidth?: boolean
  compact?: boolean
  className?: string
  align?: 'left' | 'right'
  /** false: ngày bắt buộc — ẩn nút xóa và "Đặt lại" */
  clearable?: boolean
  onFocus?: () => void
}

export const DatePicker: React.FC<DatePickerProps> = ({
  id,
  value: controlledValue,
  onChange,
  minDate,
  maxDate,
  disabledDates,
  placeholder = 'Chọn ngày',
  label,
  helperText,
  error,
  fullWidth = false,
  compact = false,
  className = '',
  align = 'left',
  clearable = true,
  onFocus,
}) => {
  const [internalValue, setInternalValue] = useState<Date | null>(null)
  const currentDate = controlledValue !== undefined ? controlledValue : internalValue
  const [isOpen, setIsOpen] = useState(false)

  const initialDate = currentDate || new Date()
  const [viewYear, setViewYear] = useState(initialDate.getFullYear())
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth())

  const [isMonthDropdownOpen, setIsMonthDropdownOpen] = useState(false)
  const [isYearDropdownOpen, setIsYearDropdownOpen] = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<PopupPosition | null>(null)

  const closePopup = useCallback(() => {
    setIsOpen(false)
    setIsMonthDropdownOpen(false)
    setIsYearDropdownOpen(false)
  }, [])

  // Lịch nằm trong portal (ngoài mọi khung cuộn / cắt của popup cha) nên phải tính vị trí theo khung nhìn
  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const height = popupRef.current?.offsetHeight || POPUP_FALLBACK_HEIGHT
    const width = popupRef.current?.offsetWidth || POPUP_WIDTH
    setPosition(
      computePopupPosition(
        rect,
        { width, height },
        { width: window.innerWidth, height: window.innerHeight },
        align
      )
    )
  }, [align])

  useLayoutEffect(() => {
    if (!isOpen) {
      setPosition(null)
      return
    }
    updatePosition()
    // đo lại sau khi lịch hiện (chiều cao thật), và khi tháng đổi số hàng
  }, [isOpen, viewMonth, viewYear, updatePosition])

  useEffect(() => {
    if (!isOpen) return
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (containerRef.current?.contains(target) || popupRef.current?.contains(target)) return
      closePopup()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closePopup()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown, true)
    // cuộn danh sách chứa ô chọn hoặc đổi cỡ cửa sổ thì lịch đi theo ô
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [isOpen, closePopup, updatePosition])

  // Mở lịch: hiện đúng tháng của ngày đang chọn (hoặc tháng hợp lệ đầu tiên nếu chưa chọn)
  const handleToggleOpen = () => {
    if (!isOpen) {
      const today = new Date()
      const base = currentDate || (minDate && minDate > today ? minDate : today)
      setViewYear(base.getFullYear())
      setViewMonth(base.getMonth())
    }
    setIsOpen(!isOpen)
  }

  const calendarDays = generateCalendarMonth(
    viewYear,
    viewMonth,
    currentDate ? { startDate: currentDate, endDate: currentDate } : undefined,
    minDate,
    maxDate,
    disabledDates
  )

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11)
      setViewYear(viewYear - 1)
    } else {
      setViewMonth(viewMonth - 1)
    }
  }

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0)
      setViewYear(viewYear + 1)
    } else {
      setViewMonth(viewMonth + 1)
    }
  }

  const handleSelectDay = (date: Date) => {
    if (isDateDisabled(date, minDate, maxDate, disabledDates)) return

    const targetDate = startOfDay(date)
    if (controlledValue === undefined) setInternalValue(targetDate)
    onChange?.(targetDate)
  }

  const handleClear = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    if (controlledValue === undefined) setInternalValue(null)
    onChange?.(null)
  }

  // Khoảng năm theo giới hạn ngày; không giới hạn thì lùi 50 năm, tiến 20 năm
  const currentYear = new Date().getFullYear()
  const firstYear = Math.min(minDate ? minDate.getFullYear() : currentYear - 50, viewYear)
  const lastYear = Math.max(maxDate ? maxDate.getFullYear() : currentYear + 20, viewYear)
  const yearOptions = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i)
  // Không lùi về tháng nằm hoàn toàn trước ngày nhỏ nhất
  const canGoPrev = !minDate || viewYear > minDate.getFullYear() || (viewYear === minDate.getFullYear() && viewMonth > minDate.getMonth())
  const canGoNext = !maxDate || viewYear < maxDate.getFullYear() || (viewYear === maxDate.getFullYear() && viewMonth < maxDate.getMonth())

  return (
    <div className={`relative select-none ${fullWidth ? 'w-full' : 'w-full max-w-60'}`} ref={containerRef}>
      {label && (
        <label htmlFor={id} className="block text-xs font-bold text-slate-700 mb-1.5">
          {label}
        </label>
      )}

      {/* Input Box Display */}
      <div ref={triggerRef} className="relative w-full">
        {compact ? (
          <button
            type="button"
            id={id}
            onClick={() => {
              onFocus?.()
              handleToggleOpen()
            }}
            onFocus={onFocus}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            className={`w-full h-9 px-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border rounded-xl cursor-pointer transition-all duration-200 shadow-2xs text-left focus:outline-none ${
              isOpen
                ? 'border-blue-500 ring-2 ring-blue-500/15'
                : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600'
            } ${error ? 'border-rose-300 ring-2 ring-rose-500/10 text-rose-900' : ''} ${
              currentDate && clearable ? 'pr-8' : ''
            } ${className}`}
          >
            <span
              className={`text-xs truncate ${
                currentDate
                  ? 'text-slate-900 dark:text-slate-100 font-bold tracking-tight tabular-nums'
                  : 'text-slate-400 dark:text-slate-500 font-normal'
              }`}
            >
              {currentDate ? formatDate(currentDate) : placeholder}
            </span>
            {!(currentDate && clearable) && (
              <CalendarIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
          </button>
        ) : (
          <button
            type="button"
            id={id}
            onClick={() => {
              onFocus?.()
              handleToggleOpen()
            }}
            onFocus={onFocus}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            className={`w-full flex items-center justify-between px-3 py-2 bg-white border rounded-xl cursor-pointer transition-all duration-200 shadow-2xs hover:shadow-xs group text-left focus:outline-none ${
              isOpen
                ? 'border-primary ring-4 ring-primary/10 shadow-sm'
                : 'border-slate-200 hover:border-slate-300'
            } ${error ? 'border-rose-300 ring-4 ring-rose-500/10 text-rose-900' : ''} ${
              currentDate && clearable ? 'pr-9' : ''
            } ${className}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                  isOpen || currentDate
                    ? 'bg-primary text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-400 group-hover:text-slate-600'
                }`}
              >
                <CalendarIcon className="w-4 h-4" />
              </div>

              <span
                className={`text-xs truncate ${
                  currentDate ? 'text-slate-900 font-bold tracking-tight' : 'text-slate-400 font-normal'
                }`}
              >
                {currentDate ? formatDate(currentDate) : placeholder}
              </span>
            </div>
          </button>
        )}

        {currentDate && clearable && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition active:scale-95 cursor-pointer"
            title="Xóa ngày"
            aria-label="Xóa ngày"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {error ? (
        <p className="text-[11px] font-semibold text-rose-600 mt-1.5 flex items-center gap-1 animate-fadeIn">
          <span>⚠️</span>
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p className="text-[11px] text-slate-500 mt-1.5">{helperText}</p>
      ) : null}

      {/* Lịch: vẽ trong portal để không bị khung cuộn / cắt của popup cha che */}
      {isOpen &&
        createPortal(
        <div
          ref={popupRef}
          role="dialog"
          aria-label="Chọn ngày"
          style={{
            position: 'fixed',
            top: position?.top ?? 0,
            left: position?.left ?? 0,
            visibility: position ? 'visible' : 'hidden',
          }}
          className="z-[10000] bg-white rounded-2xl border border-slate-200 shadow-xl p-3 animate-scaleUp w-70 sm:w-72.5"
        >
          <div className="space-y-3">
            {/* Header: Month / Year Navigation */}
            <div className="flex items-center justify-between px-1 relative">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={!canGoPrev}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-primary hover:bg-slate-100 transition-colors active:scale-90 cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                title="Tháng trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1 bg-slate-50 px-1.5 py-0.5 rounded-xl border border-slate-200/80 relative">
                {/* Month Dropdown Pill */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMonthDropdownOpen(!isMonthDropdownOpen)
                      setIsYearDropdownOpen(false)
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-slate-800 px-2 py-1 rounded-lg hover:bg-white transition-colors cursor-pointer"
                  >
                    <span>{MONTHS_VN[viewMonth]}</span>
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>

                  {isMonthDropdownOpen && (
                    <div className="absolute top-full mt-1 left-0 z-60 bg-white rounded-xl border border-slate-200 shadow-xl py-1 max-h-48 overflow-y-auto custom-scrollbar w-28 animate-scaleUp">
                      {MONTHS_VN.map((m, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setViewMonth(idx)
                            setIsMonthDropdownOpen(false)
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs font-semibold flex items-center justify-between transition-colors ${
                            viewMonth === idx ? 'bg-primary text-white' : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{m}</span>
                          {viewMonth === idx && <Check className="w-3 h-3" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Year Dropdown Pill */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setIsYearDropdownOpen(!isYearDropdownOpen)
                      setIsMonthDropdownOpen(false)
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-primary px-2 py-1 rounded-lg hover:bg-white transition-colors cursor-pointer"
                  >
                    <span>{viewYear}</span>
                    <ChevronDown className="w-3 h-3 text-primary/60" />
                  </button>

                  {isYearDropdownOpen && (
                    <div className="absolute top-full mt-1 right-0 z-60 bg-white rounded-xl border border-slate-200 shadow-xl py-1 max-h-48 overflow-y-auto custom-scrollbar w-24 animate-scaleUp">
                      {yearOptions.map((y) => (
                        <button
                          key={y}
                          type="button"
                          onClick={() => {
                            setViewYear(y)
                            setIsYearDropdownOpen(false)
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs font-semibold flex items-center justify-between transition-colors ${
                            viewYear === y ? 'bg-primary text-white' : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{y}</span>
                          {viewYear === y && <Check className="w-3 h-3" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                disabled={!canGoNext}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-primary hover:bg-slate-100 transition-colors active:scale-90 cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                title="Tháng sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday Names */}
            <div className="grid grid-cols-7 text-center">
              {WEEKDAYS_VN.map((day) => (
                <span key={day} className="text-[11px] font-bold text-slate-400 py-1">
                  {day}
                </span>
              ))}
            </div>

            {/* Day Slots Grid */}
            <div className="grid grid-cols-7 gap-y-1 text-center">
              {calendarDays.map((day, idx) => {
                let btnStyle = 'text-slate-700 hover:bg-slate-100 hover:scale-105'

                if (!day.isCurrentMonth) {
                  btnStyle = 'text-slate-300 font-normal'
                }

                if (day.isDisabled) {
                  btnStyle = 'text-slate-300 cursor-not-allowed select-none font-normal'
                } else if (day.isSelected) {
                  btnStyle = 'bg-primary text-white font-bold shadow-xs scale-105 z-10'
                }

                return (
                  <div key={idx} className="p-0.5 relative">
                    <button
                      type="button"
                      disabled={day.isDisabled}
                      onClick={() => handleSelectDay(day.date)}
                      className={`w-8 h-8 mx-auto rounded-lg text-xs flex items-center justify-center transition-all duration-150 select-none cursor-pointer ${btnStyle}`}
                    >
                      {day.dayNumber}
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Footer */}
            <div className={`pt-3 border-t border-slate-100 flex items-center gap-2 ${clearable ? 'justify-between' : 'justify-end'}`}>
              {clearable && (
                <button
                  type="button"
                  onClick={() => handleClear()}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition flex items-center gap-1 active:scale-95 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Đặt lại</span>
                </button>
              )}

              <button
                type="button"
                onClick={closePopup}
                className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-bold shadow-xs transition flex items-center gap-1.5 active:scale-95 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Xác nhận & Đóng</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

