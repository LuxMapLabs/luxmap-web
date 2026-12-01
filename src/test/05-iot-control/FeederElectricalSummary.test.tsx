import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, act } from '@testing-library/react'
import { renderWithSagaStore } from '../utils/sagaStore'
import iotMonitorReducer from '../../feature/iot/iotMonitorSlice'
import iotMonitorSaga from '../../feature/iot/iotMonitorSaga'
import {
  FeederElectricalSummary,
  DIAGNOSTICS_POLL_MS,
} from '../../pages/gis-map/components/FeederElectricalSummary'
import iotAPI from '../../feature/iot/iotAPI'

vi.mock('../../feature/iot/iotAPI', () => ({ default: { getDiagnostics: vi.fn() } }))
vi.mock('../../hooks/iot/useElectricalSeries', () => ({
  useElectricalSeries: () => ({ latest: null, loading: false, error: null }),
}))

const api = vi.mocked(iotAPI)

const result = (codes: string[]) =>
  ({ node_id: 'NODE-001', anomalies: codes.map((code) => ({ code })) }) as unknown as Awaited<
    ReturnType<typeof iotAPI.getDiagnostics>
  >

const renderSummary = () =>
  renderWithSagaStore(<FeederElectricalSummary feederId="FDR-001" nodeId="NODE-001" />, {
    reducers: { iotMonitor: iotMonitorReducer },
    sagas: [iotMonitorSaga],
  })

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('FeederElectricalSummary (GET /iot/nodes/{nodeId}/diagnostics)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    api.getDiagnostics.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('polls diagnostics while mounted, keeps the old box while reloading and stops after unmount', async () => {
    api.getDiagnostics.mockResolvedValueOnce(result(['current_drop']))
    const { unmount } = renderSummary()
    await tick(0)
    expect(screen.getByText('Cảnh báo chẩn đoán')).toBeInTheDocument()

    let resolve!: (value: ReturnType<typeof result>) => void
    api.getDiagnostics.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await tick(DIAGNOSTICS_POLL_MS)
    expect(api.getDiagnostics).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Cảnh báo chẩn đoán')).toBeInTheDocument()

    await act(async () => resolve(result([])))
    expect(screen.queryByText('Cảnh báo chẩn đoán')).not.toBeInTheDocument()

    unmount()
    await tick(DIAGNOSTICS_POLL_MS * 2)
    expect(api.getDiagnostics).toHaveBeenCalledTimes(2)
  })
})
