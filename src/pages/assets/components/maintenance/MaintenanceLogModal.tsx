import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDispatch, useSelector } from 'react-redux'
import { Loader2, Wrench, X } from 'lucide-react'
import type { AppDispatch } from '../../../../redux/store'
import type { RootState } from '../../../../redux/rootReducer'
import type { MaintenanceAssetKind } from '../../../../types/common/enums'
import { createMaintenanceRequest, fetchMaintenancePerformersRequest } from '../../../../feature/assets/assetSlice'
import { useCloseAfterMutation } from '../../../../hooks/assets/useCloseAfterMutation'
import { newClientOpId } from '../../../../utils/clientOpId'
import {
  MAINTENANCE_ASSET_KIND_LABEL,
  MAINTENANCE_NOTE_MAX_LENGTH,
  parseMaintenanceLog,
  toLocalDateTimeInput,
  type MaintenanceLogDraft,
  type MaintenanceLogValues,
} from '../../../../utils/assets/maintenanceLog'

export interface MaintenanceLogModalProps {
  assetKind: MaintenanceAssetKind
  assetId: string
  /** Tên hoặc mã hiển thị của tài sản */
  assetLabel: string
  /** Xã của tài sản, để lấy danh sách kỹ sư */
  communeId?: string | null
  onClose: () => void
}

const LABEL_CLASS = 'block mb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400'
const INPUT_CLASS =
  'w-full p-2.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-600'

/**
 * Form "Ghi nhận bảo dưỡng": nhập một lần bảo dưỡng đã làm mà không qua phiếu.
 * Backend không có API sửa / xoá nên có bước xem lại trước khi lưu. Component được mount mỗi lần mở form.
 */
