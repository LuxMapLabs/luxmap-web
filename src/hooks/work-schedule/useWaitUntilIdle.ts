import { useCallback, useEffect, useRef } from 'react'

/**
 * Cho popup chờ một thao tác chạy trong saga xong rồi mới đóng (giữ spinner "đang xử lý").
 *
 * `busy` là cờ trong store: reducer bật khi nhận action Request, saga tắt khi xong (thành công hay lỗi).
 * Gọi `waitUntilIdle()` ngay sau khi dispatch: Promise trả về hoàn thành khi cờ chuyển từ bật sang tắt.
 */
export function useWaitUntilIdle(busy: boolean): () => Promise<void> {
  const waiters = useRef<(() => void)[]>([])
  const sawBusy = useRef(false)

  useEffect(() => {
    if (busy) {
      sawBusy.current = true
      return
    }
    if (!sawBusy.current) return
    sawBusy.current = false
    const pending = waiters.current
    waiters.current = []
    pending.forEach((resolve) => resolve())
  }, [busy])

  // Popup đóng giữa chừng (unmount) thì không để Promise treo
  useEffect(
    () => () => {
      const pending = waiters.current
      waiters.current = []
      pending.forEach((resolve) => resolve())
    },
    []
  )

  return useCallback(
    () =>
      new Promise<void>((resolve) => {
        waiters.current.push(resolve)
      }),
    []
  )
}
