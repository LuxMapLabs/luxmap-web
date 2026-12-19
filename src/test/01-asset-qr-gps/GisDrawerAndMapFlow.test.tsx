import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../feature/iot/iotAPI', () => ({
  default: {
    getNodes: vi.fn(() => Promise.resolve({ total: 0, items: [] })),
    getServers: vi.fn(() => Promise.resolve([])),
    getFeederElectricalHistory: vi.fn(() => new Promise(() => {})),
    getCommand: vi.fn(() => Promise.resolve({})),
    getCommandHistory: vi.fn(() => Promise.resolve({ items: [] })),
  },
}))
const mockGetFaults = vi.hoisted(() =>
  vi.fn(async () => ({ page: 1, page_size: 10, total: 0, items: [] }))
)
vi.mock('../../feature/faults/faultAPI', () => ({
  default: { getFaults: mockGetFaults },
  faultAPI: { getFaults: mockGetFaults },
}))
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { store } from '../../redux/store'
import { refreshFeedersSuccess } from '../../feature/assets/assetSlice'
import { mapAPI } from '../../feature/map/mapAPI'
import { GisMapLegend } from '../../pages/gis-map/components/GisMapLegend'
import { GisDrawerPanel, type GisDrawerPanelProps } from '../../pages/gis-map/components/GisDrawerPanel'
import type { PoleFeature } from '../../pages/gis-map/GisMapPage'
import mapReducer, {
  fetchMapLayersRequest,
  fetchMapLayersSuccess,
  fetchMapLayersFailure,
  fetchCabinetTopologyRequest,
  fetchCabinetTopologySuccess,
  fetchCabinetTopologyFailure,
  fetchPoleDetailRequest,
  fetchPoleDetailSuccess,
  fetchPoleDetailFailure,
  clearCabinetTopology,
} from '../../feature/map/mapSlice'
import type {
  CabinetPropertiesFeature,
  CabinetTopologyEdgePropertiesFeature,
} from '../../types/map/cabinets'
import type {
  PolePropertiesFeature,
  PoleMapDetail,
} from '../../types/map/poles'
import type { SegmentPropertiesFeature } from '../../types/map/segments'
import {
  validateImportRow,
  type ValidationContext,
} from '../../validations/assetImport.schema'

