import React from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Loader2 } from 'lucide-react'
import type { AppDispatch, RootState } from '../../../../redux/store'
import { fetchReportScheduleRequest, saveReportScheduleRequest } from '../../../../feature/dashboard/dashboardSlice'
import type { ReportDispatchSummary, ReportScheduleRequest } from '../../../../types/statistics/report-email'

const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const day = (ymd: string) => ymd.split('-').reverse().slice(0, 2).join('/')

const KIND_LABEL = { manual: 'Gửi tay', weekly: 'Hằng tuần', monthly: 'Hằng tháng' } as const

const outcome = (d: ReportDispatchSummary) => {
  if (d.pending_count > 0) return { text: 'Đang gửi', className: 'text-slate-500' }
  if (d.failed_count > 0) return { text: `Lỗi ${d.failed_count}`, className: 'text-rose-600' }
  return { text: `Đã gửi ${d.sent_count}`, className: 'text-emerald-700' }
}

export const ReportSchedulePanel: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>()
  const { data, saving, error } = useSelector((state: RootState) => state.dashboard.reportSchedule)

  if (!data) {
    return error ? (
      <div role="alert" className="text-xs text-rose-700">
        Không tải được lịch gửi.{' '}
        <button type="button" className="cursor-pointer underline" onClick={() => dispatch(fetchReportScheduleRequest())}>
          Thử lại
        </button>
      </div>
    ) : (
      <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tải lịch gửi…
      </p>
    )
  }

  const options: { key: keyof ReportScheduleRequest; label: string; hint: string; next: string | null }[] = [
    { key: 'weekly_enabled', label: 'Hằng tuần', hint: '07:00 thứ Hai, số liệu 7 ngày trước', next: data.next_weekly_at },
    { key: 'monthly_enabled', label: 'Hằng tháng', hint: '07:00 ngày 1, số liệu tháng trước', next: data.next_monthly_at },
  ]

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] text-slate-500">
        {data.recipients.length > 0
          ? `Tự gửi tới cấp trên của xã: ${data.recipients.join(', ')}.`
          : 'Xã chưa có tài khoản cấp trên đang hoạt động nên chưa gửi được cho ai.'}{' '}
        Thư định kỳ gồm số liệu toàn xã và nút mở LuxMap, không đính kèm PDF.
      </p>

      {options.map((option) => (
        <label key={option.key} className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5">
          <input
            type="checkbox"
            checked={data[option.key]}
            disabled={saving}
            onChange={(e) =>
              dispatch(
                saveReportScheduleRequest({
                  weekly_enabled: data.weekly_enabled,
                  monthly_enabled: data.monthly_enabled,
                  [option.key]: e.target.checked,
                })
              )
            }
            className="mt-0.5 accent-teal-600"
          />
          <span>
            <span className="block text-xs font-semibold text-slate-800">{option.label}</span>
            <span className="block text-[11px] text-slate-500">{option.hint}</span>
            {option.next && (
              <span className="block text-[11px] font-semibold text-slate-700">
                Lần gửi tới: {dateTime.format(new Date(option.next))}
              </span>
            )}
          </span>
        </label>
      ))}

      <div>
        <p className="mb-1 text-xs font-bold text-slate-900">Đã gửi gần đây</p>
        {data.history.length === 0 ? (
          <p className="text-[11px] text-slate-500">Chưa có lần gửi nào.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.history.map((item) => {
              const status = outcome(item)
              return (
                <li key={item.dispatch_id} className="flex justify-between gap-2 py-1.5 text-[11px]">
                  <span className="text-slate-700">
                    {KIND_LABEL[item.kind]} · {day(item.from)} - {day(item.to)}
                  </span>
                  <span className={`shrink-0 font-semibold ${status.className}`}>{status.text}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
