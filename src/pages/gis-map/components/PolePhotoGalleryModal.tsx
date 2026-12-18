import React, { useEffect, useMemo, useState } from 'react'
import { X, Images, Trash2, Star, Loader2, AlertTriangle, ImageOff, ArrowLeft } from 'lucide-react'
import type { PoleAssetPhotoItem } from '../../../types/assets/poles'
import { useAuthImage } from '../../../hooks/useAuthImage'
import type { PoleMapRepairPhoto } from '../../../types/map/poles'
import { formatDate } from '../../../utils/dateUtils'

/** Số ảnh tối đa backend giữ cho một cột (AssetPhotoService.MaxPhotos); ảnh đã gỡ không tính */
export const MAX_POLE_PHOTOS = 10

export interface PolePhotoGalleryModalProps {
  isOpen: boolean
  /** Mã hiển thị của cột (external_ref, không có thì pole_id) */
  poleLabel: string
  /** Danh sách đúng thứ tự backend trả (cũ nhất trước); modal tự đảo để hiện mới nhất trước */
  photos: PoleAssetPhotoItem[]
  repairPhoto?: PoleMapRepairPhoto
  /** Quản lý mới gỡ / chọn ảnh chính được (ManageAssets) */
  canHide: boolean
  hidingPhotoId: string | null
  onHide: (photoId: string) => void
  coveringPhotoId: string | null
  onSetCover: (photoId: string, cover: boolean) => void
  onClose: () => void
}

const PhotoThumb: React.FC<{ photo: PoleAssetPhotoItem; label: string; onOpen: () => void }> = ({
  photo,
  label,
  onOpen,
}) => {
  const thumb = useAuthImage(photo.thumbnail_url)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full aspect-4/3 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 transition cursor-pointer"
    >
      {thumb.url ? (
        <img src={thumb.url} alt={label} className="w-full h-full object-cover" />
      ) : thumb.hasError ? (
        <span className="w-full h-full flex flex-col items-center justify-center text-[10px] text-slate-400">
          <ImageOff className="w-5 h-5 mb-1" />
          Không tải được ảnh
        </span>
      ) : (
        <span className="block w-full h-full animate-pulse bg-slate-200 dark:bg-slate-700" />
      )}
    </button>
  )
}

const PhotoViewer: React.FC<{ photo: PoleAssetPhotoItem; label: string }> = ({ photo, label }) => {
  const original = useAuthImage(photo.original_url)
  const thumb = useAuthImage(photo.thumbnail_url)
  const url = original.url || thumb.url
  return (
    <div className="flex items-center justify-center bg-black rounded-lg min-h-72 max-h-[60dvh]">
      {url ? (
        <img src={url} alt={label} className="max-h-[58dvh] w-auto object-contain" />
      ) : original.hasError && thumb.hasError ? (
        <span className="flex flex-col items-center text-xs text-slate-400 py-16">
          <ImageOff className="w-6 h-6 mb-1" />
          Không tải được ảnh
        </span>
      ) : (
        <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
      )}
    </div>
  )
}

