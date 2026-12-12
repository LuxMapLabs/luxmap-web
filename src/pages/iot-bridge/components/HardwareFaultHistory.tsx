import React, { useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Wrench } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import { fetchFaultListRequest } from '../../../feature/faults/faultSlice'
import type { GetFaultsFilter } from '../../../feature/faults/faultAPI'
import type { FaultItem } from '../../../types/faults/faults'
import { iotAnomalyLabel } from '../../../constants/iot'
import { IotBridgeModal } from './IotBridgeModal'

const LIST_KEY = 'admin-iot-hardware-faults'
// node_offline: sự cố mất kết nối (telemetry_stale) đời cũ
const FILTER: GetFaultsFilter = { fault_type: 'iot_hardware_fault,node_offline', page_size: 100 }
const OPEN_STATUSES = ['detected', 'confirmed', 'in_progress']

type HistoryTab = 'open' | 'handled'

// Admin chỉ thấy sự cố Quản lý đã báo (BE chỉ có admin_report cho lỗi phần cứng và telemetry_stale)
const isReported = (f: FaultItem): boolean =>
  f.admin_report?.status === 'reported' || f.admin_report?.status === 'completed'

/** Chờ Admin xử lý: đã báo, sự cố còn mở và thiết bị chưa tự phục hồi */
const isWaitingForAdmin = (f: FaultItem): boolean =>
  f.admin_report?.status === 'reported' &&
  OPEN_STATUSES.includes(String(f.fault_status || '')) &&
  !f.recovered_at

const formatDateTime = (value?: string | null): string =>
  value ? new Date(value).toLocaleString('vi-VN') : '-'

const statusText = (f: FaultItem): { label: string; className: string } => {
  if (f.admin_report?.status === 'completed') {
    return {
      label: 'Admin đã xử lý',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    }
  }
  if (isWaitingForAdmin(f)) {
    return { label: 'Quản lý đã báo', className: 'bg-sky-50 text-sky-700 border-sky-200' }
  }
  if (f.recovered_at) {
    return {
      label: `Đã phục hồi lúc ${formatDateTime(f.recovered_at)}`,
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    }
  }
  return { label: 'Đã đóng', className: 'bg-slate-100 text-slate-600 border-slate-200' }
}

interface HardwareFaultHistoryProps {
  onSelectFault: (faultId: string) => void
  /** Đang mở chi tiết sự cố: tạm ẩn hộp danh sách để không che, đóng chi tiết thì hiện lại */
  detailOpen?: boolean
}

