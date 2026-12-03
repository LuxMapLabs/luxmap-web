import React from 'react'
import { useSelector } from 'react-redux'
import { Loader2 } from 'lucide-react'
import {
  selectPendingCommands,
  selectUnconfirmedNodes,
} from '../../../feature/iot/iotMonitorSlice'

export const RelaySpinner: React.FC = () => (
  <Loader2 className="w-3 h-3 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
)

/** Dòng báo dưới cụm nút Bật / Tắt / Auto: đang chờ node hoặc node chưa xác nhận. */
export const RelayPendingNote: React.FC<{ nodeId: string | null; className?: string }> = ({
  nodeId,
  className = '',
}) => {
  const pending = useSelector(selectPendingCommands)[nodeId ?? '']
  const unconfirmed = useSelector(selectUnconfirmedNodes)[nodeId ?? '']
  if (!pending && !unconfirmed) return null
  return (
    <div
      role="status"
      className={`text-[10.5px] font-medium ${
        pending ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
      } ${className}`}
    >
      {pending ? 'Đang chờ node xác nhận…' : 'Node chưa xác nhận lệnh'}
    </div>
  )
}