export const PolePhotoGalleryModal: React.FC<PolePhotoGalleryModalProps> = ({
  isOpen,
  poleLabel,
  photos,
  repairPhoto,
  canHide,
  hidingPhotoId,
  onHide,
  coveringPhotoId,
  onSetCover,
  onClose,
}) => {
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)

  const newestFirst = useMemo(() => {
    const assets = [...photos].reverse()
    if (!repairPhoto) return assets
    const repair = {
      photo_id: repairPhoto.evidence_id,
      created_at: repairPhoto.captured_at,
      thumbnail_url: repairPhoto.thumbnail_url,
      original_url: repairPhoto.original_url,
      is_cover: false,
    }
    return [repair, ...assets].sort((a, b) =>
      (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0)
    )
  }, [photos, repairPhoto])
  const viewing = newestFirst.find((p) => p.photo_id === viewingId) || null
  const confirming = newestFirst.find((p) => p.photo_id === confirmingId) || null

  // Ảnh đang xem / đang hỏi gỡ đã biến khỏi danh sách (gỡ xong) thì đóng các bước đó
  useEffect(() => {
    if (viewingId && !viewing) setViewingId(null)
    if (confirmingId && !confirming && !hidingPhotoId) setConfirmingId(null)
  }, [viewingId, viewing, confirmingId, confirming, hidingPhotoId])

  useEffect(() => {
    if (!isOpen) {
      setViewingId(null)
      setConfirmingId(null)
    }
  }, [isOpen])

  if (!isOpen) return null

  // Chưa chọn thì backend lấy ảnh hồ sơ mới nhất làm ảnh chính (ảnh sau sửa chữa không tính)
  const chosenCover = photos.find((p) => p.is_cover)
  const coverId = (chosenCover ?? photos[photos.length - 1])?.photo_id

  const isHiding = !!hidingPhotoId
  const isBusy = isHiding || !!coveringPhotoId
  const isRepairPhoto = (p: PoleAssetPhotoItem) => p.photo_id === repairPhoto?.evidence_id && !!repairPhoto
  const photoLabel = (p: PoleAssetPhotoItem) =>
    `${isRepairPhoto(p) ? 'Ảnh sau sửa chữa' : 'Ảnh cột'} ${poleLabel} ${formatDate(p.created_at) || '-'}`

  return (
    <div
      onClick={() => !isHiding && onClose()}
      className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-label={`Ảnh cột ${poleLabel}`}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90dvh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {viewing ? (
              <button
                type="button"
                onClick={() => setViewingId(null)}
                aria-label="Quay lại danh sách ảnh"
                className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <Images className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            )}
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Ảnh cột <span className="font-mono">{poleLabel}</span>
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {repairPhoto ? 'Ảnh tải lên: ' : ''}{photos.length}/{MAX_POLE_PHOTOS}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isHiding}
            aria-label="Đóng"
            className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto">
          {viewing ? (
            <div className="space-y-2">
              <PhotoViewer photo={viewing} label={photoLabel(viewing)} />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isRepairPhoto(viewing) ? 'Ngày chụp' : 'Ngày tải'}: {formatDate(viewing.created_at) || '-'}
              </p>
            </div>
          ) : newestFirst.length === 0 ? (
            <div className="py-10 flex flex-col items-center text-xs text-slate-400">
              <ImageOff className="w-6 h-6 mb-1" />
              Cột chưa có ảnh
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {newestFirst.map((p, i) => (
                <div key={p.photo_id || i} className="space-y-1">
                  <div className="relative">
                    <PhotoThumb photo={p} label={photoLabel(p)} onOpen={() => setViewingId(p.photo_id || null)} />
                    {p.photo_id === coverId && (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-semibold pointer-events-none">
                        {chosenCover ? 'Ảnh chính' : 'Ảnh chính (mặc định)'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {i === 0 ? 'Mới nhất · ' : ''}
                      {isRepairPhoto(p) ? 'Sau sửa chữa · ' : ''}
                      {formatDate(p.created_at) || '-'}
                    </span>
                    {canHide && p.photo_id && !isRepairPhoto(p) && (
                      <button
                        type="button"
                        onClick={() => setConfirmingId(p.photo_id || null)}
                        disabled={isBusy}
                        className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10.5px] font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {hidingPhotoId === p.photo_id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Trash2 className="w-3 h-3" />
                        )}
                        Gỡ ảnh
                      </button>
                    )}
                  </div>
                  {canHide && p.photo_id && !isRepairPhoto(p) && (
                    <button
                      type="button"
                      onClick={() => onSetCover(p.photo_id as string, !p.is_cover)}
                      disabled={isBusy}
                      aria-pressed={!!p.is_cover}
                      className={`w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        p.is_cover
                          ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {coveringPhotoId === p.photo_id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Star className={`w-3 h-3 ${p.is_cover ? 'fill-current' : ''}`} />
                      )}
                      {p.is_cover ? 'Bỏ chọn ảnh chính' : 'Đặt làm ảnh chính'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Hỏi lại trước khi gỡ (không dùng window.confirm) */}
        {confirming && confirming.photo_id && (
          <div className="absolute inset-0 rounded-2xl bg-slate-900/60 flex items-center justify-center p-4">
            <div
              role="alertdialog"
              aria-label="Xác nhận gỡ ảnh"
              className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 shrink-0 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">Gỡ ảnh khỏi hồ sơ cột?</h4>
                  <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                    Ảnh ngày {formatDate(confirming.created_at) || '-'} sẽ bị gỡ khỏi hồ sơ cột{' '}
                    <strong className="font-mono">{poleLabel}</strong> và không khôi phục được.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingId(null)}
                  disabled={isHiding}
                  className="px-3.5 py-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={() => onHide(confirming.photo_id as string)}
                  disabled={isHiding}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isHiding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  {isHiding ? 'Đang gỡ...' : 'Xác nhận gỡ'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
