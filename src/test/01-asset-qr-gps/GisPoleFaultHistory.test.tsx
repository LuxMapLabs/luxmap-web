import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, within, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { makeSagaStore, renderWithSagaStore } from '../utils/sagaStore'
import faultReducer from '../../feature/faults/faultSlice'
import faultSaga from '../../feature/faults/faultSaga'
import { faultAPI } from '../../feature/faults/faultAPI'
import assetReducer, { fetchAssetsSuccess } from '../../feature/assets/assetSlice'
import { mapAPI } from '../../feature/map/mapAPI'
import { workScheduleAPI } from '../../feature/work-schedule/workScheduleAPI'
import mapReducer, { fetchPoleDetailSuccess } from '../../feature/map/mapSlice'
import iotMonitorReducer from '../../feature/iot/iotMonitorSlice'
import { GisDrawerPanel, type GisDrawerPanelProps } from '../../pages/gis-map/components/GisDrawerPanel'
import type { PoleFeature } from '../../pages/gis-map/GisMapPage'
import type { FaultItem } from '../../types/faults/faults'
import type { PoleMapDetail } from '../../types/map/poles'
import type { PoleListItem } from '../../types/assets/poles'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

vi.mock('../../feature/iot/iotAPI', () => ({
  default: {
    getNodes: vi.fn(() => Promise.resolve({ total: 0, items: [] })),
    getServers: vi.fn(() => Promise.resolve([])),
    getFeederElectricalHistory: vi.fn(() => new Promise(() => {})),
    getCommand: vi.fn(() => Promise.resolve({})),
    getCommandHistory: vi.fn(() => Promise.resolve({ items: [] })),
  },
}))

vi.mock('../../feature/faults/faultAPI', () => ({
  default: { getFaults: vi.fn() },
  faultAPI: { getFaults: vi.fn() },
}))

const api = vi.mocked(faultAPI)

const POLE_FEATURE: PoleFeature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [106.84, 10.85] },
  properties: {
    pole_id: 'POLE-001',
    external_ref: 'LB-003',
    segment_id: 'SEG-001',
    fixture_status: 'normal',
    power_source: 'grid',
    open_fault_count: 0,
  },
}

const POLE_ITEM: PoleListItem = {
  pole_id: 'POLE-001',
  external_ref: 'LB-003',
  segment_id: 'SEG-001',
  commune_id: 'COM-001',
  commune_name: 'Xã Long Bình',
  data_source: 'field',
  near_sensitive_poi: false,
  location: { lat: 10.85, lng: 106.84 },
  updated_at: null,
}

const POLE_DETAIL: PoleMapDetail = {
  pole_id: 'POLE-001',
  segment_id: 'SEG-001',
  segment_name: 'Tuyến nhánh Đông',
  commune_id: 'COM-001',
  location: { lat: 10.85, lng: 106.84 },
  fixtures: [{ fixture_id: 'FIX-0160', lamp_watt: 80, lamp_count: 1, install_date: '2019-05-10' }],
  current_status: { fixture_status: 'normal' },
  luminance_baselines: [],
  luminance_history: [],
  runtime_history: [],
  open_faults: [],
  recent_frames: [],
}

const makeFault = (over: Partial<FaultItem> = {}): FaultItem => ({
  fault_id: 'FLT-001',
  pole_id: 'POLE-001',
  segment_id: 'SEG-001',
  location: { lat: 10.85, lng: 106.84 },
  fault_type: 'lamp_out',
  fault_status: 'verified',
  severity: 'high',
  source_channel: 'cv',
  detected_at: '2026-10-01T13:00:00Z',
  updated_at: '2026-10-02T04:00:00Z',
  work_order_id: 'WO-0101',
  note: 'Đã thay bóng LED mới',
  allowed_actions: [],
  needs_inspection: false,
  ...over,
})

const defaultDrawerProps: GisDrawerPanelProps = {
  selectedPole: POLE_FEATURE,
  setSelectedPole: vi.fn(),
  setSelectedSegmentId: vi.fn(),
  activeSegmentDetail: {
    id: 'SEG-001',
    name: 'Tuyến nhánh Đông',
    cabinet: 'CAB-001',
    road: 'Đường 9A',
    poleCount: 3,
    lengthM: 200,
  },
  handleSelectPole: vi.fn(),
  selectedCabinet: null,
  setSelectedCabinet: vi.fn(),
  cabinets: [],
  effectivePoles: [POLE_FEATURE],
}

