import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runSaga } from 'redux-saga'
import type { Action } from '@reduxjs/toolkit'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'id'), success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('../../feature/iot/iotAPI', () => ({
  default: { getFeederElectricalHistory: vi.fn() },
}))

import iotAPI from '../../feature/iot/iotAPI'
import { fetchLatestSamplesOnce, stepLatestSamplesWorker } from '../../feature/iot/iotMonitorSaga'
import iotMonitorReducer, {
  latestSamplesLoaded,
  setLatestSamplesAnchor,
  startLatestSamples,
  type IotMonitorState,
} from '../../feature/iot/iotMonitorSlice'

const api = vi.mocked(iotAPI.getFeederElectricalHistory)
const KEY = 'card'
const BASE = Date.UTC(2026, 11, 6, 13, 20, 0)

const sample = (sec: number) => {
  const iso = new Date(BASE + sec * 1_000).toISOString()
  return { node_id: 'NODE-1', measured_at: iso, received_at: iso, reception_type: 'live' as const, power_mw: 480 }
}

const started = (): IotMonitorState =>
  iotMonitorReducer(undefined, startLatestSamples({ key: KEY, feederId: 'FDR-1', limit: 30, pollMs: 1_000 }))

/** State có nhóm 30 mẫu (giây 71..100) đang xem tại mốc `anchor`. */
const withGroup = (anchor: number | null): IotMonitorState => {
  let s = started()
  s = iotMonitorReducer(s, setLatestSamplesAnchor({ key: KEY, anchor }))
  const page = Array.from({ length: 30 }, (_, i) => sample(100 - i))
  return iotMonitorReducer(s, latestSamplesLoaded({ key: KEY, anchor, samples: page, total: 100 }))
}

const run = async (state: IotMonitorState, saga: () => Generator) => {
  const dispatched: Action[] = []
  await runSaga(
    { dispatch: (a: Action) => dispatched.push(a), getState: () => ({ iotMonitor: state }) },
    saga
  ).toPromise()
  return dispatched
}

beforeEach(() => {
  api.mockReset()
})

describe('30 mẫu gần nhất — reducer', () => {
  it('bỏ kết quả của mốc cũ sau khi đã kéo sang mốc khác', () => {
    let s = started()
    s = iotMonitorReducer(s, setLatestSamplesAnchor({ key: KEY, anchor: BASE }))
    s = iotMonitorReducer(s, latestSamplesLoaded({ key: KEY, anchor: null, samples: [sample(1)], total: 1 }))
    expect(s.latestSamples[KEY].points).toHaveLength(0)
    expect(s.latestSamples[KEY].loading).toBe(true)
  })

  it('không có mẫu mới thì giữ nguyên tham chiếu (biểu đồ không vẽ lại)', () => {
    const s = withGroup(null)
    const before = s.latestSamples[KEY].points
    const page = Array.from({ length: 30 }, (_, i) => sample(100 - i))
    const after = iotMonitorReducer(s, latestSamplesLoaded({ key: KEY, anchor: null, samples: page, total: 100 }))
    expect(after.latestSamples[KEY].points).toBe(before)
  })
})

describe('30 mẫu gần nhất — saga', () => {
  it('xem trực tiếp: gọi page 1, 30 mẫu theo measured_at, không có to', async () => {
    api.mockResolvedValue({ items: [sample(2), sample(1)], total: 2 } as never)
    const out = await run(started(), () => fetchLatestSamplesOnce(KEY, 'FDR-1', 30, null))
    expect(api).toHaveBeenCalledWith('FDR-1', { page: 1, page_size: 30, sort_by: 'measured_at' })
    expect(out[0]).toEqual(latestSamplesLoaded({ key: KEY, anchor: null, samples: [sample(2), sample(1)], total: 2 }))
  })

  it('xem lịch sử: gửi to = mốc đang xem', async () => {
    api.mockResolvedValue({ items: [], total: 0 } as never)
    await run(started(), () => fetchLatestSamplesOnce(KEY, 'FDR-1', 30, BASE))
    expect(api).toHaveBeenCalledWith('FDR-1', {
      page: 1,
      page_size: 30,
      sort_by: 'measured_at',
      to: new Date(BASE).toISOString(),
    })
  })

  it('lùi 30 mẫu: mốc mới là giờ đo của mẫu cũ nhất đang hiện, không gọi API', async () => {
    const out = await run(withGroup(null), () => stepLatestSamplesWorker(KEY, 'FDR-1', 30, -1))
    expect(api).not.toHaveBeenCalled()
    expect(out).toEqual([setLatestSamplesAnchor({ key: KEY, anchor: BASE + 71_000 })])
  })

  it('tiến 30 mẫu: lấy mẫu thứ 30 sau nhóm đang xem làm mốc', async () => {
    // Sau mẫu giây 100 còn 45 mẫu (giây 101..145); mẫu thứ 30 là giây 130, nằm ở trang 45 - 30 + 1 = 16.
    api
      .mockResolvedValueOnce({ items: [sample(145)], total: 45 } as never)
      .mockResolvedValueOnce({ items: [sample(130)], total: 45 } as never)
    const out = await run(withGroup(BASE + 101_000), () => stepLatestSamplesWorker(KEY, 'FDR-1', 30, 1))
    const from = new Date(BASE + 101_000).toISOString()
    expect(api).toHaveBeenNthCalledWith(1, 'FDR-1', { page: 1, page_size: 1, sort_by: 'measured_at', from })
    expect(api).toHaveBeenNthCalledWith(2, 'FDR-1', { page: 16, page_size: 1, sort_by: 'measured_at', from })
    expect(out).toEqual([setLatestSamplesAnchor({ key: KEY, anchor: BASE + 131_000 })])
  })

  it('tiến 30 mẫu khi phía sau không còn đủ 30 mẫu: về xem trực tiếp', async () => {
    api.mockResolvedValueOnce({ items: [sample(120)], total: 20 } as never)
    const out = await run(withGroup(BASE + 101_000), () => stepLatestSamplesWorker(KEY, 'FDR-1', 30, 1))
    expect(api).toHaveBeenCalledTimes(1)
    expect(out).toEqual([setLatestSamplesAnchor({ key: KEY, anchor: null })])
  })

  it('đang xem trực tiếp thì không tiến', async () => {
    const out = await run(withGroup(null), () => stepLatestSamplesWorker(KEY, 'FDR-1', 30, 1))
    expect(api).not.toHaveBeenCalled()
    expect(out).toEqual([])
  })
})
