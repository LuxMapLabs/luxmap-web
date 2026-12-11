import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { AlertTriangle, Loader2, RefreshCw, Search, Wrench, X } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { MaintenanceDueItem } from '../../../types/assets/maintenance-due'
import type { MaintenanceTarget } from '../../../types/workorders/orders'
import { fetchMaintenanceTargetsRequest } from '../../../feature/assets/assetSlice'
import { MAINTENANCE_STATUS_META, formatYmdVn } from '../../../utils/assets/assetRegister'
import {
  MAX_MAINTENANCE_TARGETS,
  maintenancePickBlock,
  maintenanceTargetKey,
  toMaintenanceTarget,
} from '../../../utils/assets/maintenanceWorkOrder'

interface MaintenanceAssetSelectorProps {
  selected: MaintenanceTarget[]
  /** Xã của tài sản đã chọn; null khi chưa chọn gì */
  communeId: string | null
  onChange: (targets: MaintenanceTarget[]) => void
}

/** Chọn tủ điện / IoT node cho phiếu bảo dưỡng; quá hạn đứng trước (backend sắp theo hạn kế tiếp) */
export const MaintenanceAssetSelector: React.FC<MaintenanceAssetSelectorProps> = ({ selected, communeId, onChange }) => {
  const dispatch = useDispatch()
  const targets = useSelector((state: RootState) => state.assets.maintenanceTargets)
  const cabinets = useSelector((state: RootState) => state.assets.cabinets)
  const items = useMemo(() => targets?.items ?? [], [targets?.items])
  const isLoading = !targets || targets.isLoading
  const error = targets?.error ?? null

  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<'' | 'cabinet' | 'iot_node'>('')

  useEffect(() => {
    dispatch(fetchMaintenanceTargetsRequest())
  }, [dispatch])

  const cabinetNames = useMemo(
    () => new Map(cabinets.map((c) => [c.cabinet_id, c.cabinet_name || c.external_ref || c.cabinet_id])),
    [cabinets]
  )
  const labelOf = (t: { asset_kind?: string; asset_id?: string | null }) =>
    (t.asset_kind === 'cabinet' && cabinetNames.get(t.asset_id ?? null)) || t.asset_id || '-'

  const selectedKeys = useMemo(() => new Set(selected.map(maintenanceTargetKey)), [selected])

  // Danh sách có sẵn lúc mở form là của lần trước: chỉ đối chiếu lựa chọn sau khi đã tải lại xong
  const staleItems = useRef(targets?.items)

  // Tài sản vừa vào phiếu khác hoặc không còn tồn tại: bỏ khỏi lựa chọn để không gửi lên rồi bị từ chối
  useEffect(() => {
    if (isLoading || error || selected.length === 0 || targets?.items === staleItems.current) return
    const free = new Set(items.filter((i) => !i.active_maintenance_work_order_id).map(maintenanceTargetKey))
    const kept = selected.filter((t) => free.has(maintenanceTargetKey(t)))
    if (kept.length !== selected.length) onChange(kept)
  }, [items, targets?.items, isLoading, error, selected, onChange])

  const q = search.trim().toLowerCase()
  const visible = items.filter((item) => {
    if (kind && item.asset_kind !== kind) return false
    if (!q) return true
    const cabinet = cabinetNames.get(item.cabinet_id ?? null) || ''
    return [item.asset_id, labelOf(item), cabinet].some((text) => (text || '').toLowerCase().includes(q))
  })

  const toggle = (item: MaintenanceDueItem) => {
    const key = maintenanceTargetKey(item)
    onChange(
      selectedKeys.has(key)
        ? selected.filter((t) => maintenanceTargetKey(t) !== key)
        : [...selected, toMaintenanceTarget(item)]
    )
  }

  return (
    <div className="flex flex-col gap-2.5 p-3.5 bg-cyan-50/40 border border-cyan-200/90 rounded-2xl text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-black text-slate-900">
          <Wrench className="w-4 h-4 text-cyan-600 shrink-0" />
          Tài sản cần bảo dưỡng (*):
          <span className="text-[11px] font-bold text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded-full">
            Đã chọn {selected.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => dispatch(fetchMaintenanceTargetsRequest())}
          disabled={isLoading}
          title="Tải lại danh sách tài sản"
          className="p-1 rounded-lg text-slate-500 hover:text-cyan-700 hover:bg-white cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => dispatch(fetchMaintenanceTargetsRequest())}
            className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-700 font-bold text-[11px] hover:bg-rose-100 cursor-pointer shrink-0"
          >
            Thử lại
          </button>
        </div>
      ) : isLoading && items.length === 0 ? (
        <div className="py-5 flex items-center justify-center gap-2 font-medium text-slate-500 bg-white rounded-xl border border-slate-200">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
          Đang tải danh sách tủ điện và IoT node…
        </div>
      ) : items.length === 0 ? (
        <div className="py-4 px-3 text-center rounded-xl bg-white border border-slate-200 text-slate-500">
          Địa bàn chưa có tủ điện hoặc IoT node nào.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50/70 flex items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                // Enter trong ô tìm kiếm không được gửi cả form tạo sự vụ
                onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                aria-label="Tìm tài sản bảo dưỡng"
                placeholder="Tìm theo tên hoặc mã..."
                className="w-full pl-8 pr-2 py-1.5 font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-cyan-500 placeholder:text-slate-400"
              />
            </div>
            <select
              aria-label="Lọc loại tài sản"
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
              className="px-2 py-1.5 font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
            >
              <option value="">Tất cả</option>
              <option value="cabinet">Tủ điện</option>
              <option value="iot_node">IoT node</option>
            </select>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
            {visible.length === 0 ? (
              <div className="py-4 text-center text-slate-400 italic">Không có tài sản nào khớp bộ lọc.</div>
            ) : (
              visible.map((item) => {
                const key = maintenanceTargetKey(item)
                const checked = selectedKeys.has(key)
                const block = maintenancePickBlock(item, communeId)
                const isFull = !checked && selected.length >= MAX_MAINTENANCE_TARGETS
                const disabled = !checked && (Boolean(block) || isFull)
                const meta = MAINTENANCE_STATUS_META[item.maintenance_status || 'unknown']
                const isNode = item.asset_kind === 'iot_node'
                return (
                  <label
                    key={key}
                    className={`px-3 py-2 flex items-center gap-2.5 ${
                      disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50'
                    } ${checked ? 'bg-cyan-50/80' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggle(item)}
                      aria-label={`Chọn ${labelOf(item)}`}
                      className="w-4 h-4 accent-cyan-600 shrink-0"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-slate-900 truncate">{labelOf(item)}</span>
                      <span className="block text-[11px] text-slate-500 truncate">
                        {isNode ? `IoT node · Tủ ${cabinetNames.get(item.cabinet_id ?? null) || '-'}` : 'Tủ điện'}
                        {' · Hạn: '}
                        {formatYmdVn(item.next_maintenance_due)}
                      </span>
                      {!checked && (block || isFull) && (
                        <span className="block text-[11px] font-semibold text-amber-700">
                          {block || `Mỗi phiếu tối đa ${MAX_MAINTENANCE_TARGETS} tài sản`}
                        </span>
                      )}
                    </span>
                    <span
                      title={meta.hint}
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                  </label>
                )
              })
            )}
          </div>
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {selected.map((t) => (
            <span
              key={maintenanceTargetKey(t)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-600 text-white text-[11px] font-bold"
            >
              {labelOf(t)}
              <button
                type="button"
                onClick={() => onChange(selected.filter((s) => maintenanceTargetKey(s) !== maintenanceTargetKey(t)))}
                className="hover:text-cyan-200 cursor-pointer"
                aria-label={`Bỏ chọn ${labelOf(t)}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export default MaintenanceAssetSelector
