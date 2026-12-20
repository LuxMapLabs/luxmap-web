import { describe, expect, it } from 'vitest'
import { loginErrorMessage } from '../../utils/auth/loginError'

const fail = (status: number, code?: string, message = 'Incorrect username or password.') => ({
  response: { status, data: { error: { code, message } } },
})

describe('loginErrorMessage', () => {
  it('chọn câu tiếng Việt theo mã lỗi, không hiện message tiếng Anh của backend', () => {
    expect(loginErrorMessage(fail(401, 'INVALID_CREDENTIALS'))).toBe('Tên đăng nhập hoặc mật khẩu không chính xác.')
    expect(loginErrorMessage(fail(403, 'ACCOUNT_LOCKED'))).toContain('đã bị khóa')
    expect(loginErrorMessage(fail(403, 'COMMUNE_INACTIVE'))).toContain('ngừng hoạt động')
    expect(loginErrorMessage(fail(429, 'RATE_LIMITED'))).toContain('quá nhiều lần')
  })

  it('mã lạ thì theo HTTP status; không có phản hồi là lỗi kết nối', () => {
    expect(loginErrorMessage(fail(400, 'VALIDATION_FAILED', 'Bad body'))).toBe('Dữ liệu đăng nhập không hợp lệ.')
    expect(loginErrorMessage(fail(418), 'Đăng nhập bằng Google thất bại')).toBe('Đăng nhập bằng Google thất bại')
    expect(loginErrorMessage(new Error('Network Error'))).toContain('Không thể kết nối')
  })
})
