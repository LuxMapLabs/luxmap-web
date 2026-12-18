import React, { useState, useMemo, useEffect } from 'react'
import { matchesSearchText, normalizeSearchText } from '../../../../utils/searchText'
import { Button } from '../../../../components/Button'
import { Search, Plus, MapPin, Wrench, MapPinCheck, MapPinOff } from 'lucide-react'
import { OPTION_TONE } from '../../../../components/ops/optionTone'
import {
  type MaintenanceFilter,
  maintenanceFilterOptions,
  matchesMaintenanceFilter,
} from '../../../../utils/assets/maintenanceFilter'
import { getLocalTodayYmd } from '../../../../utils/work-schedule/scheduleRules'
import { OpsSelect } from '../../../../components/ops/OpsSelect'
import type { CabinetListItem } from '../../../../types/assets/cabinets'
import type { SegmentListItem } from '../../../../types/assets/segments'
import type { FeederListItem } from '../../../../types/assets/feeders'
import { CabinetTable } from './components/CabinetTable'
import { AddCabinetModal } from './components/AddCabinetModal'
import { EditCabinetModal } from './components/EditCabinetModal'
import { CabinetDetailModal } from './components/CabinetDetailModal'
import { ConfirmDeleteAssetModal } from '../common/ConfirmDeleteAssetModal'
import { TablePagination } from '../common/TablePagination'

export interface CabinetsTabProps {
  cabinets: CabinetListItem[]
  segments: SegmentListItem[]
  feeders?: FeederListItem[]
  isLoading?: boolean
  activeCabinetCode?: string
  onClearActiveCabinet?: () => void
  onAddCabinet: (data: CabinetListItem) => void
  onAddCabinets: (dataList: CabinetListItem[]) => void
  onUpdateCabinet: (updated: CabinetListItem) => void
  onDeleteCabinet?: (cabinetId: string) => void
  /** Bộ lọc hạn bảo dưỡng lúc mở tab (Dashboard mở sẵn "Chưa rõ hạn") */
  initialMaintenanceFilter?: MaintenanceFilter
}

const hasGeo = (cabinet: CabinetListItem) => Boolean(cabinet.location?.lat && cabinet.location?.lng)

