import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  X,
  Zap,
  Calendar,
  User,
  AlertTriangle,
  CheckCircle2,
  Check,
  Loader2,
  Layers,
  FileText,
  MapPin,
  Flame,
  Info,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import {
  fetchAutoDispatchPreviewRequest,
  submitAutoDispatchBatchRequest,
} from '../../../feature/work-schedule/workScheduleSlice'
import { ProposalFaultsModal } from './ProposalFaultsModal'
import type { DispatchProposal, WorkOrderAssignee } from '../../../types/workorders/orders'
import { OpsSelect } from '../../../components/ops/OpsSelect'
import { DatePicker } from '../../../components/DatePicker'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'
import { formatDate, parseDate, startOfDay } from '../../../utils/dateUtils'
import { getLocalTodayYmd } from '../../../utils/work-schedule/scheduleRules'
import { buildDispatchNote } from '../../../utils/work-schedule/dispatchNote'
import {
  DEFAULT_DISPATCH_TASK_KINDS,
  DISPATCH_KIND_META,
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
}

/** Các trường Quản lý được sửa trên một ca */
type ProposalEdit = Pick<DispatchProposal, 'scheduled_date' | 'due_date' | 'assigned_to' | 'assigned_to_name' | 'note'>

/** Nút loại lịch khi đang bật: nổi lên, viền đậm theo màu của loại */
const KIND_CHIP_ACTIVE: Record<DispatchTaskKind, string> = {
  inspection: 'bg-sky-50 text-sky-700 border-sky-300 ring-sky-200 shadow-sky-200/60',
  repair: 'bg-emerald-50 text-emerald-700 border-emerald-300 ring-emerald-200 shadow-emerald-200/60',
  pole_gps_update: 'bg-violet-50 text-violet-700 border-violet-300 ring-violet-200 shadow-violet-200/60',
}

