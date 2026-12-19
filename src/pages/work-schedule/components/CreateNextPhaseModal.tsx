import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'
import React, { useState, useEffect } from 'react'
import { useSelector } from 'react-redux'
import { X, Wrench, Search, Calendar, User, FileText, MapPin, Loader2 } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { TaskKind } from '../../../types/common/enums'
import type { WorkOrderAssignee, WorkOrderFaultDetail } from '../../../types/workorders/orders'
import { formatSegmentDisplay } from '../../../utils/work-schedule/workScheduleUtils'
import { OpsSelect } from '../../../components/ops/OpsSelect'
import { LateNightScheduleWarning } from './LateNightScheduleWarning'

interface CreateNextPhaseModalProps {
  isOpen: boolean
  caseCode: string
  caseTitle?: string
  segment?: string
  faults?: WorkOrderFaultDetail[]
  defaultPoleIds?: string[]
  targetNextPhaseType: 'inspection' | 'repair'
  assignees: WorkOrderAssignee[]
  onRetryAssignees: () => void
  onClose: () => void
  onSubmit: (payload: {
    code: string
    nextPhaseType: TaskKind
    date: string
    assigneeId: string
    assigneeName: string
    materialsNote?: string
    notes?: string
    poleIds?: string[]
    faultIds?: string[]
  }) => void
}

const getTodayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const CreateNextPhaseModal: React.FC<CreateNextPhaseModalProps> = ({
  isOpen,
  caseCode,
  caseTitle = '',
  segment = '',
  faults = [],
  defaultPoleIds = [],
  targetNextPhaseType,
  assignees,
  onRetryAssignees,
  onClose,
  onSubmit,
}) => {
  const code = usePoleCode()
  // API phiếu/sự cố chỉ trả mã nội bộ của tủ, mạch: đổi sang mã external_ref để hiển thị
  const { cabinetCode, feederCode } = useAssetCodes()
  const [assigneeId, setAssigneeId] = useState((assignees || [])[0]?.user_id || '')
  const [date, setDate] = useState(getTodayStr())
  // Cột lấy theo phiếu trước, form không cho sửa
  const selectedPoleIds = defaultPoleIds
  const [selectedFaultIds, setSelectedFaultIds] = useState<string[]>([])
  const [materialsNote, setMaterialsNote] = useState('')
  const [notes, setNotes] = useState('')
  // Form chỉ đóng khi máy chủ báo xong: khóa nút trong lúc gửi
  const isSubmitting = useSelector((state: RootState) => state.workSchedule.isSubmitting)
  const isLoadingAssignees = useSelector((state: RootState) => state.workSchedule.isLoadingAssignees)
  const assigneesError = useSelector((state: RootState) => state.workSchedule.assigneesError)

  // Đồng bộ kỹ sư khi danh sách assignees tải xong từ API
  useEffect(() => {
    if (!assigneeId && assignees && assignees.length > 0) {
      setAssigneeId(assignees[0].user_id || '')
    }
  }, [assignees, assigneeId])

  // Khởi tạo lựa chọn chỉ một lần khi mở modal
  useEffect(() => {
    if (isOpen) {
      setDate(getTodayStr())
      setSelectedFaultIds([])
      setMaterialsNote('')
      setNotes('')
    }
  }, [isOpen, caseCode])

  if (!isOpen) return null

  const isRepair = targetNextPhaseType === 'repair'
  const selectedAssignee = assignees.find((a) => a.user_id === assigneeId)
  const normalizedSegment = (segment || '').trim()
  const hasSegment = Boolean(
    normalizedSegment && normalizedSegment !== '-' && normalizedSegment !== '—'
  )
  const iotCabinets = Array.from(
    new Set(faults.map((f) => f.cabinet_id).filter((v): v is string => Boolean(v)))
  )
  const iotFeeders = Array.from(
    new Set(faults.map((f) => f.feeder_id).filter((v): v is string => Boolean(v)))
  )
  const iotNodes = Array.from(
    new Set(faults.map((f) => f.origin_node_id).filter((v): v is string => Boolean(v)))
  )
  const isIotTarget =
    selectedPoleIds.length === 0 &&
    !hasSegment &&
    (iotNodes.length > 0 || iotCabinets.length > 0 || iotFeeders.length > 0)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAssignee || isSubmitting) return

    const assigneeName = selectedAssignee.full_name ? selectedAssignee.full_name.split(' (')[0] : 'Kỹ sư hiện trường'

    onSubmit({
      code: caseCode,
      nextPhaseType: targetNextPhaseType,
      date,
      assigneeId,
      assigneeName,
      materialsNote: isRepair ? materialsNote : undefined,
      notes,
      poleIds: !isRepair ? selectedPoleIds : undefined,
      faultIds: isRepair ? selectedFaultIds : undefined,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] md:max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2">
            <span
              className={`p-2 rounded-xl ${isRepair ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                }`}
            >
              {isRepair ? <Wrench className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </span>
            <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
              Mở Giai Đoạn {isRepair ? 'Sửa Chữa' : 'Kiểm Tra'} [{caseCode}]
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/80 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body với thân cuộn mượt mà và footer cố định */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
            {/* Đối tượng thực hiện: Tủ/Node IoT hoặc Tuyến đường + Cột */}
            {isIotTarget ? (
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5 text-xs">
                <div className="font-bold text-indigo-900 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    Thiết bị IoT & Tủ điện cần {isRepair ? 'Sửa chữa' : 'Kiểm tra'}
                  </span>
                </div>
                {caseTitle && (
                  <p className="font-semibold text-slate-800">{caseTitle}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="px-2.5 py-2 rounded-xl bg-white border border-indigo-100">
                    <span className="block text-[10px] font-semibold text-slate-400">Tủ điện</span>
                    <span className="font-mono font-bold text-indigo-950">
                      {iotCabinets.length > 0 ? iotCabinets.map(cabinetCode).join(', ') : '-'}
                    </span>
                  </div>
                  <div className="px-2.5 py-2 rounded-xl bg-white border border-indigo-100">
                    <span className="block text-[10px] font-semibold text-slate-400">Mạch (Feeder)</span>
                    <span className="font-mono font-bold text-indigo-950">
                      {iotFeeders.length > 0 ? iotFeeders.map(feederCode).join(', ') : '-'}
                    </span>
                  </div>
                  <div className="px-2.5 py-2 rounded-xl bg-white border border-indigo-100">
                    <span className="block text-[10px] font-semibold text-slate-400">Node IoT</span>
                    <span className="font-mono font-bold text-indigo-950">
                      {iotNodes.length > 0 ? iotNodes.join(', ') : '-'}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Hệ thống tự động kế thừa toàn bộ sự cố đã xác nhận và tọa độ GPS của Tủ điện từ giai đoạn trước.
                </p>
              </div>
            ) : (
              <>
            {/* Tuyến đường của sự vụ */}
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-slate-700">Tuyến đường:</label>
              <div className="px-3 py-2 bg-slate-100 rounded-xl text-xs font-semibold text-slate-800">
                {formatSegmentDisplay(segment, caseTitle)}
              </div>
            </div>

            {/* Đối tượng thực hiện: Kế thừa tự động cho cả Kiểm tra và Sửa chữa */}
            {isRepair ? (
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/90 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-black text-emerald-950">
                    <Wrench className="w-4 h-4 text-emerald-600" />
                    <span>Cột đèn cần Sửa chữa:</span>
                  </div>
                  {selectedPoleIds.length > 0 && (
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/90 px-2 py-0.5 rounded-lg font-mono">
                      {selectedPoleIds.length} cột đã xác nhận sự cố
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 mt-0.5">
                  {selectedPoleIds.map((pid) => (
                    <span
                      key={pid}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-950 rounded-xl text-xs font-mono font-black shadow-2xs"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      {code(pid)}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200/90 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-black text-blue-950">
                    <Search className="w-4 h-4 text-blue-600" />
                    <span>Cột đèn cần Kiểm tra:</span>
                  </div>
                  {selectedPoleIds.length > 0 && (
                    <span className="text-[11px] font-bold text-blue-700 bg-blue-100/90 px-2 py-0.5 rounded-lg font-mono">
                      {selectedPoleIds.length} cột ghi nhận sự cố
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 mt-0.5">
                  {selectedPoleIds.map((pid) => (
                    <span
                      key={pid}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-blue-300 text-blue-950 rounded-xl text-xs font-mono font-black shadow-2xs"
                    >
                      <span className="w-2 h-2 rounded-full bg-blue-600" />
                      {code(pid)}
                    </span>
                  ))}
                </div>
              </div>
            )}
              </>
            )}

            {/* Chọn Kỹ sư */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-500" />
                Kỹ sư hiện trường phụ trách giai đoạn này (*):
              </label>
              <OpsSelect
                value={assigneeId}
                onChange={(val) => setAssigneeId(val)}
                icon={<User className="w-3.5 h-3.5" />}
                headerLabel="Kỹ sư hiện trường"
                headerBadge={`${assignees.length} kỹ sư`}
                ariaLabel="Kỹ sư hiện trường phụ trách giai đoạn này"
                className="w-full"
                triggerClassName="w-full min-h-[42px] px-3 py-2"
                popoverClassName="w-full"
                showTriggerBadge={false}
                options={
                  assignees.length === 0
                    ? [
                        {
                          value: '',
                          label: isLoadingAssignees ? 'Đang tải danh sách kỹ sư...' : 'Chưa có kỹ sư thuộc địa bàn này',
                        },
                      ]
                    : assignees.map((a) => ({
                        value: a.user_id || '',
                        label: a.full_name || a.user_id || '',
                        nativeLabel: a.full_name || a.user_id || '',
                        dotColor: 'bg-blue-500',
                      }))
                }
              />
              {assigneesError && assignees.length === 0 && (
                <p role="alert" className="text-[11px] font-semibold text-rose-600">
                  {assigneesError}{' '}
                  <button type="button" onClick={onRetryAssignees} className="underline cursor-pointer">
                    Tải lại
                  </button>
                </p>
              )}
            </div>

            {/* Ngày thực hiện */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                Ngày thực hiện (*):
              </label>
              <input
                type="date"
                min={getTodayStr()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
              />
              <LateNightScheduleWarning
                selectedDate={date}
                onSwitchToTomorrow={(tomorrow) => setDate(tomorrow)}
              />
            </div>

            {/* GHI CHÚ VẬT TƯ (NẾU LÀ SỬA CHỮA) - QUẢN LÝ TỰ NHẬP */}
            {isRepair && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-emerald-600" />
                  Ghi chú thiết bị & vật tư mang theo (Quản lý tự do nhập):
                </label>
                <textarea
                  rows={2}
                  value={materialsNote}
                  onChange={(e) => setMaterialsNote(e.target.value)}
                  placeholder="Ví dụ: 02 bóng LED 100W Rạng Đông, 01 aptomat 16A..."
                  className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}

            {/* Ghi chú kỹ thuật */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                Ghi chú kỹ thuật:
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú kỹ thuật hoặc lưu ý an toàn..."
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Modal Footer - Cố định ở đáy modal */}
          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!selectedAssignee || isSubmitting}
              title={selectedAssignee ? undefined : 'Cần chọn kỹ sư hiện trường'}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-xl shadow-xs transition cursor-pointer active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed ${isRepair ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'
                }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tạo lịch...
                </>
              ) : (
                '✓ Mở giai đoạn tiếp theo'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
