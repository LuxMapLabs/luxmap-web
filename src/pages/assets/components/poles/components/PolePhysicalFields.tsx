import React from 'react'
import {
  POLE_MATERIAL_SUGGESTIONS,
  POLE_MEASUREMENT_HINT,
  POLE_SHAPE_SUGGESTIONS,
  POLE_TEXT_MAX_LENGTH,
  type PolePhysicalDraft,
} from '../../../../../utils/assets/polePhysical'

export interface PoleOwnershipSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  id: string
  compact?: boolean
}

/** Ô tick: cột thuộc sở hữu của đơn vị người dùng (tự sở hữu) hay không. */
export const PoleOwnershipSwitch: React.FC<PoleOwnershipSwitchProps> = ({
  checked,
  onChange,
  id,
  compact = false,
}) => (
  <label
    htmlFor={id}
    className={`flex items-center gap-2.5 rounded-xl border px-3 cursor-pointer select-none transition-colors ${
      compact ? 'h-9' : 'h-10'
    } ${
      checked
        ? 'border-blue-500/60 bg-blue-50 dark:bg-blue-950/30'
        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-600'
    }`}
  >
    <input
      id={id}
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer shrink-0"
    />
    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
      Cột do bạn sở hữu
    </span>
  </label>
)

interface PolePhysicalFieldsProps {
  value: PolePhysicalDraft
  onChange: <K extends keyof PolePhysicalDraft>(field: K, val: PolePhysicalDraft[K]) => void
  idPrefix: string
  showOwnership?: boolean
  compact?: boolean
}

const BASE_INPUT =
  'w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition-colors'

/** Nhóm nhập thông số sở hữu & kết cấu trụ (dùng chung ở form thêm mới và chỉnh sửa cột). */
export const PolePhysicalFields: React.FC<PolePhysicalFieldsProps> = ({
  value,
  onChange,
  idPrefix,
  showOwnership = true,
  compact = false,
}) => {
  const id = (field: keyof PolePhysicalDraft) => `${idPrefix}-${field}`
  const controlSize = compact ? 'h-9 px-2.5' : 'h-10 px-3'

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {showOwnership && (
        <PoleOwnershipSwitch
          id={id('is_owned')}
          checked={value.is_owned}
          onChange={(checked) => onChange('is_owned', checked)}
          compact={compact}
        />
      )}

      <div className="grid grid-cols-2 items-start gap-2.5">
        <div className="min-w-0">
          <label
            htmlFor={id('material')}
            className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Chất liệu trụ
          </label>
          <input
            id={id('material')}
            type="text"
            list={`${idPrefix}-material_list`}
            maxLength={POLE_TEXT_MAX_LENGTH}
            value={value.material}
            onChange={(e) => onChange('material', e.target.value)}
            placeholder="VD: Bê tông cốt thép"
            className={`${BASE_INPUT} ${controlSize}`}
          />
          <datalist id={`${idPrefix}-material_list`}>
            {POLE_MATERIAL_SUGGESTIONS.map((opt) => (
              <option key={opt} value={opt} />
            ))}
          </datalist>
        </div>

        <div className="min-w-0">
          <label
            htmlFor={id('height_m')}
            className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Chiều cao trụ
          </label>
          <div className="relative">
            <input
              id={id('height_m')}
              type="text"
              inputMode="decimal"
              value={value.height_m}
              onChange={(e) => onChange('height_m', e.target.value)}
              placeholder="VD: 8.5"
              className={`${BASE_INPUT} ${controlSize} pr-9 tabular-nums`}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              m
            </span>
          </div>
        </div>

        <div className="min-w-0">
          <label
            htmlFor={id('cross_section_shape')}
            className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Hình dạng tiết diện
          </label>
          <input
            id={id('cross_section_shape')}
            type="text"
            list={`${idPrefix}-cross_section_shape_list`}
            maxLength={POLE_TEXT_MAX_LENGTH}
            value={value.cross_section_shape}
            onChange={(e) => onChange('cross_section_shape', e.target.value)}
            placeholder="VD: Tròn"
            className={`${BASE_INPUT} ${controlSize}`}
          />
          <datalist id={`${idPrefix}-cross_section_shape_list`}>
            {POLE_SHAPE_SUGGESTIONS.map((opt) => (
              <option key={opt} value={opt} />
            ))}
          </datalist>
        </div>

        <div className="min-w-0">
          <label
            htmlFor={id('cross_section_size_mm')}
            className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Kích thước ngang
          </label>
          <div className="relative">
            <input
              id={id('cross_section_size_mm')}
              type="text"
              inputMode="decimal"
              value={value.cross_section_size_mm}
              onChange={(e) => onChange('cross_section_size_mm', e.target.value)}
              placeholder="VD: 200"
              className={`${BASE_INPUT} ${controlSize} pr-10 tabular-nums`}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              mm
            </span>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        {POLE_MEASUREMENT_HINT}
      </p>
    </div>
  )
}
