import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { apiClient } from '../../config/apiClient'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import { extractApiErrorMessage } from '../../feature/work-schedule/workScheduleSaga'
import { PoleVideoPlayer } from '../../pages/work-schedule/components/PoleVideoPlayer'
import { RejectPolePhotoModal } from '../../pages/work-schedule/components/RejectPolePhotoModal'
import type { PolePhotoItem } from '../../types/workorders/orders'

beforeEach(() => vi.restoreAllMocks())

/** Máy chủ giả: phân trang tối đa 200 như backend, ghi lại ảnh đã xác nhận */
const serve = (items: PolePhotoItem[]) => {
  const confirmed: string[] = []
  const get = vi.spyOn(apiClient, 'get').mockImplementation(async (_url, config) => {
    const { page, page_size } = config?.params as { page: number; page_size: number }
    const size = Math.min(page_size, 200)
    return { data: { items: items.slice((page - 1) * size, page * size), total: items.length } } as never
  })
  vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
    confirmed.push(url.split('/')[4])
    return { data: {} } as never
  })
  return { get, confirmed }
}
const photo = (i: number, patch: Partial<PolePhotoItem> = {}): PolePhotoItem => ({
  photo_id: `P${i}`,
  pole_id: `L${i}`,
  cv_state: 'off',
  ...patch,
})
const list = (n: number) => Array.from({ length: n }, (_, i) => photo(i))

describe('Duyệt phiếu khảo sát', () => {
  it('phiếu 450 ảnh: tải và xác nhận đủ mọi trang', async () => {
    const { get, confirmed } = serve(list(450))
    await workScheduleAPI.confirmAllPendingPolePhotos('WO-1', 'USR-1')
    expect(get).toHaveBeenCalledTimes(3)
    expect(new Set(confirmed).size).toBe(450)
  })

  it('còn video chưa xem hoặc cột chưa chốt thì dừng trước khi xác nhận ảnh nào', async () => {
    const { confirmed } = serve([
      photo(0),
      photo(1, { video: { viewed_by: 'USR-2' } }),
      photo(2, { cv_state: 'inconclusive' }),
    ])
    const error = await workScheduleAPI.confirmAllPendingPolePhotos('WO-1', 'USR-1').catch((e: unknown) => e)
    expect(extractApiErrorMessage(error, 'lỗi chung')).toMatch(/1 video chưa mở xem và 1 cột kỹ sư chưa chốt/)
    expect(confirmed).toEqual([])
  })

  it('ảnh đã quyết định không còn chặn duyệt', async () => {
    const { confirmed } = serve([photo(0), photo(1, { cv_state: 'inconclusive', decision: 'reject' })])
    await workScheduleAPI.confirmAllPendingPolePhotos('WO-1', 'USR-1')
    expect(confirmed).toEqual(['P0'])
  })

  it('tải ảnh lỗi thì ném lỗi, không trả danh sách rỗng', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('500'))
    await expect(workScheduleAPI.getWorkOrderPolePhotos('WO-1')).rejects.toThrow('500')
  })

  it('tuyến dài: lấy đủ cột ở mọi trang', async () => {
    serve(list(230))
    expect((await workScheduleAPI.getWorkOrderPoles('WO-1')).items).toHaveLength(230)
  })
})

it('video tải lỗi thì bấm "Tải lại video" để thử lại', async () => {
  const load = vi
    .spyOn(workScheduleAPI, 'fetchPoleVideoBlob')
    .mockRejectedValueOnce(new Error('mạng'))
    .mockResolvedValueOnce('blob:video')
  const onVideoLoaded = vi.fn()
  render(<PoleVideoPlayer workOrderId="WO-1" photoId="P1" onVideoLoaded={onVideoLoaded} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Tải lại video' }))
  await vi.waitFor(() => expect(onVideoLoaded).toHaveBeenCalledWith('P1'))
  expect(load).toHaveBeenCalledTimes(2)
})

it('từ chối cột phải nhập lý do, gửi đúng lý do đã nhập', () => {
  const onReject = vi.fn()
  render(<RejectPolePhotoModal poleCode="LB-003" isSubmitting={false} onClose={vi.fn()} onReject={onReject} />)
  const submit = screen.getByRole('button', { name: 'Từ chối cột này' })
  expect(submit).toBeDisabled()
  fireEvent.change(screen.getByLabelText(/Lý do từ chối/), { target: { value: '  Chụp nhầm cột ' } })
  fireEvent.click(submit)
  expect(onReject).toHaveBeenCalledWith('Chụp nhầm cột')
})
