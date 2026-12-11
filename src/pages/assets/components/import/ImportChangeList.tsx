import React, { useEffect, useRef } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { ImportPreviewData } from '../../../../feature/assetImport/importSlice'
import type { ReviewedImportConflict, ReviewedImportItem } from '../../../../types/assets/import'
import {
  FIELD_LABELS,
  assetKey,
  choicesOf,
  emptyRoutes,
  formatGeometry,
  movedMeters,
  skipCause,
  linkWarnings,
  skippedKeys,
  type Decisions,
  type EmptyRoute,
} from './importModel'

const ASSET_LABELS: Record<string, string> = {
  segment: 'Tuyến đường',
  cabinet: 'Tủ điện',
  feeder: 'Mạch điện',
  pole: 'Cột điện',
  fixture: 'Bóng đèn',
}

const CONFLICT_HINTS: Record<string, string> = {
  NEW_SEGMENT_CONFIRMATION:
    'Tuyến này chưa có trên hệ thống. Không thêm thì cột của tuyến cũng không được thêm.',
  NEW_POLE_CONFIRMATION: 'Cột này chưa có trên hệ thống.',
  NEW_CABINET_CONFIRMATION:
    'Tủ này chưa có trên hệ thống. Không thêm thì mạch và cột của tủ cũng không được thêm.',
  NEW_CIRCUIT_CONFIRMATION:
    'Mạch này chưa có trên hệ thống. Không thêm thì cột của mạch cũng không được thêm.',
  LAMP_OCCUPANCY_CONFLICT: 'Cột đang có một đèn chưa khớp mã với đèn trong tệp.',
  RELATION_CONFLICT: 'Liên kết trong tệp khác với hệ thống.',
}

const BOOLEAN_TEXT: Record<string, string> = { true: 'Có', false: 'Không' }
const show = (value: string | null | undefined) =>
  value == null || value === '' ? '-' : (BOOLEAN_TEXT[value] ?? formatGeometry(value))

/** Xung đột không có changed_fields (tài sản mới, đèn) thì so trực tiếp hai bản dữ liệu. */
function diffRows(conflict: ReviewedImportConflict) {
  if (conflict.changed_fields?.length) return conflict.changed_fields
  return Object.keys(FIELD_LABELS)
    .filter((field) => field !== 'external_ref')
    .map((field) => ({
      field,
      existing: conflict.existing_data?.[field],
      incoming: conflict.incoming_data?.[field],
    }))
    .filter((row) => row.incoming)
}

const frame = (selected: boolean) =>
  selected ? 'border-teal-600 ring-2 ring-teal-600/30' : 'border-slate-200 dark:border-slate-700'

interface ConflictCardProps {
  conflict: ReviewedImportConflict
  choice: string | undefined
  selected: boolean
  onChoose: (action: string) => void
  onFocus: () => void
}

