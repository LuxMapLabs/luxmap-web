import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { IotDiagnosticsCard } from '../../pages/dashboard/components/IotDiagnosticsCard'
import { useElectricalChunks } from '../../hooks/iot/useElectricalChunks'
import type { ElectricalPoint } from '../../utils/iot/electricalSeries'
import type { IotDiagnosticSummaryItem } from '../../types/iot/diagnostics'

vi.mock('../../hooks/iot/useElectricalChunks', () => ({ useElectricalChunks: vi.fn() }))
// JSDOM không đo được kích thước biểu đồ; chỉ kiểm tra khung thời gian, ô KPI và thanh kéo.
vi.mock('recharts', async (importOriginal) => ({
  ...await importOriginal<typeof import('recharts')>(),
  ResponsiveContainer: () => null,
}))

const chunks = vi.mocked(useElectricalChunks)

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
const windowText = (end: number) => `${clock(end - WINDOW)} – ${clock(end)}`
const lastOptions = () => chunks.mock.calls[chunks.mock.calls.length - 1][1]

const renderCard = () =>
  render(<IotDiagnosticsCard summary={[node]} servers={[]} iotLastUpdated={null} />)

describe('IotDiagnosticsCard · khung 30 giây và thanh kéo xem lại', () => {
  // Mẫu mới nhất cách hiện tại 30 phút; mẫu 999 lúc 3 giờ trước nằm ngoài khung mặc định.
  const latestTime = NOW - 30 * MIN
  const points = [
    point(NOW - 3 * HOUR, 999),
    point(latestTime - 40 * SEC, 400),
    point(latestTime - 10 * SEC, 500),
    point(latestTime, 600, 'OFF'),
  ]

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(NOW)
    chunks.mockReturnValue({
      points,
      latest: points[points.length - 1],
      repairPeriods: [],
      chunks: {},
      viewLoading: false,
      error: null,
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('khung mặc định 30 giây kết thúc ở mẫu mới nhất, chỉ tải dải 1 giờ trên thanh kéo', () => {
    renderCard()

    // Lần đầu chưa biết mẫu mới nhất: khung kết thúc ở hiện tại.
    expect(chunks.mock.calls[0][1].view).toEqual({ from: NOW - WINDOW, to: NOW })
    const [feederId, options] = chunks.mock.calls[chunks.mock.calls.length - 1]
    expect(feederId).toBe('FDR-001')
    expect(options.live).toBe(true)
    // Dashboard hỏi mẫu mới mỗi 1 giây (trang Giám sát IoT giữ mặc định).
    expect(options.pollMs).toBe(1_000)
    expect(options.view).toEqual({ from: latestTime - WINDOW, to: latestTime })
    expect(options.track).toEqual(options.view)
    expect(screen.getByRole('slider', { name: 'Di chuyển khung thời gian' })).toBeInTheDocument()

    expect(screen.getByText(windowText(latestTime))).toBeInTheDocument()
    expect(screen.getByText(/đang theo mẫu mới nhất/)).toBeInTheDocument()
    // KPI chỉ tính mẫu trong 30 giây: TB 550 (500–600).
    expect(screen.getByText('550.0 (500.0–600.0)')).toBeInTheDocument()
    expect(screen.getByText('Đèn: OFF')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tiến 30 giây' })).toBeDisabled()
  })

  it('lùi 30 giây thì ghim khung, bấm "Về hiện tại" thì bám lại mẫu mới nhất', () => {
    renderCard()

    fireEvent.click(screen.getByRole('button', { name: 'Lùi 30 giây' }))

    const pinnedEnd = latestTime - WINDOW
    expect(screen.getByText(windowText(pinnedEnd))).toBeInTheDocument()
    expect(lastOptions().view).toEqual({ from: pinnedEnd - WINDOW, to: pinnedEnd })
    expect(lastOptions().direction).toBe(-1)
    // Chỉ còn mẫu 400 trong khung.
    expect(screen.getByText('400.0 (400.0–400.0)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Về hiện tại/ }))

    expect(screen.getByText(windowText(latestTime))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
  })

  it('tiến lại tới mẫu mới nhất thì tự về chế độ bám theo', () => {
    renderCard()

    fireEvent.click(screen.getByRole('button', { name: 'Lùi 30 giây' }))
    expect(screen.getByRole('button', { name: /Về hiện tại/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tiến 30 giây' }))
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
    expect(screen.getByText(/đang theo mẫu mới nhất/)).toBeInTheDocument()
  })

  it('kéo khung ra trước mép trái dải thì dải 1 giờ lùi theo', () => {
    renderCard()
    const slider = screen.getByRole('slider', { name: 'Di chuyển khung thời gian' })

    // Home: khung về sát mép trái dải [NOW - 1h, NOW].
    fireEvent.keyDown(slider, { key: 'Home' })
    const leftEdgeEnd = NOW - HOUR + WINDOW
    expect(slider).toHaveAttribute('aria-valuemin', String(NOW - HOUR + WINDOW))
    expect(screen.getByRole('slider', { name: 'Di chuyển khung thời gian' })).toHaveAttribute('aria-valuemin', String(NOW - HOUR + WINDOW))

    fireEvent.click(screen.getByRole('button', { name: 'Lùi 30 giây' }))
    const pinnedEnd = leftEdgeEnd - WINDOW
    expect(screen.getByText(windowText(pinnedEnd))).toBeInTheDocument()
    expect(slider).toHaveAttribute('aria-valuemin', String(pinnedEnd))
    expect(slider).toHaveAttribute('aria-valuemax', String(pinnedEnd - WINDOW + HOUR))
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
    expect(screen.getByText('Node chưa gán mạch điện nên chưa có lịch sử số đo.')).toBeInTheDocument()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
  })
})
