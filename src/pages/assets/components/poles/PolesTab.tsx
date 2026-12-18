import React, { useState, useMemo, useEffect } from 'react'
import { matchesSearchText, normalizeSearchText } from '../../../../utils/searchText'
import { Button } from '../../../../components/Button'
import { useDispatch, useSelector } from 'react-redux'
import { Search, Plus, Filter, Printer, Lightbulb, SunDim, LightbulbOff, CircleHelp, Unplug, MapPinOff } from 'lucide-react'
import { OPTION_TONE } from '../../../../components/ops/optionTone'
import { OpsSelect } from '../../../../components/ops/OpsSelect'
import type { RootState } from '../../../../redux/rootReducer'
import { fetchMapLayersRequest } from '../../../../feature/map/mapSlice'
import type { FixtureStatus } from '../../../../types/common/enums'
import type { PolePropertiesFeature } from '../../../../types/map/poles'
import type { PoleListItem } from '../../../../types/assets/poles'
import type { CabinetListItem } from '../../../../types/assets/cabinets'
import type { SegmentListItem } from '../../../../types/assets/segments'
import type { FeederListItem } from '../../../../types/assets/feeders'
import type { CreateFixtureRequest, UpdateFixtureRequest } from '../../../../types/assets/fixtures'
import { PoleTable } from './components/PoleTable'
import { AddPoleModal } from './components/AddPoleModal'
import { EditPoleModal } from './components/EditPoleModal'
import { PoleDetailModal } from './components/PoleDetailModal'
import { AssetMaintenanceHistory } from '../maintenance/AssetMaintenanceHistory'
import { PoleQrModal } from './components/PoleQrModal'
import { BulkPoleQrPrintModal } from './components/BulkPoleQrPrintModal'
import { FixtureDetailModal } from '../fixtures/components/FixtureDetailModal'
import { AddFixtureModal } from '../fixtures/components/AddFixtureModal'
import type { ManagedFixture } from '../../../../hooks/assets/useAssetData'
import { ConfirmDeleteAssetModal } from '../common/ConfirmDeleteAssetModal'
import { TablePagination } from '../common/TablePagination'
import { findByIdOrRef, cabinetOfPole } from '../../../../utils/assets/findByIdOrRef'

export interface PolesTabProps {
  poles: PoleListItem[]
  cabinets: CabinetListItem[]
  segments: SegmentListItem[]
  feeders?: FeederListItem[]
  isLoading?: boolean
  activePoleCode?: string
  onClearActivePole?: () => void
  onAddPole: (data: PoleListItem) => void
  onAddPoles: (dataList: PoleListItem[], routeLine?: [number, number][]) => void
  onUpdatePole: (updated: PoleListItem, routeLine?: [number, number][]) => void
  onDeletePole?: (poleId: string) => void
  onViewCabinetDetail?: (cabinet: CabinetListItem) => void
  onSelectCabinet?: (cabinetCode: string) => void
  onAddFixture?: (data: CreateFixtureRequest) => void
  onUpdateFixture?: (fixtureId: string, data: UpdateFixtureRequest) => void
}

