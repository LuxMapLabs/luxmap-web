import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { matchesSearchText, normalizeSearchText } from '../../../../utils/searchText'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch } from '../../../../redux/store'
import { Search, Wrench } from 'lucide-react'
import {
  fetchNodesTabRequest,
  selectNodesTab,
} from '../../../../feature/iot/iotMonitorSlice'
import type { CabinetListItem } from '../../../../types/assets/cabinets'
import type { FeederListItem } from '../../../../types/assets/feeders'
import { IotNodeTable } from './components/IotNodeTable'
import { IotNodeDetailModal } from './components/IotNodeDetailModal'
import { TablePagination } from '../common/TablePagination'
import { feederOfNode } from '../../../../utils/iot/iotRegistration'
import type { RootState } from '../../../../redux/rootReducer'
import type { MaintenanceDueItem } from '../../../../types/assets/maintenance-due'
import { fetchMaintenanceTargetsRequest } from '../../../../feature/assets/assetSlice'
import { OpsSelect } from '../../../../components/ops/OpsSelect'
import {
  type MaintenanceFilter,
  maintenanceFilterOptions,
  matchesMaintenanceFilter,
} from '../../../../utils/assets/maintenanceFilter'
import { getLocalTodayYmd } from '../../../../utils/work-schedule/scheduleRules'

export interface IotNodesTabProps {
  cabinets: CabinetListItem[]
  feeders: FeederListItem[]
  /** Bộ lọc hạn bảo dưỡng lúc mở tab (Dashboard mở sẵn "Chưa rõ hạn") */
  initialMaintenanceFilter?: MaintenanceFilter
}

/**
 * Tab Thiết bị IoT của Quản lý: danh sách `GET /iot/nodes`. Đăng ký và chỉnh node / server là việc của
 * Quản trị hệ thống ở trang IoT Bridge; Quản lý xem chi tiết + lịch sử thông số / sự cố / lệnh ở đây,
 * và chỉ sửa được ngày lắp đặt, chu kỳ bảo dưỡng. GIS chỉ có số mới nhất và điều khiển.
 */
