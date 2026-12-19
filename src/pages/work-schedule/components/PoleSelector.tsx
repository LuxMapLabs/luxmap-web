import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import React, { useState, useMemo, useEffect } from 'react'
import { useSelector } from 'react-redux'
import { toast } from 'sonner'
import {
  Search,
  CheckSquare,
  Square,
  Zap,
  MapPin,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertTriangle,
} from 'lucide-react'
import { PoleItem } from '../../../utils/work-schedule/poleUtils'
import { useRouteFaultLists } from '../../../hooks/work-schedule/useRouteFaultLists'
import { useFaultyPoles } from '../../../hooks/work-schedule/useFaultyPoles'
import type { RootState } from '../../../redux/rootReducer'
import { MANUAL_ORDER_POLE_WARN, isInspectionCandidate } from '../../../utils/work-schedule/nearbySegments'
import { BlockedPoleList } from './BlockedPoleList'
import { NearbySegmentPicker } from './NearbySegmentPicker'
import { UnlistedSelectionNotice } from './UnlistedSelectionNotice'

const POLE_FAULT_LIST_KEY = 'manual-pole-selector'

interface PoleSelectorProps {
  /** Tuyến của phiếu, tuyến chính đứng đầu */
  segmentIds: string[]
  /** Tuyến được gợi ý thêm (cùng xã với tuyến chính) */
  allowedSegmentIds: string[]
  segmentName: (segmentId: string) => string
  onSegmentIdsChange: (segmentIds: string[]) => void
  selectedPoleIds: string[]
  /** Sự cố đang chọn, để bỏ ra khi sự cố đó vừa vào phiếu khác */
  selectedFaultIds?: string[]
  onChange: (poleIds: string[], faultIds?: string[]) => void
  taskKindName?: string // 'Kiểm tra' hoặc 'Sửa chữa'
  allowEmpty?: boolean
}

const FAULT_TYPE_TEXT: Record<string, string> = {
  lamp_out: 'Mất sáng',
  lamp_dim: 'Sáng yếu',
  segment_outage: 'Mất điện cả tuyến',
  node_offline: 'Thiết bị mất kết nối',
  runtime_decline: 'Suy giảm thời gian chạy',
}
const faultTypeText = (type?: string) => (type ? FAULT_TYPE_TEXT[type] || type : 'Sự cố')

