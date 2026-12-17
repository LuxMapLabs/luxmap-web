import React, { useState, useMemo } from 'react'
import { matchesSearchText, normalizeSearchText } from '../../../../utils/searchText'
import { useSelector } from 'react-redux'
import type { RootState } from '../../../../redux/store'
import { isManager } from '../../../../utils/roleUtils'
import { Button } from '../../../../components/Button'
import { FeederHistoryModal } from '../../../../components/FeederHistoryModal'
import { Search, Plus, Zap } from 'lucide-react'
import { OpsSelect } from '../../../../components/ops/OpsSelect'
import { findByIdOrRef } from '../../../../utils/assets/findByIdOrRef'
import type { FeederListItem, CreateFeederRequest, UpdateFeederRequest } from '../../../../types/assets/feeders'
import type { CabinetListItem } from '../../../../types/assets/cabinets'
import type { PoleListItem } from '../../../../types/assets/poles'
import type { SegmentListItem } from '../../../../types/assets/segments'
import { FeederTable } from './components/FeederTable'
import { AddFeederModal } from './components/AddFeederModal'
import { EditFeederModal } from './components/EditFeederModal'
import { FeederDetailModal } from './components/FeederDetailModal'
import { ConfirmDeleteAssetModal } from '../common/ConfirmDeleteAssetModal'
import { TablePagination } from '../common/TablePagination'

/** Giá trị bộ lọc tủ cho các mạch chưa gắn tủ */
const UNASSIGNED = '__unassigned__'

export interface FeedersTabProps {
  feeders: FeederListItem[]
  cabinets: CabinetListItem[]
  poles: PoleListItem[]
  /** Để hiện mã tuyến (external_ref) trong popup chi tiết mạch */
  segments?: SegmentListItem[]
  isLoading?: boolean
  onAddFeeder: (data: CreateFeederRequest) => void
  onUpdateFeeder: (feederId: string, data: UpdateFeederRequest) => void
  onDeleteFeeder: (feederId: string) => void
}

