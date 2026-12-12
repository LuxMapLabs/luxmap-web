import { useCallback, useEffect, useMemo } from 'react'
import { useDispatch, useSelector, useStore } from 'react-redux'
import type { RootState } from '../../redux/rootReducer'
import { fetchAssetsRequest } from '../../feature/assets/assetSlice'
import { assetCodeOf, buildCabinetCodes, buildFeederCodes } from '../../utils/assets/assetCodes'

/**
 * Đổi cabinet_id / feeder_id (mã nội bộ, các API phiếu và sự cố chỉ trả mã này) sang mã external_ref để hiển thị.
 * Đọc danh sách tủ, mạch trong store; chưa có thì tải một lần. Chưa tra được thì hiện lại mã nội bộ.
 */
export function useAssetCodes(): {
  cabinetCode: (cabinetId?: string | null) => string
  feederCode: (feederId?: string | null) => string
} {
  const dispatch = useDispatch()
  const store = useStore<RootState>()
  const cabinets = useSelector((state: RootState) => state.assets?.cabinets)
  const feeders = useSelector((state: RootState) => state.assets?.feeders)

  useEffect(() => {
    // Đọc state mới nhất: nhiều nơi cùng dùng hook trong một lần render thì chỉ nơi đầu tiên gửi yêu cầu
    const assets = store.getState().assets
    if (!assets?.assetsLoaded && !assets?.cabinets?.length && !assets?.isLoadingAssets) dispatch(fetchAssetsRequest())
  }, [dispatch, store])

  const cabinetCodes = useMemo(() => buildCabinetCodes(cabinets), [cabinets])
  const feederCodes = useMemo(() => buildFeederCodes(feeders), [feeders])

  return {
    cabinetCode: useCallback((id?: string | null) => assetCodeOf(cabinetCodes, id), [cabinetCodes]),
    feederCode: useCallback((id?: string | null) => assetCodeOf(feederCodes, id), [feederCodes]),
  }
}
