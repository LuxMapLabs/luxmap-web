import React from 'react'
import {
  POLE_MATERIAL_OPTIONS,
  POLE_OTHER_MAX_LENGTH,
  POLE_SHAPE_MEASUREMENT_HINT,
  POLE_SHAPE_OPTIONS,
  requiresOtherShapeDescription,
  type PolePhysicalDraft,
} from '../../../../../utils/assets/polePhysical'
import { OpsSelect } from '../../../../../components/ops/OpsSelect'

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
  const hintText = POLE_SHAPE_MEASUREMENT_HINT[value.cross_section_shape]
  const shapeOtherRequired = requiresOtherShapeDescription(value)
  const missingShapeOther = shapeOtherRequired && !value.cross_section_shape_other.trim()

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
          <OpsSelect
            id={id('material')}
            ariaLabel="Chất liệu trụ"
            value={value.material}
            onChange={(val) => onChange('material', val as PolePhysicalDraft['material'])}
            hideTriggerIcon
            hideOptionIcons
            showTriggerBadge={false}
            className="w-full"
            triggerClassName={`w-full ${controlSize} bg-slate-50 dark:bg-slate-950 font-semibold`}
            popoverClassName="w-full min-w-[170px]"
            options={[
              { value: '', label: '— Chưa rõ —' },
              ...POLE_MATERIAL_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
            ]}
          />
          {value.material === 'other' && (
            <input
              id={id('material_other')}
              type="text"
              aria-label="Tên chất liệu khác"
              maxLength={POLE_OTHER_MAX_LENGTH}
              value={value.material_other}
              onChange={(e) => onChange('material_other', e.target.value)}
              placeholder="VD: Composite, gang..."
              className={`${BASE_INPUT} ${controlSize} mt-1.5 font-medium`}
            />
          )}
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
          <OpsSelect
            id={id('cross_section_shape')}
            ariaLabel="Hình dạng tiết diện"
            value={value.cross_section_shape}
            onChange={(val) =>
              onChange('cross_section_shape', val as PolePhysicalDraft['cross_section_shape'])
            }
            hideTriggerIcon
            hideOptionIcons
            showTriggerBadge={false}
            className="w-full"
            triggerClassName={`w-full ${controlSize} bg-slate-50 dark:bg-slate-950 font-semibold`}
            popoverClassName="w-full min-w-[170px]"
            options={[
              { value: '', label: '— Chưa rõ —' },
              ...POLE_SHAPE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
            ]}
          />
          {value.cross_section_shape === 'other' && (
            <input
              id={id('cross_section_shape_other')}
              type="text"
              aria-label="Tên hình dạng khác"
              maxLength={POLE_OTHER_MAX_LENGTH}
              value={value.cross_section_shape_other}
              onChange={(e) => onChange('cross_section_shape_other', e.target.value)}
              placeholder={
                shapeOtherRequired
                  ? 'Bắt buộc: hình dạng & cách đo...'
                  : 'VD: Lục giác, chữ I — cách đo...'
              }
              className={`${BASE_INPUT} ${controlSize} mt-1.5 font-medium ${
                missingShapeOther ? 'border-amber-400 dark:border-amber-600' : ''
              }`}
            />
          )}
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
        {hintText}
      </p>
    </div>
  )
}
