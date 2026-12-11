import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { ClipboardPlus, Cpu, Eye, Filter, RefreshCw, Wrench, Zap } from 'lucide-react'
import { OpsSelect, type OpsSelectOption } from '../../../../components/ops/OpsSelect'
import type { RootState } from '../../../../redux/rootReducer'
import type { CabinetListItem } from '../../../../types/assets/cabinets'
import type { FeederListItem } from '../../../../types/assets/feeders'
import type { MaintenanceDueItem } from '../../../../types/assets/maintenance-due'
import type { MaintenanceStatus } from '../../../../types/common/enums'
import {
  DEFAULT_MAINTENANCE_DUE_FILTER,
  MAINTENANCE_DUE_PAGE_SIZE,
  fetchMaintenanceDueCountRequest,
  fetchMaintenanceDueRequest,
  type MaintenanceDueFilter,
} from '../../../../feature/assets/assetSlice'
import { selectNodesTab } from '../../../../feature/iot/iotMonitorSlice'
import { MAINTENANCE_STATUS_META, formatYmdVn } from '../../../../utils/assets/assetRegister'
import {
  MAX_MAINTENANCE_TARGETS,
  maintenancePickBlock,
  maintenanceTargetKey,
  toMaintenanceTarget,
} from '../../../../utils/assets/maintenanceWorkOrder'
import { feederOfNode } from '../../../../utils/iot/iotRegistration'
import { MOBILE_ASSET_TABLE, MOBILE_ASSET_WRAP } from '../../../../utils/ui/mobileTable'
import { TablePagination } from '../common/TablePagination'
import { CabinetDetailModal } from '../cabinets/components/CabinetDetailModal'
import { IotNodeDetailModal } from '../iot/components/IotNodeDetailModal'
import { ActiveMaintenanceLink } from './ActiveMaintenanceLink'
import { MaintenanceLogModal } from './MaintenanceLogModal'

export interface MaintenanceDueTabProps {
  cabinets: CabinetListItem[]
  feeders: FeederListItem[]
}

// Thứ tự nút lọc: việc gấp trước
const STATUS_ORDER: MaintenanceStatus[] = ['overdue', 'due', 'upcoming', 'unknown']

const KIND_OPTIONS: OpsSelectOption[] = [
  { value: '', label: 'Tất cả tài sản', subLabel: 'Tủ điện và IoT node', icon: <Wrench className="w-3.5 h-3.5" /> },
  { value: 'cabinet', label: 'Tủ điện', subLabel: 'Chỉ tủ điều khiển', icon: <Zap className="w-3.5 h-3.5" /> },
  { value: 'iot_node', label: 'IoT node', subLabel: 'Chỉ thiết bị gắn trong tủ', icon: <Cpu className="w-3.5 h-3.5" /> },
]

const formatDateVn = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '-')

/**
 * Tab Bảo dưỡng của Quản lý: tủ điện + IoT node theo hạn bảo dưỡng (`GET /assets/maintenance-due`).
 * Cột không có chu kỳ bảo dưỡng nên không nằm trong danh sách này.
 */
