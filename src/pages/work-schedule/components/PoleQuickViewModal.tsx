import React, { useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { Loader2, MapPin, X } from 'lucide-react'
import { PoleRepairHistory } from './PoleRepairHistory'
import type { RootState } from '../../../redux/rootReducer'
import { clearPoleDetail, fetchPoleDetailRequest } from '../../../feature/map/mapSlice'
import {
  faultStatusLabel,
  faultTypeLabel,
  severityLabel,
} from '../../../utils/citizen-report/citizenReviewFormat'
import type { FixtureStatus, WarrantyStatus } from '../../../types/common/enums'

const LAMP_STATUS: Record<FixtureStatus, { label: string; className: string }> = {
  normal: { label: 'Bình thường', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  dim: { label: 'Đèn mờ', className: 'bg-amber-50 text-amber-800 border-amber-300' },
  out: { label: 'Đèn tắt', className: 'bg-rose-50 text-rose-800 border-rose-200' },
  unknown: { label: 'Chưa rõ', className: 'bg-slate-100 text-slate-600 border-slate-200' },
}

const WARRANTY_LABELS: Record<WarrantyStatus, string> = {
  active: 'Còn bảo hành',
  expiring: 'Sắp hết bảo hành',
  expired: 'Hết bảo hành',
  unknown: 'Chưa rõ bảo hành',
}

const dateLabel = (value?: string | null) =>
  value ? value.slice(0, 10).split('-').reverse().join('/') : null

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <dt className="text-[10.5px] font-semibold text-slate-400">{label}</dt>
    <dd className="text-xs font-bold text-slate-800">{children}</dd>
  </div>
)

interface PoleQuickViewModalProps {
  poleId: string
  poleCode: string
  onClose: () => void
}

/** Read-only look at one pole of a work order, so the manager need not leave the schedule. */
export const PoleQuickViewModal: React.FC<PoleQuickViewModalProps> = ({
  poleId,
  poleCode,
  onClose,
}) => {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { poleDetail, isLoadingPoleDetail, poleDetailError } = useSelector(
    (state: RootState) => state.map
  )
  const load = useCallback(() => dispatch(fetchPoleDetailRequest(poleId)), [dispatch, poleId])

  useEffect(() => {
    load()
    return () => {
      dispatch(clearPoleDetail())
    }
  }, [load, dispatch])

  // The store may still hold the previous pole while this one loads
  const detail = poleDetail?.pole_id === poleId ? poleDetail : null
  const status = LAMP_STATUS[detail?.current_status?.fixture_status ?? 'unknown']
  const fixture = detail?.fixture
  const faults = detail?.open_faults ?? []
  const { lat, lng } = detail?.location ?? {}

  return createPortal(
    // Portal events still bubble to the work order dialog in React, so they stop here
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Thông tin cột ${poleCode}`}
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="font-mono text-sm font-black text-slate-900">Cột {poleCode}</h3>
            {detail?.segment_name && (
              <p className="text-[11px] text-slate-500">{detail.segment_name}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto p-4">
          {!detail && poleDetailError && !isLoadingPoleDetail ? (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              {poleDetailError}{' '}
              <button type="button" onClick={load} className="underline cursor-pointer">
                Tải lại
              </button>
            </p>
          ) : !detail ? (
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Đang tải thông tin cột...
            </p>
          ) : (
            <>
              <span
                className={`self-start rounded-full border px-2.5 py-1 text-[11px] font-bold ${status.className}`}
              >
                Đèn: {status.label}
              </span>

              <section>
                <h4 className="mb-1.5 text-[11px] font-black text-slate-700">
                  Sự cố đang mở ({faults.length})
                </h4>
                {faults.length === 0 ? (
                  <p className="text-xs text-slate-500">Không có sự cố đang mở.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {faults.map((f) => (
                      <li key={f.fault_id} className="rounded-xl border border-slate-200 px-3 py-2">
                        <p className="text-xs font-bold text-slate-800">
                          {faultTypeLabel(f.fault_type)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {f.fault_id} · Mức {severityLabel(f.severity)} ·{' '}
                          {faultStatusLabel(f.fault_status)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <PoleRepairHistory poleId={poleId} lastMaintainedAt={detail.last_maintained_at} />

              <dl className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3">
                <Field label="Công suất đèn">
                  {fixture?.lamp_watt ? `${fixture.lamp_watt} W` : '-'}
                </Field>
                <Field label="Model đèn">{fixture?.lamp_model || '-'}</Field>
                <Field label="Bảo hành">
                  {fixture?.warranty_status ? WARRANTY_LABELS[fixture.warranty_status] : '-'}
                </Field>
                <Field label="Hết hạn">{dateLabel(fixture?.warranty_expiry) || '-'}</Field>
                <Field label="Toạ độ">
                  {lat != null && lng != null
                    ? `${lat.toFixed(6)}, ${lng.toFixed(6)}`
                    : 'Chưa có GPS'}
                </Field>
              </dl>
            </>
          )}
        </div>

        <div className="border-t border-slate-100 px-4 py-3 flex justify-end">
          <button
            type="button"
            disabled={lat == null || lng == null}
            onClick={() => navigate(`/gis-map?pole=${encodeURIComponent(poleId)}`)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-800 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
          >
            <MapPin className="w-3.5 h-3.5" />
            Xem trên bản đồ
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
