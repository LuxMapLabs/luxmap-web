import React from 'react'
import type { JobStatusItem } from '../../../types/admin/system'
import { formatRelativeTime } from '../../../utils/admin-dashboard/formatters'

interface BackgroundJobsCardProps {
  jobs: JobStatusItem[]
  onSelectJob: (job: JobStatusItem) => void
}

// Job IoT vẫn chạy thành công khi thiết bị mất kết nối, nên trạng thái job không nói lên tình trạng IoT
const HIDDEN_JOBS = new Set(['node_offline', 'iot_diagnostics', 'fixture_runtime'])

const STATE_VIEW: Record<NonNullable<JobStatusItem['state']>, { label: string; dot: string; text: string }> = {
  ok: { label: 'Bình thường', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-300' },
  running: { label: 'Đang chạy', dot: 'bg-blue-500', text: 'text-blue-700 dark:text-blue-300' },
  failing: { label: 'Lỗi', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-300' },
  stalled: { label: 'Kẹt', dot: 'bg-rose-600', text: 'font-bold text-rose-700 dark:text-rose-300' },
}

export const BackgroundJobsCard: React.FC<BackgroundJobsCardProps> = ({ jobs, onSelectJob }) => {
  const visibleJobs = jobs.filter((j) => !HIDDEN_JOBS.has(j.name ?? ''))
  const readyCount = visibleJobs.filter((j) => j.state !== 'failing' && j.state !== 'stalled').length

  return (
    <section className="glass-tile glass-lift p-5 h-full select-none">
      <h2 className="text-[13px] text-slate-500 dark:text-slate-400">Tiến trình nền</h2>
      <div className="admin-display mt-2 text-3xl font-semibold leading-none text-slate-900 dark:text-white">
        {readyCount}/{visibleJobs.length}
      </div>
      <p className="mt-1.5 text-[13px] text-slate-500 dark:text-slate-400">tiến trình nền sẵn sàng</p>

      {visibleJobs.length === 0 ? (
        <p className="mt-6 text-sm text-slate-400">Chưa có tiến trình nền nào.</p>
      ) : (
        <ul className="mt-4 space-y-1">
          {visibleJobs.map((job) => {
            const view = STATE_VIEW[job.state ?? 'ok']
            return (
              <li key={job.name}>
                <button
                  type="button"
                  onClick={() => onSelectJob(job)}
                  className="flex w-full cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-white/60 focus-visible:ring-2 focus-visible:ring-secondary"
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${view.dot}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] text-slate-700 dark:text-slate-200">
                      {job.name || '-'}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Chạy xong gần nhất: {formatRelativeTime(job.last_finished_at)}
                    </span>
                  </span>
                  <span className={`shrink-0 text-[12px] font-semibold ${view.text}`}>{view.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
