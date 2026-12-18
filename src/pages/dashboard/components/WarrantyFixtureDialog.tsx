import React, { useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useDispatch, useSelector } from 'react-redux'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import { clearPoleAssetDetail, fetchPoleAssetDetailRequest } from '../../../feature/assets/assetSlice'
import type { ManagedFixture } from '../../../hooks/assets/useAssetData'
import type { WarrantyItem } from '../../../types/statistics/warranty'
import { lampCodeLabel } from '../../../utils/assets/fixtureLabel'
import { FixtureDetailModal } from '../../assets/components/fixtures/components/FixtureDetailModal'

interface WarrantyFixtureDialogProps {
  item: WarrantyItem
  onClose: () => void
}

/** Popup chi tiết bóng khi bấm một hàng ở tab "Bảo hành bóng đèn": tải cột rồi lấy đúng bộ đèn của hàng */
export const WarrantyFixtureDialog: React.FC<WarrantyFixtureDialogProps> = ({ item, onClose }) => {
  const dispatch = useDispatch()
  const detail = useSelector((state: RootState) => state.assets.poleAssetDetail)
  const poleId = item.pole_id || ''

  useEffect(() => {
    if (poleId) dispatch(fetchPoleAssetDetailRequest(poleId))
    return () => {
      dispatch(clearPoleAssetDetail())
    }
  }, [poleId, dispatch])

  const isCurrent = detail?.poleId === poleId
  const pole = isCurrent ? detail?.data?.pole ?? null : null

  const fixture = useMemo<ManagedFixture | null>(() => {
    if (!pole) return null
    const fixtures = pole.active_fixtures?.length ? pole.active_fixtures : pole.active_fixture ? [pole.active_fixture] : []
    const match = fixtures.find((f) => f.fixture_id === item.fixture_id)
    if (!match) return null
    return { ...match, pole_id: pole.pole_id, pole_external_ref: pole.external_ref ?? null, removed_date: null }
  }, [pole, item.fixture_id])

  if (fixture) {
    return <FixtureDetailModal isOpen fixture={fixture} onClose={onClose} />
  }

  const isLoading = !isCurrent || Boolean(detail?.isLoading)
  const error = isCurrent ? detail?.error ?? null : null

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      <div onClick={onClose} className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs animate-in fade-in" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết bóng đèn"
        className="relative z-10 w-full max-w-sm rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl animate-in zoom-in-95"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute right-3 top-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
        {isLoading ? (
          <div className="flex flex-col items-center gap-3 py-6 text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
            <span className="text-xs font-semibold">Đang tải thông tin bóng {lampCodeLabel(item.lamp_code)}...</span>
          </div>
        ) : (
          <div role="alert" className="flex flex-col items-center gap-3 py-4 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-slate-800">
              {error ? 'Không tải được thông tin bóng' : 'Bóng này không còn lắp trên cột'}
            </p>
            <p className="text-xs text-slate-500">
              {error || `Bóng ${lampCodeLabel(item.lamp_code)} có thể đã được thay hoặc tháo gỡ.`}
            </p>
            {error && poleId && (
              <button
                type="button"
                onClick={() => dispatch(fetchPoleAssetDetailRequest(poleId))}
                className="cursor-pointer rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-teal-700"
              >
                Tải lại
              </button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
