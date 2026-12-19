import React from 'react'

interface MaterialsLineProps {
  /** Vật tư Quản lý dặn mang theo (`materials_note`) */
  planned?: string | null
  /** Vật tư kỹ sư ghi đã dùng (`materials_used`) */
  used?: string | null
}

/** Vật tư ghi trên phiếu cũ. App kỹ sư đã bỏ trường này nên phiếu mới không có, khi đó không hiện gì. */
export const MaterialsLine: React.FC<MaterialsLineProps> = ({ planned, used }) => {
  if (!planned && !used) return null
  return (
    <div className="text-xs text-slate-600 space-y-0.5">
      {planned && (
        <p>
          Vật tư Quản lý dặn mang: <strong className="font-semibold text-slate-800">{planned}</strong>
        </p>
      )}
      {used && (
        <p>
          Vật tư kỹ sư đã dùng: <strong className="font-semibold text-slate-800">{used}</strong>
        </p>
      )}
    </div>
  )
}
