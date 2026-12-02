import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FixtureLifetime } from '../../pages/assets/components/fixtures/components/FixtureLifetime'
import { getFixtureLifetime, parseRatedLifetime } from '../../utils/assets/fixtureLifetime'

describe('getFixtureLifetime', () => {
  it('đủ dữ liệu: tính tỉ lệ đã chạy và trạng thái', () => {
    expect(getFixtureLifetime(50000, 1250, 48750)).toEqual({
      state: 'ok',
      rated: 50000,
      used: 1250,
      remaining: 48750,
      usedRatio: 0.025,
    })
    expect(getFixtureLifetime(50000, 46000, 4000).state).toBe('low')
    expect(getFixtureLifetime(50000, 51200, -1200)).toMatchObject({ state: 'over', usedRatio: 1 })
  })

  it('BE trả null thì không tự điền số', () => {
    expect(getFixtureLifetime(null, 1250, null)).toMatchObject({ state: 'no_rated', used: 1250, remaining: null })
    expect(getFixtureLifetime(50000, null, null)).toMatchObject({ state: 'no_runtime', rated: 50000, usedRatio: null })
    expect(getFixtureLifetime(undefined, undefined, undefined).state).toBe('no_rated')
  })
})

describe('parseRatedLifetime', () => {
  it('trống thì không gửi, số hợp lệ thì gửi, sai thì báo', () => {
    expect(parseRatedLifetime('  ')).toBeUndefined()
    expect(parseRatedLifetime('50000')).toBe(50000)
    expect(parseRatedLifetime('0')).toBe('invalid')
    expect(parseRatedLifetime('-5')).toBe('invalid')
    expect(parseRatedLifetime('10000001')).toBe('invalid')
  })
})

describe('FixtureLifetime', () => {
  it('khối đầy đủ: còn lại, đã chạy, mốc theo dõi', () => {
    render(
      <FixtureLifetime
        ratedHours={50000}
        onHours={1250}
        remainingHours={48750}
        trackedFrom="2026-11-30T01:00:00Z"
        updatedAt="2026-11-30T02:00:00Z"
      />,
    )
    expect(screen.getByText('Còn khoảng 48.750 giờ')).toBeInTheDocument()
    expect(screen.getByText('Đã chạy 1.250 / 50.000 giờ')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')
    expect(screen.getByText(/Tính theo giờ mạch được cấp điện, từ 30\/11\/2026/)).toBeInTheDocument()
  })

  it('quá tuổi thọ thì báo số giờ vượt', () => {
    render(<FixtureLifetime ratedHours={50000} onHours={51200} remainingHours={-1200} />)
    expect(screen.getByText('Đã quá tuổi thọ 1.200 giờ')).toBeInTheDocument()
  })

  it('chưa nhập định mức và chưa có IoT thì nói rõ, không có thanh', () => {
    render(<FixtureLifetime />)
    expect(screen.getByText('Chưa nhập tuổi thọ định mức.')).toBeInTheDocument()
    expect(screen.getByText('Mạch của bộ đèn này chưa có dữ liệu IoT.')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('chưa nhập định mức nhưng có giờ chạy thì vẫn hiện giờ chạy', () => {
    render(<FixtureLifetime onHours={320} />)
    expect(screen.getByText('Mạch đã được cấp điện 320 giờ.')).toBeInTheDocument()
  })

  it('bản gọn: phần trăm còn lại, thiếu dữ liệu hiện "-"', () => {
    const { unmount } = render(<FixtureLifetime variant="compact" ratedHours={50000} onHours={46000} remainingHours={4000} />)
    expect(screen.getByText('Còn 4.000 giờ (8%)')).toBeInTheDocument()
    unmount()
    render(<FixtureLifetime variant="compact" ratedHours={50000} />)
    expect(screen.getByText('-')).toBeInTheDocument()
  })
})
