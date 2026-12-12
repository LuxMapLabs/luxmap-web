import { configureStore } from '@reduxjs/toolkit'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { Provider } from 'react-redux'
import createSagaMiddleware from 'redux-saga'
import { expect, it, vi } from 'vitest'
import apiClient from '../../config/apiClient'
import { adminCommuneSaga } from '../../feature/communes/communeSaga'
import adminCommunes from '../../feature/communes/communeSlice'
import { CommunesTab } from '../../pages/communes/components/CommunesTab'
import type { Geometry } from '../../types/common/base'

vi.mock('../../config/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

vi.mock('../../pages/communes/components/CommuneBoundaryMap', () => ({
  CommuneBoundaryMap: ({ onChange }: { onChange?: (value: Geometry) => void }) =>
    onChange && <button type="button" onClick={() => onChange(boundary)}>Vẽ ranh giới</button>,
}))

const boundary: Geometry = {
  type: 'Polygon',
  coordinates: [[[107.20, 10.50], [107.21, 10.50], [107.21, 10.51], [107.20, 10.50]]],
}

it.each([
  ['IDENTIFIER_TAKEN', 'Tên địa bàn «Long Bình» đã được sử dụng bởi địa bàn COM-002.'],
  ['COMMUNE_BOUNDARY_TAKEN', 'Ranh giới này đã được lưu cho địa bàn «Long Bình» (COM-002).'],
])('shows the detailed %s error and preserves the input for retry', async (code, message) => {
  vi.mocked(apiClient.get).mockResolvedValue({ data: { items: [], total: 0 } })
  const conflict = Object.assign(new AxiosError('Request failed with status code 409'), {
    response: { status: 409, data: { error: { code, message } } },
  })
  const post = vi.mocked(apiClient.post)
  post.mockClear()
  post.mockRejectedValueOnce(conflict).mockResolvedValueOnce({
    data: { commune_id: 'COM-003', name: 'Địa bàn thử', has_boundary: true },
  })

  const saga = createSagaMiddleware()
  const store = configureStore({
    reducer: { adminCommunes },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(saga),
  })
  const task = saga.run(adminCommuneSaga)
  const view = render(<Provider store={store}><CommunesTab /></Provider>)
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Thêm địa bàn' }))
    const form = within(screen.getByRole('dialog'))
    const name = form.getByRole('textbox', { name: /Tên địa bàn/ })
    const submit = form.getByRole('button', { name: 'Thêm địa bàn' })
    fireEvent.change(name, { target: { value: 'Địa bàn thử' } })
    fireEvent.click(form.getByRole('button', { name: 'Vẽ ranh giới' }))
    fireEvent.click(submit)

    expect(await form.findByRole('alert')).toHaveTextContent(message)
    expect(name).toHaveValue('Địa bàn thử')
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/admin/communes', expect.objectContaining({ boundary }))

    fireEvent.click(submit)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(post).toHaveBeenCalledTimes(2)
    expect(post).toHaveBeenLastCalledWith('/admin/communes', expect.objectContaining({ boundary }))
  } finally {
    view.unmount()
    task.cancel()
  }
})