function renderPoleDrawer(
  role: 'manager' | 'superior' = 'manager',
  poleOverride: PoleFeature = POLE_FEATURE,
  detail: Partial<PoleMapDetail> = {},
) {
  const store = makeSagaStore({
    role,
    reducers: {
      faults: faultReducer,
      assets: assetReducer,
      map: mapReducer,
      iotMonitor: iotMonitorReducer,
    },
    sagas: [faultSaga],
  })

  store.dispatch(fetchPoleDetailSuccess({ ...POLE_DETAIL, ...detail, pole_id: poleOverride.properties.pole_id }))
  store.dispatch(
    fetchAssetsSuccess({
      poles: [{ ...POLE_ITEM, pole_id: poleOverride.properties.pole_id }],
      cabinets: [],
      segments: [],
      feeders: [],
    })
  )

  return renderWithSagaStore(
    <MemoryRouter>
      <GisDrawerPanel
        {...defaultDrawerProps}
        selectedPole={poleOverride}
        effectivePoles={[poleOverride]}
      />
    </MemoryRouter>,
    { store }
  )
}

describe('GIS Drawer Cột đèn - Lịch sử sự cố', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.getFaults.mockResolvedValue({ page: 1, page_size: 10, total: 0, items: [] })
  })

  afterEach(() => {
    cleanup()
  })

  it('hiện ảnh đúng sự cố và ưu tiên ảnh sau sửa mới hơn khung khảo sát', async () => {
    const thumbnail = '/api/v1/evidence/EVD-001/thumbnail'
    const fetchPhoto = vi.spyOn(mapAPI, 'fetchPhotoBlob').mockResolvedValue(new Blob())
    const fetchEvidence = vi.spyOn(workScheduleAPI, 'fetchEvidenceBlob').mockResolvedValue('blob:evidence')
    vi.stubGlobal('URL', Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:gis-repair', revokeObjectURL: vi.fn(),
    }))
    try {
      api.getFaults.mockResolvedValue({
        page: 1, page_size: 10, total: 2, items: [makeFault(), makeFault({ fault_id: 'FLT-002' })],
      })
      renderPoleDrawer('manager', POLE_FEATURE, {
        recent_frames: [{ frame_id: 'FRM-001', sweep_id: 'SWP-001', captured_at: '2026-10-01T12:00:00Z', thumbnail_url: '/survey.jpg' }],
        repair_photos: [{
          fault_id: 'FLT-001', work_order_id: 'WO-0101', evidence_id: 'EVD-001',
          captured_at: '2026-10-02T03:00:00Z', thumbnail_url: thumbnail,
          original_url: '/api/v1/evidence/EVD-001/original',
        }],
      })

      const figure = await screen.findByRole('img', { name: 'Ảnh sau sửa chữa · FLT-001' })
      expect(figure).toHaveAttribute('src', 'blob:evidence')
      expect(screen.queryByRole('img', { name: 'Ảnh sau sửa chữa · FLT-002' })).not.toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'POLE-001' })).toHaveAttribute('src', 'blob:gis-repair')
      expect(fetchPhoto).toHaveBeenCalledWith(thumbnail)

      fireEvent.click(screen.getByRole('button', { name: 'Phóng to ảnh sau sửa chữa · FLT-001' }))
      const dialog = screen.getByRole('dialog', { name: 'Ảnh sau sửa chữa · FLT-001' })
      expect(await within(dialog).findByRole('img')).toHaveAttribute('src', 'blob:gis-repair')
      expect(fetchPhoto).toHaveBeenCalledWith('/api/v1/evidence/EVD-001/original')
      fireEvent.keyDown(within(dialog).getByRole('button', { name: 'Đóng ảnh' }), { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    } finally {
      cleanup()
      vi.unstubAllGlobals()
      fetchPhoto.mockRestore()
      fetchEvidence.mockRestore()
    }
  })

  it('tải toàn bộ lịch sử sự cố (mở + đã đóng) đặt dưới Thao tác và không hiện lịch sử bảo dưỡng', async () => {
    api.getFaults.mockResolvedValue({
      page: 1,
      page_size: 10,
      total: 3,
      items: [
        makeFault({
          fault_id: 'FLT-003',
          fault_status: 'in_progress',
          fault_type: 'lamp_dim',
          severity: 'medium',
          source_channel: 'field_report',
          work_order_id: 'WO-0303',
          note: 'Đang chờ đội hiện trường kiểm tra',
        }),
        makeFault({
          fault_id: 'FLT-002',
          fault_status: 'verified',
          fault_type: 'lamp_out',
          severity: 'critical',
          source_channel: 'cv',
          work_order_id: 'WO-0202',
          recovered_at: '2026-09-20T09:15:00Z',
          note: 'Đã thay chấn lưu',
        }),
        makeFault({
          fault_id: 'FLT-001',
          fault_status: 'rejected',
          fault_type: 'lamp_out',
          severity: 'low',
          source_channel: 'cv',
          work_order_id: null,
          review_note: 'Bóng bật bình thường khi kiểm tra lại',
        }),
      ],
    })

    renderPoleDrawer('manager')

    const section = screen.getByRole('region', { name: 'Lịch sử sự cố' })
    expect(await within(section).findByText('Lịch sử sự cố (3)')).toBeInTheDocument()
    expect(within(section).getByText('1 chưa xử lý')).toBeInTheDocument()
    expect(within(section).getByText('Đang sửa chữa')).toBeInTheDocument()
    expect(within(section).getByText('Đã nghiệm thu')).toBeInTheDocument()
    expect(within(section).getByText('Đã từ chối')).toBeInTheDocument()
    expect(within(section).getByText('Bóng bật bình thường khi kiểm tra lại')).toBeInTheDocument()

    const woLink = within(section).getByRole('link', { name: 'Phiếu WO-0202' })
    expect(woLink).toHaveAttribute('href', '/work-schedule?work_order=WO-0202')

    expect(api.getFaults).toHaveBeenCalledWith({
      pole_id: 'POLE-001',
      sort: '-detected_at',
      page: 1,
      page_size: 10,
    })

    // Thứ tự chuẩn: Thông số kỹ thuật -> Thao tác -> Lịch sử sự cố
    const specs = screen.getByText('Thông số kỹ thuật')
    const actions = screen.getByText('Thao tác')
    expect(specs.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(actions.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // Không hiển thị lịch sử bảo dưỡng bên cột
    expect(screen.queryByText(/Lịch sử bảo dưỡng/i)).toBeNull()
  })

  it('xử lý đủ trạng thái Loading, Rỗng, Lỗi (tải lại được) và Phân trang', async () => {
    let resolveFirst!: (v: { page: number; page_size: number; total: number; items: FaultItem[] }) => void
    api.getFaults.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        })
    )

    renderPoleDrawer('manager')
    const section = screen.getByRole('region', { name: 'Lịch sử sự cố' })
    expect(within(section).getByText('Đang tải lịch sử sự cố…')).toBeInTheDocument()

    resolveFirst({ page: 1, page_size: 10, total: 0, items: [] })
    expect(await within(section).findByText('Chưa ghi nhận sự cố nào trên cột này.')).toBeInTheDocument()
    expect(within(section).getByText('Chưa có sự cố')).toBeInTheDocument()

    cleanup()

    api.getFaults
      .mockRejectedValueOnce({ response: { data: { error: 'Lỗi máy chủ sự cố' } } })
      .mockResolvedValueOnce({
        page: 1,
        page_size: 10,
        total: 12,
        items: [makeFault({ fault_id: 'FLT-012', note: 'Sự cố trang 1' })],
      })
      .mockResolvedValueOnce({
        page: 2,
        page_size: 10,
        total: 12,
        items: [makeFault({ fault_id: 'FLT-001', note: 'Sự cố trang 2' })],
      })

    renderPoleDrawer('manager')
    const sectionErr = screen.getByRole('region', { name: 'Lịch sử sự cố' })
    const alert = await within(sectionErr).findByRole('alert')
    expect(alert).toHaveTextContent('Lỗi máy chủ sự cố')

    fireEvent.click(within(alert).getByRole('button', { name: 'Tải lại' }))
    expect(await within(sectionErr).findByText('Sự cố trang 1')).toBeInTheDocument()
    expect(within(sectionErr).getByText('1 / 2')).toBeInTheDocument()

    fireEvent.click(within(sectionErr).getByRole('button', { name: 'Trang sự cố sau' }))
    expect(await within(sectionErr).findByText('Sự cố trang 2')).toBeInTheDocument()
    expect(within(sectionErr).getByText('2 / 2')).toBeInTheDocument()
  })

  it('Cấp giám sát: xem được lịch sử sự cố (kể cả đã đóng), ẩn Thao tác và không gắn link tới lịch làm việc', async () => {
    api.getFaults.mockResolvedValue({
      page: 1,
      page_size: 10,
      total: 1,
      items: [makeFault({ fault_id: 'FLT-777', fault_status: 'verified', work_order_id: 'WO-0777' })],
    })

    renderPoleDrawer('superior')
    const section = screen.getByRole('region', { name: 'Lịch sử sự cố' })
    expect(await within(section).findByText('Đã xử lý hết')).toBeInTheDocument()
    expect(within(section).getByText('Phiếu WO-0777')).toBeInTheDocument()
    expect(within(section).queryByRole('link')).toBeNull()
    expect(screen.queryByText('Thao tác')).toBeNull()
  })

  it('dọn danh sách cũ trong store khi unmount hoặc đổi sang cột khác', async () => {
    api.getFaults.mockResolvedValue({
      page: 1,
      page_size: 10,
      total: 1,
      items: [makeFault({ fault_id: 'FLT-001' })],
    })

    const { store, unmount } = renderPoleDrawer('manager')
    await screen.findByText('FLT-001')
    expect(store.getState().faults.lists['gis-pole-faults:POLE-001']).toBeDefined()

    unmount()
    expect(store.getState().faults.lists['gis-pole-faults:POLE-001']).toBeUndefined()
  })
})
