import type { UserRole } from '../../types/auth/web'
import { canAccessTab } from '../roleUtils'

const NEXT_PARAM = 'next'

type TabId = Parameters<typeof canAccessTab>[0]

/** Link sang trang đăng nhập, nhớ trang đang mở để đăng nhập lại xong quay về */
export const loginUrlFrom = (path: string): string =>
  path === '/' ? '/login' : `/login?${NEXT_PARAM}=${encodeURIComponent(path)}`

/** Trang người dùng định mở trước khi bị đưa về đăng nhập; rỗng là không có */
export const requestedPath = (location: { search: string; state: unknown }): string => {
  const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from
  if (from?.pathname) return `${from.pathname}${from.search ?? ''}`
  return new URLSearchParams(location.search).get(NEXT_PARAM) ?? ''
}

/**
 * Trang mở sau khi đăng nhập: trang định mở nếu thuộc web này và vai trò được vào, còn lại về trang chủ.
 * Cần kiểm tra vai trò vì người đăng nhập lại có thể là tài khoản khác với người vừa đăng xuất.
 */
export const pathAfterLogin = (path: string, role?: UserRole | string | number | null): string => {
  if (!path) return '/'
  let url: URL
  try {
    url = new URL(path, window.location.origin)
  } catch {
    return '/'
  }
  if (url.origin !== window.location.origin) return '/'
  const section = url.pathname.split('/')[1]
  const tab = (section === 'admin' ? 'admin-system' : section) as TabId
  return canAccessTab(tab, role) ? `${url.pathname}${url.search}` : '/'
}
