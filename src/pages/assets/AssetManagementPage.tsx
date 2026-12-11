import React, { useState, useMemo, useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useLocation } from 'react-router-dom'
import type { RootState } from '../../redux/rootReducer'
import { closeImportModal, fetchMaintenanceDueCountRequest } from '../../feature/assets/assetSlice'
import { fetchNodesTabRequest, selectNodesTab } from '../../feature/iot/iotMonitorSlice'
import {
  Boxes,
  Zap,
  Route,
  Lightbulb,
  Cable,
  Cpu,
  Wrench,
} from 'lucide-react'
import { PolesTab } from './components/poles/PolesTab'
import { FixturesTab } from './components/fixtures/FixturesTab'
import { CabinetsTab } from './components/cabinets/CabinetsTab'
import { SegmentsTab } from './components/segments/SegmentsTab'
import { FeedersTab } from './components/feeders/FeedersTab'
import { IotNodesTab } from './components/iot/IotNodesTab'
import { MaintenanceDueTab } from './components/maintenance/MaintenanceDueTab'
import { ImportReviewModal } from './components/import/ImportReviewModal'
import { AssetTabs } from './components/common/AssetTabs'
import { useAssetData } from '../../hooks/assets/useAssetData'

export type AssetCategory =
  | 'poles'
  | 'fixtures'
  | 'cabinets'
  | 'feeders'
  | 'segments'
  | 'iot_nodes'
  | 'maintenance'
  | 'poles_and_fixtures'

// Tạm ẩn tab Bộ đèn: xem / gắn / sửa bộ đèn làm ngay ở tab Cột điện. Đổi thành true để bật lại
const SHOW_FIXTURES_TAB = false

