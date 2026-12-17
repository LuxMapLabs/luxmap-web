import React from 'react'
import {
  MAINTENANCE_INTERVAL_MAX,
  MAINTENANCE_INTERVAL_MIN,
  MANAGING_UNIT_MAX_LENGTH,
  type AssetRegisterDraft,
  type AssetRegisterField,
} from '../../../../utils/assets/assetRegister'
import { getLocalTodayYmd } from '../../../../utils/work-schedule/scheduleRules'
import { DatePicker } from '../../../../components/DatePicker'
import { formatDate, parseDate } from '../../../../utils/dateUtils'

interface AssetRegisterFieldsProps {
  /** Trường hiện theo loại tài sản: tủ 4 trường, node 2, cột 2 */
  fields: AssetRegisterField[]
  value: AssetRegisterDraft
  onChange: (field: AssetRegisterField, value: string) => void
  /** Tiền tố id cho label/input, phải khác nhau giữa các hàng */
  idPrefix: string
  inputClassName: string
  labelClassName: string
  /** Cột: "Ngày dựng cột" để khỏi nhầm với ngày lắp bóng */
  installDateLabel?: string
  /** Số cột lưới; mặc định 2 */
  columnsClassName?: string
  datePickerClassName?: string
  onFocus?: () => void
}

const LABELS: Record<AssetRegisterField, string> = {
  install_date: 'Ngày lắp đặt',
  managing_unit: 'Đơn vị quản lý',
  rated_capacity_kva: 'Công suất định mức (kVA)',
  maintenance_interval_months: 'Chu kỳ bảo dưỡng (tháng)',
}

/** Ô nhập sổ tài sản dùng chung cho form tủ điện, IoT node và cột. Mọi ô đều không bắt buộc. */
export const AssetRegisterFields: React.FC<AssetRegisterFieldsProps> = ({
  fields,
  value,
  onChange,
  idPrefix,
  inputClassName,
  labelClassName,
  installDateLabel,
  columnsClassName = 'grid grid-cols-2 gap-2',
  datePickerClassName,
  onFocus,
}) => {
  const today = getLocalTodayYmd()
  const maxToday = parseDate(today)
  const id = (field: AssetRegisterField) => `${idPrefix}-${field}`

  const renderInput = (field: AssetRegisterField) => {
    switch (field) {
      case 'install_date': {
        const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value.install_date)
          ? parseDate(value.install_date)
          : null
        return (
          <DatePicker
            id={id(field)}
            value={parsed}
            onChange={(date) => onChange(field, date ? formatDate(date, 'YYYY-MM-DD') : '')}
            maxDate={maxToday}
            placeholder="dd/mm/yyyy"
            fullWidth
            compact
            onFocus={onFocus}
            className={datePickerClassName}
          />
        )
      }
      case 'managing_unit':
        return (
          <input
            id={id(field)}
            type="text"
            value={value.managing_unit}
            maxLength={MANAGING_UNIT_MAX_LENGTH}
            placeholder="VD: Điện lực xã"
            onFocus={onFocus}
            onChange={(e) => onChange(field, e.target.value)}
            className={inputClassName}
          />
        )
      case 'rated_capacity_kva':
        return (
          <input
            id={id(field)}
            type="text"
            inputMode="decimal"
            value={value.rated_capacity_kva}
            placeholder="VD: 15"
            onFocus={onFocus}
            onChange={(e) => onChange(field, e.target.value)}
            className={`${inputClassName} tabular-nums`}
          />
        )
      case 'maintenance_interval_months':
        return (
          <input
            id={id(field)}
            type="number"
            inputMode="numeric"
            min={MAINTENANCE_INTERVAL_MIN}
            max={MAINTENANCE_INTERVAL_MAX}
            step={1}
            value={value.maintenance_interval_months}
            placeholder={`${MAINTENANCE_INTERVAL_MIN}–${MAINTENANCE_INTERVAL_MAX}`}
            onFocus={onFocus}
            onChange={(e) => onChange(field, e.target.value)}
            className={`${inputClassName} tabular-nums`}
          />
        )
    }
  }

  return (
    <div className={columnsClassName}>
      {fields.map((field) => (
        <div key={field} className="min-w-0">
          <label htmlFor={id(field)} className={labelClassName}>
            {field === 'install_date' && installDateLabel ? installDateLabel : LABELS[field]}
          </label>
          {renderInput(field)}
        </div>
      ))}
    </div>
  )
}
