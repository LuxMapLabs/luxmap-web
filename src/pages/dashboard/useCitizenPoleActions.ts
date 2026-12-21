import { useCallback, useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'sonner'
import type { RootState } from '../../redux/rootReducer'
import { clearCitizenPole, fetchCitizenPoleRequest } from '../../feature/dashboard/dashboardSlice'
import {
  clearPoleReports,
  fetchPoleReportsRequest,
  fetchReportDetailRequest,
} from '../../feature/citizen-reports/citizenReportsSlice'
import { citizenPoleFaults, opensWorkOrder } from '../../utils/dashboard/citizenScreening'
import type { CitizenPoleState, CitizenReportStatus } from '../../types/common/enums'
import type { CitizenReportItem } from '../../types/citizen-reports/citizen-reports'
import type { FaultItem } from '../../types/faults/faults'
import type { CitizenScreeningPole } from '../../types/statistics/citizen-screening'

interface Targets {
  openFault: (fault: FaultItem) => void
  openOrder: (workOrderId: string) => void
  refresh: () => void
}

// Cột chờ duyệt mở các báo cáo đang chờ; cột không có sự cố mở các báo cáo đã quyết (xem lại)
const REPORT_STATUSES: Partial<Record<CitizenPoleState, CitizenReportStatus[]>> = {
  awaiting_review: ['pending'],
  no_fault: ['accepted', 'merged', 'rejected'],
}

/** Bấm một dòng ở bảng "Cột bị báo nhiều nhất" thì mở đúng việc đang chờ của cột đó. */
export function useCitizenPoleActions({ openFault, openOrder, refresh }: Targets) {
  const dispatch = useDispatch()
  const request = useSelector((state: RootState) => state.dashboard.citizenPole)
  const poleReports = useSelector((state: RootState) => state.citizenReports.poleReports)
  const [choices, setChoices] = useState<{ state: CitizenPoleState; faults: FaultItem[] } | null>(null)
  const closeChoices = useCallback(() => setChoices(null), [])
  const [reportChoices, setReportChoices] = useState<CitizenReportItem[] | null>(null)
  const closeReportChoices = useCallback(() => setReportChoices(null), [])
  const openReport = useCallback(
    (reportId: string) => {
      setReportChoices(null)
      dispatch(fetchReportDetailRequest(reportId))
    },
    [dispatch]
  )

  // Báo cáo của cột đã về: một báo cáo thì mở thẳng popup duyệt, nhiều thì cho chọn
  useEffect(() => {
    if (!poleReports || poleReports.isLoading) return
    dispatch(clearPoleReports())
    const reports = poleReports.items.filter((r) => r.report_id)
    if (poleReports.error || reports.length === 0) {
      toast.info(poleReports.error ?? 'Tình trạng cột này vừa đổi. Đang tải lại số liệu.')
      refresh()
      return
    }
    if (reports.length === 1) openReport(reports[0].report_id!)
    else setReportChoices(reports)
  }, [poleReports, dispatch, openReport, refresh])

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
      const statuses = state ? REPORT_STATUSES[state] : undefined
      if (statuses) dispatch(fetchPoleReportsRequest({ poleId: pole_id, statuses }))
      else dispatch(fetchCitizenPoleRequest({ poleId: pole_id, state }))
    },
    [dispatch]
  )

  return {
    openPole,
    choices,
    openChoice: openFaultOrOrder,
    closeChoices,
    reportChoices,
    openReport,
    closeReportChoices,
  }
}
