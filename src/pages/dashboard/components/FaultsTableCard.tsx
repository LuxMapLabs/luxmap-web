import { MOBILE_CARD_TABLE } from '../../../utils/ui/mobileTable'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { AlertCircle } from 'lucide-react'
import { OpsCard } from '../../../components/ops/OpsCard'
import { OpsSelect } from '../../../components/ops/OpsSelect'
import { OpsTabs } from '../../../components/ops/OpsTabs'
import type { FaultItem } from '../../../types/faults/faults'
import { iotAnomalyLabel } from '../../../constants/iot'
import { adminReportLabel, isAdminHandledFault } from '../../../utils/faults/adminReport'

/** Nhãn nguồn dữ liệu không phải thực địa, để sự cố testbed / mô phỏng không lẫn với sự cố thật trên bảng */
const NON_FIELD_SOURCE_BADGES: Record<string, string> = {
  calibration_rig: 'Bộ thử',
  simulated: 'Mô phỏng',
  public_imagery: 'Ảnh công khai',
}

export type ProgressFilterType =
  | 'all'
  | 'unassigned'
  | 'admin_not_reported'
  | 'admin_reported'
  | 'waiting_repair'
  | 'in_progress'
  | 'verified'

export type FaultsTab = 'all' | 'blackout' | 'offline' | 'unknown'

interface FaultsTableCardProps {
  faults: FaultItem[]
  activeTab: FaultsTab
  onTabChange: (tab: FaultsTab) => void
  segmentNameMap: Record<string, string>
  onSelectFault: (fault: FaultItem) => void
  onNavigateToCreateSchedule?: (fault: FaultItem) => void
  totalCount: number
  blackoutCount: number
  offlineCount: number
  unknownCount: number
  /** Nội dung tab "Cột chưa quét": các cột này không phải sự cố nên không dùng chung bảng */
  unknownPanel: React.ReactNode
  /** Sự cố cần cuộn tới và làm nổi bật (mở từ thông báo) */
  highlightFaultId?: string | null
}

