import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { FeederTable } from '../../pages/assets/components/feeders/components/FeederTable'
import { FeederDetailModal } from '../../pages/assets/components/feeders/components/FeederDetailModal'
import { AddFeederModal } from '../../pages/assets/components/feeders/components/AddFeederModal'
import { FeedersTab } from '../../pages/assets/components/feeders/FeedersTab'
import { CabinetsTab } from '../../pages/assets/components/cabinets/CabinetsTab'
import { CabinetTable } from '../../pages/assets/components/cabinets/components/CabinetTable'
import { createFeederRequest, mutationFailure, mutationSuccess } from '../../feature/assets/assetSlice'
import type { FeederListItem } from '../../types/assets/feeders'
import type { CabinetListItem } from '../../types/assets/cabinets'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))

const cabinet = {
  cabinet_id: 'cab_01',
  external_ref: 'CAB-01',
  cabinet_name: 'Tủ A',
  commune_id: 'com_01',
  feeder_ids: ['fdr_01'],
  iot_node_ids: [],
} as unknown as CabinetListItem

const feeder = {
  feeder_id: 'fdr_01',
  external_ref: 'FDR-01',
  feeder_name: 'Lộ 1',
  pole_count: 0,
  node_id: 'NODE-07',
  cabinet: { cabinet_id: 'cab_01' },
} as unknown as FeederListItem

const tableProps = { onViewDetail: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() }