export const PoleSelector: React.FC<PoleSelectorProps> = ({
  segmentIds,
  allowedSegmentIds,
  segmentName,
  onSegmentIdsChange,
  selectedPoleIds,
  selectedFaultIds,
  onChange,
  taskKindName = 'Kiểm tra',
  allowEmpty = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('')
  const [visibleCount, setVisibleCount] = useState<number>(4)
  const code = usePoleCode()

  // Sự cố cần kiểm tra, chưa nằm trong lệnh công tác nào: mới phát hiện (detected),
  // hoặc sự cố QR đã confirmed nhưng chưa qua kiểm tra (needs_inspection, WSR-2 / WSR-7).
  // Mỗi tuyến đã chọn tải riêng; danh sách cả xã chỉ để gợi ý tuyến gần
  const {
    routeFaults: faults,
    nearbyCandidates,
    isLoading,
    error,
    refresh,
    getTakenFaultIds,
  } = useRouteFaultLists(POLE_FAULT_LIST_KEY, 'detected,confirmed', segmentIds, isInspectionCandidate)
  const faultyPoles = useFaultyPoles(segmentIds, 'inspection')
  const hasUnscheduledBlocked = faultyPoles.blocked.some((p) => p.reason.kind !== 'scheduled')

  // Cột người dân báo mà trạng thái đèn chưa là mất sáng / sáng yếu: không nằm trong số cột Dashboard đang đếm.
  // Cột chưa có GPS không có trong danh sách cột nên không kết luận được
  const unconfirmedPoleIds = new Set(
    faults
      .filter((f) => faultyPoles.isReady && f.needs_inspection && typeof f.location?.lat === 'number')
      .map((f) => f.pole_id)
      .filter((id): id is string => Boolean(id) && !faultyPoles.poleIds.has(id as string))
  )

  const segmentId = segmentIds[0] || ''
  const segmentKey = segmentIds.join(',')
  const isMultiSegment = segmentIds.length > 1

  // Reset về hiển thị 4 bóng đèn khi đổi tuyến đường hoặc thay đổi từ khóa tìm kiếm
  useEffect(() => {
    setVisibleCount(4)
  }, [segmentKey, searchTerm])

  // Ánh xạ giữa mã cột và danh sách mã sự cố đang mở trên cột (poleId -> faultIds[])
  const poleFaultMap = useMemo(() => {
    const map: Record<string, string[]> = {}
    faults.forEach((f) => {
      if (f.pole_id && f.fault_id) {
        if (!map[f.pole_id]) {
          map[f.pole_id] = []
        }
        if (!map[f.pole_id].includes(f.fault_id)) {
          map[f.pole_id].push(f.fault_id)
        }
      }
    })
    return map
  }, [faults])

  const storePoles = useSelector((state: RootState) => state.assets.poles)

  // Lấy danh sách các cột đèn ĐANG CÓ SỰ CỐ trên tuyến (mỗi cột lấy sự cố đầu tiên, thông số đọc từ assets.poles)
  const poles: PoleItem[] = useMemo(() => {
    const byPole = new Map<string, PoleItem>()
    faults.forEach((f) => {
      if (!f.pole_id || byPole.has(f.pole_id)) return
      const assetPole = storePoles.find((p) => p.pole_id === f.pole_id)
      const fixture = assetPole?.active_fixture || assetPole?.active_fixtures?.[0]
      // Gom theo tuyến của sự cố để cột đứng đúng nhóm tuyến đã chọn
      const poleSegmentId = f.segment_id || assetPole?.segment_id || segmentId
      byPole.set(f.pole_id, {
        poleId: f.pole_id,
        segmentId: poleSegmentId,
        faultType: f.fault_type,
        lampWatt: typeof fixture?.lamp_watt === 'number' ? fixture.lamp_watt : null,
        atlas: f.note?.trim() || assetPole?.note || `${code(f.pole_id)} (${segmentName(poleSegmentId) || '-'})`,
      })
    })
    return [...byPole.values()]
  }, [faults, segmentId, segmentName, storePoles, code])

  // Sự cố chọn sẵn vừa vào phiếu khác: bỏ ra cùng cột của nó, giữ lại thì máy chủ từ chối cả phiếu
  useEffect(() => {
    if (!selectedFaultIds) return
    const taken = getTakenFaultIds(selectedFaultIds)
    if (taken.length === 0) return
    const faultIds = selectedFaultIds.filter((id) => !taken.includes(id))
    onChange(
      selectedPoleIds.filter((pid) => (poleFaultMap[pid] || []).some((id) => faultIds.includes(id))),
      faultIds
    )
    toast.info(`Đã bỏ ${taken.length} sự cố vừa được đưa vào phiếu khác.`)
  }, [getTakenFaultIds, selectedFaultIds, selectedPoleIds, poleFaultMap, onChange])
  // Sự cố của cả tuyến (mất điện cả tuyến) không gắn cột nào: chọn thẳng sự cố, không qua cột
  const segmentFaults = faults.filter((f) => !f.pole_id && f.fault_id)
  const selectedSegmentFaultIds = segmentFaults
    .map((f) => f.fault_id as string)
    .filter((id) => selectedFaultIds?.includes(id))

  const listedPoleIds = new Set(poles.map((p) => p.poleId))
  const listedFaultIds = new Set(faults.map((f) => f.fault_id))
  const isListReady = !isLoading && !error
  const unlistedPoleIds = isListReady ? selectedPoleIds.filter((id) => !listedPoleIds.has(id)) : []
  const unlistedFaultIds = isListReady ? (selectedFaultIds ?? []).filter((id) => !listedFaultIds.has(id)) : []

  const handleAddSegment = (id: string) => onSegmentIdsChange([...segmentIds, id])

  // Bỏ tuyến thì bỏ luôn các cột đã chọn trên tuyến đó
  const handleRemoveSegment = (id: string) => {
    onSegmentIdsChange(segmentIds.filter((s) => s !== id))
    const dropped = new Set(poles.filter((p) => p.segmentId === id).map((p) => p.poleId))
    const droppedFaults = new Set(segmentFaults.filter((f) => f.segment_id === id).map((f) => f.fault_id))
    emitChange(
      selectedPoleIds.filter((pid) => !dropped.has(pid)),
      selectedSegmentFaultIds.filter((fid) => !droppedFaults.has(fid))
    )
  }

  // Lọc theo từ khóa tìm kiếm
  const filteredPoles = useMemo(() => {
    if (!searchTerm.trim()) return poles
    const q = searchTerm.toLowerCase().trim()
    return poles.filter(
      (p) =>
        p.poleId.toLowerCase().includes(q) ||
        code(p.poleId).toLowerCase().includes(q) ||
        p.atlas.toLowerCase().includes(q) ||
        faultTypeText(p.faultType).toLowerCase().includes(q)
    )
  }, [poles, searchTerm, code])

  // Lấy danh sách cột đèn được hiển thị theo phân trang visibleCount
  const displayedPoles = useMemo(() => {
    return filteredPoles.slice(0, visibleCount)
  }, [filteredPoles, visibleCount])

  // Helper kích hoạt onChange với cả poleIds và faultIds tương ứng; sự cố cả tuyến đang chọn thì giữ nguyên
  const emitChange = (newPoleIds: string[], segmentFaultIds = selectedSegmentFaultIds) => {
    const correspondingFaultIds = Array.from(
      new Set([...segmentFaultIds, ...newPoleIds.flatMap((pid) => poleFaultMap[pid] || [])])
    )
    onChange(newPoleIds, correspondingFaultIds)
  }

  // Xử lý chọn / bỏ chọn một cột
  const handleTogglePole = (poleId: string) => {
    if (selectedPoleIds.includes(poleId)) {
      emitChange(selectedPoleIds.filter((id) => id !== poleId))
    } else {
      emitChange([...selectedPoleIds, poleId])
    }
  }

  const handleToggleSegmentFault = (faultId: string) =>
    emitChange(
      selectedPoleIds,
      selectedSegmentFaultIds.includes(faultId)
        ? selectedSegmentFaultIds.filter((id) => id !== faultId)
        : [...selectedSegmentFaultIds, faultId]
    )

  // Chọn tất cả cột đang hiển thị
  const handleSelectAll = () => {
    const allFilteredIds = filteredPoles.map((p) => p.poleId)
    const newSelected = Array.from(new Set([...selectedPoleIds, ...allFilteredIds]))
    emitChange(newSelected)
  }

  // Bỏ chọn tất cả
  const handleDeselectAll = () => {
    emitChange([])
  }

  const isAllSelected =
    filteredPoles.length > 0 && filteredPoles.every((p) => selectedPoleIds.includes(p.poleId))

  return (
    <div className="@container flex flex-col gap-2 p-3.5 bg-blue-50/40 border border-blue-200/80 rounded-2xl animate-in fade-in duration-200">
      {/* Header khu vực chọn cột */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Zap className="w-4 h-4 text-blue-600" />
          <label className="text-xs font-black text-slate-900">
            {allowEmpty ? `Cột đèn trọng tâm cần ${taskKindName} (Tùy chọn):` : `Chỉ định cột đèn cần ${taskKindName} (*):`}
          </label>
          <span className="text-[11px] font-bold text-blue-700 bg-blue-100/90 px-2 py-0.5 rounded-full ml-1">
            {error
              ? 'Chưa tải được sự cố'
              : poles.length === 0 && segmentFaults.length > 0
              ? `Đã chọn ${selectedSegmentFaultIds.length} / ${segmentFaults.length} sự cố cả tuyến`
              : poles.length === 0
              ? 'Không có sự cố tồn đọng'
              : allowEmpty && selectedPoleIds.length === 0
              ? 'Kiểm tra toàn tuyến'
              : `Đã chọn ${selectedPoleIds.length} / ${poles.length} cột có sự cố`}
          </span>
        </div>

        {/* Nút thao tác nhanh Chọn tất cả / Bỏ chọn */}
        {filteredPoles.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={isAllSelected ? handleDeselectAll : handleSelectAll}
              className="px-2.5 py-1 text-[11px] font-extrabold text-blue-700 hover:text-blue-900 bg-white hover:bg-blue-100/70 border border-blue-200 rounded-lg transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-2xs"
            >
              {isAllSelected ? (
                <>
                  <Square className="w-3 h-3 text-blue-600" />
                  <span>Bỏ chọn</span>
                </>
              ) : (
                <>
                  <CheckSquare className="w-3 h-3 text-blue-600" />
                  <span>Chọn tất cả ({filteredPoles.length})</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Tuyến của phiếu và gợi ý tuyến gần đó */}
      <div hidden={isLoading}>
        <NearbySegmentPicker
          candidates={nearbyCandidates}
          segmentIds={segmentIds}
          allowedSegmentIds={allowedSegmentIds}
          segmentName={segmentName}
          onAdd={handleAddSegment}
          onRemove={handleRemoveSegment}
        />
      </div>

      {/* Trạng thái đang tải */}
      {isLoading && (
        <div className="py-4 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Đang kiểm tra dữ liệu sự cố...</span>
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
            onClick={() => {
              refresh()
              faultyPoles.refresh()
            }}
            className="text-[11px] font-bold text-amber-900 underline hover:no-underline cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Cột đang chọn nhưng không có trong danh sách: không có thẻ để bấm bỏ chọn */}
      {unlistedPoleIds.length > 0 && (
        <UnlistedSelectionNotice
          text={`${unlistedPoleIds.length} cột đang chọn không có trong danh sách này.`}
          onClear={() => emitChange(selectedPoleIds.filter((id) => listedPoleIds.has(id)))}
        />
      )}

      {unlistedPoleIds.length === 0 && unlistedFaultIds.length > 0 && (
        <UnlistedSelectionNotice
          text={`${unlistedFaultIds.length} sự cố đang chọn không có trong danh sách này.`}
          onClear={() => emitChange(selectedPoleIds)}
        />
      )}

      {/* Sự cố của cả tuyến: không có cột để chọn nên có thẻ riêng */}
      {!isLoading &&
        segmentFaults.map((f) => {
          const faultId = f.fault_id as string
          const isSelected = selectedSegmentFaultIds.includes(faultId)
          return (
            <button
              key={faultId}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleToggleSegmentFault(faultId)}
              className={`flex items-center gap-2 rounded-xl border p-2.5 text-left text-xs transition-all duration-150 cursor-pointer ${
                isSelected
                  ? 'bg-blue-50/80 border-blue-500 text-blue-950 ring-1 ring-blue-500 shadow-2xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
              }`}
            >
              {isSelected ? (
                <CheckSquare className="w-4 h-4 shrink-0 text-blue-600 fill-blue-50" />
              ) : (
                <Square className="w-4 h-4 shrink-0 text-blue-600" />
              )}
              <span className="min-w-0">
                <span className="block truncate font-bold text-slate-900">{faultTypeText(f.fault_type)}</span>
                <span className="block truncate text-[11px] text-slate-500">
                  {segmentName(f.segment_id || segmentId)} · sự cố của cả tuyến, không gắn cột
                </span>
              </span>
            </button>
          )
        })}

      {/* Tuyến đường không có sự cố nào tồn đọng chưa giao việc */}
      {!isLoading && !error && faults.length === 0 && (
        <div className="py-4 px-3 text-center rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-800 flex flex-col items-center gap-1.5 animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 text-blue-600" />
          <span className="font-extrabold text-emerald-950 text-xs">
            {hasUnscheduledBlocked
              ? 'Không có cột nào chọn được cho phiếu kiểm tra.'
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

      {/* Thanh tìm kiếm nhanh mã cột / vị trí */}
      {!isLoading && poles.length > 4 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-blue-600 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={`Tìm mã cột (VD: POLE-001...) hoặc địa chỉ mốc...`}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder:text-slate-400"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="text-[10px] text-slate-400 hover:text-slate-600 absolute right-2.5 top-1/2 -translate-y-1/2 px-1 rounded cursor-pointer"
            >
              Xóa
            </button>
          )}
        </div>
      )}

      {/* Danh sách lưới cột đèn: Chỉ hiển thị các cột có sự cố */}
      {!isLoading && poles.length > 0 && (
        <div className="grid grid-cols-1 @min-[560px]:grid-cols-2 gap-2 p-0.5">
          {displayedPoles.map((pole, index) => {
            const isSelected = selectedPoleIds.includes(pole.poleId)
            // Nhiều tuyến: tiêu đề tuyến trước cột đầu tiên của mỗi tuyến
            const showSegmentHeader = isMultiSegment && pole.segmentId !== displayedPoles[index - 1]?.segmentId

            return (
              <React.Fragment key={pole.poleId}>
              {showSegmentHeader && (
                <div className="col-span-full text-[11px] font-black text-teal-800 flex items-center gap-1 pt-1">
                  <MapPin className="w-3 h-3 text-blue-600" />
                  {segmentName(pole.segmentId)}
                  <span className="font-medium text-slate-500">· {filteredPoles.filter((p) => p.segmentId === pole.segmentId).length} cột</span>
                </div>
              )}
              <div
                onClick={() => handleTogglePole(pole.poleId)}
                className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-all duration-150 flex items-start gap-2 select-none ${
                  isSelected
                    ? 'bg-blue-50/80 border-blue-500 text-blue-950 ring-1 ring-blue-500 shadow-2xs font-semibold'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                {/* Checkbox Icon */}
                <div className="mt-0.5 shrink-0">
                  {isSelected ? (
                    <CheckSquare className="w-4 h-4 text-blue-600 fill-blue-50" />
                  ) : (
                    <Square className="w-4 h-4 text-blue-600" />
                  )}
                </div>

                {/* Thông tin cột */}
                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <div className="flex flex-col items-start gap-1.5">
                    <span title={code(pole.poleId)} className="max-w-full truncate whitespace-nowrap font-mono font-bold text-xs text-slate-900">
                      {code(pole.poleId)}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {faultTypeText(pole.faultType)}
                      {pole.lampWatt != null ? ` · ${pole.lampWatt}W` : ''}
                    </span>
                    {unconfirmedPoleIds.has(pole.poleId) && (
                      <span className="shrink-0 whitespace-nowrap text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                        Dân báo, chưa khảo sát xác nhận
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                    <MapPin className="w-2.5 h-2.5 text-blue-600 shrink-0" />
                    <span className="truncate">{pole.atlas}</span>
                  </div>
                </div>
              </div>
              </React.Fragment>
            )
          })}

          {filteredPoles.length === 0 && (
            <div className="col-span-full py-4 text-center text-xs text-slate-400 italic">
              Không tìm thấy cột đèn nào khớp với từ khóa "{searchTerm}".
            </div>
          )}
        </div>
      )}

      {/* Nút Xem thêm 4 cột / Thu gọn nhỏ gọn */}
      {!isLoading && filteredPoles.length > 4 && (
        <div className="flex items-center justify-between px-1 pt-1 border-t border-blue-200/60">
          <span className="text-[11px] font-medium text-slate-500">
            Hiển thị <strong>{Math.min(visibleCount, filteredPoles.length)}</strong> / {filteredPoles.length} cột đèn có sự cố
          </span>

          <div className="flex items-center gap-1.5">
            {visibleCount > 4 && (
              <button
                type="button"
                onClick={() => setVisibleCount(4)}
                className="px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-2xs"
                title="Thu gọn lại 4 cột ban đầu"
              >
                <ChevronUp className="w-3 h-3 text-blue-600" />
                <span>Thu gọn</span>
              </button>
            )}

            {visibleCount < filteredPoles.length && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 4)}
                className="px-2.5 py-1 text-[11px] font-extrabold text-blue-700 hover:text-blue-900 bg-white hover:bg-blue-100/80 border border-blue-200 rounded-lg transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-2xs"
              >
                <span>Xem thêm 4 cột</span>
                <ChevronDown className="w-3 h-3 text-blue-600" />
              </button>
            )}
          </div>
        </div>
      )}

      <BlockedPoleList data={faultyPoles} phase="inspection" segmentName={isMultiSegment ? segmentName : undefined} />

      {/* Hiển thị số lượng cột đã chọn */}
      {selectedPoleIds.length > 0 && (
        <div className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span className="truncate">
            Đã chỉ định: <strong>{selectedPoleIds.map(code).join(', ')}</strong>
          </span>
        </div>
      )}

      {/* Cảnh báo mềm cho phiếu thủ công lớn, không chặn tạo */}
      {selectedPoleIds.length > MANUAL_ORDER_POLE_WARN && (
        <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>
            Phiếu lớn: {selectedPoleIds.length} cột, một ca đêm có thể không đủ. Cân nhắc tách phiếu.
          </span>
        </div>
      )}
    </div>
  )
}

export default PoleSelector
