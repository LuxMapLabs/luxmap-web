/** Câu tiếng Việt cho lỗi đăng nhập. Chọn theo mã lỗi và HTTP status, không hiện message tiếng Anh của backend */
const BY_CODE: Record<string, string> = {
  INVALID_CREDENTIALS: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
  ACCOUNT_LOCKED: 'Tài khoản đã bị khóa. Vui lòng liên hệ Quản trị viên.',
  COMMUNE_INACTIVE: 'Xã được gán cho tài khoản này đã ngừng hoạt động. Vui lòng liên hệ Quản trị viên.',
  RATE_LIMITED: 'Bạn thử đăng nhập quá nhiều lần. Vui lòng đợi một lát rồi thử lại.',
}

export function loginErrorMessage(error: unknown, fallback = 'Đăng nhập thất bại'): string {
  const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } })?.response
  if (!response) return 'Không thể kết nối đến máy chủ Backend. Vui lòng kiểm tra API hoặc cấu hình HTTPS/CORS.'

  const known = BY_CODE[response.data?.error?.code ?? '']
  if (known) return known

  const status = response.status ?? 0
  if (status === 401) return BY_CODE.INVALID_CREDENTIALS
  if (status === 403) return 'Truy cập bị từ chối: Origin hoặc quyền hạn không hợp lệ.'
  if (status === 400) return 'Dữ liệu đăng nhập không hợp lệ.'
  if (status === 429) return BY_CODE.RATE_LIMITED
  if (status >= 500) return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
  return fallback
}
