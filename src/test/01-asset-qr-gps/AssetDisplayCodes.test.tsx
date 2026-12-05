import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, renderHook, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore, type Middleware, type UnknownAction } from '@reduxjs/toolkit'
import rootReducer from '../../redux/rootReducer'
import { useAssetData } from '../../hooks/assets/useAssetData'
import { createPolesBulkRequest } from '../../feature/assets/assetSlice'
import { PoleDetailModal } from '../../pages/assets/components/poles/components/PoleDetailModal'
import { formatFriendlyCommuneName } from '../../utils/assets/communeUtils'
import type { PoleListItem } from '../../types/assets/poles'

vi.mock('../../hooks/useShowCommune', () => ({ useShowCommune: () => false }))

const pole = {
  pole_id: 'pole_01',
  external_ref: 'POLE-A',
  segment_id: null,
  feeder_id: 'fdr_09',
  cabinet_id: null,
  commune_id: 'com_01',
  commune_name: 'Xã Phú Hòa Đông',
  data_source: 'field',
  near_sensitive_poi: false,
  location: { lat: 10.97, lng: 106.49 },
  updated_at: null,
} as unknown as PoleListItem

describe('Trang Tài sản: không hiện và không gửi mã nội bộ thay cho mã hiển thị', () => {
  it('thêm cột không nhập mã thì gửi external_ref trống, không lấy mã tạm làm mã cột', () => {
    const actions: UnknownAction[] = []
    const recorder: Middleware = () => (next) => (action) => {
      actions.push(action as UnknownAction)
      return next(action)
    }
    const store = configureStore({ reducer: rootReducer, middleware: (d) => d().concat(recorder) })
    const { result } = renderHook(() => useAssetData(), {
      wrapper: ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>,
    })

    result.current.handleAddPoles([{ ...pole, pole_id: 'POLE-0453', external_ref: null }])

    const sent = actions.find((a) => a.type === createPolesBulkRequest.type) as ReturnType<typeof createPolesBulkRequest>
    expect(sent.payload[0].pole.external_ref).toBeNull()
    expect(sent.payload[0].fixture).toBeUndefined()
  })

  it('popup cột có gắn mạch mà mạch chưa có mã thì ghi "Chưa cấp mã", không hiện mã nội bộ', () => {
    render(<PoleDetailModal isOpen pole={pole} feeders={[]} onClose={vi.fn()} />)
    expect(screen.getByText('Mạch điện:').parentElement).toHaveTextContent('Chưa cấp mã')
    expect(screen.queryByText(/fdr_09/)).not.toBeInTheDocument()
  })

  it('thiếu tên xã thì hiện ký tự mặc định, không hiện mã xã', () => {
    expect(formatFriendlyCommuneName(null, 'COM-005')).toBe('—')
    expect(formatFriendlyCommuneName('Xã A', 'COM-005')).toBe('Xã A')
  })
})
