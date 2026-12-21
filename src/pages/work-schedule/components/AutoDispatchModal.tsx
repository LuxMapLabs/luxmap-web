import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  X,
  Zap,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Layers,
  Flame,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import {
  clearAutoDispatchKindCounts,
  fetchAutoDispatchKindCountsRequest,
  fetchAutoDispatchPreviewRequest,
  submitAutoDispatchBatchRequest,
} from '../../../feature/work-schedule/workScheduleSlice'
import { AutoDispatchProposalRow, type ProposalEdit } from './AutoDispatchProposalRow'
import { ConfirmModal } from '../../iot-bridge/components/IotBridgeModal'
import { ProposalFaultsModal } from './ProposalFaultsModal'
import { nameInitials } from './nameInitials'
import { PHASE_ICON_CLASSES } from './phaseOptionIcons'
import type { DispatchProposal, WorkOrderAssignee } from '../../../types/workorders/orders'
import type { OpsSelectOption } from '../../../components/ops/OpsSelect'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'
import { formatDate, parseDate, startOfDay } from '../../../utils/dateUtils'
import { getLocalTodayYmd } from '../../../utils/work-schedule/scheduleRules'
import { buildDispatchNote } from '../../../utils/work-schedule/dispatchNote'
import {
  DEFAULT_DISPATCH_TASK_KIND,
  DISPATCH_DAILY_QUOTA,
  DISPATCH_TASK_KINDS,
  dispatchSkipReasonLabel,
  dispatchKindLabel,
  proposalKey,
  skippedTargetId,
  toBatchItem,
  type DispatchTaskKind,
} from '../../../utils/work-schedule/autoDispatch'

interface AutoDispatchModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  communeId?: string
  assignees?: WorkOrderAssignee[]
}

/** Một ca đề xuất trong popup, kèm khóa ổn định qua các lần tải lại */
interface ProposalRow {
  key: string
  proposal: DispatchProposal
  /** Kỹ sư hệ thống chọn ban đầu, giữ lại để Quản lý quay về sau khi đổi người; null khi không chọn được ai */
  suggested: { id: string; name: string } | null
}

type PendingConfirmation =
  | { action: 'switch'; kind: DispatchTaskKind }
  | { action: 'remove'; keys: string[] }

const EMPTY_MESSAGE: Record<DispatchTaskKind, string> = {
  inspection: 'Không có ca kiểm tra được đề xuất.',
  repair: 'Không có ca sửa chữa được đề xuất.',
  pole_gps_update: 'Không có ca cập nhật vị trí được đề xuất.',
}

const displayDate = (ymd?: string | null): string => formatDate(parseDate(ymd || '')) || '-'

