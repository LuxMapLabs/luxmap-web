import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React, { useState, useEffect, useMemo } from 'react'
import { useSelector } from 'react-redux'
import { toast } from 'sonner'
import {
  Wrench,
  AlertTriangle,
  CheckSquare,
  Square,
  Search,
  CheckCircle2,
  Loader2,
  RefreshCw,
  MapPin,
} from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import { useRouteFaultLists } from '../../../hooks/work-schedule/useRouteFaultLists'
import { useFaultyPoles } from '../../../hooks/work-schedule/useFaultyPoles'
import { severityLabel } from '../../../utils/citizen-report/citizenReviewFormat'
import type { FaultItem } from '../../../types/faults/faults'
import { MANUAL_ORDER_POLE_WARN, isRepairCandidate } from '../../../utils/work-schedule/nearbySegments'
import { BlockedPoleList } from './BlockedPoleList'
import { NearbySegmentPicker } from './NearbySegmentPicker'
import { UnlistedSelectionNotice } from './UnlistedSelectionNotice'

interface FaultSelectorProps {
  /** Tuyến của phiếu, tuyến chính đứng đầu */
  segmentIds: string[]
  /** Tuyến được gợi ý thêm (cùng xã với tuyến chính) */
  allowedSegmentIds: string[]
  segmentName: (segmentId: string) => string
  onSegmentIdsChange: (segmentIds: string[]) => void
  selectedFaultIds: string[]
  onChange: (faultIds: string[]) => void
}

const FAULT_TYPE_LABELS: Record<string, string> = {
  lamp_out: 'Mất sáng',
  lamp_dim: 'Sáng yếu',
  segment_outage: 'Mất điện toàn tuyến',
  node_offline: 'Mất kết nối bộ điều khiển',
  runtime_decline: 'Suy giảm hiệu suất chiếu sáng',
}

/**
 * Kỹ sư chỉ có nút "Có sự cố", backend lưu thành `lamp_out`: hiện đúng điều kỹ sư đã báo thay vì kết luận mất sáng.
 * Báo cáo của người dân cũng là `field_report` nhưng `reported_by` là Quản lý đã duyệt, nên phải xét theo người báo.
 */
const faultLabel = (fault: FaultItem, engineerIds: Set<string>): string => {
  const type = fault.fault_type || ''
  const isEngineerReport =
    fault.source_channel === 'field_report' && Boolean(fault.reported_by) && engineerIds.has(fault.reported_by as string)
  if (type === 'lamp_out' && isEngineerReport) return 'Có sự cố'
  return FAULT_TYPE_LABELS[type] || type || '-'
}

