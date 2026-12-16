import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

vi.mock('../../feature/assets/assetAPI', () => ({
  default: { getPoles: vi.fn() },
  assetAPI: { getPoles: vi.fn() },
}))

import assetAPI from '../../feature/assets/assetAPI'
import assetReducer from '../../feature/assets/assetSlice'
import assetSaga from '../../feature/assets/assetSaga'
import { poleCode } from '../../utils/assets/poleCode'
import { usePoleCode } from '../../hooks/assets/usePoleCode'

const pole = (i: number) => ({ pole_id: `POLE-${String(i).padStart(4, '0')}`, external_ref: `P-${i}` })

describe('poleCode', () => {
  it('shows pole_id even with a survey code, and "-" without an id', () => {
    const codes = { 'POLE-0001': 'P-1' }
    expect(poleCode(codes, 'POLE-0001')).toBe('POLE-0001')
    expect(poleCode(codes, 'POLE-0002')).toBe('POLE-0002')
    expect(poleCode(undefined, 'POLE-0002')).toBe('POLE-0002')
    expect(poleCode(codes, null)).toBe('-')
    expect(poleCode(codes, '')).toBe('-')
  })
})

const Probe = ({ id }: { id: string }) => {
  const code = usePoleCode()
  return <span data-testid="code">{code(id)}</span>
}

describe('usePoleCode', () => {
  beforeEach(() => {
    vi.mocked(assetAPI.getPoles).mockReset()
  })

  it('loads every page (backend caps page_size at 200) and keeps pole_id as the title', async () => {
    const page1 = Array.from({ length: 200 }, (_, i) => pole(i + 1))
    const page2 = [pole(201)]
    vi.mocked(assetAPI.getPoles)
      .mockResolvedValueOnce({ page: 1, page_size: 200, total: 201, items: page1 } as never)
      .mockResolvedValueOnce({ page: 2, page_size: 200, total: 201, items: page2 } as never)
    const sagaMiddleware = createSagaMiddleware()
    const store = configureStore({
      reducer: { assets: assetReducer },
      middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sagaMiddleware),
    })
    sagaMiddleware.run(assetSaga)
    render(
      <Provider store={store}>
        <Probe id="POLE-0201" />
      </Provider>
    )
    // Trước khi tải xong: rơi về pole_id
    expect(screen.getByTestId('code').textContent).toBe('POLE-0201')
    await waitFor(() => expect(assetAPI.getPoles).toHaveBeenCalledTimes(2))
    expect(screen.getByTestId('code').textContent).toBe('POLE-0201')
    expect(assetAPI.getPoles).toHaveBeenCalledTimes(2)
    expect(vi.mocked(assetAPI.getPoles).mock.calls[1][0]).toEqual({ page: 2, page_size: 200 })
  })

  it('keeps showing pole_id when the lookup fails', async () => {
    vi.mocked(assetAPI.getPoles).mockRejectedValue(new Error('network'))
    const sagaMiddleware = createSagaMiddleware()
    const store = configureStore({
      reducer: { assets: assetReducer },
      middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sagaMiddleware),
    })
    sagaMiddleware.run(assetSaga)
    render(
      <Provider store={store}>
        <Probe id="POLE-0005" />
      </Provider>
    )
    await waitFor(() => expect(assetAPI.getPoles).toHaveBeenCalled())
    expect(screen.getByTestId('code').textContent).toBe('POLE-0005')
  })
})
