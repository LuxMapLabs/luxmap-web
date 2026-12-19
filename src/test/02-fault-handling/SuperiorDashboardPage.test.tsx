import { describe, it, expect } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { fetchDashboardDataSuccess } from '../../feature/dashboard/dashboardSlice'
import { SuperiorDashboardPage } from '../../pages/superior-dashboard/SuperiorDashboardPage'

const renderPage = () => {
  const actions: string[] = []
  const store = configureStore({
    reducer: rootReducer,
    middleware: (defaults) =>
      defaults().concat(() => (next: (a: unknown) => unknown) => (action: unknown) => {
        actions.push((action as { type: string }).type)
        return next(action)
      }),
  })
  render(
    <Provider store={store}>
      <SuperiorDashboardPage />
    </Provider>
  )
  return { store, actions }
}

const card = (label: string) => screen.getByRole('article', { name: label })

describe('SuperiorDashboardPage', () => {
  it('chưa tải được số liệu thì hiện "-", không hiện 0', () => {
    renderPage()
    expect(within(card('Sự cố đang mở')).getByText('-')).toBeInTheDocument()
    expect(within(card('Bóng đèn cần theo dõi bảo hành')).getByText('-')).toBeInTheDocument()
  })

  it('hiện đủ các mảng tổng quan, mảng chưa tải thì báo chưa tải được', () => {
    renderPage()
    for (const title of [
      'Tình trạng chiếu sáng',
      'Chiếu sáng theo tuyến',
      'Theo trạng thái',
      'Theo loại',
      'Theo nguồn phát hiện',
      'Sửa chữa theo hạn',
      'Phiếu công tác',
      'Bảo hành bóng đèn',
      'Thiết bị IoT',
      'Phản ánh của người dân',
    ]) {
      expect(within(screen.getByRole('region', { name: title })).getByText('Chưa tải được số liệu.')).toBeInTheDocument()
    }
  })

  it('không gọi danh sách bảo dưỡng (backend chỉ cho Quản lý) và không có khối "Cần chú ý"', () => {
    const { actions } = renderPage()
    expect(actions).toContain('dashboard/fetchDashboardDataRequest')
    expect(actions).not.toContain('dashboard/fetchDashboardMaintenanceRequest')
    expect(screen.queryByText('Cần chú ý')).not.toBeInTheDocument()
  })

  it('sự cố đã xử lý xong không tính là đang mở, giống dashboard Quản lý', () => {
    const { store } = renderPage()
    act(() => {
      store.dispatch(
        fetchDashboardDataSuccess({
          segments: [],
          warranty: null,
          faults: [
            { fault_id: 'F1', fault_status: 'detected' },
            { fault_id: 'F2', fault_status: 'resolved' },
          ] as never,
          fixtureStatusRows: null,
          faultyPoles: null,
          iotSummary: null,
          iotServers: null,
          segmentFeederMap: null,
          unlocated: null,
        })
      )
    })
    expect(within(card('Sự cố đang mở')).getByText('1')).toBeInTheDocument()
  })

  it('sự cố theo loại tách riêng mạch điện khỏi đèn mất sáng', () => {
    const { store } = renderPage()
    act(() => {
      store.dispatch(
        fetchDashboardDataSuccess({
          segments: [],
          warranty: null,
          faults: [
            { fault_id: 'F1', fault_status: 'detected', fault_type: 'lamp_out' },
            { fault_id: 'F2', fault_status: 'detected', fault_type: 'segment_outage' },
            { fault_id: 'F3', fault_status: 'confirmed', fault_type: 'current_anomaly' },
          ] as never,
          fixtureStatusRows: null,
          faultyPoles: null,
          iotSummary: null,
          iotServers: null,
          segmentFeederMap: null,
          unlocated: null,
        })
      )
    })
    const rows = within(screen.getByRole('region', { name: 'Theo loại' })).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['Đèn mất sáng1', 'Mạch điện2', 'Thiết bị IoT0'])
  })
})
