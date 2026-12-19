import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { EvidenceImage } from '../../pages/work-schedule/components/EvidenceImage'

const pending = vi.hoisted(() => ({ original: (_url: string) => {} }))
vi.mock('../../feature/work-schedule/workScheduleAPI', () => ({
  workScheduleAPI: {
    fetchEvidenceBlob: (_id: string, original: boolean) =>
      original ? new Promise<string>((resolve) => (pending.original = resolve)) : Promise.resolve('blob:thumb'),
  },
}))

describe('EvidenceImage khi phóng to', () => {
  it('hiện ảnh thu nhỏ trong lúc chờ ảnh gốc, rồi đổi sang ảnh gốc', async () => {
    URL.revokeObjectURL = vi.fn()
    render(<EvidenceImage evidenceId="EV-1" alt="bằng chứng" preferOriginal />)
    expect((await screen.findByRole('img', { name: 'bằng chứng' })).getAttribute('src')).toBe('blob:thumb')
    expect(screen.getByRole('status').textContent).toContain('Đang tải ảnh rõ nét')

    await act(async () => pending.original('blob:full'))
    expect(screen.getByRole('img', { name: 'bằng chứng' }).getAttribute('src')).toBe('blob:full')
    expect(screen.queryByRole('status')).toBeNull()
  })
})