export function getFaultProgressInfo(fault: FaultItem): {
  key: ProgressFilterType
  label: string
  bgClass: string
  textClass: string
  borderClass: string
  dotClass: string
} {
  const status = fault.fault_status
  const woId = fault.work_order_id

  if (status === 'verified') {
    return {
      key: 'verified',
      label: woId ? `Đã nghiệm thu (${woId})` : 'Đã nghiệm thu',
      bgClass: 'bg-emerald-50',
      textClass: 'text-emerald-700',
      borderClass: 'border-emerald-200/70',
      dotClass: 'bg-emerald-500',
    }
  }

  // Admin hoàn thành thì BE chuyển sự cố sang resolved: ghi rõ Admin đã xử lý, không phải chờ duyệt nghiệm thu
  if (status === 'resolved' && fault.admin_report?.status === 'completed') {
    return {
      key: 'all',
      label: adminReportLabel(fault),
      bgClass: 'bg-emerald-50',
      textClass: 'text-emerald-700',
      borderClass: 'border-emerald-200/70',
      dotClass: 'bg-emerald-500',
    }
  }

  // Chờ nghiệm thu (resolved) được gộp vào Đang sửa chữa (in_progress)
  if (status === 'resolved' || status === 'in_progress') {
    return {
      key: 'in_progress',
      label:
        status === 'resolved'
          ? woId
            ? `Chờ duyệt nghiệm thu (${woId})`
            : 'Chờ duyệt nghiệm thu'
          : woId
          ? `Đang sửa chữa (${woId})`
          : 'Đang sửa chữa',
      bgClass: 'bg-amber-50',
      textClass: 'text-amber-700',
      borderClass: 'border-amber-200/70',
      dotClass: 'bg-amber-500 animate-pulse',
    }
  }

  // Lỗi phần cứng / mất kết nối IoT do Admin sửa: không lên lịch, lọc riêng theo tiến độ báo Admin
  if (isAdminHandledFault(fault) && !woId && (status === 'detected' || status === 'confirmed')) {
    return {
      key: fault.admin_report?.status === 'reported' ? 'admin_reported' : 'admin_not_reported',
      label: adminReportLabel(fault),
      bgClass: 'bg-sky-50',
      textClass: 'text-sky-700',
      borderClass: 'border-sky-200/70',
      dotClass: 'bg-sky-500',
    }
  }

  // Sự cố QR confirmed nhưng chưa qua kiểm tra (needs_inspection) vẫn đi luồng kiểm tra (WSR-2)
  const isRepairStage = status === 'confirmed' && !fault.needs_inspection

  if (isRepairStage && !woId) {
    return {
      key: 'unassigned',
      label: 'Chưa phân lịch sửa chữa',
      bgClass: 'bg-rose-100',
      textClass: 'text-rose-800',
      borderClass: 'border-rose-300',
      dotClass: 'bg-rose-600',
    }
  }

  if (isRepairStage && woId) {
    return {
      key: 'waiting_repair',
      label: `Đã phân lịch sửa chữa (${woId})`,
      bgClass: 'bg-purple-50',
      textClass: 'text-purple-700',
      borderClass: 'border-purple-200/70',
      dotClass: 'bg-purple-500',
    }
  }

  if ((status === 'detected' || status === 'confirmed') && woId) {
    return {
      key: 'waiting_repair',
      label: `Đã phân lịch kiểm tra (${woId})`,
      bgClass: 'bg-blue-50',
      textClass: 'text-blue-700',
      borderClass: 'border-blue-200/70',
      dotClass: 'bg-blue-500',
    }
  }

  if (status === 'rejected') {
    if (fault.recovered_at) {
      return {
        key: 'all',
        label: 'Đã tự phục hồi',
        bgClass: 'bg-teal-50',
        textClass: 'text-teal-700',
        borderClass: 'border-teal-200/70',
        dotClass: 'bg-teal-500',
      }
    }
    return {
      key: 'all',
      label: 'Đã từ chối',
      bgClass: 'bg-slate-100',
      textClass: 'text-slate-600',
      borderClass: 'border-slate-200/70',
      dotClass: 'bg-slate-400',
    }
  }

  return {
    key: 'unassigned',
    label: 'Chưa phân lịch kiểm tra',
    bgClass: 'bg-rose-100',
    textClass: 'text-rose-800',
    borderClass: 'border-rose-300',
    dotClass: 'bg-rose-600',
  }
}