export const MaintenanceLogModal: React.FC<MaintenanceLogModalProps> = ({
  assetKind,
  assetId,
  assetLabel,
  communeId,
  onClose,
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const user = useSelector((state: RootState) => state.auth.user)
  const performers = useSelector((state: RootState) => state.assets.maintenancePerformers)
  const mutationError = useSelector((state: RootState) => state.assets.mutationError)

  // Một mã cho cả lần mở form: lưu lại sau khi mất mạng không tạo bản ghi trùng
  const [clientOpId] = useState(newClientOpId)
  const [draft, setDraft] = useState<MaintenanceLogDraft>(() => ({
    performedAt: toLocalDateTimeInput(),
    performedBy: '',
    note: '',
  }))
  const [formError, setFormError] = useState<string | null>(null)
  const [review, setReview] = useState<MaintenanceLogValues | null>(null)
  // mutationError dùng chung cho mọi form tài sản: chỉ hiện khi chính form này đã gửi
  const [submitted, setSubmitted] = useState(false)
  const { isSaving, markSent } = useCloseAfterMutation(onClose)

  useEffect(() => {
    if (communeId) dispatch(fetchMaintenancePerformersRequest(communeId))
  }, [communeId, dispatch])

  // Bắt Escape trước popup chi tiết bên dưới, để chỉ đóng form này
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!isSaving) onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [isSaving, onClose])

  const selfId = user?.user_id || ''
  const options = useMemo(() => {
    const engineers = (performers?.communeId === communeId ? performers?.items : undefined) ?? []
    return [
      ...(selfId ? [{ id: selfId, label: `${user?.full_name || user?.username || '-'} (tôi)` }] : []),
      ...engineers
        .filter((p) => p.user_id && p.user_id !== selfId)
        .map((p) => ({ id: p.user_id as string, label: p.full_name || '-' })),
    ]
  }, [performers, communeId, selfId, user])

  const setField = (field: keyof MaintenanceLogDraft, value: string) => {
    setDraft((prev) => ({ ...prev, [field]: value }))
    setFormError(null)
  }

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = parseMaintenanceLog(draft)
    if (parsed.error !== null) {
      setFormError(parsed.error)
      return
    }
    setFormError(null)
    setSubmitted(false)
    setReview(parsed.values)
  }

  const handleSave = () => {
    if (!review || isSaving) return
    dispatch(
      createMaintenanceRequest({ asset_kind: assetKind, asset_id: assetId, ...review, client_op_id: clientOpId })
    )
    setSubmitted(true)
    markSent()
  }

  const saveError = submitted && !isSaving ? mutationError : null

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="maintenance-log-title"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="flex items-center justify-between gap-3 p-4 px-6 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-50 dark:bg-cyan-950 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0 border border-cyan-200 dark:border-cyan-800">
              <Wrench className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="maintenance-log-title" className="text-base font-bold text-slate-800 dark:text-slate-100">
                Ghi nhận bảo dưỡng
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {MAINTENANCE_ASSET_KIND_LABEL[assetKind]} · {assetLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng form ghi nhận"
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {review ? (
          <div className="p-6 space-y-4 text-xs overflow-y-auto">
            <p className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-200 font-semibold">
              Sau khi lưu sẽ không sửa hoặc xoá được.
            </p>
            <dl className="space-y-2 text-slate-800 dark:text-slate-200">
              <div>
                <dt className={LABEL_CLASS}>Ngày giờ thực hiện</dt>
                <dd className="font-bold">{new Date(review.performed_at).toLocaleString('vi-VN')}</dd>
              </div>
              <div>
                <dt className={LABEL_CLASS}>Người thực hiện</dt>
                <dd className="font-bold">{options.find((o) => o.id === review.performed_by)?.label || '-'}</dd>
              </div>
              <div>
                <dt className={LABEL_CLASS}>Nội dung</dt>
                <dd className="whitespace-pre-wrap break-words">{review.note}</dd>
              </div>
            </dl>
            {saveError && (
              <p role="alert" className="font-semibold text-rose-600 dark:text-rose-400">
                {saveError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReview(null)}
                disabled={isSaving}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isSaving ? 'Đang lưu…' : saveError ? 'Lưu lại' : 'Lưu'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReview} noValidate className="p-6 space-y-4 text-xs overflow-y-auto">
            <p className="text-slate-500 dark:text-slate-400">Việc có phiếu đã tự ghi, không cần nhập lại.</p>
            <div>
              <label htmlFor="maintenance-performed-at" className={LABEL_CLASS}>
                Ngày giờ thực hiện
              </label>
              <input
                id="maintenance-performed-at"
                type="datetime-local"
                max={toLocalDateTimeInput()}
                value={draft.performedAt}
                onChange={(e) => setField('performedAt', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="maintenance-performed-by" className={LABEL_CLASS}>
                Người thực hiện
              </label>
              <select
                id="maintenance-performed-by"
                value={draft.performedBy}
                onChange={(e) => setField('performedBy', e.target.value)}
                className={`${INPUT_CLASS} cursor-pointer`}
              >
                <option value="">{performers?.isLoading ? 'Đang tải danh sách kỹ sư…' : 'Chọn người thực hiện'}</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              {performers?.error && communeId && (
                <p role="alert" className="mt-1 text-rose-600 dark:text-rose-400">
                  {performers.error}{' '}
                  <button
                    type="button"
                    onClick={() => dispatch(fetchMaintenancePerformersRequest(communeId))}
                    className="font-bold underline cursor-pointer"
                  >
                    Tải lại
                  </button>
                </p>
              )}
            </div>
            <div>
              <label htmlFor="maintenance-note" className={LABEL_CLASS}>
                Nội dung
              </label>
              <textarea
                id="maintenance-note"
                rows={4}
                maxLength={MAINTENANCE_NOTE_MAX_LENGTH}
                value={draft.note}
                onChange={(e) => setField('note', e.target.value)}
                placeholder="Ví dụ: vệ sinh tủ, siết lại đầu nối"
                className={INPUT_CLASS}
              />
            </div>
            {formError && (
              <p role="alert" className="font-semibold text-rose-600 dark:text-rose-400">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl cursor-pointer"
              >
                Tiếp tục
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  )
}

export default MaintenanceLogModal