const SEVERITY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  critical: { bg: 'bg-rose-100', text: 'text-rose-800', border: 'border-rose-300' },
  high: { bg: 'bg-orange-100', text: 'text-orange-800', border: 'border-orange-300' },
  medium: { bg: 'bg-amber-100', text: 'text-amber-800', border: 'border-amber-300' },
  low: { bg: 'bg-blue-100', text: 'text-blue-800', border: 'border-blue-300' },
}
const FAULT_LIST_KEY = 'manual-fault-selector'
const SEVERITY_UNKNOWN_COLOR = { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-300' }

export const FaultSelector: React.FC<FaultSelectorProps> = ({
  segmentIds,
  allowedSegmentIds,
  segmentName,
  onSegmentIdsChange,
  selectedFaultIds,
  onChange,
}) => {
  const code = usePoleCode()
  const engineers = useSelector((state: RootState) => state.workSchedule.assignees)
  const engineerIds = useMemo(() => new Set(engineers.map((e) => e.user_id || '')), [engineers])
  const [searchTerm, setSearchTerm] = useState('')

  // Sự cố chọn được: chưa vào lệnh công tác nào, không còn chờ kiểm tra
  // (sự cố QR chưa qua kiểm tra mà tạo phiếu sửa sẽ bị 409 INSPECTION_REQUIRED, WSR-2).
  // Mỗi tuyến đã chọn tải riêng; danh sách cả xã chỉ để gợi ý tuyến gần
  const {
    routeFaults: faults,
    nearbyCandidates,
    isLoading,
    error,
    refresh,
    getTakenFaultIds,
  } = useRouteFaultLists(FAULT_LIST_KEY, 'confirmed,in_progress', segmentIds, isRepairCandidate)
  const faultyPoles = useFaultyPoles(segmentIds, 'repair')
  const hasUnscheduledBlocked = faultyPoles.blocked.some((p) => p.reason.kind !== 'scheduled')
  const fetchFaults = () => {
    refresh()
    faultyPoles.refresh()
  }

  const segmentId = segmentIds[0] || ''
  const prevSegmentIdRef = React.useRef(segmentId)

  useEffect(() => {
    if (prevSegmentIdRef.current && prevSegmentIdRef.current !== segmentId) {
      onChange([]) // Chỉ reset lựa chọn khi người dùng thực sự đổi sang tuyến khác
    }
    prevSegmentIdRef.current = segmentId
  }, [segmentId])

  // Sự cố chọn sẵn vừa vào phiếu khác: bỏ ra, giữ lại thì máy chủ từ chối cả phiếu
  useEffect(() => {
    const taken = getTakenFaultIds(selectedFaultIds)
    if (taken.length === 0) return
    onChange(selectedFaultIds.filter((id) => !taken.includes(id)))
    toast.info(`Đã bỏ ${taken.length} sự cố vừa được đưa vào phiếu khác.`)
  }, [getTakenFaultIds, selectedFaultIds, onChange])
  const listedIds = new Set(faults.map((f) => f.fault_id))
  const unlistedIds = isLoading || error ? [] : selectedFaultIds.filter((id) => !listedIds.has(id))

  const handleAddSegment = (id: string) => onSegmentIdsChange([...segmentIds, id])

  // Bỏ tuyến thì bỏ luôn các sự cố đã chọn trên tuyến đó
  const handleRemoveSegment = (id: string) => {
    onSegmentIdsChange(segmentIds.filter((s) => s !== id))
    const dropped = new Set(faults.filter((f) => f.segment_id === id).map((f) => f.fault_id))
    onChange(selectedFaultIds.filter((fid) => !dropped.has(fid)))
  }

  const isMultiSegment = segmentIds.length > 1
  const selectedPoleCount = useMemo(
    () => new Set(faults.filter((f) => f.fault_id && f.pole_id && selectedFaultIds.includes(f.fault_id)).map((f) => f.pole_id)).size,
    [faults, selectedFaultIds]
  )

  const filteredFaults = useMemo(() => {
    if (!searchTerm.trim()) return faults
    const q = searchTerm.toLowerCase().trim()
    return faults.filter((f) => {
      const idMatch = f.fault_id?.toLowerCase().includes(q)
      const poleMatch =
        f.pole_id?.toLowerCase().includes(q) ||
        (f.pole_id ? code(f.pole_id).toLowerCase().includes(q) : false)
      const typeMatch = f.fault_type?.toLowerCase().includes(q)
      const noteMatch = f.note?.toLowerCase().includes(q)
      return idMatch || poleMatch || typeMatch || noteMatch
    })
  }, [faults, searchTerm, code])

  const handleToggleFault = (faultId: string) => {
    if (selectedFaultIds.includes(faultId)) {
      onChange(selectedFaultIds.filter((id) => id !== faultId))
    } else {
      onChange([...selectedFaultIds, faultId])
    }
  }

  const handleSelectAll = () => {
    const allIds = filteredFaults
      .map((f) => f.fault_id)
      .filter((id): id is string => Boolean(id))
    onChange(Array.from(new Set([...selectedFaultIds, ...allIds])))
  }

  const handleDeselectAll = () => {
    onChange([])
  }

  const isAllSelected =
    filteredFaults.length > 0 &&
    filteredFaults.every((f) => f.fault_id && selectedFaultIds.includes(f.fault_id))

  return (
    <div className="@container flex flex-col gap-2 p-3.5 bg-emerald-50/40 border border-emerald-200/80 rounded-2xl animate-in fade-in duration-200">
      {/* Header khu vực chọn sự cố */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Wrench className="w-4 h-4 text-blue-600" />
          <label className="text-xs font-black text-slate-900">
            Chỉ định sự cố cần Sửa chữa (*):
          </label>
          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/90 px-2 py-0.5 rounded-full ml-1">
            Đã chọn {selectedFaultIds.length} / {faults.length} sự cố
          </span>
        </div>

        {faults.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={isAllSelected ? handleDeselectAll : handleSelectAll}
              className="px-2.5 py-1 text-[11px] font-extrabold text-emerald-700 hover:text-emerald-900 bg-white hover:bg-emerald-100/70 border border-emerald-200 rounded-lg transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-2xs"
            >
              {isAllSelected ? (
                <>
                  <Square className="w-3 h-3 text-blue-600" /> Bỏ chọn
                </>
              ) : (
                <>
                  <CheckSquare className="w-3 h-3 text-blue-600" /> Chọn tất cả
                </>
              )}
            </button>
            <button
              type="button"
              onClick={fetchFaults}
              title="Tải lại danh sách sự cố"
              className="p-1 text-slate-500 hover:text-emerald-700 bg-white border border-emerald-200 rounded-lg transition"
            >
              <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Tuyến của phiếu và gợi ý tuyến gần đó */}
      <div hidden={isLoading || Boolean(error)}>
        <NearbySegmentPicker
          candidates={nearbyCandidates}
          segmentIds={segmentIds}
          allowedSegmentIds={allowedSegmentIds}
          segmentName={segmentName}
          onAdd={handleAddSegment}
          onRemove={handleRemoveSegment}
        />
      </div>

      {/* Trạng thái Loading */}
      {isLoading && (
        <div className="flex items-center justify-center p-6 gap-2 text-xs font-semibold text-emerald-700 bg-white rounded-xl border border-emerald-100">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          Đang tải danh sách sự cố...
        </div>
      )}

      {/* Trạng thái Lỗi */}
      {!isLoading && error && (
        <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchFaults}
            className="text-[11px] font-bold text-amber-900 underline hover:no-underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Trạng thái Tuyến không còn sự cố chưa giao việc */}
      {!isLoading && !error && faults.length === 0 && (
        <div className="py-4 px-3 text-center rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-800 flex flex-col items-center gap-1.5 animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 text-blue-600" />
          <span className="font-extrabold text-emerald-950 text-xs">
            {hasUnscheduledBlocked
              ? 'Không có sự cố nào chọn được cho phiếu sửa chữa.'
              : isMultiSegment
              ? 'Toàn bộ sự cố trên các tuyến đã chọn đều đã được lên lịch xử lý.'
              : 'Toàn bộ sự cố trên tuyến này đều đã được lên lịch xử lý.'}
          </span>
          {!hasUnscheduledBlocked && (
            <span className="text-[11px] text-emerald-700">
              Hiện không còn sự cố nào tồn đọng cần giao việc.
            </span>
          )}
        </div>
      )}

      {/* Sự cố đang chọn nhưng không có trong danh sách: không có thẻ để bấm bỏ chọn */}
      {unlistedIds.length > 0 && (
        <UnlistedSelectionNotice
          text={`${unlistedIds.length} sự cố đang chọn không có trong danh sách này.`}
          onClear={() => onChange(selectedFaultIds.filter((id) => listedIds.has(id)))}
        />
      )}

      {/* Ô tìm kiếm khi có nhiều sự cố */}
      {!isLoading && faults.length > 3 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-blue-600" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo mã sự cố, mã cột POLE-..."
            className="w-full pl-8 pr-3 py-1.5 bg-white border border-emerald-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
          />
        </div>
      )}

      {/* Danh sách thẻ sự cố */}
      {!isLoading && faults.length > 0 && (
        <div className="grid grid-cols-1 @min-[560px]:grid-cols-2 gap-2 max-h-56 overflow-y-auto custom-scrollbar pr-0.5">
          {filteredFaults.map((f, index) => {
            const fid = f.fault_id || ''
            const isSelected = selectedFaultIds.includes(fid)
            const sevColor = (f.severity && SEVERITY_COLORS[f.severity]) || SEVERITY_UNKNOWN_COLOR
            // Nhiều tuyến: tiêu đề tuyến trước sự cố đầu tiên của mỗi tuyến
            const showSegmentHeader =
              isMultiSegment && Boolean(f.segment_id) && f.segment_id !== filteredFaults[index - 1]?.segment_id

            return (
              <React.Fragment key={fid}>
              {showSegmentHeader && (
                <div className="col-span-full text-[11px] font-black text-teal-800 flex items-center gap-1 pt-1">
                  <MapPin className="w-3 h-3 text-blue-600" />
                  {segmentName(f.segment_id || '')}
                  <span className="font-medium text-slate-500">· {filteredFaults.filter((item) => item.segment_id === f.segment_id).length} sự cố</span>
                </div>
              )}
              <div
                onClick={() => handleToggleFault(fid)}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 select-none ${
                  isSelected
                    ? 'bg-emerald-50/90 border-emerald-500 shadow-xs ring-1 ring-emerald-500'
                    : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/30'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {isSelected ? (
                    <CheckCircle2 className="w-4 h-4 text-blue-600 fill-emerald-100" />
                  ) : (
                    <div className="w-4 h-4 rounded-full border border-slate-300 bg-slate-50" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span title={f.pole_id ? code(f.pole_id) : fid} className="w-full whitespace-nowrap text-xs font-bold text-slate-900 truncate">
                      {f.pole_id ? `Cột ${code(f.pole_id)}` : fid}
                    </span>
                    <span
                      className={`shrink-0 whitespace-nowrap text-[9px] font-black uppercase px-1.5 py-0.2 rounded-md border ${sevColor.bg} ${sevColor.text} ${sevColor.border}`}
                    >
                      {severityLabel(f.severity)}
                    </span>
                  </div>

                  <p className="text-[11px] font-bold text-emerald-800 mt-0.5 truncate">
                    {faultLabel(f, engineerIds)}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 mt-1">
                    <span className="max-w-full truncate whitespace-nowrap font-mono" title={fid}>{fid}</span>
                    <span className="shrink-0 whitespace-nowrap font-semibold text-emerald-700 bg-emerald-100/60 px-1 rounded">
                      {f.fault_status === 'in_progress' ? 'Đang xử lý' : 'Đã xác nhận'}
                    </span>
                  </div>
                </div>
              </div>
              </React.Fragment>
            )
          })}
        </div>
      )}

      <BlockedPoleList data={faultyPoles} phase="repair" segmentName={isMultiSegment ? segmentName : undefined} />

      {/* Cảnh báo mềm cho phiếu thủ công lớn, không chặn tạo */}
      {selectedPoleCount > MANUAL_ORDER_POLE_WARN && (
        <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>
            Phiếu lớn: {selectedPoleCount} cột, một ca đêm có thể không đủ. Cân nhắc tách phiếu.
          </span>
        </div>
      )}
    </div>
  )
}

export default FaultSelector
