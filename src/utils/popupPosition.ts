/** Kích thước ước lượng của lịch, dùng khi chưa đo được (lần mở đầu tiên) */
export const POPUP_WIDTH = 290
export const POPUP_FALLBACK_HEIGHT = 372
const POPUP_GAP = 8
const VIEWPORT_MARGIN = 8

export interface PopupPosition {
  top: number
  left: number
  /** true: lịch mở phía trên ô chọn vì phía dưới không đủ chỗ */
  placement: 'below' | 'above'
}

/**
 * Vị trí lịch (toạ độ viewport, dùng cho position: fixed): mở phía dưới ô chọn, nếu không đủ chỗ thì lật lên trên;
 * cả hai phía đều thiếu thì chọn phía rộng hơn. Luôn kẹp trong khung nhìn theo chiều ngang.
 */
export function computePopupPosition(
  trigger: { top: number; bottom: number; left: number; right: number },
  popup: { width: number; height: number },
  viewport: { width: number; height: number },
  align: 'left' | 'right' = 'left'
): PopupPosition {
  const spaceBelow = viewport.height - trigger.bottom - POPUP_GAP - VIEWPORT_MARGIN
  const spaceAbove = trigger.top - POPUP_GAP - VIEWPORT_MARGIN
  const placement: PopupPosition['placement'] =
    popup.height <= spaceBelow || spaceBelow >= spaceAbove ? 'below' : 'above'
  const rawTop = placement === 'below' ? trigger.bottom + POPUP_GAP : trigger.top - POPUP_GAP - popup.height
  const top = Math.max(VIEWPORT_MARGIN, Math.min(rawTop, viewport.height - popup.height - VIEWPORT_MARGIN))
  const rawLeft = align === 'right' ? trigger.right - popup.width : trigger.left
  const left = Math.max(VIEWPORT_MARGIN, Math.min(rawLeft, viewport.width - popup.width - VIEWPORT_MARGIN))
  return { top, left, placement }
}
