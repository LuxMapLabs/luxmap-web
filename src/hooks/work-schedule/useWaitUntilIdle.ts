import { useCallback, useEffect, useRef } from 'react'

/**
 * Cho popup chờ một thao tác chạy trong saga xong rồi mới đóng (giữ spinner "đang xử lý").
 *
 * `busy` là cờ trong store: reducer bật khi nhận action Request, saga tắt khi xong (thành công hay lỗi).
 * Gọi `waitUntilIdle()` ngay sau khi dispatch: Promise trả về hoàn thành khi cờ chuyển từ bật sang tắt.
 *
 * Truyền thêm `error` (lỗi trong store, ghi cùng lúc tắt cờ) thì Promise trả `true` khi thành công, `false` khi lỗi,
 * để popup chỉ đóng khi máy chủ nhận thao tác.
 */
export function useWaitUntilIdle(busy: boolean, error: string | null = null): () => Promise<boolean> {
  const waiters = useRef<((succeeded: boolean) => void)[]>([])
  const sawBusy = useRef(false)
  const errorRef = useRef(error)
  errorRef.current = error

  useEffect(() => {
    if (busy) {
      sawBusy.current = true
      return
    }
    if (!sawBusy.current) return
    sawBusy.current = false
    const pending = waiters.current
    waiters.current = []
    pending.forEach((resolve) => resolve(!errorRef.current))
  }, [busy])

  // Popup đóng giữa chừng (unmount) thì không để Promise treo
  useEffect(
    () => () => {
      const pending = waiters.current
      waiters.current = []
      pending.forEach((resolve) => resolve(false))
    },
    []
  )

  return useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        waiters.current.push(resolve)
      }),
    []
  )
}