const ConflictCard: React.FC<ConflictCardProps> = ({
  conflict,
  choice,
  selected,
  onChoose,
  onFocus,
}) => (
  <fieldset
    data-key={assetKey(conflict.asset_type, conflict.asset_code)}
    onClick={onFocus}
    className={`cursor-pointer rounded-xl border p-3 ${frame(selected)}`}
  >
    <legend className="px-1 text-[13px] font-semibold text-slate-900 dark:text-white">
      <button type="button" onClick={onFocus} className="cursor-pointer hover:underline">
        {ASSET_LABELS[conflict.asset_type ?? ''] ?? conflict.asset_type} {conflict.asset_code}
      </button>
    </legend>
    {CONFLICT_HINTS[conflict.conflict_type ?? ''] && (
      <p className="mb-1.5">{CONFLICT_HINTS[conflict.conflict_type ?? '']}</p>
    )}
    <div className="space-y-0.5 break-words">
      {diffRows(conflict).map(({ field, existing, incoming }) => {
        const label =
          conflict.asset_type === 'segment' && field === 'geom_wkt'
            ? 'Đường đi'
            : (FIELD_LABELS[field ?? ''] ?? field)
        if (existing === incoming) {
          return (
            <div key={field} className="text-slate-500 dark:text-slate-400">
              &nbsp; {label}: {show(existing)}
            </div>
          )
        }
        const moved = field === 'geom_wkt' ? movedMeters(existing, incoming) : null
        return (
          <div key={field}>
            {conflict.existing_data && (
              <div className="text-rose-700 dark:text-rose-300">
                - {label}: {show(existing)}
              </div>
            )}
            <div className="text-emerald-700 dark:text-emerald-300">
              + {label}: {show(incoming)}
            </div>
            {moved != null && moved > 0 && <div>&nbsp; Dời khoảng {moved} m</div>}
          </div>
        )
      })}
    </div>
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      {choicesOf(conflict).map(({ action, label }) => (
        <label key={action} className="inline-flex cursor-pointer items-center gap-1.5 py-1">
          <input
            type="radio"
            name={conflict.conflict_id ?? ''}
            checked={choice === action}
            onChange={() => onChoose(action)}
            className="accent-teal-700"
          />
          {label}
        </label>
      ))}
    </div>
    {choice === 'REPLACE_LAMP' && (
      <p className="text-amber-700 dark:text-amber-300">
        Đèn đang lắp sẽ được ghi là đã tháo, đèn trong tệp được thêm mới.
      </p>
    )}
    {choice === 'ASSIGN_CODE_TO_EXISTING' && (
      <p className="text-slate-500 dark:text-slate-400">Chỉ ghi thêm mã cho đèn đang lắp.</p>
    )}
  </fieldset>
)

const EMPTY_ROUTE_TEXT = {
  new: 'là tuyến mới và chưa có cột nào. Tuyến vẫn được lưu, chưa có cột.',
  delete: 'hiện chưa có cột nào. Bạn có muốn xoá tuyến này không?',
  note: 'sẽ không còn cột nào sau khi nhập. Nếu không dùng nữa, bạn có thể xoá ở trang Quản lý tài sản.',
}

const GROUPS = ['segment', 'cabinet', 'feeder', 'pole', 'fixture']

/** Dòng mới bị bỏ: nói rõ tài sản cha nào đã được chọn "Không thêm". */
function skipText(data: ImportPreviewData, decisions: Decisions, item: ReviewedImportItem) {
  const cause = skipCause(data, decisions, item.asset_type ?? '', item.asset_code ?? '')
  return cause ? `không thêm vì ${cause} không được thêm` : 'không thêm theo lựa chọn ở trên'
}

/** Dòng mới không cần quyết định: nói rõ nó thuộc về đâu. */
function parentText(data: ImportPreviewData, item: ReviewedImportItem) {
  const code = item.asset_code ?? ''
  const { feederCabinet, poleFeeder, lampPole } = data.file
  if (item.asset_type === 'feeder' && feederCabinet[code])
    return `thêm mới, đi kèm tủ ${feederCabinet[code]}`
  if (item.asset_type === 'pole' && poleFeeder[code])
    return `thêm mới, đi kèm mạch ${poleFeeder[code]}`
  if (item.asset_type === 'fixture' && lampPole[code])
    return `thêm mới, đi kèm cột ${lampPole[code]}`
  return 'thêm mới'
}

interface ImportChangeListProps {
  data: ImportPreviewData
  conflicts: ReviewedImportConflict[]
  decisions: Decisions
  selected: string | null
  onSelect: (key: string) => void
  onChoose: (conflictId: string, action: string) => void
  busy: boolean
  onRemoveRoute: (route: EmptyRoute) => void
}