export const AssetManagementPage: React.FC = () => {
  const dispatch = useDispatch()
  // Dashboard mở thẳng một tab qua state của đường dẫn
  const location = useLocation()
  const [activeCategory, setActiveCategory] = useState<AssetCategory>(
    (location.state as { category?: AssetCategory } | null)?.category ?? 'segments'
  )
  const isImportModalOpen = useSelector((state: RootState) => Boolean(state.assets.isImportModalOpen))
  const nodesTab = useSelector(selectNodesTab)
  // Số tủ / node Quá hạn + Đến hạn trên tab Bảo dưỡng
  const maintenanceAttention = useSelector((state: RootState) => state.assets.maintenanceDue?.attentionCount ?? null)
  const isMaintenanceCountLoading = useSelector((state: RootState) =>
    Boolean(state.assets.maintenanceDue?.isCountLoading)
  )

  useEffect(() => {
    dispatch(fetchNodesTabRequest())
    dispatch(fetchMaintenanceDueCountRequest())
  }, [dispatch])
  const [selectedFixtureCode, setSelectedFixtureCode] = useState<string>('')
  const [selectedPoleCode, setSelectedPoleCode] = useState<string>('')
  const [selectedCabinetCode, setSelectedCabinetCode] = useState<string>('')

  // Chuyển tab và xóa các mã đang được chọn sẵn ở những tab khác
  const selectCategory = (
    category: AssetCategory,
    reset: { pole?: boolean; fixture?: boolean; cabinet?: boolean }
  ) => {
    if (reset.fixture) setSelectedFixtureCode('')
    if (reset.pole) setSelectedPoleCode('')
    if (reset.cabinet) setSelectedCabinetCode('')
    setActiveCategory(category)
  }

  const handleSelectPole = (poleCode: string) => {
    setSelectedPoleCode(poleCode)
    setActiveCategory('poles')
  }

  const handleSelectCabinet = (cabinetCode: string) => {
    setSelectedCabinetCode(cabinetCode)
    setActiveCategory('cabinets')
  }

  const {
    poles,
    fixtures,
    cabinets,
    segments,
    feeders,
    isLoadingAssets,
    handleAddPole,
    handleAddPoles,
    handleUpdatePole,
    handleAddFixture,
    handleAddFixtures,
    handleUpdateFixture,
    handleRetireFixture,
    handleAddCabinet,
    handleAddCabinets,
    handleUpdateCabinet,
    handleAddFeeder,
    handleUpdateFeeder,
    handleDeleteFeeder,
    handleDeleteCabinet,
    handleDeletePole,
    handleDeleteSegment,
    handleDrawSegment,
    handleAddSegment,
    handleUpdateSegment,
    handleImportSuccess,
  } = useAssetData()

  // Tuyến chưa có hình nhưng đã có từ 2 cột có GPS: cho phép vẽ tuyến
  const drawableSegmentIds = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of poles) {
      if (p.segment_id && p.location) counts.set(p.segment_id, (counts.get(p.segment_id) ?? 0) + 1)
    }
    return new Set(
      segments.filter((s) => !s.has_geometry && s.segment_id && (counts.get(s.segment_id) ?? 0) >= 2).map((s) => s.segment_id as string)
    )
  }, [poles, segments])

  return (
    <div className="h-full w-full flex flex-col bg-transparent dark:bg-slate-950 overflow-hidden select-none">
      {/* Scrollable Container */}
      <div className="flex-1 px-1 pb-4 overflow-y-auto space-y-4">
        <AssetTabs
          groups={[
            [
              {
                key: 'segments',
                label: 'Tuyến đường',
                icon: Route,
                count: segments.length,
                isLoading: isLoadingAssets,
                active: activeCategory === 'segments',
                onSelect: () => selectCategory('segments', { pole: true, fixture: true, cabinet: true }),
              },
              {
                key: 'cabinets',
                label: 'Tủ điện',
                icon: Zap,
                count: cabinets.length,
                isLoading: isLoadingAssets,
                active: activeCategory === 'cabinets',
                onSelect: () => selectCategory('cabinets', { pole: true, fixture: true }),
              },
              {
                key: 'feeders',
                label: 'Mạch điện',
                icon: Cable,
                count: feeders.length,
                isLoading: isLoadingAssets,
                active: activeCategory === 'feeders',
                onSelect: () => selectCategory('feeders', { pole: true, fixture: true, cabinet: true }),
              },
            ],
            [
              {
                key: 'iot_nodes',
                label: 'Thiết bị IoT',
                icon: Cpu,
                count: nodesTab.nodes.length,
                isLoading: isLoadingAssets,
                active: activeCategory === 'iot_nodes',
                onSelect: () => selectCategory('iot_nodes', { pole: true, fixture: true, cabinet: true }),
              },
              {
                key: 'poles',
                label: 'Cột điện',
                icon: Boxes,
                count: poles.length,
                isLoading: isLoadingAssets,
                active: activeCategory === 'poles' || activeCategory === 'poles_and_fixtures',
                onSelect: () => selectCategory('poles', { fixture: true, cabinet: true }),
              },
              {
                key: 'maintenance',
                label: 'Bảo dưỡng',
                icon: Wrench,
                count: maintenanceAttention,
                isLoading: isMaintenanceCountLoading,
                active: activeCategory === 'maintenance',
                onSelect: () => selectCategory('maintenance', { pole: true, fixture: true, cabinet: true }),
              },
              ...(SHOW_FIXTURES_TAB
                ? [
                    {
                      key: 'fixtures',
                      label: 'Bộ đèn',
                      icon: Lightbulb,
                      count: fixtures.length,
                      isLoading: isLoadingAssets,
                      active: activeCategory === 'fixtures',
                      onSelect: () => selectCategory('fixtures', { pole: true, fixture: true, cabinet: true }),
                    },
                  ]
                : []),
            ],
          ]}
        />

        {/* Tab 1 Content: Tuyến đường chiếu sáng */}
        {activeCategory === 'segments' && (
          <SegmentsTab
            segments={segments}
            isLoading={isLoadingAssets}
            onAddSegment={handleAddSegment}
            onUpdateSegment={handleUpdateSegment}
            onDeleteSegment={handleDeleteSegment}
            onDrawSegment={handleDrawSegment}
            drawableSegmentIds={drawableSegmentIds}
          />
        )}

        {/* Tab 2 Content: Tủ điện */}
        {activeCategory === 'cabinets' && (
          <CabinetsTab
            cabinets={cabinets}
            segments={segments}
            feeders={feeders}
            isLoading={isLoadingAssets}
            activeCabinetCode={selectedCabinetCode}
            onClearActiveCabinet={() => setSelectedCabinetCode('')}
            onAddCabinet={handleAddCabinet}
            onAddCabinets={handleAddCabinets}
            onUpdateCabinet={handleUpdateCabinet}
            onDeleteCabinet={handleDeleteCabinet}
          />
        )}

        {/* Tab 3 Content: Mạch điện (Feeder) */}
        {activeCategory === 'feeders' && (
          <FeedersTab
            feeders={feeders}
            cabinets={cabinets}
            poles={poles}
            segments={segments}
            isLoading={isLoadingAssets}
            onAddFeeder={handleAddFeeder}
            onUpdateFeeder={handleUpdateFeeder}
            onDeleteFeeder={handleDeleteFeeder}
          />
        )}

        {/* Tab 4 Content: Thiết bị IoT */}
        {activeCategory === 'iot_nodes' && (
          <IotNodesTab cabinets={cabinets} feeders={feeders} />
        )}

        {/* Tab Bảo dưỡng: tủ điện + IoT node theo hạn bảo dưỡng */}
        {activeCategory === 'maintenance' && <MaintenanceDueTab cabinets={cabinets} feeders={feeders} />}

        {/* Tab 5 Content: Cột điện */}
        {(activeCategory === 'poles' || activeCategory === 'poles_and_fixtures') && (
          <PolesTab
            poles={poles}
            cabinets={cabinets}
            segments={segments}
            feeders={feeders}
            isLoading={isLoadingAssets}
            activePoleCode={selectedPoleCode}
            onClearActivePole={() => setSelectedPoleCode('')}
            onAddPole={handleAddPole}
            onAddPoles={handleAddPoles}
            onUpdatePole={handleUpdatePole}
            onDeletePole={handleDeletePole}
            onViewCabinetDetail={() => {
              setActiveCategory('cabinets')
            }}
            onSelectCabinet={handleSelectCabinet}
            onAddFixture={handleAddFixture}
            onUpdateFixture={handleUpdateFixture}
          />
        )}

        {/* Tab 6 Content: Bộ đèn */}
        {SHOW_FIXTURES_TAB && activeCategory === 'fixtures' && (
          <FixturesTab
            fixtures={fixtures}
            poles={poles}
            segments={segments}
            activeFixtureCode={selectedFixtureCode}
            isLoading={isLoadingAssets}
            onClearActiveFixture={() => setSelectedFixtureCode('')}
            onSelectPole={handleSelectPole}
            onAddFixture={handleAddFixture}
            onAddFixtures={handleAddFixtures}
            onUpdateFixture={handleUpdateFixture}
            onRetireFixture={handleRetireFixture}
          />
        )}
      </div>

      {/* Global Import Modal */}
      <ImportReviewModal
        isOpen={isImportModalOpen}
        onClose={() => dispatch(closeImportModal())}
        onImportSuccess={handleImportSuccess}
      />
    </div>
  )
}

export default AssetManagementPage