export const PolesTab: React.FC<PolesTabProps> = ({
  poles,
  cabinets,
  segments,
  feeders = [],
  isLoading = false,
  activePoleCode,
  onClearActivePole,
  onAddPole,
  onAddPoles,
  onUpdatePole,
  onDeletePole,
  onViewCabinetDetail,
  onSelectCabinet,
  onAddFixture,
  onUpdateFixture,
}) => {
  const dispatch = useDispatch()
  const mapPoles = useSelector((state: RootState) => state.map.poles)

  // Tự động tải lớp bản đồ GIS khi mở trang quản lý tài sản nếu store chưa có
  useEffect(() => {
    if (!mapPoles || mapPoles.length === 0) {
      dispatch(fetchMapLayersRequest())
    }
  }, [dispatch, mapPoles])

  // Bản đồ tra cứu trạng thái đo sáng trắc quang theo pole_id / external_ref từ tầng GIS
  const poleStatusMap = useMemo(() => {
    const map = new Map<string, FixtureStatus>()
    if (mapPoles && mapPoles.length > 0) {
      mapPoles.forEach((feature: PolePropertiesFeature) => {
        const props = feature.properties
        if (props?.pole_id && props.fixture_status) {
          map.set(props.pole_id, props.fixture_status)
          map.set(props.pole_id.toLowerCase(), props.fixture_status)
        }
      })
    }
    return map
  }, [mapPoles])

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  // Flash highlight state
  const [flashingPoleCode, setFlashingPoleCode] = useState<string>('')

  // Modals state
  const [isAddPoleModalOpen, setIsAddPoleModalOpen] = useState(false)
  const [detailPole, setDetailPole] = useState<PoleListItem | null>(null)
  const [editPole, setEditPole] = useState<PoleListItem | null>(null)
  const [deletePoleItem, setDeletePoleItem] = useState<PoleListItem | null>(null)
  const [qrPole, setQrPole] = useState<PoleListItem | null>(null)
  const [isBulkPrintModalOpen, setIsBulkPrintModalOpen] = useState(false)
  const [fixturePole, setFixturePole] = useState<PoleListItem | null>(null)

  // Bộ đèn đang gắn trên cột được bấm, dựng giống danh sách ở tab Bộ đèn (useAssetData)
  const detailFixture: ManagedFixture | null = useMemo(() => {
    if (!fixturePole?.active_fixture) return null
    return {
      ...fixturePole.active_fixture,
      pole_id: fixturePole.pole_id,
      pole_external_ref: fixturePole.external_ref,
      removed_date: null,
    }
  }, [fixturePole])

  // Gắn / sửa bộ đèn ngay từ tab Cột điện (tab Bộ đèn đang ẩn)
  const [attachPole, setAttachPole] = useState<PoleListItem | null>(null)
  const [editFixturePole, setEditFixturePole] = useState<PoleListItem | null>(null)
  // Chỉ sửa được bộ đèn có mã trên cột
  const hasRealFixtureId = Boolean(fixturePole?.active_fixture?.fixture_id)

  const editTarget = useMemo(() => {
    const active = editFixturePole?.active_fixture
    if (!active?.fixture_id) return undefined
    return {
      fixture: { ...active, fixture_id: active.fixture_id },
      poleLabel: editFixturePole?.external_ref || 'chưa cấp mã',
    }
  }, [editFixturePole])

  const searchMatchedPoles = useMemo(() => {
    const q = normalizeSearchText(searchQuery)
    if (!q) return poles
    return poles.filter((pole) => {
      const seg = findByIdOrRef(segments, (s) => s.segment_id, pole.segment_id)
      const cab = cabinetOfPole(cabinets, pole)
      const feeder = findByIdOrRef(feeders, (f) => f.feeder_id, pole.feeder_id)
      return matchesSearchText(q, [
        pole.pole_id,
        pole.external_ref,
        seg?.segment_name,
        seg?.external_ref,
        cab?.cabinet_name || pole.cabinet_name,
        cab?.external_ref,
        feeder?.external_ref,
        feeder?.feeder_name,
        pole.active_fixture?.fixture_id,
        pole.commune_name,
      ])
    })
  }, [poles, segments, cabinets, feeders, searchQuery])

  const filteredPoles = useMemo(() => {
    const list = searchMatchedPoles.filter((pole) => {
      const hasFixture = Boolean(pole.active_fixture)
      const currentStatus: FixtureStatus = hasFixture
        ? (pole.pole_id && poleStatusMap.get(pole.pole_id)) ||
          (pole.external_ref && (poleStatusMap.get(pole.external_ref) || poleStatusMap.get(pole.external_ref.toLowerCase()))) ||
          'unknown'
        : 'out'

      return (
        statusFilter === 'all' ||
        (statusFilter === 'no_gps' && !pole.location) ||
        (statusFilter === 'no_fixture' && !hasFixture) ||
        (statusFilter === 'normal' && hasFixture && currentStatus === 'normal') ||
        (statusFilter === 'dim' && hasFixture && currentStatus === 'dim') ||
        (statusFilter === 'out' && hasFixture && currentStatus === 'out') ||
        (statusFilter === 'unknown' && hasFixture && currentStatus === 'unknown')
      )
    })

    return [...list].sort((a, b) => {
      return (a.external_ref || '').localeCompare(b.external_ref || '', undefined, { numeric: true })
    })
  }, [searchMatchedPoles, statusFilter, poleStatusMap])

  const totalPages = Math.max(1, Math.ceil(filteredPoles.length / pageSize))

  const paginatedPoles = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredPoles.slice(start, start + pageSize)
  }, [filteredPoles, currentPage, pageSize])

  // Chọn cột đèn để in tem QR (giữ nguyên lựa chọn khi đổi trang hoặc bộ lọc)
  const [selectedPoleIds, setSelectedPoleIds] = useState<Set<string>>(new Set())
  const selectedPoles = useMemo(
    () => poles.filter((p) => p.pole_id && selectedPoleIds.has(p.pole_id)),
    [poles, selectedPoleIds]
  )

  const handleToggleSelect = (pole: PoleListItem) => {
    const id = pole.pole_id
    if (!id) return
    setSelectedPoleIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleTogglePage = (checked: boolean) => {
    setSelectedPoleIds((prev) => {
      const next = new Set(prev)
      paginatedPoles.forEach((p) => {
        const id = p.pole_id
        if (!id) return
        if (checked) next.add(id)
        else next.delete(id)
      })
      return next
    })
  }

  const handleSelectAllFiltered = () => {
    setSelectedPoleIds(new Set(filteredPoles.flatMap((p) => (p.pole_id ? [p.pole_id] : []))))
  }

  const handleClearSelection = () => setSelectedPoleIds(new Set())

  // Trigger flash highlight and jump to appropriate page when activePoleCode is provided
  useEffect(() => {
    if (activePoleCode) {
      setFlashingPoleCode(activePoleCode)

      const targetIndex = filteredPoles.findIndex(
        (p) => p.external_ref && p.external_ref.toLowerCase() === activePoleCode.toLowerCase()
      )

      if (targetIndex !== -1) {
        const targetPage = Math.floor(targetIndex / pageSize) + 1
        setCurrentPage(targetPage)
      }

      const timer = setTimeout(() => {
        setFlashingPoleCode('')
        onClearActivePole?.()
      }, 2500)

      return () => clearTimeout(timer)
    }
  }, [activePoleCode, filteredPoles, pageSize, onClearActivePole])

  const handleSavePole = (updated: PoleListItem, routeLine?: [number, number][]) => {
    onUpdatePole(updated, routeLine)
    if (detailPole && detailPole.pole_id === updated.pole_id) {
      setDetailPole(updated)
    }
  }

  const handleCabinetClick = (cab: CabinetListItem) => {
    onViewCabinetDetail?.(cab)
  }

  const poleStatusCounts = useMemo(() => {
    let normal = 0
    let dim = 0
    let out = 0
    let unknown = 0
    let noFixture = 0
    let noGps = 0

    searchMatchedPoles.forEach((pole) => {
      if (!pole.location) noGps++
      const hasFixture = Boolean(pole.active_fixture)
      if (!hasFixture) {
        noFixture++
        return
      }
      const currentStatus: FixtureStatus =
        (pole.pole_id && poleStatusMap.get(pole.pole_id)) ||
        (pole.external_ref &&
          (poleStatusMap.get(pole.external_ref) ||
            poleStatusMap.get(pole.external_ref.toLowerCase()))) ||
        'unknown'
      if (currentStatus === 'normal') normal++
      else if (currentStatus === 'dim') dim++
      else if (currentStatus === 'out') out++
      else unknown++
    })

    return {
      all: searchMatchedPoles.length,
      normal,
      dim,
      out,
      unknown,
      noFixture,
      noGps,
    }
  }, [searchMatchedPoles, poleStatusMap])

  return (
    <>
      {/* Action Toolbar */}
      <div className="ops-rise relative z-20 bg-white dark:bg-slate-900 p-3 rounded-[20px] shadow-ops flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          {/* Search Box - Chiều dài co giãn giống tab Bóng đèn */}
          <div className="flex-1 min-w-60 relative">
            <input
              type="text"
              placeholder="Tìm theo mã cột, tuyến, tủ, mạch, bộ đèn..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setCurrentPage(1)
              }}
              className="w-full pl-8 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl text-xs focus:outline-none focus:border-[#1f3864] dark:focus:border-blue-500 font-medium transition"
            />
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-2.5 top-2.5" />
          </div>

          {/* Filter Status Dropdown */}
          <OpsSelect
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val)
              setCurrentPage(1)
            }}
            icon={<Filter className="w-3.5 h-3.5" />}
            headerLabel="Trạng thái chiếu sáng"
            headerBadge={`${filteredPoles.length} cột`}
            triggerClassName="min-w-[185px]"
            popoverClassName="w-68"
            options={[
              {
                value: 'all',
                label: 'Tất cả trạng thái',
                subLabel: 'Hiển thị toàn bộ cột đèn trên địa bàn',
                badge: `${poleStatusCounts.all} cột`,
              },
              {
                value: 'normal',
                label: 'Sáng tốt',
                nativeLabel: '🟢 Sáng tốt',
                subLabel: 'Bóng đèn hoạt động bình thường',
                icon: <Lightbulb className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.emerald,
                badge: poleStatusCounts.normal,
              },
              {
                value: 'dim',
                label: 'Sáng yếu',
                nativeLabel: '🟡 Sáng yếu',
                subLabel: 'Độ rọi suy giảm, cần kiểm tra',
                icon: <SunDim className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.amber,
                badge: poleStatusCounts.dim,
              },
              {
                value: 'out',
                label: 'Mất sáng',
                nativeLabel: '🔴 Mất sáng',
                subLabel: 'Bóng đèn tắt hoặc gặp sự cố',
                icon: <LightbulbOff className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.rose,
                badge: poleStatusCounts.out,
              },
              {
                value: 'unknown',
                label: 'Chưa quét',
                nativeLabel: '⚪ Chưa quét',
                subLabel: 'Chưa có dữ liệu khảo sát gần đây',
                icon: <CircleHelp className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.slate,
                badge: poleStatusCounts.unknown,
              },
              {
                value: 'no_fixture',
                label: 'Chưa gắn bóng',
                nativeLabel: '⚫ Chưa gắn bóng',
                subLabel: 'Cột đèn chưa lắp đặt bộ đèn',
                icon: <Unplug className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.dark,
                badge: poleStatusCounts.noFixture,
              },
              {
                value: 'no_gps',
                label: 'Chưa có GPS',
                nativeLabel: '📍 Chưa có GPS',
                subLabel: 'Cột chưa gắn vị trí, chưa hiện trên bản đồ',
                icon: <MapPinOff className="w-3.5 h-3.5" />,
                iconClassName: OPTION_TONE.amber,
                badge: poleStatusCounts.noGps,
              },
            ]}
          />
        </div>

        {/* Action Buttons: Add, Bulk QR Print & Import */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            disabled={selectedPoles.length === 0}
            onClick={() => setIsBulkPrintModalOpen(true)}
            leftIcon={<Printer className="w-4 h-4 text-amber-500 dark:text-amber-400" />}
            title={
              selectedPoles.length === 0
                ? 'Tích chọn cột đèn trong bảng trước khi in tem QR'
                : `In tem QR cho ${selectedPoles.length} cột đã chọn`
            }
          >
            {selectedPoles.length > 0 ? `In tem QR (${selectedPoles.length})` : 'In tem QR'}
          </Button>
          <Button
            variant="primary"
            onClick={() => setIsAddPoleModalOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Thêm cột đèn
          </Button>
        </div>
      </div>

      {selectedPoles.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 min-h-[42px] rounded-xl border text-xs transition-colors border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200">
          <span>
            Đã chọn <strong>{selectedPoles.length}</strong> cột đèn để in tem QR
          </span>
          <div className="flex items-center gap-3">
            {selectedPoles.length < filteredPoles.length && (
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="font-semibold underline underline-offset-2 hover:text-blue-600 dark:hover:text-blue-100 cursor-pointer"
              >
                Chọn tất cả {filteredPoles.length} cột đang lọc
              </button>
            )}
            <button
              type="button"
              onClick={handleClearSelection}
              className="font-semibold underline underline-offset-2 hover:text-blue-600 dark:hover:text-blue-100 cursor-pointer"
            >
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      {/* Main Table */}
      <PoleTable
        poles={paginatedPoles}
        cabinets={cabinets}
        segments={segments}
        feeders={feeders}
        poleStatusMap={poleStatusMap}
        isLoading={isLoading}
        flashingPoleCode={flashingPoleCode}
        onViewDetail={(pole) => setDetailPole(pole)}
        onEdit={(pole) => setEditPole(pole)}
        onDelete={(pole) => setDeletePoleItem(pole)}
        onViewCabinetDetail={handleCabinetClick}
        onViewFixture={(pole) => setFixturePole(pole)}
        onAttachFixture={onAddFixture ? (pole) => setAttachPole(pole) : undefined}
        onSelectCabinet={onSelectCabinet}
        selectedPoleIds={selectedPoleIds}
        onToggleSelect={handleToggleSelect}
        onTogglePage={handleTogglePage}
      />

      {/* Pagination Footer */}
      <TablePagination
        currentListLength={filteredPoles.length}
        currentPage={currentPage}
        pageSize={pageSize}
        totalPages={totalPages}
        unitLabel="cột điện"
        isLoading={isLoading}
        onPageChange={setCurrentPage}
      />

      {/* Modal Add Pole */}
      <AddPoleModal
        isOpen={isAddPoleModalOpen}
        onClose={() => setIsAddPoleModalOpen(false)}
        onAddPole={onAddPole}
        onAddPoles={onAddPoles}
        existingPoleCount={poles.length}
        availableSegments={segments}
        availableCabinets={cabinets}
      />

      {/* Modal Edit Pole */}
      <EditPoleModal
        isOpen={!!editPole}
        pole={editPole}
        segments={segments}
        cabinets={cabinets}
        allPoles={poles}
        onClose={() => setEditPole(null)}
        onSave={handleSavePole}
      />

      {/* Modal Detail Pole */}
      <PoleDetailModal
        isOpen={!!detailPole}
        // Đọc từ danh sách để popup hiện mốc bảo dưỡng mới ngay sau khi ghi nhận
        pole={detailPole && (poles.find((p) => p.pole_id === detailPole.pole_id) ?? detailPole)}
        segments={segments}
        cabinets={cabinets}
        feeders={feeders}
        fixtureStatus={
          detailPole
            ? (detailPole.pole_id && poleStatusMap.get(detailPole.pole_id)) ||
              (detailPole.external_ref && (poleStatusMap.get(detailPole.external_ref) || poleStatusMap.get(detailPole.external_ref.toLowerCase()))) ||
              'unknown'
            : undefined
        }
        onClose={() => setDetailPole(null)}
        onViewQr={(pole) => setQrPole(pole)}
        maintenanceHistory={
          detailPole?.pole_id && (
            <AssetMaintenanceHistory
              assetKind="pole"
              assetId={detailPole.pole_id}
              assetLabel={detailPole.external_ref || '-'}
              communeId={detailPole.commune_id}
            />
          )
        }
        onViewFixture={(pole) => {
          setDetailPole(null)
          setFixturePole(pole)
        }}
      />

      {/* Modal QR Code */}
      <PoleQrModal
        isOpen={!!qrPole}
        pole={qrPole}
        segmentName={
          segments.find((s) => s.segment_id === qrPole?.segment_id)?.segment_name ||
          ''
        }
        communeName={qrPole?.commune_name || ''}
        onClose={() => setQrPole(null)}
      />

      {/* Modal In Tem QR Hàng Loạt */}
      <BulkPoleQrPrintModal
        isOpen={isBulkPrintModalOpen}
        poles={selectedPoles}
        segments={segments}
        onClose={() => setIsBulkPrintModalOpen(false)}
      />

      {/* Modal Detail Fixture (khi bấm mã bộ đèn trong dòng cột) */}
      <FixtureDetailModal
        isOpen={!!detailFixture}
        fixture={detailFixture}
        onClose={() => setFixturePole(null)}
        onEdit={
          onUpdateFixture && hasRealFixtureId
            ? () => {
                setEditFixturePole(fixturePole)
                setFixturePole(null)
              }
            : undefined
        }
      />

      {/* Gắn bộ đèn cho một cột chưa có bộ đèn */}
      {attachPole && (
        <AddFixtureModal
          isOpen
          onClose={() => setAttachPole(null)}
          poles={[attachPole]}
          fixedPole={attachPole}
          onAddFixture={onAddFixture}
        />
      )}

      {/* Sửa bộ đèn đang dùng */}
      <AddFixtureModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditFixturePole(null)}
        poles={poles}
        editFixture={editTarget}
        onUpdateFixture={onUpdateFixture}
      />

      <ConfirmDeleteAssetModal
        isOpen={!!deletePoleItem}
        assetTypeLabel="Cột Đèn"
        assetId={deletePoleItem?.pole_id || null}
        assetCode={deletePoleItem?.external_ref || null}
        warningMessage={
          deletePoleItem
            ? `Bạn có chắc chắn muốn xóa cột đèn "${deletePoleItem.external_ref || 'chưa cấp mã'}" không? Nếu cột vẫn còn bóng đèn hoặc liên kết tới mạch điện, hệ thống sẽ từ chối xóa.`
            : undefined
        }
        onClose={() => setDeletePoleItem(null)}
        onConfirm={() => {
          if (deletePoleItem?.pole_id && onDeletePole) {
            onDeletePole(deletePoleItem.pole_id)
            setDeletePoleItem(null)
          }
        }}
      />
    </>
  )
}
