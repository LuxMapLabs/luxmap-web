import React, { useCallback, useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import { clearFaultList, fetchFaultListRequest } from '../../../feature/faults/faultSlice'
import { faultStatusLabel, faultTypeLabel, formatDateTimeVN } from '../../../utils/citizen-report/citizenReviewFormat'

const SHOWN = 3

interface PoleRepairHistoryProps {
  poleId: string
  lastMaintainedAt?: string | null
}

/** The last few repaired faults of one pole, enough to spot a pole that keeps failing. */
export const PoleRepairHistory: React.FC<PoleRepairHistoryProps> = ({
  poleId,
  lastMaintainedAt,
}) => {
  const dispatch = useDispatch()
  const key = `quick-pole-repairs:${poleId}`
  const entry = useSelector((state: RootState) => state.faults.lists[key])
  const load = useCallback(
    () =>
      dispatch(
        fetchFaultListRequest({
          key,
          filter: {
            pole_id: poleId,
            status: 'resolved,verified',
            sort: '-detected_at',
            page: 1,
            page_size: SHOWN,
          },
        })
      ),
    [dispatch, key, poleId]
  )

  useEffect(() => {
    load()
    return () => {
      dispatch(clearFaultList(key))
    }
  }, [load, dispatch, key])

  const repairs = entry?.faults ?? []
  const total = entry?.total ?? repairs.length

  return (
    <section aria-label="Lịch sử sửa chữa">
      <h4 className="mb-1.5 text-[11px] font-black text-slate-700">
        Lịch sử sửa chữa{entry && !entry.isLoading && !entry.error ? ` (${total})` : ''}
      </h4>
      {lastMaintainedAt && (
        <p className="mb-1.5 text-[11px] text-slate-500">
          Bảo dưỡng gần nhất: {formatDateTimeVN(lastMaintainedAt)}
        </p>
      )}
      {!entry || entry.isLoading ? (
        <p className="text-xs text-slate-500">Đang tải lịch sử...</p>
      ) : entry.error ? (
        <p role="alert" className="text-xs font-semibold text-rose-600">
          {entry.error}{' '}
          <button type="button" onClick={load} className="underline cursor-pointer">
            Tải lại
          </button>
        </p>
      ) : repairs.length === 0 ? (
        <p className="text-xs text-slate-500">Chưa từng sửa chữa.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-1.5">
            {repairs.map((f) => (
              <li key={f.fault_id} className="rounded-xl border border-slate-200 px-3 py-2">
                <p className="text-xs font-bold text-slate-800">{faultTypeLabel(f.fault_type)}</p>
                <p className="text-[11px] text-slate-500">
                  Phát hiện {f.detected_at ? formatDateTimeVN(f.detected_at) : '-'} ·{' '}
                  {faultStatusLabel(f.fault_status)}
                  {f.work_order_id ? ` · ${f.work_order_id}` : ''}
                </p>
              </li>
            ))}
          </ul>
          {total > repairs.length && (
            <p className="mt-1.5 text-[11px] text-slate-500">
              Hiện {repairs.length} lần gần nhất, xem đủ trên bản đồ.
            </p>
          )}
        </>
      )}
    </section>
  )
}
