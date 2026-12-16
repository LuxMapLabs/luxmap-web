import { useCallback, useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../redux/rootReducer'
import { fetchPoleCodesRequest } from '../../feature/assets/assetSlice'
import { poleCode } from '../../utils/assets/poleCode'

/** Tên cột là pole_id. Vẫn tải bảng mã khảo sát cho các ô tìm kiếm dùng chung. */
export function usePoleCode(): (poleId?: string | null) => string {
  const dispatch = useDispatch()
  const codes = useSelector((state: RootState) => state.assets?.poleCodes)
  const loaded = useSelector((state: RootState) => state.assets?.poleCodesLoaded)
  const loading = useSelector((state: RootState) => state.assets?.isLoadingPoleCodes)

  useEffect(() => {
    if (!loaded && !loading) dispatch(fetchPoleCodesRequest())
    // chỉ tải một lần khi chưa có bảng tra
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, dispatch])

  return useCallback((poleId?: string | null) => poleCode(codes, poleId), [codes])
}
