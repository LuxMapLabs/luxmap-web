import { lampCodeLabel } from '../../../utils/assets/fixtureLabel'
import React from 'react'
import { AlertTriangle } from 'lucide-react'
import type { WorkOrderStatus } from '../../../types/common/enums'
import type { WorkOrderFixtureChangeItem } from '../../../types/workorders/orders'
import {
  fixtureActionLabel,
  fixtureDeclarationStage,
  formatDateOnly,
  formatFixtureWarranty,
  isNewFitting,
  summarizeNewFixture,
  summarizeOldFixture,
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
}

interface FixtureStatusProps {
  status?: WorkOrderStatus
}

/** Khai báo bộ đèn đã vào tài sản hay chưa, nói một lần cho cả phiếu */
export const FixtureStageNote: React.FC<FixtureStatusProps> = ({ status }) => {
  const note = STAGE_NOTE[fixtureDeclarationStage(status)]
  return <p className={`rounded-xl border px-3 py-2 text-xs ${note.cls}`}>{note.text}</p>
}

/** Kỹ sư khai một cột đã xử lý ra sao (REPAIR-FIXTURE-CHANGES) */
export const FixtureChangeDetails: React.FC<FixtureStatusProps & { item: WorkOrderFixtureChangeItem }> = ({ item, status }) => {
  const stage = fixtureDeclarationStage(status)
  const action = item.action
  const newFitting = isNewFitting(action)
  // Bộ cũ đọc lại từ hồ sơ (RFW-2): vẫn hiện được sau khi duyệt, khi bộ cũ đã tháo
  const oldText = action === 'replaced' ? summarizeOldFixture(item) : null

  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {/* "Chưa sửa được" đã nằm ở nhãn kết quả của cột */}
        {action !== 'not_fixed' && (
          <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${ACTION_CLS[action || ''] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
            {fixtureActionLabel(action)}
          </span>
        )}
        {item.replaced_on && (
          <span className="text-[11px] text-slate-500">Ngày {action === 'not_fixed' ? 'ghi nhận' : 'xử lý'}: {formatDateOnly(item.replaced_on)}</span>
        )}
      </div>

      {newFitting && (
        <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-[11.5px]">
          {oldText && (
            <>
              <span className="text-slate-500">{stage === 'applied' ? 'Bộ cũ (đã tháo)' : 'Bộ cũ'}</span>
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
              <span className="font-mono text-emerald-800">{lampCodeLabel(item.lamp_code)}</span>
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
}
