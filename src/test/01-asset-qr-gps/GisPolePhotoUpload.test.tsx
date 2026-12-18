import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore, type Action, type Middleware } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'

// Thẻ cầu IoT trong panel tự gọi API khi mở cột: chặn để test không ra mạng
vi.mock('../../feature/iot/iotAPI', () => ({
  default: {
    getPoleControl: vi.fn(() => Promise.resolve(null)),
    getCommand: vi.fn(() => Promise.resolve({})),
    sendCommand: vi.fn(),
    getFeederElectricalHistory: vi.fn(() => new Promise(() => {})),
    getCommandHistory: vi.fn(() => Promise.resolve({ items: [] })),
    getDiagnostics: vi.fn(() => Promise.resolve({})),
    getElectrical: vi.fn(() => Promise.resolve({})),
    getNodes: vi.fn(() => Promise.resolve({ total: 0, items: [] })),
    getServers: vi.fn(() => Promise.resolve([])),
  },
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

import { toast } from 'sonner'
import rootReducer from '../../redux/rootReducer'
import mapSaga from '../../feature/map/mapSaga'
import { newClientOpId } from '../../utils/clientOpId'
import { mapAPI } from '../../feature/map/mapAPI'
import { loginSuccess } from '../../feature/auth/authSlice'
import { fetchPoleDetailSuccess, uploadPolePhotoRequest } from '../../feature/map/mapSlice'
import { GisDrawerPanel, type GisDrawerPanelProps } from '../../pages/gis-map/components/GisDrawerPanel'
import type { PoleFeature } from '../../pages/gis-map/GisMapPage'
import type { PoleMapDetail } from '../../types/map/poles'
import type { PoleAssetPhotoItem } from '../../types/assets/poles'
import type { CurrentUserResponse } from '../../types/auth/me'

const POLE: PoleFeature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [106.84, 10.84] },
  properties: {
    pole_id: 'POLE-0061',
    external_ref: 'KS-01',
    segment_id: 'SEG-001',
    fixture_status: 'normal',
    open_fault_count: 0,
    has_iot_node: false,
  },
} as PoleFeature

const photo = (id: string): PoleAssetPhotoItem => ({
  photo_id: id,
  pole_id: 'POLE-0061',
  thumbnail_url: `/api/v1/assets/poles/POLE-0061/photos/${id}/thumbnail`,
  original_url: `/api/v1/assets/poles/POLE-0061/photos/${id}/original`,
})

const detailWith = (asset_photos: PoleAssetPhotoItem[]): PoleMapDetail => ({
  pole_id: 'POLE-0061',
  segment_id: 'SEG-001',
  segment_name: 'Tuyến 1',
  commune_id: 'COM-001',
  location: { lat: 10.84, lng: 106.84 },
  fixtures: [],
  current_status: { fixture_status: 'normal' },
  luminance_baselines: [],
  luminance_history: [],
  runtime_history: [],
  open_faults: [],
  recent_frames: [],
  asset_photos,
})

const setup = (role: string, detail: PoleMapDetail) => {
  const dispatched: Action[] = []
  const recorder: Middleware = () => (next) => (action) => {
    dispatched.push(action as Action)
    return next(action)
  }
  const sagaMiddleware = createSagaMiddleware()
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(recorder, sagaMiddleware),
  })
  sagaMiddleware.run(mapSaga)
  store.dispatch(loginSuccess({ user: { user_id: 'U-1', username: 'u', role } as unknown as CurrentUserResponse }))
  store.dispatch(fetchPoleDetailSuccess(detail))

  const props: GisDrawerPanelProps = {
    selectedPole: POLE,
    setSelectedPole: vi.fn(),
    setSelectedSegmentId: vi.fn(),
    activeSegmentDetail: { id: 'SEG-001', name: 'Tuyến 1', cabinet: '', road: '', poleCount: 1, lengthM: 100 },
    handleSelectPole: vi.fn(),
    cabinets: [],
    effectivePoles: [POLE],
  }
  render(
    <Provider store={store}>
      <GisDrawerPanel {...props} />
    </Provider>
  )
  return { dispatched, store }
}

const pickFile = (file: File) =>
  fireEvent.change(screen.getByTestId('pole-photo-input'), { target: { files: [file] } })

