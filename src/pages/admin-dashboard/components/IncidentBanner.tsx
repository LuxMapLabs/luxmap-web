import React from 'react'
import { CheckCircle2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { JobStatusItem, StorageSummary } from '../../../types/admin/system'
import type { NotificationItem } from '../../../types/notifications/notifications'
import type { IotInspectionReportItem } from '../../../types/iot/inspection-reports'
import { iotAnomalyLabel } from '../../../constants/iot'
import { NOTIFICATION_TARGET_PARAMS } from '../../../utils/notifications/notificationRoute'

interface IncidentBannerProps {
  jobs: JobStatusItem[]
  storage?: StorageSummary
  onSelectJob?: (job: JobStatusItem) => void
  /** Thông báo sự cố chưa đọc (Manager báo lỗi phần cứng IoT) */
  faultNotifications?: NotificationItem[]
  onSelectFault?: (notification: NotificationItem) => void
  /** Báo cáo "IoT đo sai" đang chờ Admin xử lý */
  inspectionReports?: IotInspectionReportItem[]
  inspectionReportsError?: string | null
}

interface AttentionItem {
  key: string
  tone: 'danger' | 'warning'
  title: string
  detail: string
  to?: string
  job?: JobStatusItem
  notification?: NotificationItem
}

export const IncidentBanner: React.FC<IncidentBannerProps> = ({
  jobs,
  storage,
  onSelectJob,
  faultNotifications = [],
  onSelectFault,
  inspectionReports = [],
  inspectionReportsError,
}) => {
  const items: AttentionItem[] = []

  faultNotifications.forEach((n) => {
    items.push({
      key: `fault-${n.notification_id}`,
      tone: 'danger',
      title: n.title || 'Sự cố cần Admin xử lý',
      detail: n.body || n.entity_id || '-',
      notification: n,
    })
  })

  inspectionReports.forEach((r) => {
    items.push({
      key: `inspection-${r.report_id}`,
      tone: 'danger',
      title: `IoT đo sai: ${iotAnomalyLabel(r.anomaly_code)}`,
      detail: [r.node_id && `Node ${r.node_id}`, r.diagnosis_note].filter(Boolean).join(' · ') || '-',
      to: `/admin/iot-bridge?${NOTIFICATION_TARGET_PARAMS.inspectionReport}=${encodeURIComponent(r.report_id ?? '')}`,
    })
  })

  if (inspectionReportsError) {
    items.push({
      key: 'inspection-error',
      tone: 'warning',
      title: 'Chưa tải được báo cáo IoT đo sai',
      detail: inspectionReportsError,
    })
  }

  if (storage?.disk?.low) {
    items.push({
      key: 'disk-low',
      tone: 'danger',
      title: 'Ổ cứng máy chủ sắp đầy',
      detail: 'Dung lượng khả dụng dưới ngưỡng an toàn. Cần dọn dẹp hoặc mở rộng.',
    })
  }

  jobs
    .filter((j) => j.state === 'failing')
    .forEach((j) => {
      items.push({
        key: `failing-${j.name}`,
        tone: 'danger',
        title: `Worker ${j.name || '-'} thất bại`,
        detail: `${j.consecutive_failures ?? 1} lần liên tiếp${j.last_error ? `: ${j.last_error}` : '.'}`,
        job: j,
      })
    })

  jobs
    .filter((j) => j.state === 'stalled')
    .forEach((j) => {
      items.push({
        key: `stalled-${j.name}`,
        tone: 'warning',
        title: `Worker ${j.name || '-'} bị kẹt`,
        detail: 'Không có worker nào tiếp nhận tiến trình này.',
        job: j,
      })
    })

  return (
    <section className="glass-tile glass-lift p-5 h-full select-none">
      <h2 className="text-[13px] text-slate-500 dark:text-slate-400">Cần chú ý</h2>

      {items.length === 0 ? (
        <div className="mt-4 flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Không có mục nào cần xử lý</p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Worker, dung lượng và thiết bị IoT đều trong ngưỡng an toàn.
            </p>
          </div>
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {items.map((item) => (
            <li key={item.key} className="glass-item flex items-center gap-3 px-3.5 py-3">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.tone === 'danger' ? 'bg-danger' : 'bg-warning'}`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-slate-900 dark:text-white">{item.title}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{item.detail}</p>
              </div>
              {item.to ? (
                <Link to={item.to} className="glass-btn">
                  Xử lý
                </Link>
              ) : item.notification ? (
                <button
                  type="button"
                  className="glass-btn"
                  onClick={() => item.notification && onSelectFault?.(item.notification)}
                >
                  Xem
                </button>
              ) : item.job ? (
                <button type="button" className="glass-btn" onClick={() => item.job && onSelectJob?.(item.job)}>
                  Xem
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
