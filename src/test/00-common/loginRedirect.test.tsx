import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import rootReducer from '../../redux/rootReducer'
import { checkAuthFailure, loginSuccess } from '../../feature/auth/authSlice'
import { ProtectedRoute } from '../../components/ProtectedRoute'
import { LoginPage } from '../../pages/login/LoginPage'
import { loginUrlFrom, pathAfterLogin } from '../../utils/auth/loginRedirect'
import type { CurrentUserResponse } from '../../types/auth/me'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

afterEach(cleanup)

const Where = () => {
  const { pathname, search } = useLocation()
  return <p data-testid="where">{pathname + search}</p>
}

/** Mở link khi chưa đăng nhập rồi đăng nhập bằng vai trò cho trước, trả về trang cuối cùng */
const openThenLogin = (entry: string, role: string) => {
  const store = configureStore({ reducer: rootReducer })
  store.dispatch(checkAuthFailure())
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[entry]}>
        <Where />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="*" element={null} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Provider>
  )
  expect(screen.getByTestId('where').textContent).toMatch(/^\/login/)
  act(() => {
    store.dispatch(loginSuccess({ user: { user_id: 'USR-1', role } as CurrentUserResponse }))
  })
  return screen.getByTestId('where').textContent
}

const REPORT = '/admin/iot-bridge?inspection_report=R-1'

describe('Đăng nhập xong quay về trang định mở', () => {
  it('link email của Admin được giữ nguyên cả tham số', () => {
    expect(openThenLogin(REPORT, 'system_admin')).toBe(REPORT)
  })

  it('hết phiên giữa chừng (tải lại sang /login?next=) cũng quay về đúng chỗ', () => {
    expect(openThenLogin(loginUrlFrom(REPORT), 'system_admin')).toBe(REPORT)
  })

  it('đăng nhập bằng tài khoản không được vào trang đó thì về trang chủ', () => {
    expect(openThenLogin(REPORT, 'manager')).toBe('/')
    cleanup()
    expect(openThenLogin('/work-schedule?work_order=WO-1', 'system_admin')).toBe('/')
  })

  it('không đưa người dùng ra web khác', () => {
    for (const bad of ['https://evil.test/admin/x', '//evil.test/admin/x', '/\\evil.test/admin/x', 'javascript:alert(1)']) {
      expect(pathAfterLogin(bad, 'system_admin')).toBe('/')
    }
    expect(loginUrlFrom('/')).toBe('/login')
  })
})
