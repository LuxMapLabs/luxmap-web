import { describe, expect, it } from 'vitest'
import { getWaitingDisplay, waitingSince } from '../../utils/dashboard/dashboardDisplay'

describe('thời gian chờ của sự cố', () => {
  const now = Date.parse('2026-12-20T11:00:00Z')

  it('đếm từ lúc duyệt, không từ giờ chụp ảnh gửi muộn', () => {
    const fault = { detected_at: '2026-10-28T12:15:42Z', confirmed_at: '2026-12-20T10:12:24Z' }
    expect(getWaitingDisplay(waitingSince(fault), now)).toEqual({ text: 'Chờ 47 phút', isLong: false })
  })

  it('chưa duyệt thì đếm từ lúc phát hiện', () => {
    const fault = { detected_at: '2026-12-18T11:00:00Z', confirmed_at: null }
    expect(getWaitingDisplay(waitingSince(fault), now)).toEqual({ text: 'Chờ 2 ngày', isLong: false })
  })
})
