import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarPlus, CheckCircle2, Loader2 } from 'lucide-react'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import {
  MAX_POLES_PER_GPS_ORDER,
  groupUnknownPoles,
  type UnknownPole,
  type UnknownPoleGroup,
} from '../../../utils/dashboard/unknownPoles'

interface UnknownPolesPanelProps {
  /** Cột chưa quét trong phạm vi đang lọc */
  poles: UnknownPole[]
  segmentNameMap: Record<string, string>
  isLoaded: boolean
  isLoading: boolean
  error: boolean
  onRetry: () => void
  onSchedule: (segmentId: string, poleIds: string[]) => void
}

const CHIP = 'rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold'

/** Các cột của một tuyến, gom theo lý do chưa quét; bấm vào mã cột để chọn đưa vào phiếu */
const SegmentPoles: React.FC<{
  group: UnknownPoleGroup
  name: string
  onSchedule: UnknownPolesPanelProps['onSchedule']
}> = ({ group: { segmentId, poles, freePoleIds }, name, onSchedule }) => {
  const code = usePoleCode()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const toggle = (poleId: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (!next.delete(poleId)) next.add(poleId)
      return next
    })

  // Cột vừa được đưa vào phiếu thì không còn tính là đang chọn
  const pickedIds = freePoleIds.filter((id) => picked.has(id))
  const targetIds = pickedIds.length > 0 ? pickedIds : freePoleIds
  const sections = [
    { label: 'Thiếu GPS', poles: poles.filter((p) => !p.busy && p.missingGps) },
    { label: 'Có GPS, chưa có trạng thái đèn', poles: poles.filter((p) => !p.busy && !p.missingGps) },
    { label: 'Đang có phiếu', poles: poles.filter((p) => p.busy) },
  ].filter((s) => s.poles.length > 0)

  return (
    <section aria-label={name} className="flex min-h-0 min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-100 px-6 py-3.5 max-md:px-4">
        <div className="min-w-0">
          <h4 className="truncate text-sm font-bold text-slate-800">{name}</h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {!segmentId ? (
              <>
                Cần gán tuyến trước khi lập lịch.{' '}
                <Link to="/assets" state={{ category: 'poles' }} className="font-semibold text-teal-700 hover:underline">
                  Mở Quản lý tài sản
                </Link>
              </>
            ) : freePoleIds.length === 0 ? (
              'Các cột này đều đã có phiếu.'
            ) : pickedIds.length > 0 ? (
              <button
                type="button"
                onClick={() => setPicked(new Set())}
                className="font-semibold text-teal-700 hover:underline cursor-pointer"
              >
                Bỏ chọn
              </button>
            ) : (
              'Bấm vào mã cột nếu chỉ muốn chọn một số cột.'
            )}
          </p>
        </div>
        {segmentId && targetIds.length > 0 && (
          <button
            type="button"
            onClick={() => onSchedule(segmentId, targetIds)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-teal-800 cursor-pointer"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Tạo lịch {Math.min(targetIds.length, MAX_POLES_PER_GPS_ORDER)} cột
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4 custom-scrollbar max-md:max-h-[50dvh] max-md:px-4">
        {sections.map((section) => (
          <div key={section.label}>
            <h5 className="mb-2 text-xs font-semibold text-slate-600">
              {section.label} <span className="font-normal text-slate-500 tabular-nums">({section.poles.length})</span>
            </h5>
            <ul className="flex flex-wrap gap-1.5">
              {section.poles.map(({ poleId, busy }) => (
                <li key={poleId}>
                  {busy || !segmentId ? (
                    <span className={`block border-slate-200 bg-slate-50 text-slate-500 ${CHIP}`}>{code(poleId)}</span>
                  ) : (
                    <button
                      type="button"
                      aria-pressed={picked.has(poleId)}
                      onClick={() => toggle(poleId)}
                      className={`transition-colors cursor-pointer ${CHIP} ${
                        picked.has(poleId)
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:bg-teal-50'
                      }`}
                    >
                      {code(poleId)}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Tab "Cột chưa quét": chọn tuyến bên trái, chọn cột bên phải. Mỗi phiếu cập nhật vị trí chỉ gồm một tuyến. */
export const UnknownPolesPanel: React.FC<UnknownPolesPanelProps> = ({
  poles,
  segmentNameMap,
  isLoaded,
  isLoading,
  error,
  onRetry,
  onSchedule,
}) => {
  const groups = useMemo(() => groupUnknownPoles(poles), [poles])
  const [activeKey, setActiveKey] = useState<string | null>(null)

  const retryButton = (
    <button type="button" onClick={onRetry} className="font-bold underline hover:no-underline cursor-pointer">
      Tải lại
    </button>
  )

  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
        {error ? (
          <>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Không tải được danh sách cột chưa quét. {retryButton}
          </>
        ) : (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải danh sách cột chưa quét...
          </>
        )}
      </div>
    )
  }

  const keyOf = (group: UnknownPoleGroup) => group.segmentId ?? ''
  const nameOf = (group: UnknownPoleGroup) =>
    group.segmentId ? segmentNameMap[group.segmentId] || group.segmentId : 'Chưa gán tuyến'
  // Tuyến đang xem đã hết cột (hoặc đổi bộ lọc) thì về tuyến đầu
  const active = groups.find((g) => keyOf(g) === activeKey) ?? groups[0]

  return (
    <>
      {error && !isLoading && (
        <p className="mx-6 mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Chưa cập nhật được, đang hiện danh sách của lần tải trước. {retryButton}
        </p>
      )}
      {!active ? (
        <p className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          Không còn cột nào chưa quét trong phạm vi đang chọn
        </p>
      ) : (
        <div
          className={`grid border-t border-slate-100 md:h-[360px] md:grid-rows-[minmax(0,1fr)] ${
            groups.length > 1 ? 'md:grid-cols-[260px_minmax(0,1fr)]' : ''
          }`}
        >
          {groups.length > 1 && (
            <ul
              aria-label="Tuyến có cột chưa quét"
              className="space-y-0.5 overflow-y-auto border-slate-100 bg-slate-50/70 p-2 custom-scrollbar max-md:max-h-44 max-md:border-b md:border-r"
            >
              {groups.map((group) => {
                const isActive = group === active
                return (
                  <li key={keyOf(group)}>
                    <button
                      type="button"
                      aria-current={isActive}
                      onClick={() => setActiveKey(keyOf(group))}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white font-bold text-teal-800 shadow-[0_4px_10px_-4px_rgba(15,27,45,0.18)]'
                          : 'font-medium text-slate-600 hover:bg-white/80 hover:text-slate-900'
                      }`}
                    >
                      <span className="min-w-0 truncate" title={nameOf(group)}>
                        {nameOf(group)}
                      </span>
                      <span className="shrink-0 tabular-nums">{group.poles.length}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <SegmentPoles key={keyOf(active)} group={active} name={nameOf(active)} onSchedule={onSchedule} />
        </div>
      )}
      <p className="border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500 max-md:px-4">
        <strong className="text-slate-800 tabular-nums">{poles.length}</strong> cột chưa quét. Đây không phải sự cố nên không
        tính vào mục "Tất cả".
      </p>
    </>
  )
}
