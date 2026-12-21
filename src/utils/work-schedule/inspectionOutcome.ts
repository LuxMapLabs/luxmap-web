/** Nhãn và màu kết quả kiểm tra một sự cố (BE: inspection_outcome) */
export function inspectionOutcomeBadge(outcome?: string | null): { label: string; cls: string } {
  switch (outcome) {
    case 'fault_present':
      return { label: 'Xác nhận có sự cố', cls: 'bg-rose-100 text-rose-800 border-rose-200' }
    case 'fault_absent':
      return { label: 'Không có sự cố (Bình thường)', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
    case 'inconclusive':
      return { label: 'Chưa kết luận', cls: 'bg-amber-100 text-amber-800 border-amber-200' }
    default:
      return { label: 'Đã tiếp nhận / xử lý', cls: 'bg-slate-100 text-slate-700 border-slate-200' }
  }
}
