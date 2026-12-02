import React, { useState, useEffect, useMemo } from 'react'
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
} from 'lucide-react'
import { toast } from 'sonner'
import { workScheduleAPI } from '../../../feature/work-schedule/workScheduleAPI'
import { ProposalFaultsModal } from './ProposalFaultsModal'
import type {
  AutoDispatchPreview,
  DispatchProposal,
  WorkOrderAssignee,
} from '../../../types/workorders/orders'
import { OpsSelect } from '../../../components/ops/OpsSelect'
import type { FaultItem } from '../../../types/faults/faults'
import { fetchFaultsList } from '../../../feature/dashboard/dashboardAPI'
import { ALL_FAULT_DATA_SOURCES } from '../../../constants/enums'
import { buildDispatchNote } from '../../../utils/work-schedule/dispatchNote'
import {
  DEFAULT_DISPATCH_TASK_KINDS,
  DISPATCH_KIND_META,
  DISPATCH_TASK_KINDS,
  createInBatches,
  dispatchKindLabel,
  dispatchSkipReasonLabel,
  skippedTargetId,
  toBatchItem,
  type DispatchTaskKind,
} from '../../../utils/work-schedule/autoDispatch'
import { extractApiErrorMessage } from '../../../feature/work-schedule/workScheduleSaga'

interface AutoDispatchModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  communeId?: string
  assignees?: WorkOrderAssignee[]
}