describe('Tab Mạch điện: nhóm 1 và 2 sau review', () => {
  it('bảng mạch hiện thiết bị IoT và không lộ mã nội bộ', () => {
    render(<FeederTable feeders={[feeder]} cabinets={[cabinet]} {...tableProps} />)
    expect(screen.getByText('NODE-07')).toBeInTheDocument()
    expect(screen.getByText('CAB-01')).toBeInTheDocument()
    expect(screen.queryByText(/fdr_01|cab_01/)).not.toBeInTheDocument()
  })

  it('mạch chưa có mã thì ghi "Chưa cấp mã", không lấy mã nội bộ thay', () => {
    const noRef = { ...feeder, external_ref: null, feeder_name: null } as unknown as FeederListItem
    render(<FeederTable feeders={[noRef]} cabinets={[cabinet]} {...tableProps} />)
    expect(screen.getByText('Chưa cấp mã')).toBeInTheDocument()
    expect(screen.queryByText(/fdr_01|Mạch chiếu sáng/)).not.toBeInTheDocument()
  })

  it('popup mạch hiện thiết bị IoT, chưa gắn thì ghi rõ', () => {
    const { rerender } = render(
      <FeederDetailModal isOpen feeder={feeder} poles={[]} cabinets={[cabinet]} onClose={vi.fn()} />
    )
    expect(screen.getByText('NODE-07')).toBeInTheDocument()

    rerender(
      <FeederDetailModal
        isOpen
        feeder={{ ...feeder, node_id: null } as FeederListItem}
        poles={[]}
        cabinets={[cabinet]}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText('Chưa gắn IoT')).toBeInTheDocument()
  })

  it('form thêm mạch mở lại thì trống, không giữ dữ liệu lần trước', () => {
    const store = configureStore({ reducer: rootReducer })
    const renderModal = (isOpen: boolean) => (
      <Provider store={store}>
        <AddFeederModal isOpen={isOpen} cabinets={[cabinet]} onClose={vi.fn()} onSave={vi.fn()} />
      </Provider>
    )
    const { rerender } = render(renderModal(true))
    const nameInput = () => screen.getByPlaceholderText('Ví dụ: Lộ 1 - Tuyến Tỉnh Lộ 8') as HTMLInputElement
    fireEvent.change(nameInput(), { target: { value: 'Lộ cũ' } })

    rerender(renderModal(false))
    rerender(renderModal(true))
    expect(nameInput().value).toBe('')
  })

  it('không có tủ và tài khoản không có xã thì báo lỗi, không gửi mã xã bịa', () => {
    const store = configureStore({ reducer: rootReducer })
    const onSave = vi.fn()
    render(
      <Provider store={store}>
        <AddFeederModal isOpen cabinets={[cabinet]} onClose={vi.fn()} onSave={onSave} />
      </Provider>
    )
    fireEvent.change(screen.getByPlaceholderText('Ví dụ: Lộ 1 - Tuyến Tỉnh Lộ 8'), { target: { value: 'Lộ 2' } })
    fireEvent.submit(screen.getByPlaceholderText('Ví dụ: Lộ 1 - Tuyến Tỉnh Lộ 8').closest('form') as HTMLFormElement)
    expect(screen.getByText(/xác định xã của mạch/)).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('Tab Tủ điện và Mạch điện: nhóm 3 sau review', () => {
  const storeWithCommune = () => {
    const base = configureStore({ reducer: rootReducer }).getState()
    return configureStore({
      reducer: rootReducer,
      preloadedState: { ...base, auth: { ...base.auth, user: { commune_ids: ['com_01'] } as never } },
    })
  }

  it('form thêm mạch chờ API: lỗi thì giữ form, lưu xong mới đóng', () => {
    const store = storeWithCommune()
    const onClose = vi.fn()
    render(
      <Provider store={store}>
        <AddFeederModal
          isOpen
          cabinets={[cabinet]}
          onClose={onClose}
          onSave={(payload) => store.dispatch(createFeederRequest(payload))}
        />
      </Provider>
    )
    const name = screen.getByPlaceholderText('Ví dụ: Lộ 1 - Tuyến Tỉnh Lộ 8')
    fireEvent.change(name, { target: { value: 'Lộ 2' } })
    fireEvent.submit(name.closest('form') as HTMLFormElement)
    expect(screen.getByText('Đang lưu…')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    act(() => {
      store.dispatch(mutationFailure('Mã mạch đã tồn tại'))
    })
    expect(onClose).not.toHaveBeenCalled()
    expect((name as HTMLInputElement).value).toBe('Lộ 2')

    fireEvent.submit(name.closest('form') as HTMLFormElement)
    act(() => {
      store.dispatch(mutationSuccess())
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('tìm tủ theo mã mạch và mã IoT, không theo mã nội bộ', () => {
    const cab = { ...cabinet, iot_node_ids: ['NODE-09'], location: null } as unknown as CabinetListItem
    render(
      <Provider store={configureStore({ reducer: rootReducer })}>
        <CabinetsTab
          cabinets={[cab]}
          segments={[]}
          feeders={[feeder]}
          onAddCabinet={vi.fn()}
          onAddCabinets={vi.fn()}
          onUpdateCabinet={vi.fn()}
        />
      </Provider>
    )
    const search = screen.getByPlaceholderText(/Tìm theo mã tủ/)
    for (const q of ['FDR-01', 'NODE-09']) {
      fireEvent.change(search, { target: { value: q } })
      expect(screen.getByText('CAB-01')).toBeInTheDocument()
    }
    fireEvent.change(search, { target: { value: 'cab_01' } })
    expect(screen.queryByText('CAB-01')).not.toBeInTheDocument()
  })

  it('lọc được mạch chưa gắn tủ', () => {
    const loose = { ...feeder, feeder_id: 'fdr_02', external_ref: 'FDR-02', node_id: null, cabinet: null } as unknown as FeederListItem
    render(
      <Provider store={configureStore({ reducer: rootReducer })}>
        <FeedersTab
          feeders={[feeder, loose]}
          cabinets={[cabinet]}
          poles={[]}
          onAddFeeder={vi.fn()}
          onUpdateFeeder={vi.fn()}
          onDeleteFeeder={vi.fn()}
        />
      </Provider>
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Lọc theo tủ điện' }), { target: { value: '__unassigned__' } })
    expect(screen.getByText('FDR-02')).toBeInTheDocument()
    expect(screen.queryByText('FDR-01')).not.toBeInTheDocument()
  })

  it('khoá nút xoá tủ còn mạch và mạch còn cột, kèm lý do', () => {
    render(<CabinetTable cabinets={[cabinet]} feeders={[feeder]} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Xóa tủ điện' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Xóa tủ điện' })).toHaveAttribute('title', expect.stringMatching(/Tủ còn 1 mạch/))

    render(<FeederTable feeders={[{ ...feeder, pole_count: 3 } as FeederListItem]} cabinets={[cabinet]} {...tableProps} />)
    expect(screen.getByRole('button', { name: 'Xóa mạch điện' })).toBeDisabled()
  })
})
