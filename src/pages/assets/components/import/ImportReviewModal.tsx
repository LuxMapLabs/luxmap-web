import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, UploadCloud, X } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../../redux/rootReducer'
import { downloadTemplateRequest } from '../../../../feature/assets/assetSlice'
import {
  commitRequest,
  previewRequest,
  removeRouteRequest,
  resetImport,
} from '../../../../feature/assetImport/importSlice'
import { ConfirmDeleteAssetModal } from '../common/ConfirmDeleteAssetModal'
import { useCommuneBoundary } from '../../../../hooks/gis-map/useCommuneBoundary'
import { ImportChangeList } from './ImportChangeList'
import { ImportDiffMaps } from './ImportDiffMaps'
import { ImportErrorList } from './ImportErrorList'
import {
  buildCabinetPoints,
  buildFeederLines,
  buildPolePoints,
  buildSegmentLines,
  type EmptyRoute,
  choicesOf,
  focusPositions,
  ASSET_LABELS,
  isSkippedByBranch,
  type Decisions,
} from './importModel'

const PRIMARY =
  'inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[13px] font-bold text-white bg-teal-700 hover:bg-teal-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 focus-within:ring-2 focus-within:ring-teal-500 focus-within:ring-offset-2'
const SECONDARY =
  'inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 focus-within:ring-2 focus-within:ring-teal-500'

/** "pole:LB-003" → "Cột điện LB-003". */
const describeKey = (key: string) => {
  const split = key.indexOf(':')
  return `${ASSET_LABELS[key.slice(0, split)] ?? ''} ${key.slice(split + 1)}`
}

interface ImportReviewModalProps {
  isOpen: boolean
  onClose: () => void
  onImportSuccess: (importedCount: number) => void
}

