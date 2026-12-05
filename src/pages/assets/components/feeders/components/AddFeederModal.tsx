import React, { useState, useEffect } from 'react'
import { useSelector } from 'react-redux'
import { Cable, Zap, CheckCircle2 } from 'lucide-react'
import type { RootState } from '../../../../../redux/rootReducer'
import { useShowCommune } from '../../../../../hooks/useShowCommune'
import { AssetModalFrame, AssetModalHeader, AssetModalFooter, AssetModalError } from '../../common/AssetModal'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import type { CreateFeederRequest } from '../../../../../types/assets/feeders'
import { CabinetSearchSelect } from '../../common/CabinetSearchSelect'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'
import { useCloseAfterMutation } from '../../../../../hooks/assets/useCloseAfterMutation'

export interface AddFeederModalProps {
  isOpen: boolean
  cabinets: CabinetListItem[]
  onClose: () => void
  onSave: (data: CreateFeederRequest) => void
}

export const AddFeederModal: React.FC<AddFeederModalProps> = ({
  isOpen,
  cabinets,
  onClose,
  onSave,
}) => {
  const { isSaving, markSent } = useCloseAfterMutation(onClose)
  const [feederName, setFeederName] = useState('')
  const [cabinetId, setCabinetId] = useState('')
  const [externalRef, setExternalRef] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const showCommune = useShowCommune()
  const currentUser = useSelector((state: RootState) => state.auth.user)
  const userCommuneId = currentUser?.communes?.[0]?.commune_id || currentUser?.commune_ids?.[0] || ''

  // Mỗi lần mở là form trống, không giữ dữ liệu lần trước
  useEffect(() => {
    if (isOpen) {
      setFeederName('')
      setCabinetId('')
      setExternalRef('')
      setErrorMsg(null)
    }
  }, [isOpen])

  if (!isOpen) return null

  const selectedCabinet = findByIdOrRef(cabinets, (c) => c.cabinet_id, cabinetId)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!feederName.trim()) {
      setErrorMsg('Vui lòng nhập tên mạch điện / lộ xuất tuyến!')
      return
    }

    // Xã lấy theo tủ, không chọn tủ thì theo xã của tài khoản
    const communeId = selectedCabinet?.commune_id || userCommuneId
    if (!communeId) {
      setErrorMsg('Vui lòng chọn tủ điện cấp nguồn để xác định xã của mạch.')
      return
    }

    const payload: CreateFeederRequest = {
      feeder_name: feederName.trim(),
      cabinet_id: selectedCabinet?.cabinet_id || null,
      cabinet_source: selectedCabinet ? 'verified' : null,
      external_ref: externalRef.trim() || null,
      commune_id: communeId,
    }

    onSave(payload)
    markSent()
  }

  return (
    <AssetModalFrame widthClass="max-w-lg">
      <AssetModalHeader
        icon={<Cable className="w-5 h-5" />}
        accent="emerald"
        title="Thêm mạch điện chiếu sáng"
        subtitle={'Tạo lộ xuất tuyến cấp nguồn cho các cột đèn'}
        onClose={onClose}
      />

      <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
        <AssetModalError message={errorMsg} />
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Chọn Tủ điện cấp nguồn */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Tủ Điện Cấp Nguồn:
            </label>
            <CabinetSearchSelect
              cabinets={cabinets}
              value={cabinetId}
              onChange={(newCabId) => setCabinetId(newCabId)}
              placeholder="-- Chọn tủ điện đấu nối --"
              accentColor="blue"
              allowClear={true}
              getId={(c) => c.cabinet_id || ''}
            />
            <p className="text-[11px] text-slate-400 italic">
              Lộ xuất tuyến sẽ được gắn trực tiếp vào trạm tủ điều khiển này.
            </p>
          </div>

          {/* Tên Mạch Điện */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Tên Mạch Điện (Lộ xuất tuyến) <span className="text-rose-500">*</span>:
            </label>
            <input
              type="text"
              value={feederName}
              onChange={(e) => setFeederName(e.target.value)}
              placeholder="Ví dụ: Lộ 1 - Tuyến Tỉnh Lộ 8"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
              required
            />
          </div>

          {/* Mã Tham Chiếu Quản Lý (External Ref) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Mã Tham Chiếu Quản Lý (Tùy chọn):
            </label>
            <input
              type="text"
              value={externalRef}
              onChange={(e) => setExternalRef(e.target.value)}
              placeholder="Ví dụ: FDR-CAB-TL8-A"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Địa bàn theo tủ: chỉ quản trị thấy nhiều xã */}
          {showCommune && selectedCabinet && (
            <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 rounded-xl text-xs space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-bold">
                <Zap className="w-3.5 h-3.5 text-emerald-600" />
                <span>Khu vực quản lý theo tủ điện:</span>
              </div>
              <p className="text-emerald-700 dark:text-emerald-400 font-mono text-[11px]">
                {selectedCabinet.commune_name || '-'}
              </p>
            </div>
          )}

        </div>

        <AssetModalFooter
          onCancel={onClose}
          submitLabel={isSaving ? 'Đang lưu…' : 'Lưu mạch điện'}
          loading={isSaving}
          submitIcon={<CheckCircle2 className="w-4 h-4" />}
        />
      </form>
    </AssetModalFrame>
  )
}
