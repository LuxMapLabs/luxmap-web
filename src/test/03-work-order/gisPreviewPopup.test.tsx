import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import type { SegmentRouteMapProps } from '../../components/SegmentRouteMap'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

let mapProps: SegmentRouteMapProps
vi.mock('../../components/SegmentRouteMap', () => ({
  SegmentRouteMap: (props: SegmentRouteMapProps) => {
    mapProps = props
    return null
  },
}))

import { GisPreviewPopup } from '../../pages/work-schedule/components/GisPreviewPopup'
import assetReducer from '../../feature/assets/assetSlice'
import mapReducer from '../../feature/map/mapSlice'
import workScheduleReducer from '../../feature/work-schedule/workScheduleSlice'
import type { PoleListItem } from '../../types/assets/poles'
import type { WorkOrderPoleLocation } from '../../types/workorders/orders'
import type { LngLat } from '../../utils/work-schedule/gpsReportRoute'

const M_PER_DEG = (6371000 * Math.PI) / 180
const at = (xM: number, yM: number): LngLat => [106.8 + xM / (M_PER_DEG * Math.cos((10.85 * Math.PI) / 180)), 10.85 + yM / M_PER_DEG]
const STORED: LngLat[] = [at(0, 0), at(400, 0)]

const pole = (id: string, c: LngLat) =>
  ({ pole_id: id, external_ref: id, segment_id: 'SEG-1', location: { lng: c[0], lat: c[1] } }) as unknown as PoleListItem
const POLES = [pole('LB-001', at(350, 0)), pole('LB-002', at(380, 0)), pole('LB-003', at(155, 10))]
const gps = (c: LngLat, lamp?: 'on' | 'off'): WorkOrderPoleLocation => ({
  pole_id: 'LB-003',
  lng: c[0],
  lat: c[1],
  observed_lamp_state: lamp,
})

const setup = (props: Partial<React.ComponentProps<typeof GisPreviewPopup>> = {}) => {
  const store = configureStore({
    reducer: { assets: assetReducer, map: mapReducer, workSchedule: workScheduleReducer },
  })
  render(
    <Provider store={store}>
      <GisPreviewPopup
        workOrderId="WO-0004"
        title="Tuyến nhánh Đông"
        segmentLabel="LB-SEG"
        segmentId="SEG-1"
        canEdit
        isClosed={false}
        isLoading={false}
        isLoadError={false}
        onRetry={vi.fn()}
        reportedLocations={[gps(at(160, 5), 'off')]}
        lampReports={[]}
        assetPoles={POLES}
        storedLine={STORED}
        storedLocationOf={(id) => {
          const l = POLES.find((p) => p.pole_id === id)?.location
          return l ? [l.lng, l.lat] : undefined
        }}
        savedEdits={{}}
        onClose={vi.fn()}
        {...props}
      />
    </Provider>
  )
  return store
}

const saveButton = () => screen.getByRole('button', { name: /Lưu tuyến/ })

beforeEach(() => vi.clearAllMocks())

describe('Popup Xem GIS của báo cáo vị trí và trạng thái đèn', () => {
  it('cột kỹ sư báo có màu theo trạng thái đèn; cột có sẵn chỉ là chấm nhỏ, không có ghim', () => {
    setup({ lampReports: [{ pole_id: 'LB-001', observed_lamp_state: 'on' }] })
    expect(mapProps.poles).toContainEqual(expect.objectContaining({ id: 'LB-003', status: 'out' }))
    expect(mapProps.poles?.find((x) => x.id === 'LB-001')).toMatchObject({ status: 'normal' })
    expect(mapProps.poles?.find((x) => x.id === 'LB-001')?.variant).toBeUndefined()
    expect(mapProps.poles?.find((x) => x.id === 'LB-002')?.variant).toBe('segment')
    expect(mapProps.labeledPoleIds).toEqual(['LB-003', 'LB-001'])
    // Cột chỉ báo đèn giữ vị trí cũ nên không kéo được
    expect(mapProps.editablePoleIds).toEqual(['LB-003'])
  })

  it('kỹ sư không ghi nhận đèn thì không tô xanh', () => {
    setup({ reportedLocations: [gps(at(160, 5))] })
    expect(mapProps.poles?.find((x) => x.id === 'LB-003')?.status).toBe('unknown')
  })

  it('nhiều cột có sẵn bị bỏ xa: gộp một dòng, không bung ghim, bấm làm gọn là hết lỗi', () => {
    // Đường cong có 5 cột, tuyến đang lưu chỉ còn hai đầu
    const curve = [at(0, 0), at(100, 70), at(200, 120), at(300, 70), at(400, 0)]
    const poles = curve.map((c, i) => pole(`S${i}`, c))
    setup({
      assetPoles: poles,
      storedLine: [curve[0], curve[4]],
      storedLocationOf: () => undefined,
      reportedLocations: [gps(at(50, 35), 'on')],
    })
    expect(screen.getByText('Có 3 lỗi vị trí, xem bên dưới')).toBeInTheDocument()
    expect(screen.getByText(/3 cột có sẵn cách tuyến mới quá 25 m \(S1, S2, S3\)/)).toBeInTheDocument()
    expect(mapProps.invalidPoleIds).toEqual(['S1', 'S2', 'S3'])
    expect(mapProps.labeledPoleIds).toEqual(['LB-003'])
    expect(saveButton()).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Làm gọn tuyến theo cột' }))
    expect(screen.getByText('Tuyến và vị trí các cột hợp lệ')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Làm gọn tuyến theo cột' })).toBeNull()
    expect(saveButton()).toBeEnabled()
  })

  it('không còn sai số GPS, có chú thích màu', () => {
    setup({ reportedLocations: [{ ...gps(at(160, 5), 'off'), accuracy_m: 12.5 }] })
    expect(screen.queryByText(/Sai số/)).toBeNull()
    expect(screen.queryByText(/12[.,]5/)).toBeNull()
    expect(screen.getByText('Có sự cố')).toBeInTheDocument()
    expect(screen.getByText('Bình thường')).toBeInTheDocument()
  })
})