/** Nút "Sự cố được báo" (kèm số đang chờ) mở danh sách lỗi Quản lý đã báo Admin, tách "Chờ xử lý" và "Đã xử lý" */
export const HardwareFaultHistory: React.FC<HardwareFaultHistoryProps> = ({
  onSelectFault,
  detailOpen = false,
}) => {
  const dispatch = useDispatch()
  const entry = useSelector((state: RootState) => state.faults.lists[LIST_KEY])
  const [tab, setTab] = useState<HistoryTab>('open')
  const [isOpen, setIsOpen] = useState(false)

  const load = () => dispatch(fetchFaultListRequest({ key: LIST_KEY, filter: FILTER }))

  useEffect(() => {
    load()
    // chỉ tải khi vào trang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const faults = useMemo(
    () =>
      (entry?.faults || []).filter(isReported).sort(
        (a, b) => new Date(b.detected_at || 0).getTime() - new Date(a.detected_at || 0).getTime()
      ),
    [entry?.faults]
  )
  const openFaults = faults.filter(isWaitingForAdmin)
  const handledFaults = faults.filter((f) => !isWaitingForAdmin(f))
  const shown = tab === 'open' ? openFaults : handledFaults
  const isLoading = !entry || (entry.isLoading && faults.length === 0)

  const tabs: { key: HistoryTab; label: string; count: number }[] = [
    { key: 'open', label: 'Chờ xử lý', count: openFaults.length },
    { key: 'handled', label: 'Đã xử lý', count: handledFaults.length },
  ]

  const emptyText =
    tab === 'open' ? 'Không có sự cố nào đang chờ xử lý.' : 'Chưa có sự cố nào đã xử lý.'

  const open = () => {
    setIsOpen(true)
    load()
  }

  const list = (
    <>
      <p className="text-xs text-slate-500">
        Lỗi thiết bị IoT Quản lý đã báo. Tính là đã xử lý khi Admin hoàn thành, thiết bị tự phục hồi hoặc sự cố đã đóng.
      </p>

      <div className="flex flex-wrap items-center gap-1.5" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1 rounded-xl text-xs font-semibold transition cursor-pointer focus-visible:ring-2 ring-primary/40 focus:outline-none ${
              tab === t.key ? 'bg-primary text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      {entry?.error ? (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-3"
        >
          <span>{entry.error}</span>
          <button
            type="button"
            onClick={load}
            className="font-bold underline cursor-pointer hover:text-rose-900 focus-visible:ring-2 ring-primary/40 focus:outline-none"
          >
            Thử lại
          </button>
        </div>
      ) : isLoading ? (
        <div className="space-y-2">
          <div className="h-10 bg-slate-100 rounded-xl animate-pulse" />
          <div className="h-10 bg-slate-100 rounded-xl animate-pulse" />
        </div>
      ) : shown.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">{emptyText}</p>
      ) : (
        <>
          {/* Điện thoại: thẻ dọc */}
          <ul className="md:hidden space-y-2">
            {shown.map((f) => {
              const st = statusText(f)
              return (
                <li key={f.fault_id || ''}>
                  <button
                    type="button"
                    onClick={() => f.fault_id && onSelectFault(f.fault_id)}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition cursor-pointer space-y-1.5 text-xs focus-visible:ring-2 ring-primary/40 focus:outline-none"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">{f.fault_id || '-'}</span>
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${st.className}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-800">
                      {f.iot_anomaly_code ? iotAnomalyLabel(f.iot_anomaly_code) : '-'}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      Node: {f.origin_node_id || '-'} · Mạch: {f.feeder_id || '-'}
                    </div>
                    <div className="text-[11px] text-slate-500">Phát hiện: {formatDateTime(f.detected_at)}</div>
                  </button>
                </li>
              )
            })}
          </ul>

          {/* Máy tính: bảng */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-semibold">Mã sự cố</th>
                  <th className="py-2 pr-3 font-semibold">Lỗi</th>
                  <th className="py-2 pr-3 font-semibold">Node</th>
                  <th className="py-2 pr-3 font-semibold">Mạch / Tủ</th>
                  <th className="py-2 pr-3 font-semibold">Phát hiện</th>
                  <th className="py-2 pr-3 font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => {
                  const st = statusText(f)
                  return (
                    <tr
                      key={f.fault_id || ''}
                      onClick={() => f.fault_id && onSelectFault(f.fault_id)}
                      className="border-b border-slate-100 hover:bg-slate-50 transition cursor-pointer"
                    >
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (f.fault_id) onSelectFault(f.fault_id)
                          }}
                          className="font-mono font-bold text-slate-900 hover:text-primary hover:underline cursor-pointer focus-visible:ring-2 ring-primary/40 focus:outline-none rounded"
                        >
                          {f.fault_id || '-'}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-800">
                        {f.iot_anomaly_code ? iotAnomalyLabel(f.iot_anomaly_code) : '-'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{f.origin_node_id || '-'}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        {[f.feeder_id, f.cabinet_id].filter(Boolean).join(' · ') || '-'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">{formatDateTime(f.detected_at)}</td>
                      <td className="py-2.5 pr-3">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${st.className}`}>
                          {st.label}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )

  return (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={openFaults.length > 0 ? `Sự cố được báo, ${openFaults.length} đang chờ xử lý` : 'Sự cố được báo'}
        className="min-h-10 px-4 py-2 rounded-2xl bg-white border border-slate-200 text-slate-800 font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-xs hover:bg-slate-50 transition focus-visible:ring-2 ring-primary/40 focus:outline-none"
      >
        <Wrench className="w-4 h-4 text-sky-600" /> Sự cố được báo
        {openFaults.length > 0 && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] inline-flex items-center justify-center">
            {openFaults.length}
          </span>
        )}
      </button>

      {isOpen && !detailOpen && (
        <IotBridgeModal title="Sự cố được báo" widthClass="max-w-4xl" onClose={() => setIsOpen(false)}>
          {list}
        </IotBridgeModal>
      )}
    </div>
  )
}

export default HardwareFaultHistory
