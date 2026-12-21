import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useDispatch, useSelector } from 'react-redux'
import { AlertCircle, Loader2, X } from 'lucide-react'
import type { RootState } from '../redux/rootReducer'
import { clearFaultDetails, fetchFaultDetailsRequest } from '../feature/faults/faultSlice'
import { FaultDetailModal } from '../pages/dashboard/components/FaultDetailModal'

interface AdminFaultDetailModalProps {
  faultId: string
  onClose: () => void
  /** Mở đè lên danh sách lỗi: dùng nền của danh sách */
  stacked?: boolean
  /** Mở trên cả popup z-[9999] (popup duyệt báo cáo): có nền riêng, nằm trên cùng */
  top?: boolean
  /** Nút hoàn thành sự cố đã báo Admin chỉ dành cho Admin; Quản lý xem thì tắt */
  canCompleteReport?: boolean
}

/**
 * Admin xem chi tiết một sự cố theo mã (từ "Cần chú ý", thông báo hoặc lịch sử lỗi phần cứng).
 * Tải qua saga rồi mở modal chi tiết giống bên Quản lý, ở chế độ chỉ xem (trừ nút hoàn thành sự cố đã được báo).
 */
export const AdminFaultDetailModal: React.FC<AdminFaultDetailModalProps> = ({
  faultId,
  onClose,
  stacked = false,
  top = false,
  canCompleteReport = true,
}) => {
  const dispatch = useDispatch()
  const details = useSelector((state: RootState) => state.faults.details)

  useEffect(() => {
    dispatch(fetchFaultDetailsRequest([faultId]))
    return () => {
      dispatch(clearFaultDetails())
    }
  }, [faultId, dispatch])

  const isCurrent = details.requestKey === faultId
  // Danh sách đang có sẵn sự cố này thì hiện ngay, bản tải theo mã về sau sẽ thay: không chớp hộp "Đang tải"
  const listed = useSelector((state: RootState) =>
    Object.values(state.faults.lists)
      .flatMap((entry) => entry.faults)
      .find((f) => f.fault_id === faultId)
  )
  const fault = (isCurrent ? details.faults.find((f) => f.fault_id === faultId) : undefined) ?? listed ?? null
  const failed = isCurrent && !details.isLoading && !fault

  // Đưa ra body: vùng nội dung Admin có stacking context riêng nên thanh tiêu đề sẽ đè lên modal
  if (fault) {
    return createPortal(
      <FaultDetailModal
        fault={fault}
        onClose={onClose}
        segmentNameMap={{}}
        readOnly
        canCompleteReport={canCompleteReport}
        stacked={stacked}
        top={top}
      />,
      document.body
    )
  }

  return createPortal(
    <div
      className={`fixed inset-0 flex items-center justify-center p-4 ${
        stacked ? 'z-[1001]' : `${top ? 'z-[10000]' : 'z-50'} bg-slate-900/40 backdrop-blur-xs`
      }`}
    >
      <div
        role={failed ? 'alert' : 'status'}
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm shadow-2xl p-5 flex items-start gap-3 text-sm"
      >
        {failed ? (
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
        ) : (
          <Loader2 className="w-5 h-5 shrink-0 animate-spin text-slate-400 mt-0.5" />
        )}
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-slate-900">
            {failed ? 'Không tải được sự cố' : 'Đang tải chi tiết sự cố...'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 font-mono truncate">{faultId}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>,
    document.body
  )
}

export default AdminFaultDetailModal
