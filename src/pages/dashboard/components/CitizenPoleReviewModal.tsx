import React, { useEffect, useMemo, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from '../../../redux/store'
import {
  acceptReportRequest,
  clearReportDetail,
  mergeReportRequest,
  rejectReportRequest,
} from '../../../feature/citizen-reports/citizenReportsSlice'
import { fetchAssetsRequest } from '../../../feature/assets/assetSlice'
import { CitizenReviewDetailModal } from '../../citizen-review/components/CitizenReviewDetailModal'
import type {
  AcceptCitizenReportRequest,
  MergeCitizenReportRequest,
  RejectCitizenReportRequest,
} from '../../../types/citizen-reports/citizen-reports'

/**
 * Popup duyệt báo cáo công dân ngay trên Dashboard (cùng popup của trang hàng chờ).
 * `onDecided` chạy khi một quyết định vừa xong, để Dashboard tải lại số liệu.
 */
export const CitizenPoleReviewModal: React.FC<{ onDecided: () => void }> = ({ onDecided }) => {
  const dispatch = useDispatch<AppDispatch>()
  const { selectedReportId, selectedDetail, isFetchingDetail, isSubmittingDecision } = useSelector(
    (state: RootState) => state.citizenReports
  )
  const poles = useSelector((state: RootState) => state.assets.poles)

  // Popup tra mã cột và bộ đèn trong danh sách cột; Dashboard không tự tải nên tải khi mở lần đầu
  const hasReport = Boolean(selectedReportId)
  useEffect(() => {
    if (hasReport && poles.length === 0) dispatch(fetchAssetsRequest())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasReport, dispatch])

  const communeNames = useMemo(() => {
    const map: Record<string, string> = {}
    poles.forEach((p) => {
      if (p.commune_id && p.commune_name) map[p.commune_id] = p.commune_name
    })
    return map
  }, [poles])

  const wasSubmitting = useRef(false)
  useEffect(() => {
    if (wasSubmitting.current && !isSubmittingDecision) onDecided()
    wasSubmitting.current = isSubmittingDecision
  }, [isSubmittingDecision, onDecided])

  // Gửi quyết định rồi đóng popup, như ở trang hàng chờ; kết quả về qua toast và `onDecided`
  const handleAccept = (data: AcceptCitizenReportRequest) => {
    if (!selectedReportId) return
    dispatch(acceptReportRequest({ reportId: selectedReportId, data }))
    dispatch(clearReportDetail())
  }
  const handleMerge = (data: MergeCitizenReportRequest) => {
    if (!selectedReportId) return
    dispatch(mergeReportRequest({ reportId: selectedReportId, data }))
    dispatch(clearReportDetail())
  }
  const handleReject = (data: RejectCitizenReportRequest) => {
    if (!selectedReportId) return
    dispatch(rejectReportRequest({ reportId: selectedReportId, data }))
    dispatch(clearReportDetail())
  }

  return (
    <CitizenReviewDetailModal
      isOpen={hasReport}
      detail={selectedDetail}
      poles={poles}
      communeNames={communeNames}
      isLoading={isFetchingDetail}
      isSubmittingDecision={isSubmittingDecision}
      onClose={() => dispatch(clearReportDetail())}
      onAccept={handleAccept}
      onMerge={handleMerge}
      onReject={handleReject}
    />
  )
}
