import { useEffect, useState } from 'react'
import { mapAPI } from '../feature/map/mapAPI'

export interface AuthImageState {
  url: string | null
  isLoading: boolean
  hasError: boolean
}

/**
 * Tải ảnh từ endpoint cần Bearer token thành blob URL để gắn vào thẻ img.
 * Truyền `null` (hoặc enabled=false) thì không tải gì. Blob URL tự thu hồi khi đổi ảnh hoặc unmount.
 */
export const useAuthImage = (path: string | null | undefined, enabled = true): AuthImageState => {
  const activePath = enabled ? path || null : null
  const [result, setResult] = useState<(AuthImageState & { path: string }) | null>(null)

  useEffect(() => {
    setResult(null)
    if (!activePath) return

    let cancelled = false
    let objectUrl: string | null = null

    mapAPI
      .fetchPhotoBlob(activePath)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        if (cancelled) {
          URL.revokeObjectURL(objectUrl)
          return
        }
        setResult({ path: activePath, url: objectUrl, isLoading: false, hasError: false })
      })
      .catch(() => {
        if (!cancelled) setResult({ path: activePath, url: null, isLoading: false, hasError: true })
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [activePath])

  // Khi đổi cột, không dùng lại URL của ảnh cũ trong lúc ảnh mới đang tải.
  return result && result.path === activePath
    ? result
    : { url: null, isLoading: !!activePath, hasError: false }
}