export const ImportReviewModal: React.FC<ImportReviewModalProps> = ({
  isOpen,
  onClose,
  onImportSuccess,
}) => {
  const dispatch = useDispatch()
  const { isPreviewing, isCommitting, data, result, error } = useSelector(
    (state: RootState) => state.assetImport
  )
  // Chỉ giữ những chỗ người nhập đổi khác mặc định
  const [overrides, setOverrides] = useState<Decisions>({})
  const [deleting, setDeleting] = useState<EmptyRoute | null>(null)
  const boundary = useCommuneBoundary()
  const [selected, setSelected] = useState<string | null>(null)
  // Tăng mỗi lần bấm, để bấm lại đúng tài sản đang chọn vẫn zoom lại
  const [focusRequest, setFocusRequest] = useState(0)
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)

  const clear = useCallback(() => {
    setOverrides({})
    setDeleting(null)
    setSelected(null)
    setFileName('')
    setFileError(null)
  }, [])

  useEffect(() => {
    if (!isOpen) {
      clear()
      dispatch(resetImport())
    }
  }, [isOpen, clear, dispatch])

  // Mở tệp là tích sẵn dữ liệu mới ở mọi chỗ
  const decisions = useMemo<Decisions>(
    () => ({
      ...Object.fromEntries(
        (data?.preview.conflicts ?? []).map((c) => [
          c.conflict_id ?? '',
          choicesOf(c).slice(-1)[0]?.action ?? '',
        ])
      ),
      ...overrides,
    }),
    [data, overrides]
  )

  const map = useMemo(() => {
    if (!data) return null
    const poles = buildPolePoints(data, decisions)
    const cabinets = buildCabinetPoints(data, decisions)
    const roads = buildSegmentLines(data, decisions)
    const feeders = buildFeederLines(data, decisions, poles, cabinets)
    return {
      poles,
      cabinets,
      lines: {
        before: [...roads.before, ...feeders.before],
        after: [...roads.after, ...feeders.after],
      },
    }
  }, [data, decisions])
  const focus = useMemo(
    () =>
      data && map && selected
        ? focusPositions(data, selected, map.poles, map.cabinets, map.lines)
        : null,
    [data, map, selected]
  )
  const select = useCallback((key: string) => {
    setSelected(key)
    setFocusRequest((request) => request + 1)
  }, [])

  if (!isOpen) return null

  const preview = data?.preview
  const conflicts = (preview?.conflicts ?? []).filter((c) => !isSkippedByBranch(c, decisions))
  const waiting = conflicts.filter((c) => !decisions[c.conflict_id ?? '']).length
  const items = preview?.items ?? []
  const canSave = preview && preview.status !== 'invalid' && items.length > 0
  const review = canSave && !result && !isPreviewing

  const pickFile = (file: File | undefined) => {
    if (!file) return
    clear()
    dispatch(resetImport())
    if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 10 * 1024 * 1024) {
      setFileError('Chỉ nhận tệp Excel .xlsx, tối đa 10 MB.')
      return
    }
    setFileName(file.name)
    dispatch(previewRequest({ file }))
  }

  const close = () => {
    const total = (result?.summary?.inserted ?? 0) + (result?.summary?.updated ?? 0)
    if (total > 0) onImportSuccess(total)
    onClose()
  }

  const choose = (conflictId: string, action: string) =>
    setOverrides((current) => ({ ...current, [conflictId]: action }))

  // choicesOf xếp "giữ cũ" trước "dùng mới"
  const keepAll = () =>
    setOverrides(
      Object.fromEntries(
        (preview?.conflicts ?? []).map((c) => [c.conflict_id ?? '', choicesOf(c)[0]?.action ?? ''])
      )
    )

  const allChosen = (index: 0 | -1) =>
    conflicts.every((c) => decisions[c.conflict_id ?? ''] === choicesOf(c).slice(index)[0]?.action)
  const bulkOptions = [
    { label: 'Mới', active: allChosen(-1), apply: () => setOverrides({}) },
    { label: 'Cũ', active: allChosen(0), apply: keepAll },
  ]

  const save = () =>
    dispatch(
      commitRequest({
        import_session_id: preview?.import_session_id,
        decisions: conflicts.map((c) => ({
          conflict_id: c.conflict_id,
          action: decisions[c.conflict_id ?? ''],
        })),
      })
    )

  const fileButton = (label: string, className: string) => (
    <label className={className}>
      <UploadCloud aria-hidden="true" className="mr-1.5 h-4 w-4" />
      {label}
      <input
        type="file"
        accept=".xlsx"
        className="sr-only"
        onChange={(e) => {
          pickFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </label>
  )

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3">
      <div className="fixed inset-0 bg-slate-900/50" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nạp tài sản từ Excel"
        className={`relative z-10 flex w-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 ${review ? 'h-[94dvh] max-w-[1560px]' : 'max-h-[92dvh] max-w-2xl'}`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Nạp tài sản từ Excel
            </h3>
            {fileName && (
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{fileName}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={isCommitting}
            onClick={close}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          className={`min-h-0 flex-1 overflow-y-auto text-xs text-slate-700 dark:text-slate-300 ${review ? 'flex flex-col' : 'space-y-4 p-6'}`}
        >
          {(error || fileError) && (
            <p
              role="alert"
              className={`border-l-2 border-rose-500 pl-3 font-medium text-rose-700 dark:text-rose-300 ${review ? 'm-4 mb-0' : ''}`}
            >
              {fileError ?? error}
            </p>
          )}

          {isPreviewing ? (
            <div role="status" className="flex items-center justify-center gap-2 py-14 text-[13px]">
              <Loader2 className="h-4 w-4 animate-spin" /> Đang so tệp với dữ liệu hiện tại…
            </div>
          ) : result ? (
            <p className="border-l-2 border-emerald-500 pl-3 text-[13px] text-emerald-800 dark:text-emerald-300">
              <span className="font-semibold">Đã lưu.</span> Thêm {result.summary?.inserted ?? 0},
              cập nhật {result.summary?.updated ?? 0}, không đổi {result.summary?.unchanged ?? 0},
              bỏ qua {result.summary?.skipped ?? 0}.
            </p>
          ) : !preview ? (
            <div className="space-y-4 py-8 text-center">
              <p className="text-[13px]">
                Chọn tệp để xem trước thay đổi. Chưa lưu gì cho tới khi bạn bấm Lưu.
              </p>
              {fileButton('Chọn tệp Excel', PRIMARY)}
              <div>
                <button
                  type="button"
                  onClick={() => dispatch(downloadTemplateRequest())}
                  className="cursor-pointer font-semibold text-teal-700 hover:underline dark:text-teal-400"
                >
                  Tải tệp mẫu
                </button>
              </div>
            </div>
          ) : preview.status === 'invalid' ? (
            <ImportErrorList issues={preview.errors ?? []} />
          ) : items.length === 0 ? (
            <p className="text-[13px]">Tệp chưa có dòng dữ liệu nào.</p>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <div className="order-2 space-y-3 p-4 lg:order-1 lg:w-[400px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-slate-100 dark:lg:border-slate-800">
                {conflicts.length > 0 && (
                  <div className="sticky top-0 z-10 lg:-top-4 -mx-4 -mt-4 flex items-center justify-between gap-3 border-b border-slate-100 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                    <span className="font-semibold">Chọn tất cả</span>
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                      {bulkOptions.map(({ label, active, apply }) => (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={active}
                          onClick={apply}
                          className={`cursor-pointer rounded-md px-4 py-1.5 font-semibold ${active ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-700 dark:text-teal-300' : 'text-slate-500 dark:text-slate-400'}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {data && (
                  <ImportChangeList
                    data={data}
                    conflicts={conflicts}
                    decisions={decisions}
                    selected={selected}
                    onSelect={select}
                    onChoose={choose}
                    busy={isCommitting}
                    onRemoveRoute={setDeleting}
                  />
                )}
              </div>
              <div className="order-1 h-[60vh] shrink-0 p-3 lg:order-2 lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink">
                {data?.mapError ? (
                  <p role="alert">{data.mapError}</p>
                ) : (
                  map && (
                    <ImportDiffMaps
                      points={map.poles}
                      cabinets={map.cabinets}
                      lines={map.lines}
                      selected={selected}
                      focus={focus}
                      focusRequest={focusRequest}
                      notice={
                        selected && focus?.length === 0
                          ? `${describeKey(selected)} chưa có tọa độ nên bản đồ không zoom tới được.`
                          : null
                      }
                      boundary={boundary}
                      onSelect={select}
                    />
                  )
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <button type="button" disabled={isCommitting} onClick={close} className={SECONDARY}>
            {result ? 'Xong' : 'Hủy'}
          </button>
          {preview && !result && (
            <div className="flex flex-wrap items-center gap-3">
              {waiting > 0 && (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  Còn {waiting} chỗ chưa chọn
                </span>
              )}
              {fileButton('Chọn tệp khác', canSave ? SECONDARY : PRIMARY)}
              {canSave && (
                <button
                  type="button"
                  onClick={save}
                  disabled={waiting > 0 || isCommitting || !preview.import_session_id}
                  className={PRIMARY}
                >
                  {isCommitting ? 'Đang lưu…' : 'Lưu'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <ConfirmDeleteAssetModal
        isOpen={Boolean(deleting)}
        assetTypeLabel="Tuyến đường"
        assetId={deleting?.segmentId ?? null}
        assetCode={deleting?.code ?? null}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) dispatch(removeRouteRequest(deleting))
          setDeleting(null)
        }}
      />
    </div>,
    document.body
  )
}