export const AutoDispatchModal: React.FC<AutoDispatchModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  communeId,
  assignees = [],
}) => {
  const dispatch = useDispatch()
  const code = usePoleCode()
  // API phiếu/sự cố chỉ trả mã nội bộ của tủ, mạch: đổi sang mã external_ref để hiển thị
  const { cabinetCode, feederCode } = useAssetCodes()
  const {
    preview,
    faultsById,
    engineers: fetchedEngineers,
    isLoading: loading,
    loadError,
    isSubmitting: submitting,
    batchProgress,
    loadId,
    result: autoDispatchResult,
    kindCounts,
  } = useSelector((state: RootState) => state.workSchedule.autoDispatch)
  const [viewingFaultsProposal, setViewingFaultsProposal] = useState<DispatchProposal | null>(null)
  const [rows, setRows] = useState<ProposalRow[]>([])
  const hasContextRef = useRef(false)
  const [loadedKind, setLoadedKind] = useState<DispatchTaskKind | null>(null)
  // Đã gửi yêu cầu tải cho lần mở này: tránh hiện lỗi cũ của lần mở trước trong khung hình đầu
  const [requested, setRequested] = useState(false)
  // Ca Quản lý bỏ chọn / loại khỏi đợt — giữ qua các lần tải lại khi đổi loại lịch
  const [deselected, setDeselected] = useState<Set<string>>(new Set())
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const editsRef = useRef<Record<string, ProposalEdit>>({})
  const submittedKeysRef = useRef<string[]>([])
  // Kỹ sư của xã tải từ máy chủ; chưa có thì dùng danh sách truyền vào
  const engineers = fetchedEngineers.length > 0 ? fetchedEngineers : assignees
  const [selectedKind, setSelectedKind] = useState<DispatchTaskKind>(DEFAULT_DISPATCH_TASK_KIND)
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null)
  const [showSkipped, setShowSkipped] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const hasCurrentPreview = loadedKind === selectedKind
  const minDate = useMemo(() => startOfDay(new Date()), [])

  // Đóng popup thì lần mở sau quay về mặc định
  useEffect(() => {
    if (!isOpen) {
      setSelectedKind(DEFAULT_DISPATCH_TASK_KIND)
      setConfirmation(null)
      setViewingFaultsProposal(null)
      setShowSkipped(false)
      setRows([])
      setLoadedKind(null)
      dispatch(clearAutoDispatchKindCounts())
      hasContextRef.current = false
      setRequested(false)
      setDeselected(new Set())
      setRemoved(new Set())
      editsRef.current = {}
      submittedKeysRef.current = []
    }
  }, [isOpen, dispatch])

  const tabCount = (kind: DispatchTaskKind) =>
    kind === selectedKind && hasCurrentPreview ? orderCount : (kindCounts?.[kind] ?? null)

  const switchKind = (kind: DispatchTaskKind) => {
    editsRef.current = {}
    setRows([])
    setLoadedKind(null)
    setRequested(false)
    setShowSkipped(false)
    setSelectedKind(kind)
  }

  const chooseKind = (kind: DispatchTaskKind) => {
    if (kind === selectedKind) return
    if (Object.keys(editsRef.current).length > 0) {
      setConfirmation({ action: 'switch', kind })
      return
    }
    switchKind(kind)
  }

  // Tải đề xuất khi mở Modal / đổi loại lịch (saga takeLatest bỏ lượt cũ).
  // Lần đầu tải kèm kỹ sư + sự cố; đổi loại lịch chỉ tải lại đề xuất.
  useEffect(() => {
    if (!isOpen) return
    dispatch(
      fetchAutoDispatchPreviewRequest({
        communeId: communeId && communeId !== '*' ? communeId : undefined,
        taskKinds: [selectedKind],
        withContext: !hasContextRef.current,
      })
    )
    setRequested(true)
  }, [isOpen, communeId, selectedKind, reloadTick, dispatch])

  // Số ca của cả ba loại để hiện sẵn trên tab (saga gọi đề xuất gộp, đếm theo task_kind)
  useEffect(() => {
    if (!isOpen) return
    dispatch(fetchAutoDispatchKindCountsRequest({ communeId: communeId && communeId !== '*' ? communeId : undefined }))
  }, [isOpen, communeId, reloadTick, dispatch])

  // Tải lại cùng loại giữ chỉnh sửa; ca đã loại được ghi nhớ theo khóa trong lần mở này.
  useEffect(() => {
    if (loadId === 0 || !preview || !isOpen) return
    const seen = new Map<string, number>()
    const next: ProposalRow[] = []
    for (const p of preview.proposals || []) {
      const base = proposalKey(p)
      const n = seen.get(base) || 0
      seen.set(base, n + 1)
      const key = n === 0 ? base : `${base}#${n}`
      if (removed.has(key)) continue
      next.push({
        key,
        suggested: p.assigned_to ? { id: p.assigned_to, name: p.assigned_to_name || p.assigned_to } : null,
        proposal: { ...p, note: buildDispatchNote(p, faultsById, { cabinetCode, feederCode }), ...editsRef.current[key] },
      })
    }
    setRows(next)
    setLoadedKind(selectedKind)
    hasContextRef.current = true
    // preview / faultsById luôn được cập nhật cùng loadId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadId])

  const selectedRows = useMemo(() => rows.filter((r) => !deselected.has(r.key)), [rows, deselected])
  const allSelected = rows.length > 0 && selectedRows.length === rows.length
  const someSelected = selectedRows.length > 0 && !allSelected
  const selectAllRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
  }, [someSelected, hasCurrentPreview])

  // Xử lý kết quả tạo ca từ saga (chỉ phản ứng với kết quả mới, không phản ứng lại kết quả của lần mở trước)
  const handledResultIdRef = useRef(autoDispatchResult?.id ?? 0)
  useEffect(() => {
    if (!autoDispatchResult || autoDispatchResult.id === handledResultIdRef.current) return
    handledResultIdRef.current = autoDispatchResult.id
    if (autoDispatchResult.kind !== 'batch') return
    const submitted = submittedKeysRef.current
    submittedKeysRef.current = []

    if (!autoDispatchResult.failed) {
      onSuccess()
      const remaining = rows.filter((r) => !submitted.includes(r.key))
      if (remaining.length === 0) {
        onClose()
        return
      }
      for (const key of submitted) delete editsRef.current[key]
      // Duyệt một phần: bỏ các ca đã tạo, giữ phần còn lại để Quản lý xử lý tiếp
      setRemoved((prev) => new Set([...prev, ...submitted]))
      setRows(remaining)
    } else if (autoDispatchResult.created > 0) {
      // Các lô trước đã tạo thật: tải lại đề xuất để Quản lý đối chiếu phần còn lại
      onSuccess()
      setReloadTick((t) => t + 1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDispatchResult])

  const busy = submitting || loading || confirmation !== null
  const bulkDisabled = busy || selectedRows.length === 0
  // Phiếu không có kỹ sư thì không ai nhận được việc, nên phải chọn đủ người mới cho duyệt
  const unassignedCount = selectedRows.filter((r) => !r.proposal.assigned_to).length

  const updateProposals = (keys: string[], patch: ProposalEdit) => {
    if (busy || keys.length === 0) return
    const targets = new Set(keys)
    for (const key of targets) editsRef.current[key] = { ...editsRef.current[key], ...patch }
    setRows((prev) => prev.map((row) => targets.has(row.key)
      ? { ...row, proposal: { ...row.proposal, ...patch } }
      : row))
  }

  const updateDate = (keys: string[], date: Date | null) => {
    if (!date) return
    const ymd = getLocalTodayYmd(date)
    updateProposals(keys, { scheduled_date: ymd, due_date: ymd })
  }

  const updateAssignee = ({ key, suggested }: ProposalRow, id: string) => {
    if (!id) return
    const engineer = engineers.find((item) => item.user_id === id)
    const name = engineer?.full_name || (suggested?.id === id ? suggested.name : null)
    updateProposals([key], { assigned_to: id, assigned_to_name: name })
  }

  const toggleRow = (key: string) => {
    setDeselected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleAll = () => {
    setDeselected(allSelected ? new Set(rows.map((r) => r.key)) : new Set())
  }

  // Tải dự kiến chỉ tính các ca đề xuất đang hiện trong popup.
  const engineerDailyCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { proposal: p } of rows) {
      if (!p.assigned_to || !p.scheduled_date) continue
      const key = `${p.assigned_to}_${p.scheduled_date}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [rows])

  const dailyLoad = (id: string, date: string) => engineerDailyCounts.get(`${id}_${date}`) ?? 0

  /** Kỹ sư hệ thống đề xuất đứng đầu, rồi đến các kỹ sư khác của xã */
  const engineerOptions = ({ proposal, suggested }: ProposalRow): OpsSelectOption[] => {
    const { scheduled_date: date, assigned_to: assignedId } = proposal
    const people = new Map<string, string>()
    if (suggested) people.set(suggested.id, suggested.name)
    for (const { user_id, full_name } of engineers) if (user_id) people.set(user_id, full_name || user_id)
    if (assignedId && !people.has(assignedId)) people.set(assignedId, proposal.assigned_to_name || assignedId)

    const options = [...people].map(([id, name]): OpsSelectOption => {
      const load = date ? dailyLoad(id, date) + Number(id !== assignedId) : undefined
      const loadLabel = load === undefined ? undefined
        : `${load} ca đề xuất/ngày${load > DISPATCH_DAILY_QUOTA ? ` · Vượt gợi ý ${DISPATCH_DAILY_QUOTA} ca` : ''}`
      const label = id === suggested?.id ? `Hệ thống đề xuất: ${name}` : name
      return {
        value: id,
        label,
        nativeLabel: loadLabel ? `${label}, ${loadLabel}` : label,
        subLabel: loadLabel,
        icon: nameInitials(name),
        // Kỹ sư vượt số ca gợi ý thì ảnh đại diện đổi sang màu cảnh báo
        iconClassName: `${load !== undefined && load > DISPATCH_DAILY_QUOTA
          ? 'bg-amber-100 text-amber-700'
          : PHASE_ICON_CLASSES[selectedKind]} rounded-full!`,
      }
    })
    // Chỉ là chữ gợi ý khi chưa có ai: thiếu mục này thì ô chọn sẽ hiện nhầm tên kỹ sư đầu danh sách
    return assignedId ? options : [{ value: '', label: 'Chọn kỹ sư' }, ...options]
  }

  const selectedKeys = selectedRows.map((row) => row.key)

  // Phê duyệt các ca đang chọn (saga chia lô 50 và gửi lần lượt)
  const handleApproveSelected = () => {
    if (bulkDisabled || !hasCurrentPreview || unassignedCount > 0) return
    submittedKeysRef.current = selectedKeys
    dispatch(submitAutoDispatchBatchRequest(selectedRows.map((r) => toBatchItem(r.proposal))))
  }

  const confirmAction = () => {
    if (!confirmation) return
    setConfirmation(null)
    if (confirmation.action === 'switch') {
      switchKind(confirmation.kind)
      return
    }

    const keys = new Set(confirmation.keys)
    for (const key of keys) delete editsRef.current[key]
    setRemoved((prev) => new Set([...prev, ...keys]))
    setRows((prev) => prev.filter((row) => !keys.has(row.key)))
    toast.info(`Đã loại ${keys.size} ca khỏi đợt phân lịch này.`)
  }

  if (!isOpen) return null

  const showInitialLoading = !hasCurrentPreview && !(requested && loadError && !loading)
  const orderCount = preview?.order_count ?? preview?.proposals?.length ?? 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-4xl h-[min(92dvh,46rem)] md:h-[min(92vh,46rem)] flex flex-col animate-in zoom-in-95">
        {/* HEADER */}
        <div className="rounded-t-3xl px-5 py-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-3 bg-linear-to-r from-teal-50/70 to-slate-50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-teal-500/15 text-teal-700 flex items-center justify-center shrink-0 shadow-xs">
              <Zap className="w-6 h-6 fill-teal-600/30 text-teal-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Phân Lịch Tự Động</h2>
              <p className="text-[11.5px] text-slate-500 truncate">
                Hệ thống gom việc theo tuyến và cân bằng tải kỹ sư. Rà soát, chọn ca rồi phê duyệt.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-xl hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="shrink-0 border-b border-slate-200/70 px-5 py-3 sm:px-6">
          <fieldset disabled={busy || showInitialLoading} className="min-w-0">
            <legend className="sr-only">Loại lịch</legend>
            <div className="grid w-full grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 sm:w-fit">
              {DISPATCH_TASK_KINDS.map((kind) => (
                <label key={kind} className="relative min-w-0">
                  <input
                    type="radio"
                    name="auto-dispatch-kind"
                    aria-label={dispatchKindLabel(kind)}
                    checked={selectedKind === kind}
                    onChange={() => chooseKind(kind)}
                    className="peer sr-only"
                  />
                  <span className="flex h-full cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-center text-xs font-bold text-slate-600 transition hover:text-teal-700 peer-checked:bg-white peer-checked:text-teal-800 peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-teal-500 peer-disabled:cursor-default sm:px-3">
                    {dispatchKindLabel(kind)}
                    {tabCount(kind) !== null && (
                      <span aria-hidden className="rounded-full bg-teal-50 px-1.5 text-[10px] tabular-nums text-teal-800">
                        {tabCount(kind)}
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {/* Luôn giữ ô thống kê (đang tải thì hiện '-') để đổi loại lịch không làm popup co giãn */}
        <dl className={`grid shrink-0 grid-cols-3 gap-2 border-b border-slate-200/70 bg-slate-50 px-5 py-3 sm:px-6 ${loading || !hasCurrentPreview ? 'opacity-60' : ''}`}>
          <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
            <dt className="text-[11px] font-medium text-slate-600">Ca đề xuất</dt>
            <dd className="mt-1 flex items-center gap-1.5 text-sm font-bold tabular-nums text-slate-900 sm:text-base">
              <Layers className="size-4 shrink-0 text-teal-600" aria-hidden />
              {hasCurrentPreview ? orderCount : '-'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
            <dt className="text-[11px] font-medium text-slate-600">Sự cố được lên lịch xử lý</dt>
            <dd className="mt-1 flex items-center gap-1.5 text-sm font-bold tabular-nums text-slate-900 sm:text-base">
              <Flame className="size-4 shrink-0 text-rose-500" aria-hidden />
              {hasCurrentPreview ? preview?.fault_count ?? 0 : '-'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
            <dt className="text-[11px] font-medium text-slate-600">Ngày bắt đầu dự kiến</dt>
            <dd className="mt-1 flex items-center gap-1.5 text-sm font-bold tabular-nums text-slate-900 sm:text-base">
              <Calendar className="hidden size-4 shrink-0 text-blue-600 sm:block" aria-hidden />
              {hasCurrentPreview ? displayDate(preview?.start_date) : '-'}
            </dd>
          </div>
        </dl>

        {/* KHÔNG PHÂN ĐƯỢC: cột / sự cố bị bỏ qua kèm lý do */}
        {hasCurrentPreview && (preview?.skipped?.length || 0) > 0 && (
          <div className="px-5 sm:px-6 py-2.5 bg-amber-50/60 border-b border-amber-200/70 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setShowSkipped((v) => !v)}
              className="font-bold text-amber-800 flex items-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              Không phân được ({preview?.skipped?.length}) — {showSkipped ? 'Ẩn' : 'Xem chi tiết'}
            </button>
            {showSkipped && (
              <ul className="mt-2 max-h-40 overflow-y-auto space-y-1 custom-scrollbar">
                {(preview?.skipped || []).map((s, i) => (
                  <li key={`${skippedTargetId(s)}-${i}`} className="flex flex-wrap items-center gap-2 text-amber-950">
                    <span className="font-mono font-bold">{s.pole_id ? code(s.pole_id) : skippedTargetId(s)}</span>
                    <span className="text-amber-700">({dispatchKindLabel(s.task_kind)})</span>
                    <span>{dispatchSkipReasonLabel(s.reason)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Đang tải loại lịch mới vẫn giữ thanh chọn (bị khoá) để danh sách không nhảy */}
        {(hasCurrentPreview ? rows.length > 0 : showInitialLoading) && (
          <fieldset disabled={busy || !hasCurrentPreview} className="min-w-0 shrink-0 border-b border-slate-200/70 bg-white px-5 py-2.5 text-xs sm:px-6">
            <legend className="sr-only">Thao tác trên ca đề xuất</legend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer select-none items-center gap-2 font-bold text-slate-700">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  className="size-4 cursor-pointer rounded accent-teal-600"
                />
                Chọn tất cả
              </label>
              <button
                type="button"
                onClick={() => setConfirmation({ action: 'remove', keys: selectedKeys })}
                disabled={bulkDisabled}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-default disabled:opacity-50"
              >
                <Trash2 className="size-3.5" aria-hidden />
                Loại bỏ ({selectedRows.length})
              </button>
            </div>
          </fieldset>
        )}

        {/* BODY - SCROLLABLE LIST OF PROPOSALS */}
        <div className="relative flex-1 min-h-0 flex flex-col">
          {/* Thanh tải mảnh khi đang tính lại đề xuất (không thay nội dung) */}
          {hasCurrentPreview && loading && (
            <div
              className="absolute inset-x-0 top-0 z-10 h-1 bg-teal-500/80 animate-pulse"
              role="progressbar"
              aria-label="Đang tính lại đề xuất"
            />
          )}
          {/* Lần tải lại thất bại: giữ danh sách đang có, báo lỗi và cho tải lại */}
          {hasCurrentPreview && loadError && !loading && (
            <div
              role="alert"
              className="shrink-0 px-5 sm:px-6 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Không tính lại được đề xuất. Đang hiện danh sách trước đó.
              </span>
              <button
                type="button"
                onClick={() => setReloadTick((t) => t + 1)}
                className="font-bold underline underline-offset-2 cursor-pointer"
              >
                Tải lại
              </button>
            </div>
          )}
          <div
            className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-slate-50/50"
            aria-busy={loading}
          >
            {/* pointer-events-none chỉ trên nội dung: vẫn cuộn được khi đang tải lại */}
            <div
              className={`min-h-full flex flex-col transition-opacity duration-200 ${
                hasCurrentPreview && loading ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              {showInitialLoading ? (
                <div className="flex-1 min-h-60 flex flex-col items-center justify-center gap-3 text-slate-500">
                  <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
                  <span className="text-xs font-semibold">Đang tính toán gom cụm và cân bằng tải kỹ sư...</span>
                </div>
              ) : !hasCurrentPreview ? (
                <div role="alert" className="flex-1 min-h-60 flex flex-col items-center justify-center gap-3 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                    <AlertTriangle className="w-8 h-8" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">Không tải được đề xuất phân lịch</h3>
                  <p className="text-xs text-slate-500 max-w-md">
                    Kiểm tra kết nối rồi thử tải lại đề xuất.
                  </p>
                  <button
                    type="button"
                    onClick={() => setReloadTick((t) => t + 1)}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition cursor-pointer active:scale-95"
                  >
                    Tải lại
                  </button>
                </div>
              ) : rows.length === 0 ? (
                <div className="flex-1 min-h-60 flex flex-col items-center justify-center gap-3 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">
                    {orderCount > 0
                      ? `Không còn ca đề xuất cho loại lịch ${dispatchKindLabel(selectedKind)}.`
                      : EMPTY_MESSAGE[selectedKind]}
                  </h3>
                </div>
              ) : (
                <div className="space-y-2">
                  {rows.map((row, index) => {
                    const { key, proposal } = row
                    const date = proposal.scheduled_date
                    const assignedId = proposal.assigned_to
                    const recoveredCount = proposal.task_kind === 'repair'
                      ? (proposal.fault_ids || []).filter((id) => faultsById[id]?.recovered_at).length
                      : 0

                    return (
                      <AutoDispatchProposalRow
                        key={key}
                        proposal={proposal}
                        label={proposal.title || String(index + 1)}
                        index={index + 1}
                        cabinetCode={proposal.cabinet_id ? cabinetCode(proposal.cabinet_id) : ''}
                        selected={!deselected.has(key)}
                        busy={busy}
                        recoveredCount={recoveredCount}
                        dailyLoad={date && assignedId ? dailyLoad(assignedId, date) : 0}
                        minDate={minDate}
                        getEngineerOptions={() => engineerOptions(row)}
                        poleCode={code}
                        onToggle={() => toggleRow(key)}
                        onRemove={() => setConfirmation({ action: 'remove', keys: [key] })}
                        onViewFaults={() => setViewingFaultsProposal(proposal)}
                        onDateChange={(date) => updateDate([key], date)}
                        onAssigneeChange={(id) => updateAssignee(row, id)}
                        onUpdate={(patch) => updateProposals([key], patch)}
                      />
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="rounded-b-3xl px-5 py-4 sm:px-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
          <div className="text-xs text-slate-500 font-medium">
            {rows.length > 0 && (
              <span>
                Đã chọn{' '}
                <strong className="text-slate-900 font-bold tabular-nums">
                  {selectedRows.length}/{rows.length}
                </strong>{' '}
                ca công tác
              </span>
            )}
            {unassignedCount > 0 && (
              <p role="status" className="mt-0.5 flex items-center gap-1 font-semibold text-amber-700">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                {unassignedCount} ca chưa có kỹ sư. Chọn kỹ sư hoặc bỏ chọn ca để phê duyệt.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleApproveSelected}
            disabled={bulkDisabled || !hasCurrentPreview || unassignedCount > 0}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white shadow-md hover:shadow-lg hover:-translate-y-0.5 transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {batchProgress
                    ? `Đang tạo lô ${batchProgress.done}/${batchProgress.total}...`
                    : 'Đang phê duyệt...'}
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Phê duyệt ({selectedRows.length} ca)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {confirmation && (
        <ConfirmModal
          title={confirmation.action === 'switch' ? 'Đổi loại lịch?' : 'Loại bỏ ca đề xuất?'}
          message={confirmation.action === 'switch'
            ? 'Đổi loại sẽ mất các thay đổi chưa duyệt'
            : `Loại ${confirmation.keys.length} ca khỏi đợt phân lịch này?`}
          confirmLabel={confirmation.action === 'switch' ? 'Đổi loại' : 'Loại bỏ'}
          tone={confirmation.action === 'remove' ? 'danger' : 'primary'}
          onConfirm={confirmAction}
          onCancel={() => setConfirmation(null)}
        />
      )}

      {/* Modal chi tiết danh sách sự cố của ca kiểm tra */}
      {viewingFaultsProposal && (
        <ProposalFaultsModal
          isOpen={!!viewingFaultsProposal}
          onClose={() => setViewingFaultsProposal(null)}
          proposalTitle={viewingFaultsProposal.title || ''}
          segmentName={
            viewingFaultsProposal.segment_name ||
            viewingFaultsProposal.segment_id ||
            (viewingFaultsProposal.cabinet_id ? `Tủ ${cabinetCode(viewingFaultsProposal.cabinet_id)}` : '-')
          }
          faultIds={viewingFaultsProposal.fault_ids || []}
          poleIds={viewingFaultsProposal.pole_ids || []}
        />
      )}
    </div>
  )
}
