import React from 'react'
import { CalendarCheck, ClipboardCheck, MapPinned, ScanLine, Wrench } from 'lucide-react'
import type { TaskKind } from '../../../types/common/enums'

// Màu ô icon của từng giai đoạn ca công tác (dùng chung cho form tạo sự vụ và bộ lọc lịch)
export const PHASE_ICON_CLASSES: Record<TaskKind, string> = {
  survey: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
  inspection: 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400',
  repair: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400',
  pole_gps_update: 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-400',
  maintenance: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950/50 dark:text-cyan-400',
}

export const PHASE_ICONS: Record<TaskKind, React.ReactNode> = {
  survey: <ScanLine className="w-3.5 h-3.5" />,
  inspection: <ClipboardCheck className="w-3.5 h-3.5" />,
  repair: <Wrench className="w-3.5 h-3.5" />,
  pole_gps_update: <MapPinned className="w-3.5 h-3.5" />,
  maintenance: <CalendarCheck className="w-3.5 h-3.5" />,
}
