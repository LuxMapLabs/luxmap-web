import { useCallback, useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { RootState } from '../../redux/rootReducer'
import { clearCitizenPole, fetchCitizenPoleRequest } from '../../feature/dashboard/dashboardSlice'
import { citizenPoleFaults, opensWorkOrder } from '../../utils/dashboard/citizenScreening'
import type { CitizenPoleState } from '../../types/common/enums'
import type { FaultItem } from '../../types/faults/faults'
import type { CitizenScreeningPole } from '../../types/statistics/citizen-screening'

interface Targets {
  openFault: (fault: FaultItem) => void
  openOrder: (workOrderId: string) => void
  refresh: () => void
}

/** Bấm một dòng ở bảng "Cột bị báo nhiều nhất" thì mở đúng việc đang chờ của cột đó. */
export function useCitizenPoleActions({ openFault, openOrder, refresh }: Targets) {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const request = useSelector((state: RootState) => state.dashboard.citizenPole)
  const [choices, setChoices] = useState<{ state: CitizenPoleState; faults: FaultItem[] } | null>(null)
  const closeChoices = useCallback(() => setChoices(null), [])

  const openFaultOrOrder = useCallback(
    (state: CitizenPoleState, fault: FaultItem) => {
      setChoices(null)
      if (opensWorkOrder(state) && fault.work_order_id) openOrder(fault.work_order_id)
      else openFault(fault)
    },
    [openFault, openOrder]
  )

  useEffect(() => {
    if (!request?.faults) return
    dispatch(clearCitizenPole())
    const faults = citizenPoleFaults(request.state, request.faults)
    if (faults.length === 0) {
      toast.info('Tình trạng cột này vừa đổi. Đang tải lại số liệu.')
      refresh()
      return
    }
    // Một sự cố, hoặc nhiều sự cố cùng nằm trong một phiếu thì mở thẳng; còn lại cho chọn
    const oneOrder =
      opensWorkOrder(request.state) &&
      Boolean(faults[0].work_order_id) &&
      faults.every((f) => f.work_order_id === faults[0].work_order_id)
    if (faults.length === 1 || oneOrder) openFaultOrOrder(request.state, faults[0])
    else setChoices({ state: request.state, faults })
  }, [request, dispatch, openFaultOrOrder, refresh])

  const openPole = useCallback(
    ({ pole_id, state }: CitizenScreeningPole) => {
      if (!pole_id) return
      const queue = `/citizen-reports?pole_id=${encodeURIComponent(pole_id)}`
      if (state === 'awaiting_review') navigate(`${queue}&status=pending`)
      else if (state === 'no_fault') navigate(`${queue}&status=accepted,merged,rejected`)
      else dispatch(fetchCitizenPoleRequest({ poleId: pole_id, state }))
    },
    [dispatch, navigate]
  )

  return { openPole, choices, openChoice: openFaultOrOrder, closeChoices }
}