describe('GIS Map Flow, Topology & Drawer Panel Test Suite (Task 1)', () => {
  // Mock Data chuẩn DTO 100% từ src/types/
  const mockPoleFeature: PolePropertiesFeature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [106.4896, 10.9701] },
    properties: {
      pole_id: 'POL-001',
      segment_id: 'SEG-001',
      commune_id: 'commune_tl8',
      fixture_status: 'unknown',
      power_source: 'grid',
      fixture_type: 'led_road_lamp',
      lamp_watt: 100,
      lamp_count: 1,
      fixture_count: 1,
      install_date: null,
      warranty_status: 'unknown',
      open_fault_count: 0,
      has_iot_node: false,
      near_sensitive_poi: false,
    },
  }

  const mockNormalPoleFeature: PolePropertiesFeature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [106.4899, 10.9705] },
    properties: {
      pole_id: 'POL-002',
      segment_id: 'SEG-001',
      commune_id: 'commune_tl8',
      fixture_status: 'normal',
      power_source: 'grid',
      fixture_type: 'led_road_lamp',
      lamp_watt: 100,
      lamp_count: 1,
      fixture_count: 1,
      install_date: null,
      warranty_status: 'active',
      open_fault_count: 0,
      has_iot_node: false,
      near_sensitive_poi: true,
    },
  }

  const mockCabinetFeature: CabinetPropertiesFeature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [106.489, 10.97] },
    properties: {
      cabinet_id: 'CAB-001',
      cabinet_name: 'Tủ điện Tỉnh Lộ 8',
      commune_id: 'commune_tl8',
      feeder_ids: ['F-01', 'F-02'],
      iot_node_ids: [],
      feeders: [],
    },
  }

  const mockSegmentFeature: SegmentPropertiesFeature = {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.48, 10.97],
        [106.49, 10.98],
      ],
    },
    properties: {
      segment_id: 'SEG-001',
      segment_name: 'Tuyến Tỉnh Lộ 8',
      road_class: 'inter_commune',
      length_m: 1500,
      pole_count: 30,
      controller_node_ids: [],
      has_active_segment_fault: false,
    },
  }

  const mockTopologyEdge: CabinetTopologyEdgePropertiesFeature = {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.489, 10.97],
        [106.4896, 10.9701],
      ],
    },
    properties: {
      feeder_id: 'F-01',
      segment_id: 'SEG-001',
      branch: 1,
      order: 1,
      from_id: 'CAB-001',
      to_pole_id: 'POL-001',
      feeder_source: 'verified',
    },
  }

  const mockPoleDetail: PoleMapDetail = {
    pole_id: 'POL-001',
    segment_id: 'SEG-001',
    segment_name: 'Tuyến Tỉnh Lộ 8',
    commune_id: 'commune_tl8',
    location: {
      lat: 10.9701,
      lng: 106.4896,
    },
    current_status: {
      fixture_status: 'unknown',
    },
    luminance_baselines: [],
    luminance_history: [],
    runtime_history: [],
    open_faults: [],
    recent_frames: [],
    note: 'Cột mới chưa kiểm tra',
  }

  const defaultDrawerProps: GisDrawerPanelProps = {
    selectedPole: null,
    setSelectedPole: vi.fn(),
    setSelectedSegmentId: vi.fn(),
    activeSegmentDetail: {
      id: 'SEG-001',
      name: 'Tuyến Tỉnh Lộ 8',
      cabinet: 'CAB-001',
      road: 'Tỉnh Lộ 8',
      poleCount: 30,
      lengthM: 1500,
    },
    handleSelectPole: vi.fn(),
    selectedCabinet: null,
    setSelectedCabinet: vi.fn(),
    cabinets: [],
    effectivePoles: [],
  }

  describe('1. Happy Path - Map Redux Flow & UI Components', () => {
    it('Redux fetchMapLayersSuccess cập nhật toàn bộ layer bản đồ từ Backend', () => {
      const initialState = mapReducer(undefined, { type: '@@INIT' })
      const nextState = mapReducer(
        initialState,
        fetchMapLayersSuccess({
          poles: [mockPoleFeature, mockNormalPoleFeature],
          cabinets: [mockCabinetFeature],
          segments: [mockSegmentFeature],
          allTopologyEdges: [mockTopologyEdge],
        })
      )

      expect(nextState.isLoadingMap).toBe(false)
      expect(nextState.poles).toHaveLength(2)
      expect(nextState.cabinets).toHaveLength(1)
      expect(nextState.segments).toHaveLength(1)
      expect(nextState.allTopologyEdges).toHaveLength(1)
      expect(nextState.allTopologyEdges[0].properties.to_pole_id).toBe('POL-001')
      expect(nextState.mapError).toBeNull()
    })

    it('Redux fetchCabinetTopologySuccess lưu trữ sơ đồ topology các cạnh Trụ -> Cột', () => {
      const requestingState = mapReducer(
        undefined,
        fetchCabinetTopologyRequest('CAB-001')
      )
      expect(requestingState.isLoadingTopology).toBe(true)
      expect(requestingState.selectedCabinetId).toBe('CAB-001')

      const successState = mapReducer(
        requestingState,
        fetchCabinetTopologySuccess({
          cabinetId: 'CAB-001',
          edges: [mockTopologyEdge],
        })
      )

      expect(successState.isLoadingTopology).toBe(false)
      expect(successState.cabinetTopologyEdges).toHaveLength(1)
      expect(successState.cabinetTopologyEdges[0].properties.to_pole_id).toBe('POL-001')
      expect(successState.cabinetTopologyEdges[0].properties.feeder_source).toBe('verified')
    })

    it('Redux fetchPoleDetailSuccess cập nhật thông tin chi tiết cột', () => {
      const requestingState = mapReducer(undefined, fetchPoleDetailRequest('POL-001'))
      expect(requestingState.isLoadingPoleDetail).toBe(true)

      const successState = mapReducer(
        requestingState,
        fetchPoleDetailSuccess(mockPoleDetail)
      )

      expect(successState.isLoadingPoleDetail).toBe(false)
      expect(successState.poleDetail?.pole_id).toBe('POL-001')
      expect(successState.poleDetail?.current_status.fixture_status).toBe('unknown')
      expect(successState.poleDetailError).toBeNull()
    })

    it('GisMapLegend render đầy đủ các chỉ mục chú giải và nhãn "Chưa quét"', () => {
      const { rerender } = render(<GisMapLegend hasDimPoles={false} />)

      // Chú giải bản đồ
      expect(screen.getByText('Chú giải bản đồ')).toBeInTheDocument()
      expect(screen.getByText('Cột đèn')).toBeInTheDocument()
      expect(screen.queryByText('Bình thường')).not.toBeInTheDocument()
      expect(screen.queryByText('Đèn mờ')).not.toBeInTheDocument()
      rerender(<GisMapLegend hasDimPoles />)
      expect(screen.getByText('Đèn mờ')).toBeInTheDocument()
      expect(screen.getByText('Hỏng')).toBeInTheDocument()
      expect(screen.getByText('Mạch điện')).toBeInTheDocument()
      // "Đang bật" / "Đang tắt" có ở cả mục cột lẫn mục mạch
      expect(screen.getAllByText('Đang bật')).toHaveLength(2)
      expect(screen.getAllByText('Đang tắt')).toHaveLength(2)
      expect(screen.getByText('Chưa quét')).toBeInTheDocument()
      expect(screen.getByText('Tủ điện')).toBeInTheDocument()
      // Mạch: bình thường tách "Đang bật" / "Đang tắt"; offline gộp vào "Sự cố"
      expect(screen.getByText('Cảnh báo')).toBeInTheDocument()
      expect(screen.getByText('Sự cố')).toBeInTheDocument()
      expect(screen.queryByText('Mất kết nối IoT')).not.toBeInTheDocument()
      expect(screen.getByText('Chưa có IoT')).toBeInTheDocument()
      expect(screen.getByText('Tuyến đường')).toBeInTheDocument()
    })

    it('GisDrawerPanel hiển thị nhãn "Chưa quét" cho cột chưa qua AI camera quét đêm', () => {
      const poleItem: PoleFeature = {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [106.4896, 10.9701] },
        properties: {
          pole_id: 'POL-001',
          segment_id: 'SEG-001',
          fixture_status: 'unknown',
        },
      }

      render(
        <Provider store={store}>
          <GisDrawerPanel
            {...defaultDrawerProps}
            selectedPole={poleItem}
            effectivePoles={[poleItem]}
          />
        </Provider>
      )

      expect(screen.getAllByText('Chưa quét').length).toBeGreaterThan(0)
    })

    it('GisDrawerPanel Zero-Mock: render đúng placeholder khi không có ảnh khảo sát và badge "Chưa có sự cố" khi không có lỗi', async () => {
      mockGetFaults.mockResolvedValueOnce({ page: 1, page_size: 10, total: 0, items: [] })
      const normalPole: PoleFeature = {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [106.4899, 10.9705] },
        properties: {
          pole_id: 'POL-002',
          segment_id: 'SEG-001',
          fixture_status: 'normal',
          open_fault_count: 0,
        },
      }

      // Đưa poleDetail không có ảnh và không có lỗi vào Redux Store
      const cleanPoleDetail: PoleMapDetail = {
        ...mockPoleDetail,
        pole_id: 'POL-002',
        current_status: { fixture_status: 'normal' },
        open_faults: [],
        recent_frames: [],
      }

      const testStore = store
      testStore.dispatch(fetchPoleDetailSuccess(cleanPoleDetail))

      render(
        <Provider store={testStore}>
          <GisDrawerPanel
            {...defaultDrawerProps}
            selectedPole={normalPole}
            effectivePoles={[normalPole]}
          />
        </Provider>
      )

      // 1. Kiểm tra placeholder khi không có ảnh (không còn ảnh Unsplash ngẫu nhiên)
      expect(screen.getByText('Chưa có ảnh cột đèn')).toBeInTheDocument()

      // 2. Kiểm tra khối Lịch sử sự cố hiển thị đúng khi không có lỗi
      expect(screen.getByText('Lịch sử sự cố')).toBeInTheDocument()
      expect(await screen.findByText('Chưa có sự cố')).toBeInTheDocument()
      expect(screen.getByText('Chưa ghi nhận sự cố nào trên cột này.')).toBeInTheDocument()

      // 3. Không còn bất kỳ dấu vết nào của mock data incidentHistory cũ
      expect(screen.queryByText(/Cháy chấn lưu LED 60W/i)).toBeNull()
      expect(screen.queryByText(/Nguyễn Văn Hùng/i)).toBeNull()
      expect(screen.queryByText(/WO-2026-0824/i)).toBeNull()
    })

    it('GisDrawerPanel Zero-Mock: render đúng lịch sử sự cố thực tế từ Backend dưới mục Thao tác', async () => {
      mockGetFaults.mockResolvedValueOnce({
        page: 1,
        page_size: 10,
        total: 2,
        items: [
          {
            fault_id: 'FLT-2026-001',
            pole_id: 'POL-001',
            fault_type: 'lamp_out',
            severity: 'critical',
            fault_status: 'detected',
            source_channel: 'cv',
            detected_at: '2026-10-10T12:00:00Z',
            location: {},
            allowed_actions: [],
            needs_inspection: false,
          },
          {
            fault_id: 'FLT-2026-002',
            pole_id: 'POL-001',
            fault_type: 'node_offline',
            severity: 'medium',
            fault_status: 'confirmed',
            source_channel: 'iot',
            detected_at: '2026-10-08T12:00:00Z',
            location: {},
            allowed_actions: [],
            needs_inspection: false,
          },
        ] as never,
      })

      const faultyPole: PoleFeature = {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [106.4896, 10.9701] },
        properties: {
          pole_id: 'POL-001',
          segment_id: 'SEG-001',
          fixture_status: 'out',
          open_fault_count: 2,
        },
      }

      const faultyPoleDetail: PoleMapDetail = {
        ...mockPoleDetail,
        pole_id: 'POL-001',
        current_status: { fixture_status: 'out' },
        open_faults: [
          {
            fault_id: 'FLT-2026-001',
            fault_type: 'lamp_out',
            severity: 'critical',
            fault_status: 'detected',
            priority_score: 95,
          },
          {
            fault_id: 'FLT-2026-002',
            fault_type: 'node_offline',
            severity: 'medium',
            fault_status: 'confirmed',
            priority_score: 60,
          },
        ],
        recent_frames: [
          {
            frame_id: 'FRM-001',
            sweep_id: 'SWP-001',
            thumbnail_url: 'https://cdn.luxmap.vn/frames/frm-001-thumb.jpg',
          },
        ],
      }

      const testStore = store
      testStore.dispatch(fetchPoleDetailSuccess(faultyPoleDetail))

      render(
        <Provider store={testStore}>
          <GisDrawerPanel
            {...defaultDrawerProps}
            selectedPole={faultyPole}
            effectivePoles={[faultyPole]}
          />
        </Provider>
      )

      // 1. Kiểm tra ảnh cột đèn render đúng
      const actualImg = screen.getByRole('img', { name: 'POL-001' })
      expect(actualImg).toHaveAttribute('src', 'https://cdn.luxmap.vn/frames/frm-001-thumb.jpg')

      // 2. Kiểm tra header Lịch sử sự cố hiển thị đúng số lượng chưa xử lý và tổng sự cố
      expect(await screen.findByText('Lịch sử sự cố (2)')).toBeInTheDocument()
      expect(screen.getByText('2 chưa xử lý')).toBeInTheDocument()

      // 3. Kiểm tra danh sách lịch sử sự cố render với mã sự cố và nhãn tiếng Việt
      expect(screen.getByText('FLT-2026-001')).toBeInTheDocument()
      expect(screen.getByText('Đèn tắt hoàn toàn')).toBeInTheDocument()
      expect(screen.getByText('Khẩn cấp')).toBeInTheDocument()
      expect(screen.getByText('Mới phát hiện')).toBeInTheDocument()

      expect(screen.getByText('FLT-2026-002')).toBeInTheDocument()
      expect(screen.getByText('Cảm biến IoT mất tín hiệu')).toBeInTheDocument()
      expect(screen.getByText('Trung bình')).toBeInTheDocument()
      expect(screen.getByText('Đã xác nhận')).toBeInTheDocument()
    })

    it('GisDrawerPanel dùng ảnh tài sản (tải qua blob có token) khi cột chưa có khung quét, và mở ảnh gốc ở lightbox', async () => {
      const photoPole: PoleFeature = {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [106.4899, 10.9705] },
        properties: {
          pole_id: 'POL-002',
          segment_id: 'SEG-001',
          fixture_status: 'normal',
          open_fault_count: 0,
        },
      }
      store.dispatch(
        fetchPoleDetailSuccess({
          ...mockPoleDetail,
          pole_id: 'POL-002',
          current_status: { fixture_status: 'normal' },
          open_faults: [],
          recent_frames: [],
          asset_photos: [
            {
              photo_id: 'PH-1',
              thumbnail_url: '/api/v1/assets/poles/POL-002/photos/PH-1/thumbnail',
              original_url: '/api/v1/assets/poles/POL-002/photos/PH-1/original',
            },
          ],
        })
      )

      const fetchBlob = vi
        .spyOn(mapAPI, 'fetchPhotoBlob')
        .mockImplementation(async (url) => new Blob([url], { type: 'image/jpeg' }))
      const createUrl = vi.fn((blob: Blob) => `blob:${blob.size}`)
      const originalCreate = URL.createObjectURL
      const originalRevoke = URL.revokeObjectURL
      URL.createObjectURL = createUrl
      URL.revokeObjectURL = vi.fn()

      try {
        render(
          <Provider store={store}>
            <GisDrawerPanel {...defaultDrawerProps} selectedPole={photoPole} effectivePoles={[photoPole]} />
          </Provider>
        )

        const thumb = await screen.findByRole('img', { name: 'POL-002' })
        expect(thumb).toHaveAttribute('src', expect.stringMatching(/^blob:/))
        expect(fetchBlob).toHaveBeenCalledWith('/api/v1/assets/poles/POL-002/photos/PH-1/thumbnail')
        expect(fetchBlob).not.toHaveBeenCalledWith('/api/v1/assets/poles/POL-002/photos/PH-1/original')
        expect(screen.queryByText('Chưa có ảnh cột đèn')).toBeNull()

        fireEvent.click(thumb)
        await waitFor(() =>
          expect(fetchBlob).toHaveBeenCalledWith('/api/v1/assets/poles/POL-002/photos/PH-1/original')
        )
      } finally {
        URL.createObjectURL = originalCreate
        URL.revokeObjectURL = originalRevoke
        fetchBlob.mockRestore()
      }
    })

    it('GisDrawerPanel hiện ảnh dọc nguyên khung (object-contain), ảnh ngang vẫn phủ kín (object-cover)', () => {
      const pole: PoleFeature = {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [106.4899, 10.9705] },
        properties: { pole_id: 'POL-002', segment_id: 'SEG-001', fixture_status: 'normal', open_fault_count: 0 },
      }
      store.dispatch(
        fetchPoleDetailSuccess({
          ...mockPoleDetail,
          pole_id: 'POL-002',
          current_status: { fixture_status: 'normal' },
          open_faults: [],
          recent_frames: [{ frame_id: 'FRM-9', sweep_id: 'SWP-9', thumbnail_url: 'https://cdn.luxmap.vn/p.jpg' }],
        })
      )
      render(
        <Provider store={store}>
          <GisDrawerPanel {...defaultDrawerProps} selectedPole={pole} effectivePoles={[pole]} />
        </Provider>
      )

      const img = screen.getByRole('img', { name: 'POL-002' })
      expect(img.className).toContain('object-cover')

      Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 240 })
      Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 320 })
      fireEvent.load(img)
      expect(screen.getByRole('img', { name: 'POL-002' }).className).toContain('object-contain')

      Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 320 })
      Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 240 })
      fireEvent.load(img)
      expect(screen.getByRole('img', { name: 'POL-002' }).className).toContain('object-cover')
    })

    it('GisDrawerPanel chế độ xem Tuyến đường chỉ hiển thị thông số hạ tầng và KHÔNG CÒN thông số IoT rác', () => {
      render(
        <Provider store={store}>
          <GisDrawerPanel
            {...defaultDrawerProps}
            selectedPole={null}
            selectedCabinet={null}
          />
        </Provider>
      )

      // Thông tin tuyến đường hạ tầng
      expect(screen.getAllByText('Tuyến Tỉnh Lộ 8').length).toBeGreaterThan(0)
      expect(screen.getByText('Thông tin tuyến')).toBeInTheDocument()
      expect(screen.getByText('Chiều dài tuyến:')).toBeInTheDocument()

      // BẢO ĐẢM KỶ LUẬT TASK 1: Không còn các card thông số IoT giả lập
      expect(screen.queryByText('Thông số Tủ NODE-CTRL / IoT')).toBeNull()
      expect(screen.queryByText('Điện áp 221.4V')).toBeNull()
      expect(screen.queryByText('Dòng điện 18.6A')).toBeNull()
    })

    it('GisDrawerPanel render đúng giao diện Mạch điện khi selectedFeeder có giá trị', () => {
      const mockFeeder = {
        feeder_id: 'FDR-009',
        feeder_name: 'Lộ 1 - Tủ A - Tỉnh Lộ 8',
        external_ref: 'FDR-CAB-TL8-A',
        cabinet_name: 'Tủ A',
        segment_id: 'SEG-001',
        pole_count: 24,
        has_geometry: true,
      }

      render(
        <Provider store={store}>
          <GisDrawerPanel
            {...defaultDrawerProps}
            selectedPole={null}
            selectedCabinet={null}
            selectedFeeder={mockFeeder}
          />
        </Provider>
      )

      expect(screen.getAllByText('Lộ 1 - Tủ A - Tỉnh Lộ 8').length).toBeGreaterThan(0)
      expect(screen.getByText(/Điều khiển nguồn Mạch điện/i)).toBeInTheDocument()
      expect(screen.getByText('Thông số Kỹ thuật Mạch điện')).toBeInTheDocument()
      expect(screen.getByText('Tủ A')).toBeInTheDocument()
      // API chưa trả power_state / lamp_state / control_mode: không tự đoán, sức khỏe và mạch ghi '-'
      expect(screen.getByText('Sức khỏe mạch:').nextElementSibling).toHaveTextContent(/^-$/)
      expect(screen.getByText('Mạch:').nextElementSibling).toHaveTextContent(/^-$/)
      expect(screen.queryByText(/Chế độ: /)).toBeNull()
    })

    it('GisDrawerPanel: mạch hiện nguyên power_state (sức khỏe) và lamp_state (bật/tắt) của /assets/feeders', () => {
      store.dispatch(
        refreshFeedersSuccess([
          {
            feeder_id: 'FDR-009',
            feeder_name: 'Mạch A',
            commune_id: null,
            commune_name: null,
            has_geometry: false,
            pole_count: 0,
            updated_at: null,
            power_state: 'warning',
            lamp_state: 'on',
          },
        ])
      )
      render(
        <Provider store={store}>
          <GisDrawerPanel
            {...defaultDrawerProps}
            selectedPole={null}
            selectedCabinet={null}
            // Thuộc tính cạnh topology mang power_state cũ: không được dùng, phải tra theo id
            selectedFeeder={{ feeder_id: 'FDR-009', feeder_name: 'Mạch A', power_state: 'off' }}
          />
        </Provider>
      )
      // warning không có nghĩa là đèn tắt
      expect(screen.getByText('Sức khỏe mạch:').nextElementSibling).toHaveTextContent('Cảnh báo')
      expect(screen.getByText('Mạch:').nextElementSibling).toHaveTextContent('Đang bật')
      store.dispatch(refreshFeedersSuccess([]))
    })

    it('validateImportRow chấp nhận dòng dữ liệu CSV có đủ 100% các cột bắt buộc', () => {
      const validRow = {
        external_ref: 'POL-FULL-01',
        segment_external_ref: 'SEG-TL08',
        commune_id: 'commune_tl8',
        geom_wkt: 'POINT(106.4896 10.9701)',
        data_source: 'field',
      }

      const context: ValidationContext = {
        poles: [],
        fixtures: [],
        cabinets: [],
        segments: [
          {
            segment_id: 'SEG-TL08',
            external_ref: 'SEG-TL08',
            segment_name: 'Tuyến Tỉnh Lộ 8',
            road_class: 'inter_commune',
            length_m: 1000,
            commune_id: 'commune_tl8',
            commune_name: null,
            data_source: 'field',
            pole_count: 10,
            has_geometry: true,
            updated_at: null,
          },
        ],
      }

      const result = validateImportRow('poles', validRow, context, 0)
      expect(result.actionType).toBe('new')
      expect(result.externalRef).toBe('POL-FULL-01')
      expect(result.errorMsg).toBeUndefined()
    })
  })

  describe('2. Edge Cases - Dữ liệu rỗng, Thu gọn chú giải & Kiểm tra tính toàn vẹn 100%', () => {
    it('GisMapLegend có thể thu gọn và mở rộng lại mượt mà', () => {
      render(<GisMapLegend hasDimPoles={false} />)

      // Nút thu nhỏ chú thích
      const collapseBtn = screen.getByTitle('Thu nhỏ chú thích')
      fireEvent.click(collapseBtn)

      // Bảng thu gọn chỉ còn nút icon
      expect(screen.queryAllByText('Đang bật')).toHaveLength(0)
      const expandBtn = screen.getByTitle('Mở chú giải bản đồ')
      expect(expandBtn).toBeInTheDocument()

      // Mở lại
      fireEvent.click(expandBtn)
      expect(screen.getAllByText('Đang bật').length).toBeGreaterThan(0)
    })

    it('GisDrawerPanel hiển thị danh sách Mạch điện của tủ, nút toggle switch từng mạch và không còn nút Aptomat đơn lẻ', () => {
      const mockCabinet = {
        cabinet_id: 'CAB-008',
        external_ref: 'CAB-008',
        cabinet_name: 'Tủ A - Tỉnh Lộ 8',
        landmark_note: 'Gần UBND xã Phú Hòa Đông',
        status: 'active',
        feeder_ids: ['FDR-01', 'FDR-02'],
      }

      const mockConnectedPoles: PoleFeature[] = [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [106.4896, 10.9701] },
          properties: {
            pole_id: 'POL-001',
            external_ref: 'POL-01',
            segment_id: 'SEG-001',
            cabinet_id: 'CAB-008',
            feeder_id: 'FDR-01',
            fixture_status: 'normal',
          },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [106.4897, 10.9702] },
          properties: {
            pole_id: 'POL-002',
            external_ref: 'POL-02',
            segment_id: 'SEG-001',
            cabinet_id: 'CAB-008',
            feeder_id: 'FDR-02',
            fixture_status: 'normal',
          },
        },
      ]


      render(
        <Provider store={store}>
          <GisDrawerPanel
            {...defaultDrawerProps}
            selectedPole={null}
            selectedCabinet={mockCabinet}
            effectivePoles={mockConnectedPoles}
          />
        </Provider>
      )

      // 1. Subtitle Header không còn undefined
      expect(screen.queryByText(/undefined/i)).toBeNull()
      expect(screen.getByText(/CAB-008 · Gần UBND xã Phú Hòa Đông/)).toBeInTheDocument()

      // 2. Không còn nút ngắt Aptomat đơn lẻ cũ
      expect(screen.queryByText('Ngắt Aptomat (Tắt Đèn Lộ Này)')).toBeNull()
      expect(screen.queryByText('Đóng Aptomat Cấp Điện')).toBeNull()

      // 3. Hiển thị Section danh sách mạch điện
      expect(screen.getByText(/Danh sách Mạch điện của Tủ/)).toBeInTheDocument()
      expect(screen.getAllByText('FDR-01').length).toBeGreaterThanOrEqual(1)
      expect(screen.getAllByText('FDR-02').length).toBeGreaterThanOrEqual(1)

      // 4. Cụm nút điều khiển 3 chế độ (Bật / Tắt / Auto) cho từng mạch
      expect(screen.getAllByRole('button', { name: /Bật/i }).length).toBeGreaterThanOrEqual(2)
      expect(screen.getAllByRole('button', { name: /Tắt/i }).length).toBeGreaterThanOrEqual(2)
      expect(screen.getAllByRole('button', { name: /Auto/i }).length).toBeGreaterThanOrEqual(2)
    })

    it('GisDrawerPanel: tủ chưa có mạch thì không tạo mạch giả, không có nút điều khiển', () => {
      const emptyCabinet = {
        cabinet_id: 'CAB-NX-3',
        external_ref: 'CAB-NX-3',
        cabinet_name: 'Tủ 3 - Nguyễn Xiển',
        feeder_ids: [],
      }
      render(
        <Provider store={store}>
          <GisDrawerPanel {...defaultDrawerProps} selectedPole={null} selectedCabinet={emptyCabinet} effectivePoles={[]} />
        </Provider>
      )

      expect(screen.getByText('Danh sách Mạch điện của Tủ (0 mạch)')).toBeInTheDocument()
      expect(screen.getByText('Tủ này chưa có mạch điện.')).toBeInTheDocument()
      expect(screen.queryByText(/Lộ chiếu sáng/)).toBeNull()
      expect(screen.queryByText(/FDR-CAB-NX-3/)).toBeNull()
      expect(screen.queryByRole('button', { name: /^Bật/ })).toBeNull()
    })

    it('validateImportRow chặn ngay và trả về invalid khi thiếu bất kỳ ô dữ liệu nào trong cột bắt buộc', () => {
      // geom_wkt của cột không còn bắt buộc (cột chưa biết GPS), nên thử với commune_id rỗng
      const rowMissingWkt = {
        external_ref: 'POL-INCOMPLETE',
        segment_external_ref: 'SEG-TL08',
        commune_id: '', // Rỗng
        geom_wkt: 'POINT(106.4896 10.9701)',
        data_source: 'field',
      }

      const context: ValidationContext = {
        poles: [],
        fixtures: [],
        cabinets: [],
        segments: [],
      }

      const result = validateImportRow('poles', rowMissingWkt, context, 2)
      expect(result.actionType).toBe('invalid')
      expect(result.errorMsg).toBe(
        "Dòng 3: Cột 'commune_id' không có dữ liệu (bắt buộc điền đầy đủ)."
      )
    })

    it('validateImportRow chặn khi tệp CSV tủ điện có geom_wkt rỗng', () => {
      const rowEmptyWktCabinet = {
        external_ref: 'CAB-ERR',
        cabinet_name: 'Tủ Thiếu Tọa Độ',
        commune_id: 'commune_tl8',
        geom_wkt: '   ',
        data_source: 'field',
      }

      const context: ValidationContext = {
        poles: [],
        fixtures: [],
        cabinets: [],
        segments: [],
      }

      const result = validateImportRow('cabinets', rowEmptyWktCabinet, context, 0)
      expect(result.actionType).toBe('invalid')
      expect(result.errorMsg).toBe(
        "Dòng 1: Cột 'geom_wkt' không có dữ liệu (bắt buộc điền đầy đủ)."
      )
    })

    it('Redux clearCabinetTopology dọn dẹp sạch state topology khi bỏ chọn tủ', () => {
      const stateWithEdges = {
        ...mapReducer(undefined, { type: '@@INIT' }),
        selectedCabinetId: 'CAB-001',
        cabinetTopologyEdges: [mockTopologyEdge],
      }

      const clearedState = mapReducer(stateWithEdges, clearCabinetTopology())
      expect(clearedState.selectedCabinetId).toBeNull()
      expect(clearedState.cabinetTopologyEdges).toEqual([])
    })
  })

  describe('3. Error Cases - Giả lập Backend trả về mã lỗi 400, 422, 500', () => {
    it('bắt lỗi 400 (Bad Request) khi truy vấn layer bản đồ thiếu bbox hoặc sai query param', () => {
      const loadingState = mapReducer(
        undefined,
        fetchMapLayersRequest({ bbox: undefined })
      )
      expect(loadingState.isLoadingMap).toBe(true)

      const error400Msg =
        'Yêu cầu không hợp lệ (HTTP 400): Tham số bbox là bắt buộc và phải có định dạng minLng,minLat,maxLng,maxLat'
      const failedState = mapReducer(loadingState, fetchMapLayersFailure(error400Msg))

      expect(failedState.isLoadingMap).toBe(false)
      expect(failedState.mapError).toBe(error400Msg)
      expect(failedState.poles).toEqual([])
    })

    it('bắt lỗi 422 (Unprocessable Entity) khi tải topology với cabinetId không tồn tại', () => {
      const loadingState = mapReducer(
        undefined,
        fetchCabinetTopologyRequest('CAB-NON-EXISTENT')
      )
      expect(loadingState.isLoadingTopology).toBe(true)

      const error422Msg =
        'Dữ liệu không xử lý được (HTTP 422): Không tìm thấy tủ điện hoặc tủ chưa có liên kết topology'
      const failedState = mapReducer(loadingState, fetchCabinetTopologyFailure(error422Msg))

      expect(failedState.isLoadingTopology).toBe(false)
      expect(failedState.topologyError).toBe(error422Msg)
      expect(failedState.cabinetTopologyEdges).toEqual([])
    })

    it('bắt lỗi 500 (Internal Server Error) khi máy chủ gặp sự cố truy vấn chi tiết cột', () => {
      const loadingState = mapReducer(undefined, fetchPoleDetailRequest('POL-001'))
      expect(loadingState.isLoadingPoleDetail).toBe(true)

      const error500Msg = 'Lỗi máy chủ nội bộ (HTTP 500): Không thể kết nối cơ sở dữ liệu GIS'
      const failedState = mapReducer(loadingState, fetchPoleDetailFailure(error500Msg))

      expect(failedState.isLoadingPoleDetail).toBe(false)
      expect(failedState.poleDetailError).toBe(error500Msg)
      expect(failedState.poleDetail).toBeNull()
    })
  })
})
