// Chữ cái đầu của hai từ cuối trong tên (cùng cách với ô tài khoản ở thanh bên), bỏ phần chú thích trong ngoặc
export function nameInitials(name: string) {
  const initials = name
    .split(' (')[0]
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .slice(-2)
    .join('')
    .toUpperCase()
  return initials ? <span className="text-[10px] font-extrabold leading-none">{initials}</span> : undefined
}
