import React, { useMemo } from 'react'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { parseReportNote } from '../../../utils/work-schedule/reportNote'

interface ReportNoteTextProps {
  note: string | null | undefined
  className?: string
}

/** Hiển thị ghi chú báo cáo của Kỹ sư theo từng dòng, mã cột đổi sang mã hiển thị. */
export const ReportNoteText: React.FC<ReportNoteTextProps> = ({ note, className = '' }) => {
  const code = usePoleCode()
  const blocks = useMemo(() => parseReportNote(note, code), [note, code])

  if (blocks.length === 0) return <div className={className}>-</div>

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {blocks.map((block, idx) => (
        <div key={idx}>
          <div>{block.head}</div>
          {block.items.length > 0 && (
            <ul className="mt-0.5 pl-4 list-disc marker:text-slate-400 space-y-0.5">
              {block.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}