describe('Panel cột trên Bản đồ GIS: ảnh tài sản và nút tải ảnh', () => {
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL
  let fetchBlob: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    fetchBlob = vi.spyOn(mapAPI, 'fetchPhotoBlob').mockImplementation(async (url) => new Blob([url]))
    URL.createObjectURL = vi.fn((blob: Blob) => `blob:${blob.size}`)
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
  })

  it('hiện ảnh tài sản mới nhất (phần tử cuối, vì backend trả cũ nhất trước)', async () => {
    setup('manager', detailWith([photo('PAP-0001'), photo('PAP-0002')]))
    await screen.findByRole('img', { name: 'KS-01' })
    expect(fetchBlob).toHaveBeenCalledWith('/api/v1/assets/poles/POLE-0061/photos/PAP-0002/thumbnail')
    expect(fetchBlob).not.toHaveBeenCalledWith('/api/v1/assets/poles/POLE-0061/photos/PAP-0001/thumbnail')
  })

  it('Quản lý thấy nút tải ảnh ở ô trống khi cột chưa có ảnh', () => {
    setup('manager', detailWith([]))
    expect(screen.getByRole('button', { name: /Tải ảnh lên/ })).toBeInTheDocument()
  })

  it('Cấp giám sát chỉ xem: không có nút và ô chọn file', () => {
    setup('superior', detailWith([]))
    expect(screen.getByText('Chưa có ảnh cột đèn')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tải ảnh/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('pole-photo-input')).not.toBeInTheDocument()
  })

  it('chặn file không phải JPEG ở client, không gọi API', () => {
    const upload = vi.spyOn(mapAPI, 'uploadPolePhoto')
    const { dispatched } = setup('manager', detailWith([]))
    pickFile(new File(['x'], 'cot.png', { type: 'image/png' }))
    expect(toast.error).toHaveBeenCalledWith('Chỉ chấp nhận ảnh định dạng JPEG.')
    expect(dispatched.some((a) => a.type === uploadPolePhotoRequest.type)).toBe(false)
    expect(upload).not.toHaveBeenCalled()
  })

  it('tải lên thành công: gửi kèm client_op_id và hiện ngay ảnh mới trong panel', async () => {
    const upload = vi.spyOn(mapAPI, 'uploadPolePhoto').mockResolvedValue(photo('PAP-0009'))
    const { store } = setup('manager', detailWith([]))
    const file = new File(['jpeg'], 'cot.jpg', { type: 'image/jpeg' })
    pickFile(file)

    await waitFor(() => expect(upload).toHaveBeenCalledWith('POLE-0061', file, expect.any(String)))
    await screen.findByRole('img', { name: 'KS-01' })
    expect(fetchBlob).toHaveBeenCalledWith('/api/v1/assets/poles/POLE-0061/photos/PAP-0009/thumbnail')
    expect(store.getState().map.poleDetail?.asset_photos?.map((p) => p.photo_id)).toEqual(['PAP-0009'])
    expect(store.getState().map.isUploadingPolePhoto).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('Đã tải ảnh cột lên')
  })

  it('cột có ảnh khảo sát: vẫn tải được nhưng báo rõ panel đang ưu tiên ảnh khảo sát', async () => {
    vi.spyOn(mapAPI, 'uploadPolePhoto').mockResolvedValue(photo('PAP-0009'))
    const detail: PoleMapDetail = {
      ...detailWith([]),
      recent_frames: [{ frame_id: 'FRM-1', sweep_id: 'SWP-1', thumbnail_url: '/frames/FRM-1/thumbnail' }],
    }
    const { store } = setup('manager', detail)
    fireEvent.click(screen.getByRole('button', { name: /Tải ảnh/ }))
    pickFile(new File(['jpeg'], 'cot.jpg', { type: 'image/jpeg' }))

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Đã thêm ảnh vào hồ sơ cột. Panel vẫn hiện ảnh khảo sát vì được ưu tiên.'
      )
    )
    expect(store.getState().map.poleDetail?.asset_photos?.map((p) => p.photo_id)).toEqual(['PAP-0009'])
    expect(screen.getByRole('img', { name: 'KS-01' })).toHaveAttribute('src', '/frames/FRM-1/thumbnail')
  })

  it('cột đã đủ 10 ảnh: báo lỗi theo mã ASSET_PHOTO_LIMIT_REACHED, không thêm ảnh', async () => {
    vi.spyOn(mapAPI, 'uploadPolePhoto').mockRejectedValue({
      response: { status: 409, data: { error: { code: 'ASSET_PHOTO_LIMIT_REACHED' } } },
    })
    const { store } = setup('manager', detailWith([photo('PAP-0001')]))
    pickFile(new File(['jpeg'], 'cot.jpg', { type: 'image/jpeg' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Cột đã đủ 10 ảnh, không thể tải thêm.'))
    expect(store.getState().map.poleDetail?.asset_photos).toHaveLength(1)
    expect(store.getState().map.isUploadingPolePhoto).toBe(false)
  })
})

describe('Modal xem tất cả ảnh cột và gỡ ảnh', () => {
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(mapAPI, 'fetchPhotoBlob').mockImplementation(async (url) => new Blob([url]))
    URL.createObjectURL = vi.fn((blob: Blob) => `blob:${blob.size}`)
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
  })

  const datedPhoto = (id: string, created_at: string): PoleAssetPhotoItem => ({ ...photo(id), created_at })
  const threePhotos = () =>
    detailWith([
      datedPhoto('PAP-0001', '2026-11-01T03:00:00Z'),
      datedPhoto('PAP-0002', '2026-11-15T03:00:00Z'),
      datedPhoto('PAP-0003', '2026-12-01T03:00:00Z'),
    ])
  const openGallery = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Xem tất cả' }))
    return screen.getByRole('dialog', { name: 'Ảnh cột KS-01' })
  }

  it('hiện số ảnh n/10 và modal sắp ảnh mới nhất trước', () => {
    setup('manager', threePhotos())
    expect(screen.getByText(/Ảnh cột: 3\/10/)).toBeInTheDocument()
    const dialog = openGallery()
    const dates = Array.from(dialog.querySelectorAll('span'))
      .map((s) => s.textContent || '')
      .filter((t) => /\d{2}\/\d{2}\/\d{4}$/.test(t))
    expect(dates).toEqual(['Mới nhất · 01/12/2026', '15/11/2026', '01/11/2026'])
  })

  it('Cấp giám sát xem được ảnh nhưng không có nút gỡ', () => {
    setup('superior', threePhotos())
    openGallery()
    expect(screen.queryByRole('button', { name: /Gỡ ảnh/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ảnh chính/ })).not.toBeInTheDocument()
  })

  it('gỡ ảnh: hỏi xác nhận, gọi DELETE, ảnh biến khỏi danh sách và panel chuyển sang ảnh mới nhất còn lại', async () => {
    const hide = vi.spyOn(mapAPI, 'hidePolePhoto').mockResolvedValue()
    const { store } = setup('manager', threePhotos())
    openGallery()

    // Nút gỡ đầu tiên là của ảnh mới nhất (PAP-0003)
    fireEvent.click(screen.getAllByRole('button', { name: /Gỡ ảnh/ })[0])
    expect(screen.getByRole('alertdialog', { name: 'Xác nhận gỡ ảnh' })).toBeInTheDocument()
    expect(hide).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận gỡ/ }))

    await waitFor(() => expect(hide).toHaveBeenCalledWith('POLE-0061', 'PAP-0003'))
    await waitFor(() =>
      expect(store.getState().map.poleDetail?.asset_photos?.map((p) => p.photo_id)).toEqual(['PAP-0001', 'PAP-0002'])
    )
    expect(store.getState().map.hidingPolePhotoId).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Đã gỡ ảnh khỏi hồ sơ cột')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText(/Ảnh cột: 2\/10/)).toBeInTheDocument()
    expect(mapAPI.fetchPhotoBlob).toHaveBeenCalledWith('/api/v1/assets/poles/POLE-0061/photos/PAP-0002/thumbnail')
  })

  it('gỡ ảnh mà máy chủ báo ASSET_PHOTO_NOT_FOUND: vẫn bỏ ảnh khỏi danh sách', async () => {
    vi.spyOn(mapAPI, 'hidePolePhoto').mockRejectedValue({
      response: { status: 404, data: { error: { code: 'ASSET_PHOTO_NOT_FOUND' } } },
    })
    const { store } = setup('manager', threePhotos())
    openGallery()
    fireEvent.click(screen.getAllByRole('button', { name: /Gỡ ảnh/ })[2])
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận gỡ/ }))

    await waitFor(() =>
      expect(store.getState().map.poleDetail?.asset_photos?.map((p) => p.photo_id)).toEqual(['PAP-0002', 'PAP-0003'])
    )
    expect(toast.info).toHaveBeenCalledWith('Ảnh này đã được gỡ trước đó')
  })

  it('gỡ ảnh lỗi máy chủ: giữ nguyên ảnh và báo lỗi', async () => {
    vi.spyOn(mapAPI, 'hidePolePhoto').mockRejectedValue({ response: { status: 500 } })
    const { store } = setup('manager', threePhotos())
    openGallery()
    fireEvent.click(screen.getAllByRole('button', { name: /Gỡ ảnh/ })[0])
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận gỡ/ }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Không thể gỡ ảnh. Vui lòng thử lại.'))
    expect(store.getState().map.poleDetail?.asset_photos).toHaveLength(3)
  })

  it('đặt và bỏ ảnh chính: gọi đúng API, chỉ một ảnh được đánh dấu', async () => {
    const set = vi.spyOn(mapAPI, 'setPolePhotoCover').mockResolvedValue()
    const clear = vi.spyOn(mapAPI, 'clearPolePhotoCover').mockResolvedValue()
    const { store } = setup('manager', threePhotos())
    openGallery()
    expect(screen.getByText('Ảnh chính (mặc định)')).toBeInTheDocument()
    const covers = () =>
      store.getState().map.poleDetail?.asset_photos?.filter((p) => p.is_cover).map((p) => p.photo_id)

    // Thứ tự trong modal: mới nhất trước, nên nút cuối là của PAP-0001
    fireEvent.click(screen.getAllByRole('button', { name: 'Đặt làm ảnh chính' })[2])
    await waitFor(() => expect(covers()).toEqual(['PAP-0001']))
    expect(set).toHaveBeenCalledWith('POLE-0061', 'PAP-0001')
    expect(screen.getByText('Ảnh chính')).toBeInTheDocument()
    expect(screen.queryByText('Ảnh chính (mặc định)')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn ảnh chính' }))
    await waitFor(() => expect(covers()).toEqual([]))
    expect(clear).toHaveBeenCalledWith('POLE-0061')
  })

  it('đã chọn ảnh chính: panel giữ ảnh đó dù có ảnh mới hơn và ảnh sau sửa chữa', async () => {
    const [first, second, third] = threePhotos().asset_photos || []
    setup('manager', {
      ...detailWith([{ ...first, is_cover: true }, second, third]),
      repair_photos: [
        {
          evidence_id: 'EV-0001',
          captured_at: '2026-12-10T03:00:00Z',
          thumbnail_url: '/repair/thumbnail',
          original_url: '/repair/original',
        },
      ],
    })

    await screen.findByRole('img', { name: 'KS-01' })
    expect(mapAPI.fetchPhotoBlob).toHaveBeenCalledWith('/api/v1/assets/poles/POLE-0061/photos/PAP-0001/thumbnail')
    expect(mapAPI.fetchPhotoBlob).not.toHaveBeenCalledWith('/repair/thumbnail')
  })

  it('cột đủ 10 ảnh: nút tải bị khóa và có gợi ý gỡ bớt', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => photo(`PAP-${String(i + 1).padStart(4, '0')}`))
    setup('manager', detailWith(ten))
    await screen.findByRole('img', { name: 'KS-01' })
    const upload = screen.getByRole('button', { name: /Tải ảnh/ })
    expect(upload).toBeDisabled()
    expect(upload).toHaveAttribute('title', 'Đã đủ 10 ảnh, gỡ bớt để tải thêm')
    expect(screen.getByText(/Ảnh cột: 10\/10/)).toBeInTheDocument()
  })
})

describe('newClientOpId: client_op_id luôn là UUID hợp lệ', () => {
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('trang chạy HTTP thường (không có crypto.randomUUID) vẫn sinh UUID v4 khác nhau', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: <T extends ArrayBufferView>(a: T) => real.getRandomValues(a) })
    const a = newClientOpId()
    const b = newClientOpId()
    expect(a).toMatch(UUID_V4)
    expect(b).toMatch(UUID_V4)
    expect(a).not.toBe(b)
  })

  it('có crypto.randomUUID thì dùng luôn', () => {
    expect(newClientOpId()).toMatch(UUID_V4)
  })
})
