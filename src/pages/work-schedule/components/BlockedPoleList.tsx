import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Loader2 } from 'lucide-react'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import type { useFaultyPoles } from '../../../hooks/work-schedule/useFaultyPoles'
import { workOrderPath } from '../../../utils/assets/maintenanceWorkOrder'
import type { BlockedReason } from '../../../utils/faults/faultyPoles'

const VISIBLE_ROWS = 4

interface BlockedPoleListProps {
  data: ReturnType<typeof useFaultyPoles>
  phase: 'inspection' | 'repair'
  /** Phiếu nhiều tuyến: ghi thêm tên tuyến của từng cột */
  segmentName?: (segmentId: string) => string
}

const reasonText = (reason: BlockedReason, phase: BlockedPoleListProps['phase']): string => {
  if (reason.kind === 'scheduled') return `Đã có phiếu ${reason.workOrderId}`
  if (reason.kind === 'no_fault') return 'Chưa ghi nhận sự cố, cần khảo sát'
  return phase === 'repair' ? 'Chờ kiểm tra, lập phiếu Kiểm tra' : 'Đã xác nhận hỏng, lập phiếu Sửa chữa'
}

/** Cột mất sáng / sáng yếu không chọn được vào phiếu này và lý do, để số cột khớp với thẻ "Tình trạng chiếu sáng" */
export const BlockedPoleList: React.FC<BlockedPoleListProps> = ({ data, phase, segmentName }) => {
  const code = usePoleCode()
  const [showAll, setShowAll] = useState(false)
  const { blocked, unlocatedCount, isLoading, isError, refresh } = data

  if (isLoading) {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
        <Loader2 className="w-3 h-3 animate-spin" />
        Đang tải các cột lỗi đèn khác...
      </p>
    )
  }
  if (isError) {
    return (
      <p className="text-[11px] text-slate-500">
        Chưa tải được các cột lỗi đèn khác.{' '}
        <button type="button" aria-label="Tải lại danh sách cột" onClick={refresh} className="font-bold text-blue-700 underline hover:no-underline cursor-pointer">
          Tải lại
        </button>
      </p>
    )
  }
  if (blocked.length === 0 && unlocatedCount === 0) return null

  const hiddenCount = blocked.length - VISIBLE_ROWS
  return (
    <section
      aria-label="Cột không chọn được"
      className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500"
    >
      {blocked.length > 0 && (
        <>
          <h4 className="font-bold text-slate-600">
            {blocked.length} cột lỗi đèn không chọn được vào phiếu này
          </h4>
          <ul className="mt-1 divide-y divide-slate-200">
            {(showAll ? blocked : blocked.slice(0, VISIBLE_ROWS)).map((pole) => (
              <li key={pole.poleId} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5">
                <Ban className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                <span className="font-mono font-bold text-slate-700">{code(pole.poleId)}</span>
                <span>
                  {pole.status === 'out' ? 'Mất sáng' : 'Sáng yếu'}
                  {segmentName ? ` · ${segmentName(pole.segmentId)}` : ''}
                </span>
                <span className="ml-auto font-semibold text-slate-600">
                  {reasonText(pole.reason, phase)}
                  {pole.reason.kind === 'scheduled' && (
                    // Mở tab mới để không mất nội dung form đang nhập
                    <Link
                      to={workOrderPath(pole.reason.workOrderId)}
                      target="_blank"
                      aria-label={`Xem phiếu ${pole.reason.workOrderId}`}
                      className="ml-1.5 font-bold text-blue-700 underline hover:no-underline"
                    >
                      Xem phiếu
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <button
              type="button"
              aria-expanded={showAll}
              onClick={() => setShowAll(!showAll)}
              className="font-bold text-blue-700 hover:underline cursor-pointer"
            >
              {showAll ? 'Thu gọn' : `Xem thêm ${hiddenCount} cột`}
            </button>
          )}
        </>
      )}
      {unlocatedCount > 0 && (
        <p>Còn {unlocatedCount} cột lỗi đèn chưa có vị trí GPS nên không liệt kê ở đây.</p>
      )}
    </section>
  )
}