/** Vạch màu bên trái thẻ ca theo mức nghiêm trọng (ca GPS không có mức) */
const accentClass = (p: DispatchProposal): string => {
  if (p.task_kind === 'pole_gps_update') return 'bg-violet-400'
  if (p.max_severity === 'critical') return 'bg-rose-500'
  if (p.max_severity === 'high') return 'bg-amber-400'
  return 'bg-sky-400'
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
  } = useSelector((state: RootState) => state.workSchedule.autoDispatch)
  const [viewingFaultsProposal, setViewingFaultsProposal] = useState<DispatchProposal | null>(null)
  const [rows, setRows] = useState<ProposalRow[]>([])
  // Đã có kết quả cho lần mở này: các lần tải sau giữ nội dung cũ (làm mờ) thay vì hiện vòng quay
  const [hasLoaded, setHasLoaded] = useState(false)
  // Đã gửi yêu cầu tải cho lần mở này: tránh hiện lỗi cũ của lần mở trước trong khung hình đầu
  const [requested, setRequested] = useState(false)
  // Ca Quản lý bỏ chọn / loại khỏi đợt — giữ qua các lần tải lại khi đổi loại lịch
  const [deselected, setDeselected] = useState<Set<string>>(new Set())
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const editsRef = useRef<Record<string, ProposalEdit>>({})
  const submittedKeysRef = useRef<string[]>([])
  // Kỹ sư của xã tải từ máy chủ; chưa có thì dùng danh sách truyền vào
  const engineers = fetchedEngineers.length > 0 ? fetchedEngineers : assignees
  // Loại lịch cần phân (WO-AUTODISPATCH-3); mặc định chỉ Kiểm tra như backend
  const [selectedKinds, setSelectedKinds] = useState<DispatchTaskKind[]>(DEFAULT_DISPATCH_TASK_KINDS)
  const [showSkipped, setShowSkipped] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const selectedKindsKey = selectedKinds.join(',')
  const minDate = useMemo(() => startOfDay(new Date()), [])

  // Đóng popup thì lần mở sau quay về mặc định
  useEffect(() => {
    if (!isOpen) {
      setSelectedKinds(DEFAULT_DISPATCH_TASK_KINDS)
      setShowSkipped(false)
      setRows([])
      setHasLoaded(false)
      setRequested(false)
      setDeselected(new Set())
      setRemoved(new Set())
      editsRef.current = {}
      submittedKeysRef.current = []
    }
  }, [isOpen])

  const toggleKind = (kind: DispatchTaskKind) => {
    setSelectedKinds((prev) => {
      if (prev.includes(kind)) {
        if (prev.length === 1) {
          toast.info('Cần chọn ít nhất một loại lịch.')
          return prev
        }
        return prev.filter((k) => k !== kind)
      }
      // Giữ thứ tự cố định để không tải lại thừa (backend không phụ thuộc thứ tự)
      return DISPATCH_TASK_KINDS.filter((k) => k === kind || prev.includes(k))
    })
  }

  // Tải đề xuất khi mở Modal / đổi loại lịch (saga takeLatest bỏ lượt cũ).
  // Lần đầu tải kèm kỹ sư + sự cố; đổi loại lịch chỉ tải lại đề xuất.
  useEffect(() => {
    if (!isOpen) return
    dispatch(
      fetchAutoDispatchPreviewRequest({
        communeId: communeId && communeId !== '*' ? communeId : undefined,
        taskKinds: selectedKinds,
        withContext: !hasLoaded,
      })
    )
    setRequested(true)
    // selectedKindsKey thay cho selectedKinds: mảng mới cùng nội dung không được tải lại;
    // hasLoaded chỉ đọc lúc gửi, không phải lý do để tải lại
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, communeId, selectedKindsKey, reloadTick, dispatch])

  // Mỗi lần tải đề xuất xong thì dựng lại danh sách ca; ca đã sửa / đã loại được giữ nguyên theo khóa
  useEffect(() => {
    if (loadId === 0 || !preview || !isOpen) return
    const seen = new Map<string, number>()
    const next: ProposalRow[] = []
    ;(preview.proposals || []).forEach((p) => {
      const base = proposalKey(p)
      const n = seen.get(base) || 0
      seen.set(base, n + 1)
      const key = n === 0 ? base : `${base}#${n}`
      if (removed.has(key)) return
      next.push({
        key,
        proposal: { ...p, note: buildDispatchNote(p, faultsById, { cabinetCode, feederCode }), ...editsRef.current[key] },
      })
    })
    setRows(next)
    setHasLoaded(true)
    // preview / faultsById luôn được cập nhật cùng loadId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadId])

  const selectedRows = useMemo(() => rows.filter((r) => !deselected.has(r.key)), [rows, deselected])
  const allSelected = rows.length > 0 && selectedRows.length === rows.length
  const someSelected = selectedRows.length > 0 && !allSelected
  const selectAllRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
  }, [someSelected])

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

  // Cập nhật thông tin một ca; ghi nhớ để giữ lại khi đề xuất được tính lại
  const handleUpdateProposal = (key: string, patch: ProposalEdit) => {
    editsRef.current[key] = { ...editsRef.current[key], ...patch }
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, proposal: { ...r.proposal, ...patch } } : r)))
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

  // Đếm số ca mà kỹ sư được gán trong cùng một ngày để hiển thị cảnh báo Quota mềm (2 ca/ngày)
  const engineerDailyCounts = useMemo(() => {
    const map: Record<string, number> = {}
    rows.forEach(({ proposal: p }) => {
      if (p.assigned_to && p.scheduled_date) {
        const key = `${p.assigned_to}_${p.scheduled_date}`
        map[key] = (map[key] || 0) + 1
      }
    })
    return map
  }, [rows])

  const busy = submitting || loading

  // Phê duyệt các ca đang chọn (saga chia lô 50 và gửi lần lượt)
  const handleApproveSelected = () => {
    if (selectedRows.length === 0) return
    submittedKeysRef.current = selectedRows.map((r) => r.key)
    dispatch(submitAutoDispatchBatchRequest(selectedRows.map((r) => toBatchItem(r.proposal))))
  }

  // Loại các ca đang chọn khỏi đợt phân lịch (không gửi gì lên máy chủ)
  const handleRemoveSelected = () => {
    if (selectedRows.length === 0) return
    const keys = new Set(selectedRows.map((r) => r.key))
    const remaining = rows.filter((r) => !keys.has(r.key))
    setRemoved((prev) => new Set([...prev, ...keys]))
    setRows(remaining)
    if (remaining.length === 0) {
      toast.info('Đã loại toàn bộ các ca đề xuất trong đợt này.')
      onClose()
      return
    }
    toast.info(`Đã loại ${keys.size} ca khỏi đợt phân lịch này.`)
  }

  if (!isOpen) return null

  // Chưa có kết quả nào: quay vòng tải, trừ khi lần tải đầu đã thất bại (hiện lỗi + nút tải lại)
  const showInitialLoading = !hasLoaded && !(requested && loadError && !loading)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-4xl min-h-[min(60dvh,32rem)] md:min-h-[min(60vh,32rem)] max-h-[92dvh] md:max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95">
        {/* HEADER */}
        <div className="px-5 py-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-3 bg-linear-to-r from-teal-50/70 to-slate-50 shrink-0">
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

        {/* CHỌN LOẠI LỊCH CẦN PHÂN */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200/70 flex flex-wrap items-center gap-2.5 text-xs shrink-0">
          <span className="font-bold text-slate-600 mr-1">Loại lịch:</span>
          {DISPATCH_TASK_KINDS.map((kind) => {
            const active = selectedKinds.includes(kind)
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={active}
                disabled={submitting || showInitialLoading}
                onClick={() => toggleKind(kind)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border font-bold cursor-pointer select-none transition-all duration-200 disabled:cursor-not-allowed ${
                  active
                    ? `${KIND_CHIP_ACTIVE[kind]} ring-2 shadow-md -translate-y-0.5`
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-white hover:text-slate-700 hover:shadow-xs'
                }`}
              >
                <Check
                  className={`h-3.5 shrink-0 transition-all duration-200 ${active ? 'w-3.5 opacity-100' : 'w-0 opacity-0 -ml-1.5'}`}
                  aria-hidden
                />
                {DISPATCH_KIND_META[kind].label}
              </button>
            )
          })}
        </div>

        {/* SUMMARY STATS BAR — giữ nguyên khi đang tải lại để popup không đổi chiều cao */}
        {hasLoaded && preview && (
          <div
            className={`px-5 sm:px-6 py-3 bg-slate-50 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 transition-opacity ${
              loading ? 'opacity-60' : ''
            }`}
          >
            <div className="flex items-center gap-3 sm:gap-6 flex-wrap font-medium">
              <span className="flex items-center gap-1.5 text-slate-700">
                <Layers className="w-4 h-4 text-teal-600" />
                Đề xuất: <strong className="font-bold text-slate-900 tabular-nums text-[13px]">{preview.order_count} ca</strong>
              </span>
              <span className="flex items-center gap-1.5 text-slate-700">
                <Flame className="w-4 h-4 text-rose-500" />
                Sự cố được giải quyết: <strong className="font-bold text-rose-600 tabular-nums text-[13px]">{preview.fault_count ?? 0} lỗi</strong>
              </span>
              {selectedKinds.includes('pole_gps_update') && (
                <span className="flex items-center gap-1.5 text-slate-700">
                  <MapPin className="w-4 h-4 text-violet-600" />
                  Cột cần định vị: <strong className="font-bold text-violet-700 tabular-nums text-[13px]">{preview.pole_target_count ?? 0} cột</strong>
                </span>
              )}
              <span className="flex items-center gap-1.5 text-slate-700">
                <Calendar className="w-4 h-4 text-blue-600" />
                Ngày bắt đầu dự kiến: <strong className="font-bold text-blue-700 tabular-nums text-[13px]">{displayDate(preview.start_date)}</strong>
              </span>
            </div>
          </div>
        )}

        {/* KHÔNG PHÂN ĐƯỢC: cột / sự cố bị bỏ qua kèm lý do */}
        {hasLoaded && (preview?.skipped?.length || 0) > 0 && (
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

        {/* THANH CHỌN TẤT CẢ */}
        {hasLoaded && rows.length > 0 && (
          <div className="px-5 sm:px-6 py-2.5 border-b border-slate-200/70 flex items-center justify-between gap-3 text-xs shrink-0 bg-white">
            <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer select-none">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
                disabled={busy}
                className="w-4 h-4 rounded accent-teal-600 cursor-pointer"
              />
              Chọn tất cả
            </label>
            <span className="text-slate-500">
              Đã chọn <strong className="text-slate-900 tabular-nums">{selectedRows.length}</strong>/
              <span className="tabular-nums">{rows.length}</span> ca
            </span>
          </div>
        )}

        {/* BODY - SCROLLABLE LIST OF PROPOSALS */}
        <div className="relative flex-1 min-h-0 flex flex-col">
          {/* Thanh tải mảnh khi đang tính lại đề xuất (không thay nội dung) */}
          {hasLoaded && loading && (
            <div
              className="absolute inset-x-0 top-0 z-10 h-1 bg-teal-500/80 animate-pulse"
              role="progressbar"
              aria-label="Đang tính lại đề xuất"
            />
          )}
          {/* Lần tải lại thất bại: giữ danh sách đang có, báo lỗi và cho tải lại */}
          {hasLoaded && loadError && !loading && (
            <div
              role="alert"
              className="shrink-0 px-5 sm:px-6 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Không tính lại được đề xuất; đang hiện danh sách trước đó.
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
                hasLoaded && loading ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
            {showInitialLoading ? (
              <div className="flex-1 min-h-60 flex flex-col items-center justify-center gap-3 text-slate-500">
                <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
                <span className="text-xs font-semibold">Đang tính toán gom cụm và cân bằng tải kỹ sư...</span>
              </div>
            ) : !hasLoaded ? (
              <div role="alert" className="flex-1 min-h-60 flex flex-col items-center justify-center gap-3 text-center">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertTriangle className="w-8 h-8" />
                </div>
                <h3 className="text-sm font-bold text-slate-800">Không tải được đề xuất phân lịch</h3>
                <p className="text-xs text-slate-500 max-w-md">
                  Kiểm tra kết nối rồi thử lại. Chưa có ca nào được tạo.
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
                <h3 className="text-sm font-bold text-slate-800">Không có việc nào cần phân lịch tự động!</h3>
                <p className="text-xs text-slate-500 max-w-md">
                  Với loại lịch đã chọn, các sự cố / cột trên địa bàn đều đã được giao việc hoặc không có mục nào đang chờ.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {rows.map(({ key: rowKey, proposal: item }, idx) => {
                  const selected = !deselected.has(rowKey)
                  const quotaKey = `${item.assigned_to}_${item.scheduled_date}`
                  const dailyAssignedCount = engineerDailyCounts[quotaKey] || 0
                  const isOverQuota = dailyAssignedCount > 2
                  const isGpsProposal = item.task_kind === 'pole_gps_update'
                  const kindMeta = DISPATCH_KIND_META[(item.task_kind || 'inspection') as DispatchTaskKind]
                  // Sự cố IoT đã tự phục hồi vẫn được đề xuất sửa (BE): cảnh báo để Quản lý cân nhắc
                  const recoveredCount =
                    item.task_kind === 'repair'
                      ? (item.fault_ids || []).filter((id) => Boolean(faultsById[id]?.recovered_at)).length
                      : 0
                  const checkboxId = `autodispatch-row-${idx}`

                  return (
                    <div
                      key={rowKey}
                      // Không dùng overflow-hidden: lịch chọn ngày và danh sách kỹ sư mở ra ngoài thẻ
                      className={`relative rounded-2xl border transition-all duration-200 ${
                        selected
                          ? 'bg-white border-teal-300/80 ring-1 ring-teal-200/70 shadow-ops'
                          : 'bg-slate-50/80 border-slate-200/90'
                      }`}
                    >
                      <span className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${accentClass(item)}`} aria-hidden />
                      <div className="pl-5 pr-4 sm:pr-5 py-4 flex flex-col gap-3.5">
                        {/* Hàng 1: Chọn ca, loại, tiêu đề, tuyến và các nhãn */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                            <input
                              id={checkboxId}
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleRow(rowKey)}
                              disabled={busy}
                              aria-label={`Chọn ca ${item.title || idx + 1}`}
                              className="w-4 h-4 rounded accent-teal-600 cursor-pointer shrink-0"
                            />
                            <span className="text-[11px] font-bold text-slate-400 tabular-nums">#{idx + 1}</span>
                            {kindMeta && (
                              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${kindMeta.badgeClass}`}>
                                {kindMeta.label}
                              </span>
                            )}
                            <label htmlFor={checkboxId} className="text-sm font-bold text-slate-900 cursor-pointer">
                              {item.title}
                            </label>
                            {item.segment_name || item.segment_id ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                                <MapPin className="w-3 h-3 text-slate-500" />
                                {item.segment_name || item.segment_id}
                              </span>
                            ) : item.cabinet_id ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                <Zap className="w-3 h-3 text-indigo-500" />
                                Tủ {cabinetCode(item.cabinet_id)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500">
                                -
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {recoveredCount > 0 && (
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200"
                                title="Thiết bị đã tự phục hồi nhưng sự cố vẫn mở — cân nhắc trước khi giao sửa"
                              >
                                {recoveredCount} sự cố đã tự phục hồi
                              </span>
                            )}
                            {/* Mức nghiêm trọng cao nhất — ca GPS không có (max_severity = null) */}
                            {item.max_severity && (
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                  item.max_severity === 'critical'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : item.max_severity === 'high'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-blue-50 text-blue-700 border-blue-200'
                                }`}
                              >
                                {item.max_severity === 'critical'
                                  ? '🚨 Nghiêm trọng'
                                  : item.max_severity === 'high'
                                  ? '⚠️ Ưu tiên cao'
                                  : 'ℹ️ Tiêu chuẩn'}
                              </span>
                            )}
                            {isGpsProposal ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-violet-50 text-violet-700 border border-violet-200">
                                <MapPin className="w-3.5 h-3.5" />
                                {item.pole_ids?.length || item.pole_count || 0} cột cần định vị
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setViewingFaultsProposal(item)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-700 border border-slate-200/80 hover:border-teal-300 transition-all cursor-pointer group shadow-2xs hover:shadow-xs active:scale-95"
                                title="Bấm để xem chi tiết danh sách lỗi trong ca này"
                              >
                                <span>
                                  {(item.pole_ids?.length || 0) === 0 &&
                                  (Boolean(item.cabinet_id && !item.segment_id) || item.pole_count === 0) &&
                                  (item.fault_ids?.length || 0) > 0
                                    ? `Sự cố IoT • ${item.fault_ids?.length || 0} lỗi`
                                    : `${(item.pole_ids?.length || 0) > 0 ? item.pole_ids!.length : item.pole_count} cột • ${item.fault_ids?.length || 0} lỗi`}
                                </span>
                                <Info className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-600 transition-colors" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Hàng 2: Danh sách mã cột trong ca */}
                        {(item.pole_ids || []).length > 0 && (
                          <div className="flex items-center gap-2 flex-wrap text-xs">
                            <span className="text-slate-400 font-medium shrink-0">Các cột:</span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {(item.pole_ids || []).map((poleId) => (
                                <span
                                  key={poleId}
                                  className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200/80"
                                >
                                  {code(poleId)}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Hàng 3: Ngày làm việc & Kỹ sư */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-slate-400" />
                              Ngày thực hiện
                            </span>
                            <DatePicker
                              value={parseDate(item.scheduled_date || '')}
                              onChange={(date) => {
                                if (!date) return
                                const ymd = getLocalTodayYmd(date)
                                handleUpdateProposal(rowKey, { scheduled_date: ymd, due_date: ymd })
                              }}
                              minDate={minDate}
                              clearable={false}
                              fullWidth
                              placeholder="Chọn ngày thực hiện"
                              className="min-h-10.5 py-1!"
                            />
                          </div>

                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                              <User className="w-3.5 h-3.5 text-slate-400" />
                              Kỹ sư phụ trách
                            </span>
                            <OpsSelect
                              value={item.assigned_to || ''}
                              onChange={(val) => {
                                const nextVal = val || null
                                const eng = engineers.find((en) => en.user_id === nextVal)
                                handleUpdateProposal(rowKey, {
                                  assigned_to: nextVal,
                                  assigned_to_name: eng?.full_name || null,
                                })
                              }}
                              icon={<User className="w-3.5 h-3.5" />}
                              headerLabel="Kỹ sư hiện trường"
                              headerBadge={`${engineers.length} kỹ sư`}
                              ariaLabel="Kỹ sư phụ trách"
                              className="w-full"
                              triggerClassName="w-full min-h-10.5 px-3 py-1.5"
                              popoverClassName="w-full"
                              showTriggerBadge={false}
                              options={[
                                { value: '', label: '-- Chưa gán (Mở để nhận sau) --' },
                                ...engineers.map((eng) => ({
                                  value: eng.user_id || '',
                                  label: eng.full_name || eng.user_id || '',
                                  nativeLabel: eng.full_name || eng.user_id || '',
                                  dotColor: 'bg-blue-500',
                                })),
                              ]}
                            />
                            {isOverQuota && (
                              <span className="text-[10.5px] font-bold text-amber-600 flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                                Kỹ sư này có {dailyAssignedCount} ca trong ngày {displayDate(item.scheduled_date)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Hàng 4: Ghi chú — rộng hết thẻ, tự giãn theo nội dung */}
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`${checkboxId}-note`}
                            className="text-[11px] font-bold text-slate-600 flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5 text-slate-400" />
                            Ghi chú cho kỹ sư
                          </label>
                          <textarea
                            id={`${checkboxId}-note`}
                            rows={2}
                            value={item.note || ''}
                            placeholder="Ghi chú cho kỹ sư..."
                            onChange={(e) => handleUpdateProposal(rowKey, { note: e.target.value })}
                            className="w-full field-sizing-content min-h-10.5 max-h-40 resize-none text-xs font-medium leading-relaxed text-slate-800 bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-2.5 outline-none focus:border-teal-500 focus:bg-white transition"
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-4 sm:px-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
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
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleRemoveSelected}
              disabled={busy || selectedRows.length === 0}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
            >
              <Trash2 className="w-4 h-4" />
              <span>Loại bỏ ({selectedRows.length})</span>
            </button>
            <button
              type="button"
              onClick={handleApproveSelected}
              disabled={busy || selectedRows.length === 0}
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
      </div>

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