export const CabinetsTab: React.FC<CabinetsTabProps> = ({
  cabinets,
  segments,
  feeders = [],
  isLoading = false,
  activeCabinetCode,
  onClearActiveCabinet,
  onAddCabinet,
  onAddCabinets,
  onUpdateCabinet,
  onDeleteCabinet,
  initialMaintenanceFilter = 'all',
}) => {
  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [maintenanceFilter, setMaintenanceFilter] = useState<MaintenanceFilter>(initialMaintenanceFilter)
  const today = getLocalTodayYmd()
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  // Flash highlight state
  const [flashingCabinetCode, setFlashingCabinetCode] = useState<string>('')

  // Modals state
  const [isAddCabinetModalOpen, setIsAddCabinetModalOpen] = useState(false)
  const [detailCabinet, setDetailCabinet] = useState<CabinetListItem | null>(null)
  const [editCabinet, setEditCabinet] = useState<CabinetListItem | null>(null)
  const [deleteCabinetItem, setDeleteCabinetItem] = useState<CabinetListItem | null>(null)

  const cabinetsForGeoFilter = useMemo(() => {
    const q = normalizeSearchText(searchQuery)
    return cabinets.filter((cab) => {
      if (!matchesMaintenanceFilter(cab.next_maintenance_due, maintenanceFilter, today)) return false
      if (!q) return true
      // Chỉ tìm theo thông tin đang hiển thị: mã, tên tủ, mã và tên mạch, mã IoT
      const cabFeeders = feeders.filter(
        (f) => f.cabinet?.cabinet_id === cab.cabinet_id || (f.feeder_id && cab.feeder_ids?.includes(f.feeder_id))
      )
      return matchesSearchText(q, [
        cab.external_ref,
        cab.cabinet_name,
        ...cab.iot_node_ids,
        ...cabFeeders.flatMap((f) => [f.external_ref, f.feeder_name]),
      ])
    })
  }, [cabinets, feeders, searchQuery, maintenanceFilter, today])

  const filteredCabinets = useMemo(() => {
    const list = cabinetsForGeoFilter.filter(
      (cab) => statusFilter === 'all' || (statusFilter === 'with_geo' ? hasGeo(cab) : !hasGeo(cab))
    )
    return list.sort((a, b) =>
      (a.external_ref || '').localeCompare(b.external_ref || '', undefined, { numeric: true })
    )
  }, [cabinetsForGeoFilter, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredCabinets.length / pageSize))

  const paginatedCabinets = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredCabinets.slice(start, start + pageSize)
  }, [filteredCabinets, currentPage, pageSize])

  // Trigger flash highlight and jump to appropriate page when activeCabinetCode is provided
  useEffect(() => {
    if (activeCabinetCode) {
      setFlashingCabinetCode(activeCabinetCode)

      const targetIndex = filteredCabinets.findIndex(
        (c) => c.external_ref && c.external_ref.toLowerCase() === activeCabinetCode.toLowerCase()
      )

      if (targetIndex !== -1) {
        const targetPage = Math.floor(targetIndex / pageSize) + 1
        setCurrentPage(targetPage)
      }

      const timer = setTimeout(() => {
        setFlashingCabinetCode('')
        onClearActiveCabinet?.()
      }, 2500)

      return () => clearTimeout(timer)
    }
  }, [activeCabinetCode, filteredCabinets, pageSize, onClearActiveCabinet])

  const handleSaveCabinet = (updated: CabinetListItem) => {
    onUpdateCabinet(updated)
    if (detailCabinet && detailCabinet.cabinet_id === updated.cabinet_id) {
      setDetailCabinet(updated)
    }
  }

  const geoCounts = useMemo(() => {
    let withGeo = 0
    cabinetsForGeoFilter.forEach((cab) => {
      if (hasGeo(cab)) withGeo++
    })
    return {
      all: cabinetsForGeoFilter.length,
      withGeo,
      noGeo: cabinetsForGeoFilter.length - withGeo,
    }
  }, [cabinetsForGeoFilter])

  return (
    <>
      {/* Search & Dynamic Filter Bar */}
      <div className="ops-rise relative z-20 bg-white dark:bg-slate-900 p-3 rounded-[20px] shadow-ops flex flex-wrap items-center justify-between gap-3">
        {/* Left: Filters */}
        <div className="flex flex-1 flex-wrap items-center gap-3">
          {/* Search Box */}
          <div className="flex-1 min-w-60 relative">
            <input
              type="text"
              placeholder="Tìm theo mã tủ (CAB-TL8), tên tủ, mã mạch, mã IoT..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setCurrentPage(1)
              }}
              className="w-full pl-8 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl text-xs focus:outline-none focus:border-blue-500 font-medium"
            />
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-2.5 top-2.5" />
          </div>

          {/* Filter Status */}
          <OpsSelect
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val)
              setCurrentPage(1)
            }}
            icon={<MapPin className="w-3.5 h-3.5" />}
            headerLabel="Trạng thái định vị GIS"
            headerBadge={`${filteredCabinets.length} tủ`}
            triggerClassName="min-w-[215px]"
            popoverClassName="w-68"
            options={[
              {
                value: 'all',
                label: 'Tất cả trạng thái định vị',
                subLabel: 'Hiển thị toàn bộ tủ điều khiển',
                badge: `${geoCounts.all} tủ`,
              },
              {
                value: 'with_geo',
                label: 'Đã định vị GIS',
                subLabel: 'Đã gắn tọa độ GPS trên bản đồ',
                icon: <MapPinCheck className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.emerald,
                badge: `${geoCounts.withGeo} tủ`,
              },
              {
                value: 'no_geo',
                label: 'Chưa định vị',
                subLabel: 'Thiếu tọa độ thực địa (cần cập nhật)',
                icon: <MapPinOff className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.amber,
                badge: `${geoCounts.noGeo} tủ`,
              },
            ]}
          />

          {/* Lọc theo hạn bảo dưỡng */}
          <OpsSelect
            value={maintenanceFilter}
            onChange={(val) => {
              setMaintenanceFilter(val as MaintenanceFilter)
              setCurrentPage(1)
            }}
            icon={<Wrench className="w-3.5 h-3.5" />}
            headerLabel="Hạn bảo dưỡng"
            ariaLabel="Hạn bảo dưỡng"
            triggerClassName="min-w-[190px]"
            popoverClassName="w-68"
            options={maintenanceFilterOptions(
              cabinets.map((c) => c.next_maintenance_due),
              today,
              'tủ'
            )}
          />
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="primary"
            onClick={() => setIsAddCabinetModalOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Thêm tủ điện
          </Button>
        </div>
      </div>

      {/* Cabinets Table */}
      <CabinetTable
        cabinets={paginatedCabinets}
        feeders={feeders}
        isLoading={isLoading}
        onViewDetail={(cab) => setDetailCabinet(cab)}
        flashingCabinetCode={flashingCabinetCode}
        onEdit={(cab) => setEditCabinet(cab)}
        onDelete={(cab) => setDeleteCabinetItem(cab)}
      />

      {/* Pagination Footer */}
      <TablePagination
        currentListLength={filteredCabinets.length}
        currentPage={currentPage}
        pageSize={pageSize}
        totalPages={totalPages}
        unitLabel="tủ điện"
        isLoading={isLoading}
        onPageChange={setCurrentPage}
      />

      {/* Modals for Cabinets */}
      <AddCabinetModal
        isOpen={isAddCabinetModalOpen}
        onClose={() => setIsAddCabinetModalOpen(false)}
        onAddCabinet={(data) => {
          onAddCabinet(data)
          setCurrentPage(1)
        }}
        onAddCabinets={(dataList) => {
          onAddCabinets(dataList)
          setCurrentPage(1)
        }}
        existingCount={cabinets.length}
        availableSegments={segments}
        availableCabinets={cabinets}
      />

      <CabinetDetailModal
        // Đọc từ danh sách để popup hiện mốc bảo dưỡng mới ngay sau khi ghi nhận
        cabinet={detailCabinet && (cabinets.find((c) => c.cabinet_id === detailCabinet.cabinet_id) ?? detailCabinet)}
        feeders={feeders}
        onClose={() => setDetailCabinet(null)}
      />

      <EditCabinetModal
        isOpen={!!editCabinet}
        cabinet={editCabinet}
        availableSegments={segments}
        availableCabinets={cabinets}
        onClose={() => setEditCabinet(null)}
        onSave={handleSaveCabinet}
      />

      <ConfirmDeleteAssetModal
        isOpen={!!deleteCabinetItem}
        assetTypeLabel="Tủ Điện"
        assetId={deleteCabinetItem?.cabinet_id || null}
        assetName={deleteCabinetItem?.cabinet_name || null}
        assetCode={deleteCabinetItem?.external_ref || null}
        warningMessage={
          deleteCabinetItem
            ? `Bạn có chắc chắn muốn xóa tủ điện "${deleteCabinetItem.cabinet_name || deleteCabinetItem.external_ref || '-'}" không? Nếu tủ đang cấp nguồn cho các mạch điện hoặc có thiết bị IoT gắn kèm, hệ thống sẽ từ chối xóa.`
            : undefined
        }
        onClose={() => setDeleteCabinetItem(null)}
        onConfirm={() => {
          if (deleteCabinetItem?.cabinet_id && onDeleteCabinet) {
            onDeleteCabinet(deleteCabinetItem.cabinet_id)
            setDeleteCabinetItem(null)
          }
        }}
      />
    </>
  )
}
