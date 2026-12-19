const POLL_MS = 100

/**
 * Chờ mọi ảnh trong biên bản tải xong trước khi chụp PDF hoặc in (EvidenceImage đánh dấu aria-busy khi đang tải).
 * Trả `false` nếu biên bản đã bị đóng trong lúc chờ; quá `timeoutMs` thì báo lỗi.
 */
export async function waitForImages(root: HTMLElement, timeoutMs = 30_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (root.isConnected && root.querySelector('[aria-busy="true"]')) {
    if (Date.now() >= deadline) throw new Error('Ảnh hiện trường tải quá lâu')
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  if (!root.isConnected) return false
  // Ảnh hỏng vẫn cho qua: khung ảnh đã tự báo lỗi
  await Promise.all(Array.from(root.querySelectorAll('img')).map((img) => img.decode?.().catch(() => undefined)))
  return true
}