export const ImportChangeList: React.FC<ImportChangeListProps> = ({
  data,
  conflicts,
  decisions,
  selected,
  onSelect,
  onChoose,
  busy,
  onRemoveRoute,
}) => {
  const rootRef = useRef<HTMLDivElement>(null)
  // Bấm marker trên bản đồ thì cuộn danh sách tới đúng thẻ
  useEffect(() => {
    if (!selected) return
    const cards = rootRef.current?.querySelectorAll<HTMLElement>('[data-key]') ?? []
    const target = [...cards].find((element) => element.dataset.key === selected)
    target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [selected])

  const items = data.preview.items ?? []
  const skipped = skippedKeys(data, decisions)
  const empty = emptyRoutes(data, decisions)
  const warnings = linkWarnings(data, decisions)

  return (
    <div ref={rootRef} className="space-y-5">
      {warnings.length > 0 && (
        <section
          role="status"
          aria-label="Cảnh báo liên kết"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
            Cảnh báo liên kết ({warnings.length})
          </p>
          <ul className="mt-1 max-h-36 list-disc space-y-0.5 overflow-y-auto pl-5">
            {warnings.map(({ key, text }, index) => (
              <li key={`${key}-${index}`}>
                <button
                  type="button"
                  onClick={() => onSelect(key)}
                  className="cursor-pointer rounded px-1 py-0.5 text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-amber-700"
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {GROUPS.map((type) => {
        const rows = items.filter((i) => i.asset_type === type)
        const cards = conflicts.filter((c) => c.asset_type === type)
        const added = rows.filter(
          (i) => !i.conflict_id && (i.status === 'NEW' || i.status === 'NEW_CHILD')
        )
        const unchanged = rows.filter((i) => i.status === 'UNCHANGED').length
        const waiting = cards.filter((c) => !decisions[c.conflict_id ?? '']).length
        const summary = [
          waiting > 0 && `${waiting} chờ chọn`,
          cards.length > waiting && `${cards.length - waiting} đã chọn`,
          added.length > 0 && `${added.length} thêm mới`,
          unchanged > 0 && `${unchanged} không đổi`,
        ]
          .filter(Boolean)
          .join(', ')
        return (
          <section key={type} aria-label={ASSET_LABELS[type]} className="space-y-2">
            <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-1 dark:border-slate-700">
              <h4 className="text-[13px] font-bold text-slate-900 dark:text-white">
                {ASSET_LABELS[type]}
              </h4>
              <span className="text-slate-500 dark:text-slate-400">
                {rows.length === 0 ? 'Tệp không có dòng nào' : summary}
              </span>
            </div>
            {cards.map((conflict) => {
              const key = assetKey(conflict.asset_type, conflict.asset_code)
              return (
                <ConflictCard
                  key={conflict.conflict_id}
                  conflict={conflict}
                  choice={decisions[conflict.conflict_id ?? '']}
                  selected={selected === key}
                  onFocus={() => onSelect(key)}
                  onChoose={(action) => onChoose(conflict.conflict_id ?? '', action)}
                />
              )
            })}
            {added.map((item) => {
              const key = assetKey(item.asset_type, item.asset_code)
              const off = skipped.has(key)
              return (
                <button
                  key={key}
                  type="button"
                  data-key={key}
                  onClick={() => onSelect(key)}
                  className={`block w-full cursor-pointer rounded-lg border px-3 py-2 text-left ${frame(selected === key)}`}
                >
                  <span
                    className={
                      off
                        ? 'text-slate-500 line-through'
                        : 'font-semibold text-emerald-700 dark:text-emerald-300'
                    }
                  >
                    + {ASSET_LABELS[type]} {item.asset_code}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    {off ? skipText(data, decisions, item) : parentText(data, item)}
                  </span>
                </button>
              )
            })}
            {type === 'segment' &&
              empty.map((route) => {
                return (
                  <div
                    key={route.code}
                    role="status"
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <p>
                      <strong>{route.code}</strong> {EMPTY_ROUTE_TEXT[route.action]}
                    </p>
                    {route.action === 'delete' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRemoveRoute(route)}
                        className="mt-1.5 cursor-pointer rounded-md border border-amber-400 bg-white px-3 py-1.5 font-semibold disabled:opacity-50 dark:bg-slate-900"
                      >
                        Xoá tuyến
                      </button>
                    )}
                  </div>
                )
              })}
          </section>
        )
      })}
    </div>
  )
}
