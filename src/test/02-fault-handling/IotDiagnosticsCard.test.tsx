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
const MIN = 60_000
const HOUR = 60 * MIN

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
  new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

const renderCard = () =>
  render(<IotDiagnosticsCard summary={[node]} servers={[]} iotLastUpdated={null} />)

describe('IotDiagnosticsCard · thanh kéo khung 1 giờ', () => {
  // Mẫu mới nhất cách hiện tại 30 phút; một mẫu cũ hơn 3 giờ nằm ngoài khung mặc định.
  const latestTime = NOW - 30 * MIN
  const points = [point(NOW - 3 * HOUR, 999), point(latestTime - 20 * MIN, 400), point(latestTime, 600, 'OFF')]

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

  it('tải 24 giờ theo khúc cho mạch của node, khung mặc định kết thúc ở mẫu mới nhất', () => {
    renderCard()

    const [feederId, options] = chunks.mock.calls[chunks.mock.calls.length - 1]
    expect(feederId).toBe('FDR-001')
    expect(options.live).toBe(true)
    expect(options.track).toEqual({ from: NOW - 24 * HOUR, to: NOW })
    expect(options.view).toEqual({ from: NOW - HOUR, to: NOW })

    expect(screen.getByText(`${clock(latestTime - HOUR)} – ${clock(latestTime)}`)).toBeInTheDocument()
    expect(screen.getByText(/đang theo mẫu mới nhất/)).toBeInTheDocument()
    // KPI chỉ tính mẫu trong khung: TB 500 (400–600), không gồm mẫu 999 lúc 3 giờ trước.
    expect(screen.getByText('500.0 (400.0–600.0)')).toBeInTheDocument()
    expect(screen.getByText('Đèn: OFF')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
  })

  it('kéo về quá khứ thì ghim khung, bấm "Về hiện tại" thì bám lại mẫu mới nhất', () => {
    renderCard()
    const slider = screen.getByRole('slider', { name: 'Di chuyển khung thời gian' })

    fireEvent.keyDown(slider, { key: 'ArrowLeft' })

    const pinnedEnd = latestTime - 5 * MIN
    expect(screen.getByText(`${clock(pinnedEnd - HOUR)} – ${clock(pinnedEnd)}`)).toBeInTheDocument()
    const lastView = chunks.mock.calls[chunks.mock.calls.length - 1][1].view
    expect(lastView).toEqual({ from: pinnedEnd - HOUR, to: pinnedEnd })
    // Mẫu 600 lúc latestTime đã ra khỏi khung, chỉ còn mẫu 400.
    expect(screen.getByText('400.0 (400.0–400.0)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Về hiện tại/ }))

    expect(screen.getByText(`${clock(latestTime - HOUR)} – ${clock(latestTime)}`)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
  })

  it('kéo lại sát mẫu mới nhất thì tự về chế độ bám theo', () => {
    renderCard()
    const slider = screen.getByRole('slider', { name: 'Di chuyển khung thời gian' })

    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(screen.getByRole('button', { name: /Về hiện tại/ })).toBeInTheDocument()

    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(screen.queryByRole('button', { name: /Về hiện tại/ })).not.toBeInTheDocument()
    expect(screen.getByText(/đang theo mẫu mới nhất/)).toBeInTheDocument()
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