export const AutoDispatchModal: React.FC<AutoDispatchModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  communeId,
  assignees = [],
}) => {
  const [loading, setLoading] = useState<boolean>(true)
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [approvingIdx, setApprovingIdx] = useState<number | null>(null)
  const [viewingFaultsProposal, setViewingFaultsProposal] = useState<DispatchProposal | null>(null)
  const [preview, setPreview] = useState<AutoDispatchPreview | null>(null)
  const [proposals, setProposals] = useState<DispatchProposal[]>([])
  const [engineers, setEngineers] = useState<WorkOrderAssignee[]>(assignees)
  // Loại lịch cần phân (WO-AUTODISPATCH-3); mặc định chỉ Kiểm tra như backend
  const [selectedKinds, setSelectedKinds] = useState<DispatchTaskKind[]>(DEFAULT_DISPATCH_TASK_KINDS)
  const [faultsById, setFaultsById] = useState<Record<string, FaultItem>>({})
  const [showSkipped, setShowSkipped] = useState(false)
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const selectedKindsKey = selectedKinds.join(',')

  useEffect(() => {
    if (assignees && assignees.length > 0) {
      setEngineers(assignees)
    }
  }, [assignees])

  // Đóng popup thì lần mở sau quay về mặc định
  useEffect(() => {
    if (!isOpen) {
      setSelectedKinds(DEFAULT_DISPATCH_TASK_KINDS)
      setShowSkipped(false)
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

  // Tải dữ liệu đề xuất từ Backend khi mở Modal / đổi loại lịch
  useEffect(() => {
    if (!isOpen) return

    let isMounted = true
    const fetchData = async () => {
      setLoading(true)
      try {
        const scopedCommune = communeId && communeId !== '*' ? communeId : undefined
        const [previewResult, engineersResult, faultsResult] = await Promise.allSettled([
          workScheduleAPI.getAutoDispatchPreview({
            ...(scopedCommune ? { commune_id: scopedCommune } : {}),
            task_kinds: selectedKinds,
          }),
          scopedCommune ? workScheduleAPI.getAssignees(scopedCommune) : Promise.resolve({ items: [] }),
          // Để soạn ghi chú gợi ý theo loại lỗi và cảnh báo sự cố IoT đã tự phục hồi;
          // lỗi tải thì vẫn có ghi chú dạng tủ / tuyến
          fetchFaultsList({
            status: 'detected,confirmed,in_progress',
            data_source: ALL_FAULT_DATA_SOURCES,
            commune_id: scopedCommune,
            page_size: 200,
          }),
        ])

        if (isMounted) {
          if (previewResult.status === 'fulfilled') {
            const nextFaultsById: Record<string, FaultItem> = {}
            if (faultsResult.status === 'fulfilled') {
              faultsResult.value.forEach((f) => {
                if (f.fault_id) nextFaultsById[f.fault_id] = f
              })
            }
            setFaultsById(nextFaultsById)
            setPreview(previewResult.value)
            setProposals(
              (previewResult.value.proposals || []).map((p) => ({
                ...p,
                note: buildDispatchNote(p, nextFaultsById),
              }))
            )
          } else {
            console.error('[AutoDispatchModal] Fetch preview failed:', previewResult.reason)
            toast.error(
              extractApiErrorMessage(
                previewResult.reason,
                'Không thể lấy đề xuất phân lịch tự động từ hệ thống.'
              )
            )
          }

          if (engineersResult.status === 'fulfilled' && (engineersResult.value as any).items?.length > 0) {
            setEngineers((engineersResult.value as any).items)
          } else if (assignees.length > 0) {
            setEngineers(assignees)
          }
        }
      } catch (err: any) {
        console.error('[AutoDispatchModal] Fetch preview unexpected error:', err)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    fetchData()
    return () => {
      isMounted = false
    }
    // selectedKindsKey thay cho selectedKinds: mảng mới cùng nội dung không được tải lại
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, communeId, selectedKindsKey, reloadTick])

  // Cập nhật thông tin từng ca trong danh sách đề xuất
  const handleUpdateProposal = (index: number, patch: Partial<DispatchProposal>) => {
    setProposals((prev) => {
      const next = [...prev]
      next[index] = { ...next[index], ...patch }
      return next
    })
  }

  // Đếm số ca mà kỹ sư được gán trong cùng một ngày để hiển thị cảnh báo Quota mềm (2 ca/ngày)
  const engineerDailyCounts = useMemo(() => {
    const map: Record<string, number> = {}
    proposals.forEach((p) => {
      if (p.assigned_to && p.scheduled_date) {
        const key = `${p.assigned_to}_${p.scheduled_date}`
        map[key] = (map[key] || 0) + 1
      }
    })
    return map
  }, [proposals])

  // Xử lý gửi batch tạo hàng loạt phiếu
  const handleSubmitBatch = async () => {
    if (proposals.length === 0) return
    setSubmitting(true)

    try {
      const items = proposals.map(toBatchItem)
      // Chia lô 50 và gửi lần lượt; lô lỗi thì dừng, không tự gửi lại (BE WO-AUTODISPATCH-3)
      const { created, error } = await createInBatches(
        items,
        (batch) => workScheduleAPI.createBatchWorkOrders(batch),
        (done, total) => setBatchProgress(total > 1 ? { done, total } : null)
      )

      if (!error) {
        toast.success(`Đã phê duyệt và khởi tạo thành công ${created} ca công tác!`)
        onSuccess()
        onClose()
        return
      }

      console.error('[AutoDispatchModal] Submit batch failed:', error)
      const reason = extractApiErrorMessage(error, 'Có lỗi xảy ra khi tạo hàng loạt ca công tác.')
      if (created > 0) {
        // Các lô trước đã tạo thật: báo rõ, tải lại đề xuất để Quản lý đối chiếu phần còn lại
        toast.error(`Đã tạo ${created}/${items.length} ca. Phần còn lại chưa tạo: ${reason}`)
        onSuccess()
        setReloadTick((t) => t + 1)
      } else {
        toast.error(reason)
      }
    } finally {
      setSubmitting(false)
      setBatchProgress(null)
    }
  }

  // Xử lý duyệt và tạo ngay 1 ca riêng lẻ
  const handleApproveSingle = async (index: number) => {
    const p = proposals[index]
    if (!p) return

    setApprovingIdx(index)
    try {
      await workScheduleAPI.createBatchWorkOrders([toBatchItem(p)])
      toast.success(`Đã duyệt và tạo thành công ca ${dispatchKindLabel(p.task_kind).toLowerCase()}: "${p.title}"!`)

      const remaining = proposals.filter((_, i) => i !== index)
      setProposals(remaining)
      onSuccess()

      if (remaining.length === 0) {
        onClose()
      }
    } catch (err: unknown) {
      console.error('[AutoDispatchModal] Approve single failed:', err)
      toast.error(extractApiErrorMessage(err, 'Có lỗi xảy ra khi duyệt ca công tác này.'))
    } finally {
      setApprovingIdx(null)
    }
  }

  // Xử lý hủy bỏ 1 ca đề xuất khỏi đợt phân lịch
  const handleRejectSingle = (index: number) => {
    const p = proposals[index]
    const remaining = proposals.filter((_, i) => i !== index)
    setProposals(remaining)
    toast.info(`Đã loại bỏ ca "${p?.title || `#${index + 1}`}" khỏi đợt phân lịch này.`)

    if (remaining.length === 0) {
      toast.info('Đã hủy bỏ toàn bộ các ca đề xuất trong đợt này.')
      onClose()
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95">
        {/* HEADER */}
        <div className="p-4 sm:p-6 border-b border-slate-100 flex items-center justify-between bg-linear-to-r from-teal-50/70 to-slate-50 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-teal-500/15 text-teal-700 flex items-center justify-center shrink-0 shadow-xs">
              <Zap className="w-6 h-6 fill-teal-600/30 text-teal-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Phân Lịch Tự Động
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-teal-100 text-teal-800 border border-teal-200">
                  Smart Auto-Dispatch
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CHỌN LOẠI LỊCH CẦN PHÂN */}
        <div className="px-5 py-3 border-b border-slate-200/70 flex flex-wrap items-center gap-2.5 text-xs shrink-0">
          <span className="font-bold text-slate-600">Loại lịch:</span>
          {DISPATCH_TASK_KINDS.map((kind) => {
            const checked = selectedKinds.includes(kind)
            return (
              <label
                key={kind}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer select-none transition ${
                  checked ? DISPATCH_KIND_META[kind].badgeClass : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={loading || submitting}
                  onChange={() => toggleKind(kind)}
                  className="rounded border-slate-300 cursor-pointer"
                />
                {DISPATCH_KIND_META[kind].label}
              </label>
            )
          })}
          {selectedKinds.includes('repair') && (
            <span className="basis-full text-[11px] text-slate-500 flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-px" />
              Ca sửa chữa tạo tự động là chuỗi lịch mới. Muốn nối với lịch kiểm tra trước đó, hãy dùng
              &nbsp;<strong>Tạo lịch tiếp theo</strong>&nbsp;trên lịch kiểm tra.
            </span>
          )}
        </div>

        {/* SUMMARY STATS BAR */}
        {!loading && preview && (
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-3 sm:gap-6 flex-wrap font-medium">
              <span className="flex items-center gap-1.5 text-slate-700">
                <Layers className="w-4 h-4 text-teal-600" />
                Đề xuất: <strong className="font-bold text-slate-900 font-mono text-[13px]">{preview.order_count} ca</strong>
              </span>
              <span className="flex items-center gap-1.5 text-slate-700">
                <Flame className="w-4 h-4 text-rose-500" />
                Sự cố được giải quyết: <strong className="font-bold text-rose-600 font-mono text-[13px]">{preview.fault_count ?? 0} lỗi</strong>
              </span>
              {selectedKinds.includes('pole_gps_update') && (
                <span className="flex items-center gap-1.5 text-slate-700">
                  <MapPin className="w-4 h-4 text-violet-600" />
                  Cột cần định vị: <strong className="font-bold text-violet-700 font-mono text-[13px]">{preview.pole_target_count ?? 0} cột</strong>
                </span>
              )}
              <span className="flex items-center gap-1.5 text-slate-700">
                <Calendar className="w-4 h-4 text-blue-600" />
                Ngày bắt đầu dự kiến: <strong className="font-bold text-blue-700 font-mono text-[13px]">{preview.start_date}</strong>
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-medium">
              * Quản lý có thể tùy chỉnh ngày và người phụ trách trước khi phê duyệt
            </div>
          </div>
        )}

        {/* KHÔNG PHÂN ĐƯỢC: cột / sự cố bị bỏ qua kèm lý do */}
        {!loading && (preview?.skipped?.length || 0) > 0 && (
          <div className="px-5 py-2.5 bg-amber-50/60 border-b border-amber-200/70 text-xs shrink-0">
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
                    <span className="font-mono font-bold">{skippedTargetId(s)}</span>
                    <span className="text-amber-700">({dispatchKindLabel(s.task_kind)})</span>
                    <span>{dispatchSkipReasonLabel(s.reason)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* BODY - SCROLLABLE LIST OF PROPOSALS */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 custom-scrollbar bg-slate-50/50">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
              <span className="text-xs font-semibold">Đang tính toán gom cụm và cân bằng tải kỹ sư...</span>
            </div>
          ) : proposals.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-sm font-bold text-slate-800">Không có việc nào cần phân lịch tự động!</h3>
              <p className="text-xs text-slate-500 max-w-md">
                Với loại lịch đã chọn, các sự cố / cột trên địa bàn đều đã được giao việc hoặc không có mục nào đang chờ.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {proposals.map((item, idx) => {
                const key = `${item.assigned_to}_${item.scheduled_date}`
                const dailyAssignedCount = engineerDailyCounts[key] || 0
                const isOverQuota = dailyAssignedCount > 2
                const isGpsProposal = item.task_kind === 'pole_gps_update'
                const kindMeta = DISPATCH_KIND_META[(item.task_kind || 'inspection') as DispatchTaskKind]
                // Sự cố IoT đã tự phục hồi vẫn được đề xuất sửa (BE): cảnh báo để Quản lý cân nhắc
                const recoveredCount =
                  item.task_kind === 'repair'
                    ? (item.fault_ids || []).filter((id) => Boolean(faultsById[id]?.recovered_at)).length
                    : 0

                return (
                  <div
                    key={idx}
                    className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-ops hover:shadow-ops-hover transition-all duration-200 flex flex-col gap-3.5"
                  >
                    {/* Hàng 1: Tiêu đề ca, Tuyến đường, Badge thông tin */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="w-6 h-6 rounded-lg bg-teal-50 text-teal-700 font-bold font-mono text-xs flex items-center justify-center shrink-0 border border-teal-200/60">
                          #{idx + 1}
                        </span>
                        {kindMeta && (
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${kindMeta.badgeClass}`}>
                            {kindMeta.label}
                          </span>
                        )}
                        <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                        {item.segment_name || item.segment_id ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                            <MapPin className="w-3 h-3 text-slate-500" />
                            {item.segment_name || item.segment_id}
                          </span>
                        ) : item.cabinet_id ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <Zap className="w-3 h-3 text-indigo-500" />
                            Tủ {item.cabinet_id}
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
                            {(item.pole_ids?.length || item.pole_count || 0)} cột cần định vị
                          </span>
                        ) : (
                        <button
                          type="button"
                          onClick={() => setViewingFaultsProposal(item)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-700 border border-slate-200/80 hover:border-teal-300 transition-all cursor-pointer group shadow-2xs hover:shadow-xs active:scale-95"
                          title="Bấm để xem chi tiết danh sách lỗi trong ca này"
                        >
                          <span>
                            {((item.pole_ids?.length || 0) === 0 &&
                              (Boolean(item.cabinet_id && !item.segment_id) ||
                                item.pole_count === 0)) &&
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
                              {poleId}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Hàng 3: Cấu hình ngày làm việc & Kỹ sư */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-1">
                      {/* Chọn Ngày thực hiện */}
                      <div className="lg:col-span-4 flex flex-col gap-1">
                        <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          Ngày thực hiện:
                        </label>
                        <input
                          type="date"
                          value={item.scheduled_date || ''}
                          onChange={(e) =>
                            handleUpdateProposal(idx, {
                              scheduled_date: e.target.value,
                              due_date: e.target.value,
                            })
                          }
                          className="w-full text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-2 outline-none focus:border-teal-500 focus:bg-white transition"
                        />
                      </div>

                      {/* Chọn Kỹ sư phụ trách */}
                      <div className="lg:col-span-5 flex flex-col gap-1">
                        <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          Kỹ sư phụ trách:
                        </label>
                        <OpsSelect
                          value={item.assigned_to || ''}
                          onChange={(val) => {
                            const nextVal = val || null
                            const eng = engineers.find((en) => en.user_id === nextVal)
                            handleUpdateProposal(idx, {
                              assigned_to: nextVal,
                              assigned_to_name: eng?.full_name || null,
                            })
                          }}
                          icon={<User className="w-3.5 h-3.5" />}
                          headerLabel="Kỹ sư hiện trường"
                          headerBadge={`${engineers.length} kỹ sư`}
                          ariaLabel="Kỹ sư phụ trách"
                          className="w-full"
                          triggerClassName="w-full min-h-[38px] px-3 py-1.5"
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
                          <span className="text-[10px] font-bold text-amber-600 flex items-center gap-1 mt-0.5">
                            <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                            Kỹ sư này có {dailyAssignedCount} ca trong ngày {item.scheduled_date}
                          </span>
                        )}
                      </div>

                      {/* Ghi chú */}
                      <div className="lg:col-span-3 flex flex-col gap-1">
                        <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5 text-slate-400" />
                          Ghi chú:
                        </label>
                        <input
                          type="text"
                          value={item.note || ''}
                          placeholder="Ghi chú cho kỹ sư..."
                          onChange={(e) => handleUpdateProposal(idx, { note: e.target.value })}
                          className="w-full text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-2 outline-none focus:border-teal-500 focus:bg-white transition"
                        />
                      </div>
                    </div>

                    {/* Hàng 4: Nút Duyệt hoặc Hủy bỏ riêng cho từng ca */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 mt-0.5">
                      <span className="text-[11px] text-slate-400">
                        * Duyệt riêng ca này hoặc hủy bỏ khỏi đợt phân lịch
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRejectSingle(idx)}
                          disabled={submitting || approvingIdx !== null}
                          className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          title="Hủy bỏ ca đề xuất này"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Hủy bỏ</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleApproveSingle(idx)}
                          disabled={submitting || approvingIdx !== null}
                          className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition shadow-xs hover:shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
                          title="Duyệt và tạo ngay ca này"
                        >
                          {approvingIdx === idx ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Đang duyệt...</span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Duyệt ca này</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="p-4 sm:p-5 border-t border-slate-100 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="text-xs text-slate-500 font-medium">
            {proposals.length > 0 && (
              <span>
                Tổng cộng: <strong className="text-slate-900 font-bold">{proposals.length} ca công tác</strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              onClick={handleSubmitBatch}
              disabled={submitting || proposals.length === 0}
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
                  <span>Phê duyệt & Tạo tất cả ({proposals.length} ca)</span>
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
            (viewingFaultsProposal.cabinet_id ? `Tủ ${viewingFaultsProposal.cabinet_id}` : '-')
          }
          faultIds={viewingFaultsProposal.fault_ids || []}
          poleIds={viewingFaultsProposal.pole_ids || []}
        />
      )}
    </div>
  )
}
