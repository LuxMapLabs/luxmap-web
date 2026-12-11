import React, { useCallback, useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Loader2, Pencil } from 'lucide-react'
import type { AppDispatch } from '../../../../../redux/store'
import type { RootState } from '../../../../../redux/rootReducer'
import {
  clearIotNodeDetail,
  fetchIotNodeDetailRequest,
  updateIotNodeRequest,
} from '../../../../../feature/assets/assetSlice'
import { useCloseAfterMutation } from '../../../../../hooks/assets/useCloseAfterMutation'
import { AssetMaintenanceSummary } from '../../common/AssetMaintenanceSummary'
import { AssetRegisterFields } from '../../common/AssetRegisterFields'
import { AssetMaintenanceHistory } from '../../maintenance/AssetMaintenanceHistory'
import {
  parseAssetRegister,
  toAssetRegisterDraft,
  type AssetRegisterDraft,
  type AssetRegisterField,
} from '../../../../../utils/assets/assetRegister'

const NODE_REGISTER_FIELDS: AssetRegisterField[] = ['install_date', 'maintenance_interval_months']

/**
 * Khối "Bảo dưỡng" trong popup chi tiết node của Quản lý: đọc bản ghi tài sản `GET /assets/iot-nodes/{id}`
 * (danh sách `/iot/nodes` không có các trường này) và cho sửa ngày lắp đặt, chu kỳ bảo dưỡng.
 */
export const IotNodeMaintenanceSection: React.FC<{ nodeId: string }> = ({ nodeId }) => {
  const dispatch = useDispatch<AppDispatch>()
  const detailState = useSelector((state: RootState) => state.assets.iotNodeDetail)
  const detail = detailState?.nodeId === nodeId ? detailState.data : null
  const isLoading = detailState?.nodeId !== nodeId || Boolean(detailState?.isLoading && !detailState.data)
  const loadError = detailState?.nodeId === nodeId ? detailState.error : null

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<AssetRegisterDraft>(() => toAssetRegisterDraft())
  const [formError, setFormError] = useState<string | null>(null)
  const closeEditor = useCallback(() => setEditing(false), [])
  const { isSaving, markSent } = useCloseAfterMutation(closeEditor)

  useEffect(() => {
    dispatch(fetchIotNodeDetailRequest(nodeId))
    return () => {
      dispatch(clearIotNodeDetail())
    }
  }, [nodeId, dispatch])

  const startEdit = () => {
    setDraft(toAssetRegisterDraft(detail))
    setFormError(null)
    setEditing(true)
  }

  const handleSave = () => {
    if (!detail) return
    const parsed = parseAssetRegister(draft)
    if (parsed.error !== null) {
      setFormError(parsed.error)
      return
    }
    setFormError(null)
    dispatch(
      updateIotNodeRequest({
        nodeId,
        data: {
          // PUT bắt buộc data_source; gửi lại giá trị đang có để không đổi phần khác của node
          data_source: detail.data_source,
          supports_remote_control: detail.supports_remote_control,
          install_date: parsed.values.install_date,
          maintenance_interval_months: parsed.values.maintenance_interval_months,
        },
      })
    )
    markSent()
  }

  if (isLoading) {
    return (
      <div className="p-4 border border-cyan-200/70 dark:border-cyan-900/50 rounded-2xl flex items-center gap-2 text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Đang tải thông tin bảo dưỡng…</span>
      </div>
    )
  }

  if (loadError || !detail) {
    return (
      <p
        role="alert"
        className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-200 font-medium"
      >
        {loadError || 'Không tìm thấy bản ghi tài sản của node.'}
      </p>
    )
  }

  if (!editing) {
    return (
      <div className="space-y-3">
        <AssetMaintenanceSummary
          installDate={detail.install_date}
          intervalMonths={detail.maintenance_interval_months}
          lastMaintainedAt={detail.last_maintained_at}
          nextMaintenanceDue={detail.next_maintenance_due}
          status={detail.maintenance_status}
          activeWorkOrderId={detail.active_maintenance_work_order_id}
          action={
            <button
              type="button"
              onClick={startEdit}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/40 cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              Sửa
            </button>
          }
        />
        <AssetMaintenanceHistory
          assetKind="iot_node"
          assetId={nodeId}
          assetLabel={nodeId}
          communeId={detail.commune_id}
          activeWorkOrderId={detail.active_maintenance_work_order_id}
        />
      </div>
    )
  }

  return (
    <div className="p-4 bg-cyan-50/40 dark:bg-cyan-950/10 border border-cyan-200/70 dark:border-cyan-900/50 rounded-2xl space-y-3">
      <p className="font-bold text-slate-800 dark:text-slate-100">Sửa thông tin bảo dưỡng</p>
      <AssetRegisterFields
        fields={NODE_REGISTER_FIELDS}
        value={draft}
        onChange={(field, value) => setDraft((prev) => ({ ...prev, [field]: value }))}
        idPrefix={`node-${nodeId}`}
        labelClassName="block mb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
        inputClassName="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-600"
      />
      <p className="text-[11px] text-slate-400 italic">
        Để trống nếu chưa biết. Có chu kỳ bảo dưỡng thì hệ thống mới tính được hạn kế tiếp.
      </p>
      {formError && (
        <p role="alert" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
          {formError}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setEditing(false)}
          disabled={isSaving}
          className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          Hủy
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {isSaving ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
    </div>
  )
}
