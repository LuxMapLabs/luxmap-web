import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import assetAPI from '../../feature/assets/assetAPI'
import iotAPI from '../../feature/iot/iotAPI'
import iotMonitorSaga from '../../feature/iot/iotMonitorSaga'
import reducer, {
  commandModesLoaded,
  sendCommandRequest,
  startCommandModes,
} from '../../feature/iot/iotMonitorSlice'

vi.mock('../../feature/iot/iotAPI', () => ({
  default: { sendCommand: vi.fn(), getCommand: vi.fn() },
}))
vi.mock('../../feature/assets/assetAPI', () => ({
  default: { getFeeders: vi.fn() },
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

const send = vi.mocked(iotAPI.sendCommand)
const get = vi.mocked(iotAPI.getCommand)
const feeders = vi.mocked(assetAPI.getFeeders)
const lamp = (lamp_state: 'on' | 'off') =>
  ({ items: [{ feeder_id: 'FDR-1', lamp_state }] }) as Awaited<ReturnType<typeof assetAPI.getFeeders>>
const old = { node_id: 'NODE-1', command_id: 'cmd-0', mode: 'MANUAL', command: 'OFF' }

function setup() {
  const middleware = createSagaMiddleware()
  const store = configureStore({
    reducer: { iotMonitor: reducer },
    middleware: (getDefault) => getDefault({ thunk: false }).concat(middleware),
  })
  const task = middleware.run(iotMonitorSaga)
  return { store, task, state: () => store.getState().iotMonitor }
}

const request = sendCommandRequest({
  feederId: 'FDR-1',
  nodeId: 'NODE-1',
  mode: 'on',
  body: { mode: 'MANUAL', command: 'ON' },
  cabinetId: null,
})

describe('chờ node xác nhận lệnh relay', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    send.mockResolvedValue({ node_id: 'NODE-1', command_id: 'cmd-1' })
    get.mockResolvedValue(old)
    feeders.mockResolvedValue(lamp('on'))
  })
  afterEach(() => vi.useRealTimers())

  it('giữ trạng thái chờ tới khi mã lệnh node trả về đúng lệnh vừa gửi, rồi đổi chế độ ngay', async () => {
    const { store, task, state } = setup()
    store.dispatch(startCommandModes({ key: 'k', nodeIds: ['NODE-1'] }))
    store.dispatch(commandModesLoaded({ key: 'k', modes: { 'NODE-1': 'off' } }))
    store.dispatch(request)
    await vi.advanceTimersByTimeAsync(4_000)
    expect(state().pendingCommands['NODE-1']?.mode).toBe('on')
    expect(toast.success).toHaveBeenCalledTimes(1) // mới chỉ "đã gửi"

    get.mockResolvedValue({ ...old, command_id: 'cmd-1', command: 'ON' })
    await vi.advanceTimersByTimeAsync(2_000)
    expect(state().pendingCommands['NODE-1']).toBeUndefined()
    expect(state().commandModes.k['NODE-1']).toBe('on')
    expect(toast.success).toHaveBeenLastCalledWith('NODE-1 đã thực hiện lệnh Bật.')
    task.cancel()
  })

  it('quá hạn thì mở khoá, đánh dấu chưa xác nhận và không báo thành công', async () => {
    const { store, task, state } = setup()
    store.dispatch(request)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(state().pendingCommands['NODE-1']).toBeUndefined()
    expect(state().unconfirmedNodes['NODE-1']).toBe('cmd-1')
    expect(toast.warning).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledTimes(1)
    const calls = get.mock.calls.length
    await vi.advanceTimersByTimeAsync(20_000)
    expect(get).toHaveBeenCalledTimes(calls)
    task.cancel()
  })

  it('xác nhận đến muộn thì lượt đọc chế độ bỏ cảnh báo, lệnh cũ thì giữ', async () => {
    const { store, task, state } = setup()
    store.dispatch(request)
    await vi.advanceTimersByTimeAsync(30_000)
    store.dispatch(startCommandModes({ key: 'k', nodeIds: ['NODE-1'] }))
    await vi.advanceTimersByTimeAsync(0)
    expect(state().unconfirmedNodes['NODE-1']).toBe('cmd-1') // node vẫn trả lệnh cũ

    get.mockResolvedValue({ ...old, command_id: 'cmd-1', command: 'ON' })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(state().unconfirmedNodes['NODE-1']).toBeUndefined()
    expect(state().commandModes.k['NODE-1']).toBe('on')
    task.cancel()
  })

  it('node xác nhận rồi nhưng đèn chưa đổi thì nút vẫn chờ, đèn đổi mới hiện cùng lúc', async () => {
    feeders.mockResolvedValue(lamp('off'))
    get.mockResolvedValue({ ...old, command_id: 'cmd-1', command: 'ON' })
    const { store, task, state } = setup()
    store.dispatch(startCommandModes({ key: 'k', nodeIds: [] }))
    store.dispatch(commandModesLoaded({ key: 'k', modes: { 'NODE-1': 'off' } }))
    store.dispatch(request)
    await vi.advanceTimersByTimeAsync(6_000)
    store.dispatch(commandModesLoaded({ key: 'k', modes: { 'NODE-1': 'on' } }))
    expect(state().pendingCommands['NODE-1']?.mode).toBe('on')
    expect(state().commandModes.k['NODE-1']).toBe('off') // chưa hiện chế độ mới
    expect(toast.success).toHaveBeenCalledTimes(1)

    feeders.mockResolvedValue(lamp('on'))
    await vi.advanceTimersByTimeAsync(2_000)
    expect(state().pendingCommands['NODE-1']).toBeUndefined()
    expect(state().commandModes.k['NODE-1']).toBe('on')
    expect(toast.success).toHaveBeenLastCalledWith('NODE-1 đã thực hiện lệnh Bật.')
    task.cancel()
  })

  it('node xác nhận mà quá hạn đèn chưa đổi thì mở khoá kèm cảnh báo', async () => {
    feeders.mockResolvedValue(lamp('off'))
    get.mockResolvedValue({ ...old, command_id: 'cmd-1', command: 'ON' })
    const { store, task, state } = setup()
    store.dispatch(request)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(state().pendingCommands['NODE-1']).toBeUndefined()
    expect(state().unconfirmedNodes['NODE-1']).toBeUndefined()
    expect(toast.warning).toHaveBeenCalledWith('NODE-1 đã nhận lệnh Bật nhưng trạng thái đèn chưa cập nhật.')
    task.cancel()
  })

  it('gửi lỗi thì mở khoá ngay và báo lỗi', async () => {
    send.mockRejectedValue(new Error('offline'))
    const { store, task, state } = setup()
    store.dispatch(request)
    await vi.advanceTimersByTimeAsync(0)
    expect(state().pendingCommands['NODE-1']).toBeUndefined()
    expect(state().unconfirmedNodes['NODE-1']).toBeUndefined()
    expect(toast.error).toHaveBeenCalledOnce()
    expect(get).not.toHaveBeenCalled()
    task.cancel()
  })
})
