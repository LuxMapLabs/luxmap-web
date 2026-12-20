import type { ReviewedImportIssue } from '../../types/assets/import'
import { translateImportMessage } from './translateImportMessage'

export interface ImportIssueCell {
  key: string
  row: number
  field: string | null
  cell: string | null
  value: string | null
  messages: string[]
}

export interface ImportIssueSheet {
  sheet: string
  cells: ImportIssueCell[]
}

const TEXT_NOT_NUMBER = 'Nhập số bằng ô Excel kiểu Number, không nhập dưới dạng văn bản.'
const NOT_POSITIVE = 'Nhập số lớn hơn 0.'

/** One entry per Excel cell, grouped by sheet: several rules failing on a cell are one thing to fix. */
export function groupImportIssues(issues: ReviewedImportIssue[]): ImportIssueSheet[] {
  const sheets = new Map<string, Map<string, ImportIssueCell>>()
  issues.forEach((issue, index) => {
    const sheet = issue.sheet ?? 'Toàn tệp'
    const row = issue.row ?? 0
    const field = issue.field ?? null
    const key = field ? `${row}:${field}` : `${row}:#${index}`
    const cells = sheets.get(sheet) ?? new Map<string, ImportIssueCell>()
    sheets.set(sheet, cells)
    const entry = cells.get(key) ?? {
      key,
      row,
      field,
      cell: issue.cell ?? null,
      value: issue.value ?? null,
      messages: [],
    }
    cells.set(key, entry)
    const message = translateImportMessage(issue.message)
    if (!entry.messages.includes(message)) entry.messages.push(message)
  })
  return [...sheets].map(([sheet, cells]) => ({
    sheet,
    cells: [...cells.values()].map((entry) =>
      // A number typed as text also fails the positive-number check; only the first says what to do.
      entry.messages.includes(TEXT_NOT_NUMBER)
        ? { ...entry, messages: entry.messages.filter((m) => m !== NOT_POSITIVE) }
        : entry
    ),
  }))
}
