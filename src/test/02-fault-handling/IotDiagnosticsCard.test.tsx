import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { IotDiagnosticsCard } from '../../pages/dashboard/components/IotDiagnosticsCard'
import { useElectricalChunks } from '../../hooks/iot/useElectricalChunks'
import { useLatestElectricalSamples } from '../../hooks/iot/useLatestElectricalSamples'
import type { ElectricalPoint } from '../../utils/iot/electricalSeries'
import type { IotDiagnosticSummaryItem } from '../../types/iot/diagnostics'

vi.mock('../../hooks/iot/useElectricalChunks', () => ({ useElectricalChunks: vi.fn() }))
vi.mock('../../hooks/iot/useLatestElectricalSamples', () => ({ useLatestElectricalSamples: vi.fn() }))
// JSDOM không đo được kích thước biểu đồ; chỉ kiểm tra nhãn nhóm mẫu, ô KPI và thanh kéo.
vi.mock('recharts', async (importOriginal) => ({
  ...await importOriginal<typeof import('recharts')>(),
  ResponsiveContainer: () => null,
}))

const chunks = vi.mocked(useElectricalChunks)
const latestHook = vi.mocked(useLatestElectricalSamples)

const NOW = new Date('2026-12-05T14:00:00Z').getTime()
const SEC = 1_000
const MIN = 60 * SEC
const HOUR = 60 * MIN
const WINDOW = 30 * SEC

const point = (time: number, power: number, lamp: string | null = 'ON'): ElectricalPoint => ({
  key: `p-${time}`,
  cursor: time,
  time,
  current: 100,
  voltage: 5,
  power,
  lamp,
  node: null,
  measuredAt: time,
  receivedAt: time,
  reception: 'live',
})

const node: IotDiagnosticSummaryItem = {
  node_id: 'NODE-001',
  feeder_id: 'FDR-001',
  diagnostic_status: 'normal',
  connection_status: 'online',
  fault_ids: [],
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const lastChunkOptions = () => chunks.mock.calls[chunks.mock.calls.length - 1][1]

const renderCard = () =>
  render(<IotDiagnosticsCard summary={[node]} servers={[]} iotLastUpdated={null} />)

describe('IotDiagnosticsCard · 30 mẫu gần nhất và thanh kéo xem lại', () => {
  // Mẫu mới nhất cách hiện tại 30 phút; nhóm 3 mẫu trải 40 giây (dài hơn 30 giây vẫn vẽ đủ).
  const latestTime = NOW - 30 * MIN
  const group = [point(latestTime - 40 * SEC, 400), point(latestTime - 10 * SEC, 500), point(latestTime, 600, 'OFF')]
  const step = vi.fn()
  let hasOlder = true

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(NOW)
    hasOlder = true
    chunks.mockReturnValue({
      points: [point(NOW - 3 * HOUR, 999), ...group],
      latest: group[group.length - 1],
      repairPeriods: [],
      chunks: {},
      viewLoading: false,
      error: null,
    })
    // Giữ mốc trong state React để nút và thanh kéo đổi được chế độ xem như hook thật.
    latestHook.mockImplementation(() => {
      const [anchor, setAnchor] = useState<number | null>(null)
      return { points: group, anchor, hasOlder, loading: false, error: null, setAnchor, step }
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('mặc định bám mẫu mới nhất: nhãn 30 mẫu gần nhất, KPI tính trên cả nhóm', () => {
    renderCard()

    expect(latestHook).toHaveBeenLastCalledWith('FDR-001', { limit: 30, pollMs: 1_000 })
    const options = lastChunkOptions()
    // Khúc lịch sử chỉ phục vụ thanh kéo: giữ nhịp hỏi mặc định, tải quanh mốc mẫu mới nhất.
    expect(options.live).toBe(true)
    expect(options.pollMs).toBeUndefined()
    expect(options.view).toEqual({ from: latestTime - WINDOW, to: latestTime })
    expect(screen.getByRole('slider', { name: 'Di chuyển khung thời gian' })).toBeInTheDocument()

    expect(screen.getByText(/30 mẫu gần nhất/)).toBeInTheDocument()
    expect(screen.getByText(`${clock(latestTime - 40 * SEC)} – ${clock(latestTime)}`)).toBeInTheDocument()
    expect(screen.getByText(/đang theo mẫu mới nhất/)).toBeInTheDocument()
    // Mẫu 400 cách mẫu mới nhất 40 giây vẫn được tính: TB 500 (400–600).
    expect(screen.getByText('500.0 (400.0–600.0)')).toBeInTheDocument()
    expect(screen.getByText('Đèn: OFF')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tiến 30 mẫu' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Lùi 30 mẫu' })).toBeEnabled()
  })

  it('bấm lùi 30 mẫu thì yêu cầu nhóm trước và tải lịch sử theo hướng lùi', () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Lùi 30 mẫu' }))
    expect(step).toHaveBeenCalledWith(-1)
    expect(lastChunkOptions().direction).toBe(-1)
  })

  it('không còn mẫu cũ hơn thì khóa nút lùi', () => {
    hasOlder = false
    renderCard()
    expect(screen.getByRole('button', { name: 'Lùi 30 mẫu' })).toBeDisabled()
  })

  it('kéo con trượt về quá khứ thì ghim mốc; tiến 30 mẫu và "Về hiện tại" hoạt động', () => {
    renderCard()
    const slider = screen.getByRole('slider', { name: 'Di chuyển khung thời gian' })

    // Home: con trượt về sát mép trái dải [NOW - 1h, NOW].
    fireEvent.keyDown(slider, { key: 'Home' })
    const leftEdgeEnd = NOW - HOUR + WINDOW
    expect(screen.getByText(/đang xem lại dữ liệu cũ/)).toBeInTheDocument()
    expect(lastChunkOptions().view).toEqual({ from: leftEdgeEnd - WINDOW, to: leftEdgeEnd })

    fireEvent.click(screen.getByRole('button', { name: 'Tiến 30 mẫu' }))
    expect(step).toHaveBeenCalledWith(1)

    fireEvent.click(screen.getByRole('button', { name: /Về hiện tại/ }))
    expect(screen.getByText(/đang theo mẫu mới nhất/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
  })

  it('node chưa gán mạch thì không tải lịch sử và không hiện thanh kéo', () => {
    render(
      <IotDiagnosticsCard
        summary={[{ ...node, feeder_id: null }]}
        servers={[]}
        iotLastUpdated={null}
      />
    )
    expect(chunks.mock.calls[chunks.mock.calls.length - 1][0]).toBeNull()
    expect(latestHook.mock.calls[latestHook.mock.calls.length - 1][0]).toBeNull()
    expect(screen.getByText('Node chưa gán mạch điện nên chưa có lịch sử số đo.')).toBeInTheDocument()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
  })
})