export const MaintenanceDueTab: React.FC<MaintenanceDueTabProps> = ({ cabinets, feeders }) => {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const due = useSelector((state: RootState) => state.assets.maintenanceDue)
  const { nodes } = useSelector(selectNodesTab)
  const filter = due?.filter ?? DEFAULT_MAINTENANCE_DUE_FILTER
  const items = due?.items ?? []
  const total = due?.total ?? 0
  const isLoading = Boolean(due?.isLoading)
  const error = due?.error ?? null

  const [detailCabinetId, setDetailCabinetId] = useState<string | null>(null)
  const [detailNodeId, setDetailNodeId] = useState<string | null>(null)
  const [logItem, setLogItem] = useState<MaintenanceDueItem | null>(null)
  // Giữ lựa chọn khi đổi trang hoặc đổi bộ lọc
  const [picked, setPicked] = useState<MaintenanceDueItem[]>([])

  const load = useCallback(
    (next: MaintenanceDueFilter) => {
      dispatch(fetchMaintenanceDueRequest(next))
    },
    [dispatch]
  )

  // Mỗi lần mở tab đều tải lại, để thấy ngay chu kỳ hoặc lần bảo dưỡng vừa cập nhật
  useEffect(() => {
    load(filter)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ tải khi mở tab; đổi bộ lọc tự gọi load
  }, [load])

  const reload = () => {
    load(filter)
    dispatch(fetchMaintenanceDueCountRequest())
  }

  const cabinetById = useMemo(() => {
    const map = new Map<string, CabinetListItem>()
    cabinets.forEach((c) => c.cabinet_id && map.set(c.cabinet_id, c))
    return map
  }, [cabinets])

  const cabinetLabel = (cabinetId?: string | null) => {
    if (!cabinetId) return '-'
    const cab = cabinetById.get(cabinetId)
    return cab?.cabinet_name || cab?.external_ref || cabinetId
  }

  // Tài sản vừa có phiếu sau khi tải lại thì không còn tính là đang chọn
  const busyKeys = new Set(items.filter((i) => i.active_maintenance_work_order_id).map(maintenanceTargetKey))
  const selected = picked.filter((p) => !busyKeys.has(maintenanceTargetKey(p)))
  const selectedKeys = new Set(selected.map(maintenanceTargetKey))
  const selectedCommuneId = selected[0]?.commune_id ?? null

  const togglePick = (item: MaintenanceDueItem) => {
    const key = maintenanceTargetKey(item)
    setPicked(selectedKeys.has(key) ? selected.filter((p) => maintenanceTargetKey(p) !== key) : [...selected, item])
  }

  // Form tạo phiếu nằm ở Lịch làm việc: mở sẵn loại Bảo dưỡng với các tài sản đã chọn
  const openCreateWorkOrder = () => {
    const first = selected[0]
    const firstLabel = first.asset_kind === 'iot_node' ? first.asset_id : cabinetLabel(first.asset_id)
    navigate('/work-schedule', {
      state: {
        openCreateModal: true,
        initialTaskKind: 'maintenance',
        prefillTitle: selected.length === 1 ? `Bảo dưỡng ${firstLabel}` : `Bảo dưỡng ${selected.length} tài sản`,
        prefillMaintenanceTargets: selected.map(toMaintenanceTarget),
      },
    })
  }

  const toggleStatus = (status: MaintenanceStatus) => {
    const has = filter.statuses.includes(status)
    // Luôn giữ ít nhất một trạng thái: bỏ hết thì backend lại lấy mặc định, dễ gây hiểu nhầm
    if (has && filter.statuses.length === 1) return
    const statuses = has
      ? filter.statuses.filter((s) => s !== status)
      : STATUS_ORDER.filter((s) => s === status || filter.statuses.includes(s))
    load({ ...filter, statuses, page: 1 })
  }

  const totalPages = Math.max(1, Math.ceil(total / MAINTENANCE_DUE_PAGE_SIZE))

  const openDetail = (item: MaintenanceDueItem) => {
    if (!item.asset_id) return
    if (item.asset_kind === 'iot_node') setDetailNodeId(item.asset_id)
    else setDetailCabinetId(item.asset_id)
  }

  const closeDetail = () => {
    setDetailCabinetId(null)
    setDetailNodeId(null)
    // Có thể vừa sửa chu kỳ hoặc ngày lắp: tải lại cho đúng trạng thái
    reload()
  }

  const detailCabinet = detailCabinetId ? cabinetById.get(detailCabinetId) ?? null : null

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <div className="ops-rise relative z-20 bg-white dark:bg-slate-900 p-3 rounded-[20px] shadow-ops flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo trạng thái bảo dưỡng">
          {STATUS_ORDER.map((status) => {
            const active = filter.statuses.includes(status)
            const meta = MAINTENANCE_STATUS_META[status]
            return (
              <button
                key={status}
                type="button"
                aria-pressed={active}
                title={meta.hint}
                onClick={() => toggleStatus(status)}
                className={`px-3 py-1.5 rounded-full border text-xs font-bold transition cursor-pointer ${
                  active
                    ? meta.className
                    : 'bg-white dark:bg-slate-950 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {meta.label}
              </button>
            )
          })}
        </div>

        <OpsSelect
          value={filter.assetKind}
          onChange={(val) => load({ ...filter, assetKind: val as MaintenanceDueFilter['assetKind'], page: 1 })}
          icon={<Filter className="w-3.5 h-3.5" />}
          headerLabel="Loại tài sản"
          ariaLabel="Loại tài sản"
          triggerClassName="min-w-[180px]"
          popoverClassName="w-64"
          options={KIND_OPTIONS}
        />

        <OpsSelect
          value={filter.cabinetId}
          onChange={(val) => load({ ...filter, cabinetId: val, page: 1 })}
          icon={<Zap className="w-3.5 h-3.5" />}
          headerLabel="Lọc theo tủ điện"
          headerBadge={`${cabinets.length} tủ`}
          ariaLabel="Tủ điện"
          triggerClassName="min-w-[180px] max-w-60"
          popoverClassName="w-68"
          options={[
            { value: '', label: 'Tất cả tủ điện', subLabel: 'Tủ điện và IoT node của mọi tủ' },
            ...cabinets
              .filter((c) => c.cabinet_id)
              .map((c) => ({
                value: c.cabinet_id as string,
                label: c.cabinet_name || c.external_ref || (c.cabinet_id as string),
                subLabel: c.external_ref || (c.cabinet_id as string),
              })),
          ]}
        />

        <div className="ml-auto flex items-center gap-2">
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => setPicked([])}
              className="px-2 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Bỏ chọn
            </button>
          )}
          <button
            type="button"
            onClick={openCreateWorkOrder}
            disabled={selected.length === 0}
            title={selected.length === 0 ? 'Tick tài sản cần bảo dưỡng trước' : undefined}
            className="px-3 py-2 rounded-xl text-xs font-bold text-white bg-cyan-600 hover:bg-cyan-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Tạo phiếu bảo dưỡng{selected.length > 0 ? ` (${selected.length})` : ''}
          </button>
        </div>

        <button
          type="button"
          onClick={reload}
          title="Tải lại"
          className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={reload}
            className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 font-bold hover:bg-rose-100 dark:hover:bg-rose-950 cursor-pointer"
          >
            Tải lại
          </button>
        </div>
      ) : !isLoading && items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
          <div className="w-16 h-16 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-cyan-100 dark:border-cyan-800/60 shadow-sm">
            <Wrench className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-1">
            Không có tài sản nào ở trạng thái đã chọn
          </h3>
          <p className="text-slate-500 dark:text-slate-400 text-xs max-w-sm mx-auto">
            Chọn thêm "Sắp tới" hoặc "Chưa rõ" để xem các tủ điện và IoT node còn lại.
          </p>
        </div>
      ) : (
        <div
          className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm ${MOBILE_ASSET_WRAP}`}
        >
          <div className="overflow-x-auto">
            <table className={`w-full text-left border-collapse text-xs ${MOBILE_ASSET_TABLE}`}>
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold select-none uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Tài sản</th>
                  <th className="py-3 px-4">Tủ điện</th>
                  <th className="py-3 px-4">Ngày lắp đặt</th>
                  <th className="py-3 px-4">Chu kỳ</th>
                  <th className="py-3 px-4">Bảo dưỡng gần nhất</th>
                  <th className="py-3 px-4">Hạn kế tiếp</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                {isLoading && items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                      Đang tải danh sách bảo dưỡng…
                    </td>
                  </tr>
                ) : (
                  items.map((item) => {
                    const isNode = item.asset_kind === 'iot_node'
                    const meta = MAINTENANCE_STATUS_META[item.maintenance_status || 'unknown']
                    const label = isNode ? item.asset_id || '-' : cabinetLabel(item.asset_id)
                    const isPicked = selectedKeys.has(maintenanceTargetKey(item))
                    const pickBlock = isPicked
                      ? null
                      : maintenancePickBlock(item, selectedCommuneId) ||
                        (selected.length >= MAX_MAINTENANCE_TARGETS
                          ? `Mỗi phiếu tối đa ${MAX_MAINTENANCE_TARGETS} tài sản`
                          : null)
                    return (
                      <tr
                        key={`${item.asset_kind}-${item.asset_id}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="max-md:col-span-2 py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isPicked}
                              disabled={Boolean(pickBlock) || !item.asset_id}
                              title={pickBlock ?? undefined}
                              aria-label={`Chọn ${label}`}
                              onChange={() => togglePick(item)}
                              className="w-4 h-4 accent-cyan-600 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                            />
                            <div
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                                isNode
                                  ? 'bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 border-purple-200/50 dark:border-purple-800/50'
                                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200/50 dark:border-amber-800/50'
                              }`}
                            >
                              {isNode ? <Cpu className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
                            </div>
                            <div className="min-w-0">
                              <span className="block font-bold text-slate-900 dark:text-slate-100 truncate">{label}</span>
                              <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                                {isNode ? 'IoT node' : 'Tủ điện'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td data-label="Tủ điện" className="py-3.5 px-4 text-slate-700 dark:text-slate-200">
                          {isNode ? cabinetLabel(item.cabinet_id) : '-'}
                        </td>
                        <td data-label="Ngày lắp đặt" className="py-3.5 px-4 text-slate-700 dark:text-slate-200">
                          {formatYmdVn(item.install_date)}
                        </td>
                        <td data-label="Chu kỳ" className="py-3.5 px-4 text-slate-700 dark:text-slate-200">
                          {item.maintenance_interval_months != null ? `${item.maintenance_interval_months} tháng` : '-'}
                        </td>
                        <td data-label="Bảo dưỡng gần nhất" className="py-3.5 px-4 text-slate-700 dark:text-slate-200">
                          {formatDateVn(item.last_maintained_at)}
                        </td>
                        <td data-label="Hạn kế tiếp" className="py-3.5 px-4 font-bold text-slate-800 dark:text-slate-100">
                          {formatYmdVn(item.next_maintenance_due)}
                        </td>
                        <td data-label="Trạng thái" className="py-3.5 px-4">
                          <span
                            title={meta.hint}
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.className}`}
                          >
                            {meta.label}
                          </span>
                          {item.active_maintenance_work_order_id && (
                            <div className="mt-1">
                              <ActiveMaintenanceLink workOrderId={item.active_maintenance_work_order_id} />
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex justify-end gap-1">
                            {/* Đang có phiếu thì việc được ghi qua phiếu, không cho nhập tay */}
                            {!item.active_maintenance_work_order_id && (
                              <button
                                type="button"
                                data-short="Ghi nhận"
                                title="Ghi nhận bảo dưỡng"
                                aria-label={`Ghi nhận bảo dưỡng ${label}`}
                                onClick={() => item.asset_id && setLogItem(item)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <ClipboardPlus className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              data-short="Xem"
                              title={isNode ? 'Xem chi tiết IoT node' : 'Xem chi tiết tủ điện'}
                              aria-label={`Xem ${label}`}
                              onClick={() => openDetail(item)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!error && total > 0 && (
        <TablePagination
          currentListLength={total}
          currentPage={filter.page}
          pageSize={MAINTENANCE_DUE_PAGE_SIZE}
          totalPages={totalPages}
          unitLabel="tài sản"
          onPageChange={(page) => load({ ...filter, page })}
        />
      )}

      {logItem?.asset_id && logItem.asset_kind && (
        <MaintenanceLogModal
          assetKind={logItem.asset_kind}
          assetId={logItem.asset_id}
          assetLabel={logItem.asset_kind === 'iot_node' ? logItem.asset_id : cabinetLabel(logItem.asset_id)}
          communeId={logItem.commune_id}
          onClose={() => setLogItem(null)}
        />
      )}

      {detailCabinetId && (
        <CabinetDetailModal cabinet={detailCabinet} feeders={feeders} onClose={closeDetail} />
      )}

      {detailNodeId &&
        (() => {
          const node = nodes.find((n) => n.node_id === detailNodeId) ?? null
          const feeder = feederOfNode(feeders, detailNodeId)
          const cabinet = node?.cabinet_id ? cabinetById.get(node.cabinet_id) ?? null : null
          return (
            <IotNodeDetailModal
              key={detailNodeId}
              nodeId={detailNodeId}
              node={node}
              cabinet={
                cabinet || node?.cabinet_id
                  ? { name: cabinet?.cabinet_name || cabinet?.external_ref || null, code: cabinet?.external_ref || null }
                  : null
              }
              feederId={feeder?.feeder_id ?? null}
              feederLabel={feeder?.external_ref || null}
              showMaintenance
              onClose={closeDetail}
            />
          )
        })()}
    </div>
  )
}

export default MaintenanceDueTab
