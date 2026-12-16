import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import rootReducer from '../../redux/rootReducer'
import { citizenReportsSaga } from '../../feature/citizen-reports/citizenReportsSaga'
import { citizenReportsAPI } from '../../feature/citizen-reports/citizenReportsAPI'
import { FaultCitizenPhotos } from '../../pages/dashboard/components/FaultCitizenPhotos'
import type { CitizenReportDetail, CitizenReportItemPagedResult } from '../../types/citizen-reports/citizen-reports'

function renderSection(isCitizen: boolean) {
  const saga = createSagaMiddleware()
  const store = configureStore({ reducer: rootReducer, middleware: (getDefault) => getDefault({ thunk: false }).concat(saga) })
  saga.run(citizenReportsSaga)
  return render(
    <Provider store={store}>
      <FaultCitizenPhotos faultId="FAULT-0135" poleId="POLE-0231" isCitizen={isCitizen} />
    </Provider>
  )
}

describe('FaultCitizenPhotos', () => {
  it('chỉ mở phản ánh gắn đúng sự cố và hỏi đủ mọi trạng thái', async () => {
    const list = vi.spyOn(citizenReportsAPI, 'list').mockResolvedValue({
      items: [
        { report_id: 'CRP-0011', fault_id: 'FAULT-0135' },
        { report_id: 'CRP-0009', fault_id: 'FAULT-0001' },
      ],
    } as unknown as CitizenReportItemPagedResult)
    const detail = vi.spyOn(citizenReportsAPI, 'detail').mockResolvedValue({
      report_id: 'CRP-0011',
      submissions: [{ photos: [] }],
    } as unknown as CitizenReportDetail)

    renderSection(true)

    expect(await screen.findByText('Không có hình ảnh hiện trường đính kèm.')).toBeTruthy()
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ pole_id: 'POLE-0231', status: 'pending,accepted,merged,rejected' })
    )
    expect(detail.mock.calls).toEqual([['CRP-0011']])
  })

  it('sự cố không phải từ dân và không có phản ánh thì không hiện mục ảnh', async () => {
    const list = vi.spyOn(citizenReportsAPI, 'list').mockResolvedValue({ items: [] } as unknown as CitizenReportItemPagedResult)

    renderSection(false)

    await vi.waitFor(() => expect(list).toHaveBeenCalled())
    expect(screen.queryByText('Ảnh người dân gửi:')).toBeNull()
  })
})
