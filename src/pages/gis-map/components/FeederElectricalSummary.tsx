import React from 'react'
import { Radio } from 'lucide-react'
import { useElectricalSeries } from '../../../hooks/iot/useElectricalSeries'
import { formatMetric } from '../../../utils/iot/electricalSeries'
/** Số mẫu gần nhất tải để lấy số đo mới nhất. */
export const SPARKLINE_SAMPLES = 30

/**
 * Khối tóm tắt số đo điện của mạch trong drawer GIS: node IoT và số điện mới nhất (W / mA / V).
 */
export const FeederElectricalSummary: React.FC<{
  feederId: string
  nodeId: string | null
  /** Node mất tín hiệu: số đo đang hiện là mẫu cũ. */
  offline?: boolean
}> = ({ feederId, nodeId, offline = false }) => {
  const { latest, loading, error } = useElectricalSeries(feederId, {
    initial: SPARKLINE_SAMPLES,
    maxPoints: SPARKLINE_SAMPLES,
    live: Boolean(nodeId),
  })
  if (!nodeId && !latest) {
    if (loading) {
      return <p className="mt-1.5 text-[10.5px] text-slate-400">Đang tải số đo…</p>
    }
    if (error) {
      return <p className="mt-1.5 text-[10.5px] text-rose-600 dark:text-rose-300 truncate" title={error}>{error}</p>
    }
    return <p className="mt-1.5 text-[10.5px] text-slate-400 dark:text-slate-500 italic">Mạch chưa gắn IoT, không có số đo điện.</p>
  }

  return (
    <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/60 space-y-1.5" data-testid="feeder-electrical-summary">
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
          <Radio className="w-3 h-3 text-indigo-500 shrink-0" />
          {nodeId ? (
            <>
              <span className="font-mono whitespace-nowrap shrink-0">{nodeId}</span>
              {latest && <span className="shrink-0">· {offline && 'số đo cũ lúc '}{new Date(latest.time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>}
            </>
          ) : (
            <span>Không gắn node · mẫu cuối {new Date(latest!.time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
          )}
        </div>
        {error && !latest ? (
          <p className="text-[10.5px] text-rose-600 dark:text-rose-300 truncate" title={error}>{error}</p>
        ) : loading ? (
          <p className="text-[10.5px] text-slate-400">Đang tải số đo…</p>
        ) : latest ? (
          <p className={`text-[11px] font-mono text-slate-800 dark:text-slate-100 ${offline ? 'opacity-50' : ''}`}>
            <strong>{formatMetric(latest.power, 'power')}</strong>
            <span className="text-slate-500 dark:text-slate-400"> · {formatMetric(latest.current, 'current')} · {formatMetric(latest.voltage, 'voltage')}</span>
          </p>
        ) : (
          <p className="text-[10.5px] text-slate-400 italic">Chưa có mẫu điện.</p>
        )}
      </div>
    </div>
  )
}

export default FeederElectricalSummary
