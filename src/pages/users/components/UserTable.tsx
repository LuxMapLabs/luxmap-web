import React, { useState, useEffect, useRef } from 'react'
import { useSelector } from 'react-redux'
import {
  Edit2,
  Lock,
  Unlock,
  Mail,
  MapPin,
  Globe,
  UserCheck,
  Loader2,
  Check,
} from 'lucide-react'
import type { RootState } from '../../../redux/rootReducer'
import type { UserAccountItem } from '../../../types/admin/users'
import { getUserRoleBadge } from '../../../constants/enums'
import { UserTableSkeleton } from './UserTableSkeleton'
import { UserAvatar } from '../../../components/UserAvatar'
import { useMediaQuery } from '../../../hooks/useMediaQuery'

export interface UserTableProps {
  users: UserAccountItem[]
  currentUserId?: string | null
  isLoading?: boolean
  invitingUserId?: string | null
  onEdit: (user: UserAccountItem) => void
  onToggleLock: (user: UserAccountItem) => void
  onInvite: (user: UserAccountItem) => void
}

export const UserTable: React.FC<UserTableProps> = ({
  users,
  currentUserId,
  isLoading = false,
  invitingUserId,
  onEdit,
  onToggleLock,
  onInvite,
}) => {
  // Lấy danh mục địa bàn thực tế từ Redux để map tên động theo ID
  const communes = useSelector((state: RootState) => state.adminCommunes.communes)
  // Điện thoại hiện danh sách thẻ thay cho bảng nhiều cột
  const isMobile = useMediaQuery('(max-width: 767px)')

  // Hiệu ứng phản hồi thành công sau khi gửi email (giữ trong 3.5 giây)
  const [recentlyInvitedIds, setRecentlyInvitedIds] = useState<Record<string, boolean>>({})
  const prevInvitingRef = useRef<string | null>(null)

  useEffect(() => {
    if (prevInvitingRef.current && !invitingUserId) {
      const finishedId = prevInvitingRef.current
      setRecentlyInvitedIds((prev) => ({ ...prev, [finishedId]: true }))
      const timer = setTimeout(() => {
        setRecentlyInvitedIds((prev) => {
          const next = { ...prev }
          delete next[finishedId]
          return next
        })
      }, 3500)
      return () => clearTimeout(timer)
    }
    prevInvitingRef.current = invitingUserId || null
  }, [invitingUserId])

  // Helper render danh sách xã thân thiện
  const renderCommuneScope = (communeIds?: string[] | null) => {
    // Nếu rỗng hoặc chứa dấu '*' -> Toàn hệ thống
    const isGlobal =
      !communeIds ||
      !Array.isArray(communeIds) ||
      communeIds.length === 0 ||
      communeIds.some((id) => id === '*' || id === 'all')

    if (isGlobal) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium border border-slate-200/60 dark:border-slate-700/60">
          <Globe className="w-3 h-3 text-slate-400 shrink-0" />
          <span>Toàn hệ thống</span>
        </span>
      )
    }

    const validIds = communeIds.filter((id) => Boolean(id) && id !== '*')
    if (validIds.length === 0) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium border border-slate-200/60 dark:border-slate-700/60">
          <Globe className="w-3 h-3 text-slate-400 shrink-0" />
          <span>Toàn hệ thống</span>
        </span>
      )
    }

    const names = validIds.map((id) => {
      const found = communes.find((c) => c.commune_id === id)
      return found?.name || id
    })
    // Điện thoại không có hover để xem tooltip "+N xã": hiện đủ tên các xã
    if (names.length <= 2 || isMobile) {
      return (
        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          {names.map((name, idx) => (
            <span
              key={idx}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-medium border border-rose-200/60 dark:border-rose-800/60"
            >
              <MapPin className="w-2.5 h-2.5 text-rose-500 shrink-0" />
              <span>{name}</span>
            </span>
          ))}
        </div>
      )
    }

    return (
      <div className="flex items-center gap-1 text-[11px]">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-medium border border-rose-200/60 dark:border-rose-800/60">
          <MapPin className="w-2.5 h-2.5 text-rose-500 shrink-0" />
          <span>{names[0]}</span>
        </span>
        <span
          className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-[10px] border border-slate-200/60 dark:border-slate-700/60"
          title={names.slice(1).join(', ')}
        >
          +{names.length - 1} xã
        </span>
      </div>
    )
  }

  // Helper lấy 2 chữ cái đầu viết hoa đại diện người dùng
  const getInitials = (name?: string | null, username?: string | null) => {
    const raw = (name || username || 'User').trim()
    const parts = raw.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    }
    return raw.slice(0, 2).toUpperCase()
  }

  const rows = users.map((user) => {
    const isSelf = Boolean(currentUserId && user.user_id === currentUserId)
    const isLocked = user.status === 'locked'
    const roleBadge = getUserRoleBadge(user.role)
    const initials = getInitials(user.full_name, user.username)

    // Trạng thái thao tác gửi email mời
    const isInviting = Boolean(user.user_id && user.user_id === invitingUserId)
    const isRecentlyInvited = Boolean(user.user_id && recentlyInvitedIds[user.user_id])
    const isInviteDisabled =
      user.status !== 'invited' || Boolean(invitingUserId) || isRecentlyInvited

    return {
      key: user.user_id || user.username || Math.random(),
      info: (
        <div className="flex items-center gap-2.5">
          <UserAvatar
            avatarUrl={user.avatar_url}
            initials={initials}
            alt={user.full_name || user.username || ''}
            className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[11px] font-mono tracking-tight shrink-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 shadow-2xs"
          />
          <div className="min-w-0">
            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span className="truncate">{user.full_name || user.username}</span>
              {isSelf && (
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium border border-slate-200/60 dark:border-slate-700/60">
                  Bạn
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono truncate">
              @{user.username} {user.email ? `• ${user.email}` : ''}
            </div>
          </div>
        </div>
      ),
      role: (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${roleBadge.colorClass}`}
        >
          <UserCheck className="w-3 h-3 shrink-0" />
          <span>{roleBadge.label}</span>
        </span>
      ),
      scope: renderCommuneScope(user.commune_ids),
      status: (
        <>
          {isLocked ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-rose-500 ring-2 ring-rose-500/20" />
              <span>Tạm khóa</span>
            </div>
          ) : user.status === 'invited' ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-500 ring-2 ring-amber-500/20" />
              <span>Chờ kích hoạt</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20" />
              <span>Hoạt động</span>
            </div>
          )}
        </>
      ),
      createdAt: user.created_at ? new Date(user.created_at).toLocaleDateString('vi-VN') : '—',
      actions: (
        <div className="inline-flex items-center gap-1.5 justify-end">
          {/* Edit Button */}
          <button
            type="button"
            onClick={() => onEdit(user)}
            className="w-10 h-10 md:w-8 md:h-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 hover:text-primary dark:text-slate-400 dark:hover:text-secondary flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95"
            title="Chỉnh sửa tài khoản"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>

          {/* Invite Button: có Loading Spinner, Anti-Spam disable & Visual Feedback */}
          <button
            type="button"
            disabled={isInviteDisabled}
            onClick={() => onInvite(user)}
            className={`w-10 h-10 md:w-8 md:h-8 rounded-xl border flex items-center justify-center transition shadow-2xs ${
              isRecentlyInvited
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 cursor-default'
                : isInviting
                  ? 'border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 cursor-wait'
                  : user.status === 'invited'
                    ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-600 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 cursor-pointer active:scale-95'
                    : 'border-slate-100 dark:border-slate-800/40 bg-slate-50 dark:bg-slate-900/40 text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-40'
            }`}
            title={
              isInviting
                ? 'Đang gửi email mời, vui lòng đợi...'
                : isRecentlyInvited
                  ? 'Đã gửi email mời thành công!'
                  : user.status === 'invited'
                    ? 'Gửi lại email mời đặt mật khẩu'
                    : 'Chỉ có thể gửi lại lời mời cho tài khoản đang chờ kích hoạt (Invited)'
            }
          >
            {isInviting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
            ) : isRecentlyInvited ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-in zoom-in duration-200" />
            ) : (
              <Mail className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Visual Safety Divider */}
          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

          {/* High-Risk Lock/Unlock Button */}
          <button
            type="button"
            disabled={isSelf}
            aria-label={isSelf ? 'Không thể khoá tài khoản của chính bạn' : undefined}
            onClick={() => onToggleLock(user)}
            className={`w-10 h-10 md:w-8 md:h-8 rounded-xl border flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${
              isLocked
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/40 hover:bg-rose-100 hover:border-rose-300 text-rose-600 dark:text-rose-400'
            }`}
            title={
              isSelf
                ? 'Không thể khoá tài khoản của chính bạn'
                : isLocked
                  ? 'Mở khóa tài khoản'
                  : 'Khóa tài khoản (Thao tác bảo mật)'
            }
          >
            {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          </button>
        </div>
      ),
    }
  })

  return (
    <div className="glass-tile overflow-hidden">
      {isMobile ? (
        <div>
          {isLoading ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 4 }).map((_, index) => (
                <li key={index} className="p-3.5 space-y-3 animate-pulse">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-800 rounded-md" />
                      <div className="h-2.5 w-40 bg-slate-100 dark:bg-slate-800/60 rounded-md" />
                    </div>
                  </div>
                  <div className="h-5 w-48 bg-slate-100 dark:bg-slate-800/60 rounded-md" />
                </li>
              ))}
            </ul>
          ) : rows.length === 0 ? (
            <p className="py-12 px-4 text-center text-slate-400 dark:text-slate-500 text-xs">
              Không tìm thấy tài khoản người dùng nào phù hợp với bộ lọc hiện tại.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs text-slate-700 dark:text-slate-300">
              {rows.map((row) => (
                <li key={row.key} className="p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">{row.info}</div>
                    <div className="shrink-0 pt-1">{row.status}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.role}
                    {row.scope}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tạo ngày <span className="font-mono">{row.createdAt}</span>
                    </span>
                    {row.actions}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/75 dark:bg-slate-950/80 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200/80 dark:border-slate-800">
              <tr>
                <th className="py-3 px-3.5 w-[30%] min-w-[220px]">Người dùng / Tài khoản</th>
                <th className="py-3 px-3.5 w-[18%] min-w-[150px]">Vai trò</th>
                <th className="py-3 px-3.5 w-[18%] min-w-[140px]">Phạm vi địa bàn</th>
                <th className="py-3 px-3.5 w-[12%] min-w-[100px]">Trạng thái</th>
                <th className="py-3 px-3.5 w-[10%] min-w-[95px]">Ngày tạo</th>
                <th className="py-3 px-3.5 w-[12%] min-w-[125px] text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {isLoading ? (
                <UserTableSkeleton rowCount={8} />
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs"
                  >
                    Không tìm thấy tài khoản người dùng nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.key}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition"
                  >
                    {/* User Info */}
                    <td className="py-2.5 px-3.5">{row.info}</td>

                    {/* Role */}
                    <td className="py-2.5 px-3.5">{row.role}</td>

                    {/* Commune Scope */}
                    <td className="py-2.5 px-3.5">{row.scope}</td>

                    {/* Status Dot */}
                    <td className="py-2.5 px-3.5">{row.status}</td>

                    {/* Created At */}
                    <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {row.createdAt}
                    </td>

                    {/* Action Buttons với Safety Divider & Hit Target >= 32px */}
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">{row.actions}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
