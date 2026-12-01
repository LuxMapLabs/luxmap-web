import { describe, it, expect, afterEach } from 'vitest'
import type { InternalAxiosRequestConfig } from 'axios'
import apiClient from '../../config/apiClient'
import faultAPI from '../../feature/faults/faultAPI'
import { ALL_FAULT_DATA_SOURCES } from '../../constants/enums'

describe('faultAPI.getFaults — data_source', () => {
  const originalAdapter = apiClient.defaults.adapter
  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
  })

  const captureParams = () => {
    const sent: { config?: InternalAxiosRequestConfig } = {}
    apiClient.defaults.adapter = async (config) => {
      sent.config = config
      return {
        data: { page: 1, page_size: 50, total: 0, items: [] },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    return sent
  }

  it('mặc định gửi đủ 4 nguồn để không ẩn sự cố thiết bị IoT testbed (calibration_rig)', async () => {
    const sent = captureParams()
    await faultAPI.getFaults({ segment_id: 'SEG-001' })

    expect(sent.config?.url).toBe('/faults')
    expect(sent.config?.params.data_source).toBe(ALL_FAULT_DATA_SOURCES)
    expect(sent.config?.params.data_source).toContain('calibration_rig')
  })

  it('giữ nguyên data_source khi nơi gọi truyền tường minh', async () => {
    const sent = captureParams()
    await faultAPI.getFaults({ data_source: 'field' })

    expect(sent.config?.params.data_source).toBe('field')
  })
})
