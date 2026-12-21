import React from 'react'
import { Camera, ExternalLink } from 'lucide-react'

/** Nút mở cửa sổ báo cáo, dùng chung cho các bước khảo sát, kiểm tra, sửa chữa và bảo dưỡng */
export const OpenReportButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full py-2.5 px-3.5 rounded-xl bg-linear-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white font-extrabold text-xs shadow-md shadow-blue-500/20 hover:shadow-lg transition-all flex items-center justify-between group cursor-pointer active:scale-[0.99]"
  >
    <div className="flex items-center gap-2">
      <span className="p-1 rounded-lg bg-white/20">
        <Camera className="w-4 h-4 text-white" />
      </span>
      <span className="tracking-tight">Xem Báo Cáo Hiện Trường Thực Địa</span>
    </div>
    <div className="flex items-center gap-1.5 text-[11px] font-bold bg-white/20 px-2 py-0.5 rounded-full">
      <span>Chi tiết hiện trường</span>
      <ExternalLink className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
    </div>
  </button>
)
