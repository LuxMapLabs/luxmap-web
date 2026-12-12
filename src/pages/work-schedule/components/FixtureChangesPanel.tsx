import React from 'react'
import { AlertTriangle, Lightbulb } from 'lucide-react'
import type { WorkOrderStatus } from '../../../types/common/enums'
import type { WorkOrderFixtureChangeItem, WorkOrderPole } from '../../../types/workorders/orders'
import {
  fixtureActionLabel,
  fixtureDeclarationStage,
  formatDateOnly,
  formatFixtureWarranty,
  isNewFitting,
  summarizeNewFixture,
  type FixtureDeclarationStage,
} from '../../../utils/work-schedule/fixtureChanges'

const STAGE_NOTE: Record<FixtureDeclarationStage, { text: string; cls: string }> = {
  pending: {
    text: 'Chờ duyệt: bộ đèn chưa được thay trong tài sản. Duyệt xong hệ thống mới gỡ bộ cũ và gắn bộ mới vào cột.',
    cls: 'bg-blue-50 border-blue-200 text-blue-800',
  },
  returned: {
    text: 'Khai báo của lần nộp trước, đã trả lại cho kỹ sư. Kỹ sư nộp lại thì khai báo mới sẽ thay toàn bộ khai báo này.',
    cls: 'bg-amber-50 border-amber-200 text-amber-800',
  },
  applied: {
    text: 'Đã duyệt: bộ đèn mới đã được cập nhật vào tài sản của cột.',
    cls: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  },
  discarded: {
    text: 'Phiếu đã hủy: khai báo này không được áp dụng vào tài sản.',
    cls: 'bg-slate-50 border-slate-200 text-slate-600',
  },
}

const ACTION_CLS: Record<string, string> = {
  repaired_in_place: 'bg-sky-50 text-sky-800 border-sky-200',
  replaced: 'bg-violet-50 text-violet-800 border-violet-200',
  installed_new: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  not_fixed: 'bg-rose-50 text-rose-800 border-rose-200',
}

/** Bộ đèn đang lắp trên cột (theo danh sách cột của phiếu), dùng để so với bộ mới khi chưa duyệt. */
const currentFixtureText = (pole?: WorkOrderPole) => {
  if (!pole?.fixture_id) return null
  const power =
    typeof pole.lamp_watt === 'number'
      ? `${typeof pole.lamp_count === 'number' && pole.lamp_count > 1 ? `${pole.lamp_count} × ` : ''}${pole.lamp_watt}W`
      : null
  const parts = [pole.manufacturer, pole.lamp_model, power].filter(Boolean)
  return `${pole.fixture_id}${parts.length > 0 ? ` (${parts.join(' · ')})` : ''}`
}

interface FixtureChangesPanelProps {
  items: WorkOrderFixtureChangeItem[]
  status?: WorkOrderStatus
  poles: WorkOrderPole[]
  poleCode: (poleId: string) => string
}

/** Kỹ sư khai từng cột có sự cố đã xử lý ra sao (REPAIR-FIXTURE-CHANGES). */
export const FixtureChangesPanel: React.FC<FixtureChangesPanelProps> = ({ items, status, poles, poleCode }) => {
  const stage = fixtureDeclarationStage(status)
  const note = STAGE_NOTE[stage]

  return (
    <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col gap-3">
      <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
        <Lightbulb className="w-4 h-4 text-violet-600" />
        Khai báo bộ đèn theo cột ({items.length})
      </h4>

      {items.length === 0 ? (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
          Kỹ sư chưa khai báo bộ đèn cho báo cáo này (có thể gửi từ phiên bản ứng dụng cũ). Tài sản sẽ không thay đổi khi duyệt.
        </div>
      ) : (
        <>
          <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${note.cls}`}>{note.text}</div>
          <div className="flex flex-col gap-2">
            {items.map((item, idx) => {
              const poleId = item.pole_id || ''
              const pole = poles.find((p) => p.pole_id === poleId)
              const action = item.action
              const newFitting = isNewFitting(action)
              const showOld = newFitting && stage !== 'applied' && action === 'replaced'
              const oldText = showOld ? currentFixtureText(pole) : null
              return (
                <div key={`${poleId}-${idx}`} className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col gap-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-slate-900">{poleId ? poleCode(poleId) : '-'}</span>
                    <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${ACTION_CLS[action || ''] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                      {fixtureActionLabel(action)}
                    </span>
                    {item.replaced_on && (
                      <span className="text-[11px] text-slate-500">Ngày {action === 'not_fixed' ? 'ghi nhận' : 'xử lý'}: {formatDateOnly(item.replaced_on)}</span>
                    )}
                  </div>

                  {newFitting && (
                    <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-[11.5px]">
                      {oldText && (
                        <>
                          <span className="text-slate-500">Bộ đang lắp</span>
                          <span className="text-slate-700">{oldText}</span>
                        </>
                      )}
                      <span className="text-slate-500">Bộ mới</span>
                      <span className="font-bold text-slate-900">{summarizeNewFixture(item)}</span>
                      <span className="text-slate-500">Bảo hành</span>
                      <span className="text-slate-800">{formatFixtureWarranty(item)}</span>
                      {item.label_photo_missing_reason && (
                        <>
                          <span className="text-slate-500">Ảnh tem nhãn</span>
                          <span className="text-amber-800">Không chụp được: {item.label_photo_missing_reason}</span>
                        </>
                      )}
                      {stage === 'applied' && item.new_fixture_id && (
                        <>
                          <span className="text-slate-500">Mã bộ đèn mới</span>
                          <span className="font-mono text-emerald-800">{item.new_fixture_id}</span>
                        </>
                      )}
                    </div>
                  )}

                  {item.fixture_missing && (
                    <div className="flex items-start gap-1.5 text-[11px] text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Cột chưa có bộ đèn nào trong hệ thống dù kỹ sư sửa tại chỗ. Hãy bổ sung bộ đèn cho cột trong Quản lý tài sản.
                      </span>
                    </div>
                  )}

                  {item.note && (
                    <p className={`text-[11.5px] ${action === 'not_fixed' ? 'text-rose-800 font-semibold' : 'text-slate-600'}`}>
                      {action === 'not_fixed' ? 'Lý do: ' : 'Ghi chú: '}
                      {item.note}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
