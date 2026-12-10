/** Lấy `error.message` từ body lỗi chuẩn của backend (`{ error: { code, message } }`), không có thì dùng câu mặc định. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { error?: { message?: string } } } }
  return err?.response?.data?.error?.message || fallback
}

/** Câu backend trả kèm 409 ASSET_IN_USE khi node còn là tài sản của phiếu bảo dưỡng chưa nghiệm thu / huỷ */
export const NODE_IN_MAINTENANCE_BACKEND_MESSAGE =
  'This node is an unreleased maintenance target. Verify or cancel its work order before deletion.'

export const NODE_IN_MAINTENANCE_MESSAGE =
  'Node đang nằm trong một phiếu bảo dưỡng chưa nghiệm thu hoặc chưa huỷ. Hãy nghiệm thu hoặc huỷ phiếu đó trước khi xoá.'

/**
 * Lỗi xoá node IoT: cùng mã 409 ASSET_IN_USE còn có lý do khác (rơ-le đang đấu nối...),
 * nên chỉ đổi sang câu tiếng Việt khi đúng là node đang thuộc phiếu bảo dưỡng.
 */
export function nodeDeleteErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { error?: { code?: string; message?: string } } } }
  const body = err?.response?.data?.error
  if (body?.code === 'ASSET_IN_USE' && body.message?.trim() === NODE_IN_MAINTENANCE_BACKEND_MESSAGE) {
    return NODE_IN_MAINTENANCE_MESSAGE
  }
  return apiErrorMessage(error, fallback)
}
