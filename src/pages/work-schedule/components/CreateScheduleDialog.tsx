import React, { useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'sonner'
import type { RootState } from '../../../redux/rootReducer'
import {
  createWorkOrderRequest,
  fetchAssigneesRequest,
  setInspectionRequiredFaultIds,
} from '../../../feature/work-schedule/workScheduleSlice'
import { Modal } from '../../../components/Modal'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import {
  buildCreateWorkOrderRequest,
  type CreateSchedulePayload,
  type CreateSchedulePrefill,
} from '../../../utils/work-schedule/createSchedule'
import { extractSegmentId } from '../../../utils/work-schedule/poleUtils'
import { CreateManualModal } from './CreateManualModal'

interface CreateScheduleDialogProps {
  isOpen: boolean
  /** Giữ nguyên một object trong suốt lúc mở: đổi sang object khác thì form điền lại từ đầu */
  prefill?: CreateSchedulePrefill | null
  defaultDate?: string
  isDateLocked?: boolean
  onClose: () => void
}

/** Form "Tạo sự vụ mới" kèm phần gửi phiếu, dùng chung cho trang Lịch làm việc và Dashboard */
export const CreateScheduleDialog: React.FC<CreateScheduleDialogProps> = ({
  isOpen,
  prefill,
  defaultDate,
  isDateLocked,
  onClose,
}) => {
  const dispatch = useDispatch()
  const poleCode = usePoleCode()
  const assignees = useSelector((state: RootState) => state.workSchedule.assignees)
  const isSubmitting = useSelector((state: RootState) => state.workSchedule.isSubmitting)
  const actionError = useSelector((state: RootState) => state.workSchedule.actionError)
  // WSR-2: tạo phiếu sửa bị 409 INSPECTION_REQUIRED → gợi ý tạo phiếu kiểm tra cho đúng các sự cố đó
  const inspectionRequiredFaultIds = useSelector(
    (state: RootState) => state.workSchedule.inspectionRequiredFaultIds
  )
  const dashboardFaults = useSelector((state: RootState) => state.dashboard.faultsList)
  const currentUser = useSelector((state: RootState) => state.auth.user)
  const communeId =
    currentUser?.communes?.[0]?.commune_id ||
    (currentUser?.commune_ids?.[0] !== '*' ? currentUser?.commune_ids?.[0] : '') ||
    ''

  const [inspectionPrefill, setInspectionPrefill] = useState<CreateSchedulePrefill | null>(null)
  const activePrefill = inspectionPrefill ?? prefill
  const lastSegmentIdRef = useRef<string | undefined>(undefined)
  // Chỉ đóng khi máy chủ báo tạo xong; lỗi thì giữ form cùng nội dung đã nhập và tải lại danh sách sự cố
  const pendingCloseRef = useRef(false)
  const [reloadKey, setReloadKey] = useState(0)

  const close = () => {
    pendingCloseRef.current = false
    setInspectionPrefill(null)
    onClose()
  }

  useEffect(() => {
    if (!pendingCloseRef.current || isSubmitting) return
    pendingCloseRef.current = false
    if (actionError) setReloadKey((n) => n + 1)
    else close()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSubmitting, actionError])

  // Trang Lịch đã tải sẵn kỹ sư; mở từ Dashboard thì chưa có. Mỗi lần mở chỉ tải một lần
  useEffect(() => {
    if (isOpen && communeId && assignees.length === 0) dispatch(fetchAssigneesRequest(communeId))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, communeId, dispatch])

  // Rời trang thì bỏ gợi ý đang chờ, không để hiện lại ở trang khác
  useEffect(
    () => () => {
      dispatch(setInspectionRequiredFaultIds([]))
    },
    [dispatch]
  )

  const handleSubmit = (payload: CreateSchedulePayload) => {
    lastSegmentIdRef.current = extractSegmentId(payload.segment) || undefined
    const result = buildCreateWorkOrderRequest(payload, communeId)
    if ('error' in result) {
      toast.error(result.error)
      return
    }
    pendingCloseRef.current = true
    dispatch(
      createWorkOrderRequest({
        request: result.request,
        attachmentFiles: payload.initPhase === 'pole_gps_update' ? payload.qrPdfRawFiles : undefined,
      })
    )
  }

  const handleCreateInspection = () => {
    const requiredFaults = dashboardFaults.filter((f) => f.fault_id && inspectionRequiredFaultIds.includes(f.fault_id))
    setInspectionPrefill({
      initialPhase: 'inspection',
      initialSegmentId: lastSegmentIdRef.current || requiredFaults.find((f) => f.segment_id)?.segment_id || undefined,
      initialPoleIds: [...new Set(requiredFaults.map((f) => f.pole_id).filter((id): id is string => Boolean(id)))],
      initialFaultIds: inspectionRequiredFaultIds,
      initialTitle: 'Kiểm tra sự cố từ báo cáo người dân',
    })
    dispatch(setInspectionRequiredFaultIds([]))
  }

  return (
    <>
      <CreateManualModal
        isOpen={isOpen}
        defaultDate={defaultDate}
        isDateLocked={isDateLocked}
        assignees={assignees}
        {...activePrefill}
        reloadKey={reloadKey}
        onRetryAssignees={() => dispatch(fetchAssigneesRequest(communeId || undefined))}
        onClose={close}
        onSubmit={handleSubmit}
      />

      {/* WSR-2: phiếu sửa bị chặn vì sự cố QR chưa kiểm tra → gợi ý tạo phiếu kiểm tra cho đúng các sự cố đó */}
      <Modal
        isOpen={isOpen && inspectionRequiredFaultIds.length > 0}
        onClose={() => dispatch(setInspectionRequiredFaultIds([]))}
        title="Sự cố cần kiểm tra trước"
        maxWidth="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => dispatch(setInspectionRequiredFaultIds([]))}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer"
            >
              Để sau
            </button>
            <button
              type="button"
              onClick={handleCreateInspection}
              className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition cursor-pointer active:scale-95"
            >
              Tạo phiếu kiểm tra
            </button>
          </div>
        }
      >
        <p className="text-xs text-slate-700 leading-relaxed">
          Sự cố từ báo cáo người dân cần kiểm tra trước khi sửa chữa. Tạo phiếu kiểm tra cho{' '}
          <strong>{inspectionRequiredFaultIds.length} sự cố</strong> này; khi kỹ sư xác nhận có lỗi và phiếu được nghiệm
          thu thì mới tạo được phiếu sửa chữa.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {inspectionRequiredFaultIds.map((faultId) => {
            const poleId = dashboardFaults.find((f) => f.fault_id === faultId)?.pole_id
            return (
              <span
                key={faultId}
                className="px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-mono font-bold text-blue-800"
              >
                {poleId ? poleCode(poleId) : faultId}
              </span>
            )
          })}
        </div>
      </Modal>
    </>
  )
}
