import React, { useCallback, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, Info } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { MaintenanceDueItem } from '../../../types/assets/maintenance-due'
import type { MaintenanceTarget } from '../../../types/workorders/orders'
import { fetchDashboardMaintenanceRequest } from '../../../feature/dashboard/dashboardSlice'
import { OpsTabs } from '../../../components/ops/OpsTabs'
import { formatYmdVn } from '../../../utils/assets/assetRegister'
import { maintenanceTargetKey, toMaintenanceTarget } from '../../../utils/assets/maintenanceWorkOrder'
import { formatDate } from '../../../utils/dateUtils'
import {
  MAINTENANCE_SOON_DAYS,
  MAINTENANCE_SOON_OPTIONS,
  daysUntilDue,
  filterMaintenanceItems,
  maintenanceDueLabel,
  type MaintenanceListTab,
} from '../../../utils/dashboard/maintenanceList'
import { paginate } from '../../../utils/dashboard/warrantyList'
import { MOBILE_CARD_TABLE } from '../../../utils/ui/mobileTable'
import { getLocalTodayYmd } from '../../../utils/work-schedule/scheduleRules'
import { MaintenanceLatestModal, MaintenanceProgressBadge } from './MaintenanceLatestModal'
import { TablePager, TableSearchBox } from './TableCardControls'

/** Nội dung điền sẵn cho form tạo lịch bảo dưỡng */
export interface MaintenancePrefill {
  title: string
  targets: MaintenanceTarget[]
}

interface MaintenanceTableCardProps {
  /** Dashboard đang lọc theo tuyến: bảng này vẫn hiện toàn địa bàn */
  isSegmentFiltered: boolean
  onCreate: (prefill: MaintenancePrefill) => void
}