export const IotNodesTab: React.FC<IotNodesTabProps> = ({ cabinets, feeders, initialMaintenanceFilter = 'all' }) => {
  const dispatch = useDispatch<AppDispatch>()
  const { nodes, diagnosticsByNode, isLoading, error } = useSelector(selectNodesTab)
  const [searchQuery, setSearchQuery] = useState('')
  const [detailNodeId, setDetailNodeId] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [maintenanceFilter, setMaintenanceFilter] = useState<MaintenanceFilter>(initialMaintenanceFilter)
  const pageSize = 10
  const today = getLocalTodayYmd()
  // Hạn bảo dưỡng của node: `GET /iot/nodes` không có, đọc từ danh sách tủ + node dùng chung với form Tạo sự vụ
  const maintenanceTargets = useSelector((state: RootState) => state.assets.maintenanceTargets)
  const maintenanceItems = maintenanceTargets?.items
  // Đang lọc theo hạn mà hạn chưa tải xong: hiện khung chờ thay vì báo rỗng
  const isWaitingMaintenance = maintenanceFilter !== 'all' && Boolean(maintenanceTargets?.isLoading)

  const load = useCallback(() => {
    dispatch(fetchNodesTabRequest())
    dispatch(fetchMaintenanceTargetsRequest())
  }, [dispatch])

  const maintenanceByNode = useMemo(() => {
    const map: Record<string, MaintenanceDueItem> = {}
    maintenanceItems?.forEach((item) => {
      if (item.asset_kind === 'iot_node' && item.asset_id) map[item.asset_id] = item
    })
    return map
  }, [maintenanceItems])

  useEffect(() => {
    load()
  }, [load])

  const cabinetMap = useMemo(() => {
    const map = new Map<string, CabinetListItem>()
    cabinets.forEach((c) => {
      if (c.cabinet_id) map.set(c.cabinet_id, c)
    })
    return map
  }, [cabinets])

  const filteredNodes = useMemo(() => {
    const q = normalizeSearchText(searchQuery)
    return nodes.filter((node) => {
      // Node chưa có dữ liệu bảo dưỡng (đang tải) chỉ hiện khi không lọc theo hạn
      const maintenance = node.node_id ? maintenanceByNode[node.node_id] : undefined
      const matchesMaintenance =
        maintenanceFilter === 'all' ||
        Boolean(maintenance && matchesMaintenanceFilter(maintenance.next_maintenance_due, maintenanceFilter, today))
      if (!matchesMaintenance) return false
      if (!q) return true
      const cabinet = node.cabinet_id ? cabinetMap.get(node.cabinet_id) : undefined
      const feeder = feederOfNode(feeders, node.node_id)
      return matchesSearchText(q, [
        node.node_id,
        node.cabinet_id,
        node.commune_id,
        node.server_id,
        cabinet?.external_ref,
        cabinet?.cabinet_name,
        cabinet?.commune_name,
        feeder?.external_ref,
      ])
    })
  }, [nodes, searchQuery, cabinetMap, feeders, maintenanceByNode, maintenanceFilter, today])

  const totalPages = Math.max(1, Math.ceil(filteredNodes.length / pageSize))
  const paginatedNodes = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredNodes.slice(start, start + pageSize)
  }, [filteredNodes, currentPage, pageSize])

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <div className="ops-rise bg-white dark:bg-slate-900 p-3 rounded-[20px] shadow-ops flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-60 relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setCurrentPage(1)
            }}
            placeholder="Tìm theo mã thiết bị, mã tủ, tên tủ, mã mạch, địa bàn, server..."
            className="w-full pl-8 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl text-xs focus:outline-none focus:border-primary dark:focus:border-blue-500 font-medium transition"
          />
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-2.5 top-2.5" />
        </div>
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
            nodes.filter((n) => n.node_id && maintenanceByNode[n.node_id]).map((n) => maintenanceByNode[n.node_id as string].next_maintenance_due),
            today,
            'node'
          )}
        />
      </div>

      {maintenanceTargets?.error && (
        <div role="alert" className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
          <span>Không tải được hạn bảo dưỡng của node.</span>
          <button
            type="button"
            onClick={load}
            className="font-semibold underline hover:no-underline cursor-pointer shrink-0"
          >
            Thử lại
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <IotNodeTable
        iotNodes={paginatedNodes}
        cabinets={cabinets}
        feeders={feeders}
        diagnosticsByNode={diagnosticsByNode}
        isLoading={isLoading || isWaitingMaintenance}
        onShowDetail={(node) => node.node_id && setDetailNodeId(node.node_id)}
        maintenanceByNode={maintenanceByNode}
        isFiltered={nodes.length > 0}
      />

      {filteredNodes.length > 0 && (
        <TablePagination
          currentListLength={filteredNodes.length}
          currentPage={currentPage}
          pageSize={pageSize}
          totalPages={totalPages}
          unitLabel="thiết bị IoT"
          onPageChange={(page) => setCurrentPage(page)}
        />
      )}

      {detailNodeId && (() => {
        const detailNode = nodes.find((n) => n.node_id === detailNodeId) ?? null
        const detailFeeder = feederOfNode(feeders, detailNodeId)
        const detailCabinet = detailNode?.cabinet_id
          ? cabinets.find((c) => c.cabinet_id === detailNode.cabinet_id) ?? null
          : null
        return (
          <IotNodeDetailModal
            key={detailNodeId}
            nodeId={detailNodeId}
            node={detailNode}
            cabinet={
              detailCabinet || detailNode?.cabinet_id
                ? {
                    name: detailCabinet?.cabinet_name || detailCabinet?.external_ref || null,
                    code: detailCabinet?.external_ref || null,
                  }
                : null
            }
            feederId={detailFeeder?.feeder_id ?? null}
            feederLabel={detailFeeder?.external_ref || null}
            showMaintenance
            onClose={() => setDetailNodeId(null)}
          />
        )
      })()}
    </div>
  )
}
export default IotNodesTab
