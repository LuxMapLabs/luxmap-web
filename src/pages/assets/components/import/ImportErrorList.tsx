import React from 'react'
import type { ReviewedImportIssue } from '../../../../types/assets/import'
import { groupImportIssues } from '../../../../utils/assets/groupImportIssues'
import { FIELD_LABELS } from './importModel'

export const ImportErrorList: React.FC<{ issues: ReviewedImportIssue[] }> = ({ issues }) => {
  const sheets = groupImportIssues(issues)
  const total = sheets.reduce((sum, s) => sum + s.cells.length, 0)
  return (
    <div className="space-y-3">
      <p className="text-[13px] font-semibold">
        Tệp có {total} chỗ cần sửa. Sửa trong Excel rồi chọn lại.
      </p>
      {sheets.map(({ sheet, cells }) => (
        <section key={sheet} className="space-y-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
            Sheet {sheet} ({cells.length})
          </h3>
          <ul className="space-y-2">
            {cells.map((entry) => (
              <li
                key={entry.key}
                className="rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2.5 dark:border-rose-900 dark:bg-rose-950/30"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {entry.cell && (
                    <span className="rounded-md bg-rose-600 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                      Ô {entry.cell}
                    </span>
                  )}
                  <span className="font-semibold">
                    {[
                      entry.row ? `Dòng ${entry.row}` : '',
                      entry.field ? (FIELD_LABELS[entry.field] ?? entry.field) : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                {/* Row 1 is the header: there is no typed value to show for it */}
                {entry.cell && entry.row > 1 && (
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {entry.value ? (
                      <>
                        Đang ghi: <span className="font-mono font-bold break-all">{entry.value}</span>
                      </>
                    ) : (
                      'Ô đang trống.'
                    )}
                  </p>
                )}
                {entry.messages.map((message) => (
                  <p key={message} className="mt-1">
                    {message}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
