import React, { useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import type { CommuneItem } from '../../../types/admin/communes'
import type { CommuneLoadStatus } from './IotServerFormModal'
import { IotBridgeModal, inputClass, primaryButtonClass, secondaryButtonClass } from './IotBridgeModal'

interface ExportNodesModalProps {
  communes: CommuneItem[]
  communeStatus: CommuneLoadStatus
  onClose: () => void
  /** Danh sách commune_id được chọn; rỗng = tất cả xã. */
  onExport: (communeIds: string[]) => void
}

const STATUS_HINT: Record<Exclude<CommuneLoadStatus, 'ready'>, string> = {
  loading: 'Đang tải danh sách xã / phường…',
  failed: 'Không tải được danh sách xã / phường, chỉ xuất được tất cả xã.',
}

/** Chọn xã / phường trước khi xuất node IoT ra Excel. Mặc định tất cả xã. */
export const ExportNodesModal: React.FC<ExportNodesModalProps> = ({ communes, communeStatus, onClose, onExport }) => {
  const [all, setAll] = useState(true)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')

  const options = useMemo(
    () =>
      communes
        .filter((c): c is CommuneItem & { commune_id: string } => Boolean(c.commune_id))
        .map((c) => ({ id: c.commune_id, name: c.name || c.commune_id }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [communes],
  )
  const keyword = query.trim().toLowerCase()
  const visible = keyword
    ? options.filter((o) => o.name.toLowerCase().includes(keyword) || o.id.toLowerCase().includes(keyword))
    : options

  const toggle = (id: string) => {
    setAll(false)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const canExport = all || selected.size > 0

  return (
    <IotBridgeModal
      title="Xuất node IoT ra Excel"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Huỷ
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => onExport(all ? [] : [...selected])}
            className={`${primaryButtonClass} inline-flex items-center gap-1.5 disabled:cursor-not-allowed`}
          >
            <Download className="w-3.5 h-3.5" /> Xuất Excel
          </button>
        </>
      }
    >
      <p className="text-xs text-slate-500">Chọn xã / phường cần xuất. Mỗi file tối đa 5000 node.</p>

      <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={all}
          onChange={(e) => {
            setAll(e.target.checked)
            if (e.target.checked) setSelected(new Set())
          }}
          className="w-4 h-4 accent-primary cursor-pointer"
        />
        Tất cả xã / phường
      </label>

      {communeStatus === 'ready' ? (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm xã / phường…"
              aria-label="Tìm xã / phường"
              className={`${inputClass} pl-8`}
            />
          </div>
          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {visible.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-400">
                {options.length === 0 ? 'Chưa có xã / phường nào.' : 'Không có xã / phường khớp.'}
              </p>
            ) : (
              visible.map((o) => (
                <label key={o.id} className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={!all && selected.has(o.id)}
                    onChange={() => toggle(o.id)}
                    className="w-4 h-4 accent-primary cursor-pointer"
                  />
                  <span className="truncate">{o.name}</span>
                </label>
              ))
            )}
          </div>
          {!all && <p className="text-[11px] text-slate-500">Đã chọn {selected.size} xã / phường.</p>}
        </div>
      ) : (
        <p className="text-xs text-slate-500">{STATUS_HINT[communeStatus]}</p>
      )}
    </IotBridgeModal>
  )
}