/** Tab "Bảo dưỡng tủ, node" của Dashboard: tủ điện và IoT node quá hạn, sắp đến hạn hoặc đang có phiếu bảo dưỡng */
export const MaintenanceTableCard: React.FC<MaintenanceTableCardProps> = ({ isSegmentFiltered, onCreate }) => {
  const dispatch = useDispatch()
  const { items, unknownCounts, cabinetNames, isLoaded, isLoading, error } = useSelector(
    (state: RootState) => state.dashboard.maintenance
  )
  const hasUnknown = Boolean(unknownCounts && unknownCounts.cabinet + unknownCounts.iotNode > 0)
  const [tab, setTab] = useState<MaintenanceListTab>('all')
  const [soonDays, setSoonDays] = useState<number>(MAINTENANCE_SOON_DAYS)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [opened, setOpened] = useState<MaintenanceDueItem | null>(null)
  // Theo dữ liệu mới nhất; thiết bị vừa rời danh sách thì giữ bản lúc mở để popup không tự đóng
  const openedItem = opened && (items.find((i) => maintenanceTargetKey(i) === maintenanceTargetKey(opened)) ?? opened)

  const today = getLocalTodayYmd()
  const cabinetName = useCallback(
    (cabinetId?: string | null) => (cabinetId && cabinetNames[cabinetId]) || cabinetId || '-',
    [cabinetNames]
  )
  const labelOf = (item: MaintenanceDueItem) =>
    item.asset_kind === 'iot_node' ? item.asset_id || '-' : cabinetName(item.asset_id)

  const countOf = (key: MaintenanceListTab) =>
    filterMaintenanceItems(items, key, '', today, cabinetName, soonDays).length
  const filtered = useMemo(
    () => filterMaintenanceItems(items, tab, query, today, cabinetName, soonDays),
    [items, tab, query, today, cabinetName, soonDays]
  )
  const view = paginate(filtered, page)
  const reload = () => dispatch(fetchDashboardMaintenanceRequest())

  // Chưa tải được lần nào thì không có gì để hiện; lỗi ở lần làm mới sau vẫn giữ bảng cũ kèm cảnh báo
  if (!isLoaded) {
    return error && !isLoading ? (
      <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center text-xs text-slate-600">
        <AlertTriangle className="h-6 w-6 text-rose-500" />
        {error}
        <button
          type="button"
          onClick={reload}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
        >
          Thử lại
        </button>
      </div>
    ) : (
      <p className="px-6 py-12 text-center text-xs text-slate-400">Đang tải danh sách bảo dưỡng…</p>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-4 pt-4">
        <OpsTabs
          value={tab}
          onChange={(next) => {
            setTab(next)
            setPage(1)
          }}
          items={[
            { key: 'all', label: 'Tất cả', count: items.length },
            { key: 'overdue', label: 'Quá hạn', count: countOf('overdue') },
            { key: 'soon', label: `Sắp tới ≤ ${soonDays} ngày`, count: countOf('soon') },
          ]}
        />
        <TableSearchBox
          value={query}
          onChange={(value) => {
            setQuery(value)
            setPage(1)
          }}
          placeholder="Tìm theo mã hoặc tên tủ, node..."
          ariaLabel="Tìm tủ điện hoặc IoT node theo mã, tên"
        />
      </div>

      {tab === 'soon' && (
        <div role="group" aria-label="Lọc theo số ngày tới hạn" className="flex flex-wrap items-center gap-2 px-6 pb-4 text-xs">
          <span className="mr-1 font-bold text-slate-600">Đến hạn trong:</span>
          {MAINTENANCE_SOON_OPTIONS.map((days) => {
            const active = soonDays === days
            return (
              <button
                key={days}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSoonDays(days)
                  setPage(1)
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-bold cursor-pointer select-none transition-all duration-200 ${
                  active
                    ? 'bg-sky-50 text-sky-700 border-sky-300 ring-2 ring-sky-200 shadow-md shadow-sky-200/60 -translate-y-0.5'
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-white hover:text-slate-700 hover:shadow-xs'
                }`}
              >
                <Check
                  className={`h-3.5 shrink-0 transition-all duration-200 ${active ? 'w-3.5 opacity-100' : 'w-0 opacity-0 -ml-1.5'}`}
                  aria-hidden
                />
                {days} ngày
              </button>
            )
          })}
        </div>
      )}

      {(isSegmentFiltered || hasUnknown || error) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 pb-3 text-[11px] text-slate-500">
          {error && (
            <span role="alert" className="font-semibold text-rose-600">
              Chưa cập nhật được, đang hiện dữ liệu của lần tải trước.{' '}
              <button type="button" onClick={reload} className="underline cursor-pointer">
                Thử lại
              </button>
            </span>
          )}
          {isSegmentFiltered && (
            <span className="inline-flex items-center gap-1">
              <Info className="h-3 w-3" />
              Không lọc theo tuyến: đang hiện tủ, node của cả địa bàn
            </span>
          )}
          {hasUnknown && (
            <span>
              Chưa tính được hạn bảo dưỡng:{' '}
              {/* Mở tab Tủ điện / Thiết bị IoT ở Quản lý tài sản, lọc sẵn "Chưa rõ hạn" */}
              {[
                { count: unknownCounts?.cabinet ?? 0, category: 'cabinets', label: 'tủ điện' },
                { count: unknownCounts?.iotNode ?? 0, category: 'iot_nodes', label: 'IoT node' },
              ]
                .filter((group) => group.count > 0)
                .map((group, index) => (
                  <React.Fragment key={group.category}>
                    {index > 0 && ', '}
                    <Link
                      to="/assets"
                      state={{ category: group.category, maintenanceFilter: 'unknown' }}
                      className="font-semibold text-teal-700 underline hover:text-teal-900"
                    >
                      {group.count} {group.label}
                    </Link>
                  </React.Fragment>
                ))}
            </span>
          )}
        </div>
      )}

      <div className="overflow-x-auto custom-scrollbar">
        <table aria-label="Bảo dưỡng tủ điện và IoT node" className={`w-full text-left text-xs border-collapse ${MOBILE_CARD_TABLE}`}>
          <thead className="bg-slate-50">
            <tr className="border-b border-slate-100 text-slate-500 font-semibold text-[11px]">
              <th className="py-2.5 px-6">Thiết bị</th>
              <th className="py-2.5 px-3">Vị trí</th>
              <th className="py-2.5 px-3">Hạn bảo dưỡng</th>
              <th className="py-2.5 px-3">Tình trạng hạn</th>
              <th className="py-2.5 px-6">Phiếu</th>
            </tr>
          </thead>
          <tbody>
            {view.rows.length > 0 ? (
              view.rows.map((item) => {
                const isNode = item.asset_kind === 'iot_node'
                const days = daysUntilDue(item, today)
                const label = labelOf(item)
                return (
                  <tr
                    key={`${item.asset_kind}-${item.asset_id}`}
                    onClick={() => setOpened(item)}
                    title="Bấm vào hàng để xem lịch sử bảo dưỡng"
                    className="group cursor-pointer border-b border-[#eef2f6] transition-colors duration-150 shadow-[inset_3px_0_0_transparent] hover:bg-teal-50/40 hover:shadow-[inset_3px_0_0_var(--color-blue-600)]"
                  >
                    <td className="py-3 px-6">
                      <div className="font-semibold text-slate-800">{label}</div>
                      <div className="text-[10px] text-slate-400">{isNode ? 'IoT node' : 'Tủ điện'}</div>
                    </td>
                    <td data-label="Vị trí" className="py-3 px-3 text-slate-700">
                      {/* Node: tủ chứa node ở trên, toạ độ ở dưới; tủ: chỉ toạ độ */}
                      {isNode && <div>{cabinetName(item.cabinet_id)}</div>}
                      <div className={isNode ? 'text-[10px] text-slate-400' : ''}>
                        {item.location ? (
                          <span className="font-mono">
                            {item.location.lat.toFixed(6)}, {item.location.lng.toFixed(6)}
                          </span>
                        ) : (
                          'Chưa định vị'
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-700">{formatYmdVn(item.next_maintenance_due)}</div>
                      <div className="text-[10px] text-slate-400">
                        {/* Chưa từng bảo dưỡng: backend tính hạn từ ngày lắp đặt */}
                        {!item.last_maintained_at && item.install_date
                          ? `Lắp đặt: ${formatYmdVn(item.install_date)}`
                          : `Gần nhất: ${formatDate(item.last_maintained_at) || '-'}`}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                          days !== null && days < 0
                            ? 'bg-red-50 text-red-700 border-red-200/60'
                            : 'bg-amber-50 text-amber-700 border-amber-200/60'
                        }`}
                      >
                        {maintenanceDueLabel(days)}
                      </span>
                    </td>
                    <td className="py-3 px-6 max-md:col-span-2">
                      {item.active_maintenance_work_order_id ? (
                        <MaintenanceProgressBadge workOrderId={item.active_maintenance_work_order_id} />
                      ) : (
                        <button
                          type="button"
                          aria-label={`Tạo phiếu bảo dưỡng ${label}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onCreate({ title: `Bảo dưỡng ${label}`, targets: [toMaintenanceTarget(item)] })
                          }}
                          className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-700 whitespace-nowrap transition hover:bg-teal-100 active:scale-95 cursor-pointer"
                        >
                          Tạo phiếu
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                  {query.trim() !== ''
                    ? 'Không có thiết bị nào khớp với từ khóa tìm kiếm'
                    : `Không có tủ điện hoặc IoT node nào ${
                        tab === 'overdue'
                          ? 'quá hạn bảo dưỡng'
                          : tab === 'soon'
                            ? `đến hạn bảo dưỡng trong ${soonDays} ngày tới`
                            : `quá hạn hoặc đến hạn bảo dưỡng trong ${MAINTENANCE_SOON_DAYS} ngày tới`
                      }`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500">
        <span>
          Hiển thị{' '}
          <strong className="text-slate-800 tabular-nums">
            {view.from}–{view.to}
          </strong>{' '}
          / <strong className="text-slate-800 tabular-nums">{filtered.length}</strong> thiết bị
        </span>
        <TablePager page={view.page} totalPages={view.totalPages} onPageChange={setPage} />
      </div>

      {openedItem && (
        <MaintenanceLatestModal
          item={openedItem}
          label={labelOf(openedItem)}
          cabinetLabel={openedItem.asset_kind === 'iot_node' ? cabinetName(openedItem.cabinet_id) : null}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  )
}