export const FaultsTableCard: React.FC<FaultsTableCardProps> = ({
  faults,
  activeTab,
  onTabChange,
  segmentNameMap,
  onSelectFault,
  totalCount,
  blackoutCount,
  offlineCount,
  unknownCount,
  unknownPanel,
  highlightFaultId = null,
}) => {
  const code = usePoleCode()
  // State lọc theo Tiến độ xử lý
  const [progressFilter, setProgressFilter] = useState<ProgressFilterType>('all')
  const tableScrollRef = useRef<HTMLDivElement>(null)

  // Mở từ thông báo: bỏ lọc tiến độ, chờ bảng vẽ lại rồi cuộn tới đúng dòng (cuộn cả trang lẫn khung bảng)
  useEffect(() => {
    if (!highlightFaultId) return
    setProgressFilter('all')
    const timer = window.setTimeout(() => {
      tableScrollRef.current
        ?.querySelector(`tr[data-fault-id="${CSS.escape(highlightFaultId)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 150)
    return () => window.clearTimeout(timer)
  }, [highlightFaultId])

  // Đếm số lượng theo tiến độ trên tập faults hiện tại
  const progressCounts = useMemo(() => {
    let unassigned = 0
    let adminNotReported = 0
    let adminReported = 0
    let waitingRepair = 0
    let inProgress = 0
    let verified = 0

    faults.forEach((f) => {
      const p = getFaultProgressInfo(f)
      if (p.key === 'unassigned') unassigned++
      else if (p.key === 'admin_not_reported') adminNotReported++
      else if (p.key === 'admin_reported') adminReported++
      else if (p.key === 'waiting_repair') waitingRepair++
      else if (p.key === 'in_progress') inProgress++
      else if (p.key === 'verified') verified++
    })

    return {
      unassigned,
      adminNotReported,
      adminReported,
      waitingRepair,
      inProgress,
      verified,
    }
  }, [faults])

  // Lọc danh sách hiển thị kết hợp cả loại sự cố và tiến độ xử lý
  const displayedFaults = useMemo(() => {
    if (progressFilter === 'all') return faults
    return faults.filter((f) => getFaultProgressInfo(f).key === progressFilter)
  }, [faults, progressFilter])

  return (
    <OpsCard
      index={3}
      className="h-full relative z-20"
      title="Tổng hợp sự cố vận hành"
      description="Tổng hợp từ xe quét AI, khảo sát, cảm biến IoT và người dân quét QR"
      actions={
        activeTab !== 'unknown' && <div className="flex flex-wrap items-center gap-2.5">
          <OpsSelect
            value={progressFilter}
          onChange={(val) => setProgressFilter(val as ProgressFilterType)}
          headerLabel="Tiến độ xử lý sự cố"
          headerBadge={`${faults.length} sự cố`}
          align="right"
          ariaLabel="Lọc theo tiến độ xử lý"
          triggerClassName="min-w-[180px] min-h-[34px] py-1"
          popoverClassName="w-68"
          options={[
            {
              value: 'all',
              label: 'Tiến độ: Tất cả',
              nativeLabel: `Tiến độ: Tất cả (${faults.length})`,
              subLabel: 'Toàn bộ sự cố ghi nhận trên địa bàn',
              badge: faults.length,
            },
            {
              value: 'unassigned',
              label: 'Chưa phân lịch',
              nativeLabel: `Chưa phân lịch (${progressCounts.unassigned})`,
              subLabel: 'Chờ giao ca kiểm tra hoặc sửa chữa',
              dotColor: 'bg-rose-500',
              badge: progressCounts.unassigned,
            },
            {
              value: 'admin_not_reported',
              label: 'Chưa báo Admin',
              nativeLabel: `Chưa báo Admin (${progressCounts.adminNotReported})`,
              subLabel: 'Cần bạn báo Admin',
              dotColor: 'bg-rose-500',
              badge: progressCounts.adminNotReported,
            },
            {
              value: 'admin_reported',
              label: 'Chờ Admin xử lý',
              nativeLabel: `Chờ Admin xử lý (${progressCounts.adminReported})`,
              subLabel: 'Đang chờ Admin sửa',
              dotColor: 'bg-sky-500',
              badge: progressCounts.adminReported,
            },
            {
              value: 'waiting_repair',
              label: 'Đã phân lịch',
              nativeLabel: `Đã phân lịch (${progressCounts.waitingRepair})`,
              subLabel: 'Đã giao ca kiểm tra / sửa chữa, chờ thực hiện',
              dotColor: 'bg-amber-400',
              badge: progressCounts.waitingRepair,
            },
            {
              value: 'in_progress',
              label: 'Đang sửa chữa',
              nativeLabel: `Đang sửa chữa (${progressCounts.inProgress})`,
              subLabel: 'Kỹ sư đang xử lý tại hiện trường',
              dotColor: 'bg-blue-500',
              badge: progressCounts.inProgress,
            },
            {
              value: 'verified',
              label: 'Đã nghiệm thu',
              nativeLabel: `Đã nghiệm thu (${progressCounts.verified})`,
              subLabel: 'Đã hoàn tất khắc phục & xác nhận sáng',
              dotColor: 'bg-emerald-500',
              badge: progressCounts.verified,
            },
          ]}
          />
        </div>
      }
      flush
    >
      <div className="px-6 pb-4 pt-4">
        <OpsTabs
          value={activeTab}
          onChange={onTabChange}
          items={[
            { key: 'all', label: 'Tất cả', count: totalCount },
            { key: 'blackout', label: 'Mất sáng hoàn toàn', count: blackoutCount },
            { key: 'offline', label: 'Sự cố IoT', count: offlineCount },
            { key: 'unknown', label: 'Cột chưa quét', count: unknownCount },
          ]}
        />
      </div>

      {activeTab === 'unknown' ? (
        unknownPanel
      ) : (
      <>
      <div ref={tableScrollRef} className="max-h-[360px] max-md:max-h-[60dvh] overflow-auto custom-scrollbar">
        <table className={`w-full text-left text-xs border-collapse ${MOBILE_CARD_TABLE}`}>
          <thead className="sticky top-0 z-10 bg-slate-50">
            <tr className="border-b border-slate-100 text-slate-500 font-semibold text-[11px]">
              <th className="py-2.5 px-6">Mã cột / tuyến</th>
              <th className="py-2.5 px-3">Hiện trạng</th>
              <th className="py-2.5 px-3">Nguồn phát hiện</th>
              <th className="py-2.5 px-6">Tiến độ xử lý</th>
            </tr>
          </thead>
          <tbody>
            {displayedFaults.length > 0 ? (
                displayedFaults.map((fault, idx) => {
                  const faultTypeStr = String(fault.fault_type || '').toLowerCase()
                  const isOffline = faultTypeStr.includes('offline') || faultTypeStr.includes('node')
                  const isVoltageAnomaly = faultTypeStr === 'voltage_anomaly'
                  const isCurrentAnomaly = faultTypeStr === 'current_anomaly'
                  const isIotHardware = faultTypeStr === 'iot_hardware_fault'
                  const isBlackout =
                    !isOffline &&
                    !isVoltageAnomaly &&
                    !isCurrentAnomaly &&
                    !isIotHardware &&
                    (faultTypeStr.includes('out') ||
                      faultTypeStr.includes('blackout') ||
                      faultTypeStr.includes('segment_outage'))

                  // Nhận diện nguồn phát hiện chuẩn xác từ Backend
                  const sourceChannel = String(fault.source_channel || '').toLowerCase()
                  const noteStr = `${fault.note || ''} ${fault.review_note || ''}`.toLowerCase()
                  const isCitizen =
                    sourceChannel.includes('citizen') ||
                    sourceChannel.includes('qr') ||
                    noteStr.includes('citizen_report') ||
                    noteStr.includes('crp-') ||
                    noteStr.includes('dân')

                  const sourceText = isCitizen
                    ? '📱 Dân quét QR'
                    : sourceChannel.includes('iot')
                    ? '⚡ Cảm biến IoT'
                    : sourceChannel.includes('field')
                    ? '📋 Khảo sát hiện trường'
                    : '🤖 Xe quét AI'

                  const rawNote = (fault.note || fault.review_note || '').trim()
                  const iotMatch = rawNote.match(/Thiết bị\s+(NODE-[\w-]+)\s+ở tủ\s+(CAB-[\w-]+)/i)

                  const primaryCode =
                    (fault.pole_id ? code(fault.pole_id) : null) ||
                    fault.origin_node_id ||
                    (iotMatch ? iotMatch[1] : fault.fault_id || '-')

                  const segmentName =
                    segmentNameMap[fault.segment_id || ''] ||
                    fault.segment_id ||
                    (fault.feeder_id || fault.cabinet_id
                      ? [fault.feeder_id, fault.cabinet_id].filter(Boolean).join(' · ')
                      : iotMatch
                      ? iotMatch[2]
                      : '-')

                  const progress = getFaultProgressInfo(fault)
                  // Sự cố Quản lý còn phải làm (phân lịch hoặc báo Admin) mới tô vàng / báo đỏ
                  const needsAction = progress.key === 'unassigned' || progress.key === 'admin_not_reported'
                  const isHighlighted = Boolean(highlightFaultId) && fault.fault_id === highlightFaultId

                  return (
                    <tr
                      key={fault.fault_id || idx}
                      data-fault-id={fault.fault_id || undefined}
                      onClick={() => onSelectFault(fault)}
                      // Trần độ trễ hiện dần: bảng dài không bắt dòng cuối (hoặc dòng được thông báo trỏ tới) chờ vài giây
                      style={{ '--i': Math.min(idx, 12) } as React.CSSProperties}
                      className={`ops-rise group cursor-pointer border-b border-[#eef2f6] transition-colors duration-150 ${
                        isHighlighted
                          ? 'bg-teal-100/80 shadow-[inset_4px_0_0_0_#0d9488] animate-pulse'
                          : `shadow-[inset_3px_0_0_transparent] hover:shadow-[inset_3px_0_0_var(--color-blue-600)] ${
                              needsAction ? 'bg-amber-50/60 hover:bg-amber-50' : 'hover:bg-teal-50/40'
                            }`
                      }`}
                      title="Bấm vào hàng để xem chi tiết sự cố"
                    >
                      <td className="py-3 px-6">
                        <span
                          className={`font-mono text-xs font-semibold px-1.5 py-0.5 rounded transition-colors ${
                            needsAction
                              ? 'bg-rose-100 text-rose-900 group-hover:bg-rose-200'
                              : 'bg-slate-100 text-slate-700 group-hover:bg-blue-50 group-hover:text-blue-700'
                          }`}
                        >
                          {primaryCode}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                          {segmentName}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {isOffline ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
                              Mất kết nối IoT
                            </span>
                          ) : isVoltageAnomaly ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-50 text-orange-700 border border-orange-200/60">
                              Bất thường điện áp
                            </span>
                          ) : isCurrentAnomaly ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-50 text-orange-700 border border-orange-200/60">
                              Bất thường dòng điện
                            </span>
                          ) : isIotHardware ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200/60">
                              Lỗi phần cứng IoT
                            </span>
                          ) : isBlackout ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200/60">
                              Mất sáng hoàn toàn
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
                              Sáng yếu / Suy giảm
                            </span>
                          )}
                          {fault.recovered_at && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                              Đã tự phục hồi
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[200px] max-md:max-w-none max-md:whitespace-normal"
                          title={
                            fault.iot_anomaly_code
                              ? iotAnomalyLabel(fault.iot_anomaly_code)
                              : fault.note || ''
                          }
                        >
                          {fault.iot_anomaly_code
                            ? iotAnomalyLabel(fault.iot_anomaly_code)
                            : fault.note ||
                              (isOffline
                                ? 'Bộ điều khiển ngắt kết nối với máy chủ'
                                : 'Cần kiểm tra điện áp & bóng')}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1 font-semibold text-slate-800">
                          <span>{sourceText}</span>
                          {fault.data_source && NON_FIELD_SOURCE_BADGES[fault.data_source] && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                              {NON_FIELD_SOURCE_BADGES[fault.data_source]}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {fault.detected_at
                            ? new Date(fault.detected_at).toLocaleDateString('vi-VN')
                            : 'Gần đây'}
                        </div>
                      </td>
                      <td className="py-3 px-6 max-md:col-span-2">
                        {needsAction ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300 whitespace-nowrap ops-ping">
                            <AlertCircle className="w-3 h-3 text-rose-600" />
                            {progress.label}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${progress.bgClass} ${progress.textClass} border ${progress.borderClass} whitespace-nowrap`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${progress.dotClass}`} />
                            {progress.label}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })
              ) : (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-xs text-slate-400">
                    Không có sự cố nào phù hợp với bộ lọc hiện tại
                  </td>
                </tr>
              )}
            </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500 max-md:flex-col max-md:items-start max-md:px-4">
        <span>
          Hiển thị <strong className="text-slate-800 tabular-nums">{displayedFaults.length}</strong> /{' '}
          <strong className="text-slate-800 tabular-nums">{faults.length}</strong> sự cố
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs border border-amber-200 bg-amber-50" />
          Hàng nền vàng là sự cố cần bạn xử lý, bấm để xem chi tiết
        </span>
      </div>
      </>
      )}
    </OpsCard>
  )
}
export default FaultsTableCard
