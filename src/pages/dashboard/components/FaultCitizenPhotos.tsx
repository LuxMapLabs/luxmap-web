import React, { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Camera, Loader2 } from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import { fetchFaultPhotosRequest } from '../../../feature/citizen-reports/citizenReportsSlice'
import { CitizenReviewPhotoGallery } from '../../citizen-review/components/CitizenReviewPhotoGallery'

interface FaultCitizenPhotosProps {
  faultId: string
  poleId: string
  /** Sự cố nguồn dân quét QR: luôn hiện mục này, kể cả khi đang tải hoặc không có ảnh */
  isCitizen: boolean
}

export const FaultCitizenPhotos: React.FC<FaultCitizenPhotosProps> = ({ faultId, poleId, isCitizen }) => {
  const dispatch = useDispatch()
  const state = useSelector((root: RootState) => root.citizenReports?.faultPhotos)

  useEffect(() => {
    dispatch(fetchFaultPhotosRequest({ faultId, poleId }))
  }, [dispatch, faultId, poleId])

  const current = state?.faultId === faultId ? state : null
  const reports = current?.reports ?? []
  // Sự cố nguồn khác chỉ hiện mục này khi thật sự có phản ánh được gộp vào
  if (!isCitizen && reports.length === 0) return null

  return (
    <div className="space-y-1.5">
      <span className="text-slate-400 font-medium flex items-center gap-1">
        <Camera className="w-3.5 h-3.5 text-slate-400" />
        Ảnh người dân gửi:
      </span>
      {!current || current.isLoading ? (
        <p className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Đang tải ảnh...
        </p>
      ) : current.error ? (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
          <span>{current.error}</span>
          <button
            type="button"
            onClick={() => dispatch(fetchFaultPhotosRequest({ faultId, poleId }))}
            className="underline font-bold cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      ) : reports.length === 0 ? (
        <p className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-slate-500">
          Không tìm thấy phản ánh gắn với sự cố này.
        </p>
      ) : (
        reports.map((report) => (
          <CitizenReviewPhotoGallery
            key={report.report_id}
            reportId={report.report_id || ''}
            photos={report.submissions?.flatMap((s) => s.photos || []) || []}
            farThresholdM={report.photo_far_threshold_m}
          />
        ))
      )}
    </div>
  )
}

export default FaultCitizenPhotos