export const FeedersTab: React.FC<FeedersTabProps> = ({
  feeders,
  cabinets,
  poles,
  segments = [],
  isLoading = false,
  onAddFeeder,
  onUpdateFeeder,
  onDeleteFeeder,
}) => {
  const [searchQuery, setSearchQuery] = useState('')
  const [cabinetFilter, setCabinetFilter] = useState('all')
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  const userRole = useSelector((state: RootState) => state.auth?.user?.role)
  const canViewHistory = isManager(userRole)

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [detailFeeder, setDetailFeeder] = useState<FeederListItem | null>(null)
  const [editFeeder, setEditFeeder] = useState<FeederListItem | null>(null)
  const [deleteFeederItem, setDeleteFeederItem] = useState<FeederListItem | null>(null)
  const [historyFeeder, setHistoryFeeder] = useState<FeederListItem | null>(null)

  // Filtered Feeders, sắp theo mã mạch để các mạch cùng tủ nằm cạnh nhau
  const filteredFeeders = useMemo(() => {
    const q = normalizeSearchText(searchQuery)
    return feeders
      .filter((f) => {
        if (cabinetFilter === 'all') return true
        if (cabinetFilter === UNASSIGNED) return !f.cabinet?.cabinet_id
        return f.cabinet?.cabinet_id === cabinetFilter
      })
      .filter((f) => {
        const cabRef = findByIdOrRef(cabinets, (c) => c.cabinet_id, f.cabinet?.cabinet_id)?.external_ref || ''
        // Chỉ tìm theo thông tin đang hiển thị, không tìm theo mã nội bộ
        return matchesSearchText(q, [f.external_ref, f.feeder_name, f.cabinet?.cabinet_name, cabRef, f.node_id])
      })
      .sort((a, b) =>
        (a.external_ref || a.feeder_id || '').localeCompare(b.external_ref || b.feeder_id || '', undefined, { numeric: true })
      )
  }, [feeders, cabinets, searchQuery, cabinetFilter])

  // Lựa chọn của bộ lọc tủ: các tủ đang có mạch, thêm "Chưa gắn tủ" khi có mạch chưa gắn
  const cabinetOptions = useMemo(() => {
    const counts = new Map<string, number>()
    let unassigned = 0
    feeders.forEach((f) => {
      const id = f.cabinet?.cabinet_id
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
      else unassigned++
    })
    const options = [...counts.entries()]
      .map(([id, count]) => {
        const cab = findByIdOrRef(cabinets, (c) => c.cabinet_id, id)
        return { value: id, label: cab?.external_ref || cab?.cabinet_name || '-', subLabel: cab?.cabinet_name || undefined, badge: `${count} mạch` }
      })
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
    if (unassigned > 0) {
      options.push({ value: UNASSIGNED, label: 'Chưa gắn tủ', subLabel: 'Mạch chưa có tủ cấp nguồn', badge: `${unassigned} mạch` })
    }
    return options
  }, [feeders, cabinets])

  const totalPages = Math.max(1, Math.ceil(filteredFeeders.length / pageSize))

  const paginatedFeeders = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredFeeders.slice(start, start + pageSize)
  }, [filteredFeeders, currentPage, pageSize])

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* Action Toolbar */}
      <div className="ops-rise relative z-20 bg-white dark:bg-slate-900 p-3 rounded-[20px] shadow-ops flex flex-wrap items-center justify-between gap-3">
        {/* Search Box - Chiều dài co giãn giống tab Bóng đèn */}
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="flex-1 min-w-60 relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setCurrentPage(1)
              }}
              placeholder="Tìm theo mã lộ, tên mạch, mã tủ, tên tủ, mã IoT..."
              className="w-full pl-8 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl text-xs focus:outline-none focus:border-[#1f3864] dark:focus:border-blue-500 font-medium transition"
            />
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-2.5 top-2.5" />
          </div>

          <OpsSelect
            value={cabinetFilter}
            onChange={(val) => {
              setCabinetFilter(val)
              setCurrentPage(1)
            }}
            icon={<Zap className="w-3.5 h-3.5" />}
            headerLabel="Lọc theo tủ điện"
            headerBadge={`${feeders.length} mạch`}
            triggerClassName="min-w-[180px]"
            popoverClassName="w-68"
            options={[
              { value: 'all', label: 'Tất cả tủ điện', subLabel: 'Hiển thị mạch của mọi tủ', badge: `${feeders.length} mạch` },
              ...cabinetOptions,
            ]}
          />
        </div>

        {/* Action Buttons: Add Feeder */}
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            onClick={() => setIsAddModalOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Thêm mạch điện
          </Button>
        </div>
      </div>

      {/* Main Table */}
      <FeederTable
        feeders={paginatedFeeders}
        cabinets={cabinets}
        isLoading={isLoading}
        isFiltered={feeders.length > 0 && filteredFeeders.length === 0}
        onViewDetail={(feeder) => setDetailFeeder(feeder)}
        onEdit={(feeder) => setEditFeeder(feeder)}
        onDelete={(feeder) => setDeleteFeederItem(feeder)}
        onViewHistory={canViewHistory ? (feeder) => setHistoryFeeder(feeder) : undefined}
      />

      {/* Pagination */}
      {filteredFeeders.length > 0 && (
        <TablePagination
          currentListLength={filteredFeeders.length}
          currentPage={currentPage}
          pageSize={pageSize}
          totalPages={totalPages}
          unitLabel="mạch điện"
          isLoading={isLoading}
          onPageChange={setCurrentPage}
        />
      )}

      {/* Modals */}
      <AddFeederModal
        isOpen={isAddModalOpen}
        cabinets={cabinets}
        onClose={() => setIsAddModalOpen(false)}
        onSave={onAddFeeder}
      />

      <EditFeederModal
        isOpen={Boolean(editFeeder)}
        feeder={editFeeder}
        cabinets={cabinets}
        onClose={() => setEditFeeder(null)}
        onSave={onUpdateFeeder}
      />

      <FeederDetailModal
        isOpen={Boolean(detailFeeder)}
        feeder={detailFeeder}
        poles={poles}
        cabinets={cabinets}
        segments={segments}
        onClose={() => setDetailFeeder(null)}
      />

      <ConfirmDeleteAssetModal
        isOpen={!!deleteFeederItem}
        assetTypeLabel="Mạch Điện"
        assetId={deleteFeederItem?.feeder_id || null}
        assetName={deleteFeederItem?.feeder_name || null}
        assetCode={deleteFeederItem?.external_ref || null}
        warningMessage={
          deleteFeederItem
            ? `Bạn có chắc chắn muốn xóa mạch điện "${deleteFeederItem.feeder_name || deleteFeederItem.external_ref || '-'}" không? Nếu mạch vẫn đang cấp nguồn cho các cột đèn, hệ thống sẽ từ chối xóa.`
            : undefined
        }
        onClose={() => setDeleteFeederItem(null)}
        onConfirm={() => {
          if (deleteFeederItem?.feeder_id) {
            onDeleteFeeder(deleteFeederItem.feeder_id)
            setDeleteFeederItem(null)
          }
        }}
      />

      {historyFeeder?.feeder_id && (
        <FeederHistoryModal
          feederId={historyFeeder.feeder_id}
          feederLabel={historyFeeder.external_ref || historyFeeder.feeder_name || '-'}
          nodeId={historyFeeder.node_id ?? null}
          onClose={() => setHistoryFeeder(null)}
        />
      )}
    </div>
  )
}
