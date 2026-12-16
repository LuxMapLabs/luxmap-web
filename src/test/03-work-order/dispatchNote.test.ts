import { describe, it, expect } from 'vitest'
import { buildDispatchNote } from '../../utils/work-schedule/dispatchNote'
import type { DispatchProposal } from '../../types/workorders/orders'
import type { FaultItem } from '../../types/faults/faults'

const fault = (id: string, patch: Partial<FaultItem>): FaultItem =>
  ({ fault_id: id, location: {}, allowed_actions: [], ...patch }) as FaultItem

const byId = (faults: FaultItem[]) =>
  Object.fromEntries(faults.map((f) => [f.fault_id as string, f])) as Record<string, FaultItem>

describe('buildDispatchNote', () => {
  it('ca theo tủ IoT: ghi tủ, node, mạch và tên lỗi (bỏ đơn vị trong ngoặc)', () => {
    const proposal: DispatchProposal = {
      task_kind: 'inspection',
      cabinet_id: 'CAB-014',
      segment_id: null,
      fault_ids: ['F1', 'F2'],
      note: 'Phân lịch tự động',
    }
    const faults = byId([
      fault('F1', { origin_node_id: 'NODE-007', feeder_id: 'FDR-012', iot_anomaly_code: 'voltage_deviation' }),
      fault('F2', { origin_node_id: 'NODE-007', feeder_id: 'FDR-012', iot_anomaly_code: 'current_drop' }),
    ])
    expect(buildDispatchNote(proposal, faults)).toBe(
      'Kiểm tra tủ CAB-014 (Node NODE-007 · Mạch FDR-012): Điện áp lệch danh định, Sụt dòng điện'
    )
  })

  it('ca theo tủ IoT: có bảng tra thì ghi mã external_ref của tủ và mạch', () => {
    const proposal: DispatchProposal = {
      task_kind: 'repair',
      cabinet_id: 'CAB-014',
      segment_id: null,
      fault_ids: ['F1'],
      note: 'Phân lịch tự động',
    }
    const faults = byId([fault('F1', { origin_node_id: 'NODE-007', feeder_id: 'FDR-012', iot_anomaly_code: 'current_drop' })])
    const codes = {
      cabinetCode: (id: string) => ({ 'CAB-014': 'TU-CHO' })[id] || id,
      feederCode: (id: string) => ({ 'FDR-012': 'MACH-1' })[id] || id,
    }
    expect(buildDispatchNote(proposal, faults, codes)).toBe(
      'Sửa chữa tủ TU-CHO (Node NODE-007 · Mạch MACH-1): Sụt dòng điện'
    )
  })

  it('ca theo tuyến: đếm cột và gộp loại lỗi trùng', () => {
    const proposal: DispatchProposal = {
      task_kind: 'inspection',
      segment_id: 'SEG-001',
      segment_name: 'Đường A',
      pole_ids: ['P1', 'P2', 'P3'],
      fault_ids: ['F1', 'F2', 'F3'],
      note: 'Phân lịch tự động',
    }
    const faults = byId([
      fault('F1', { fault_type: 'lamp_out' }),
      fault('F2', { fault_type: 'lamp_out' }),
      fault('F3', { fault_type: 'lamp_dim' }),
    ])
    expect(buildDispatchNote(proposal, faults)).toBe(
      'Kiểm tra 3 cột trên tuyến Đường A: Đèn tắt hoàn toàn ×2, Đèn sáng yếu / chập chờn'
    )
  })

  it('không tải được sự cố thì chỉ mô tả tủ / tuyến, không bịa loại lỗi', () => {
    const proposal: DispatchProposal = {
      task_kind: 'inspection',
      segment_id: 'SEG-001',
      pole_count: 4,
      fault_ids: ['F9'],
      note: 'Phân lịch tự động',
    }
    expect(buildDispatchNote(proposal, {})).toBe('Kiểm tra 4 cột trên tuyến SEG-001')
  })

  it('ca sửa chữa: dùng chữ "Sửa chữa"', () => {
    const proposal: DispatchProposal = {
      task_kind: 'repair',
      segment_id: 'SEG-001',
      segment_name: 'Đường A',
      pole_ids: ['P1'],
      fault_ids: ['F1'],
      note: 'Phân lịch tự động',
    }
    expect(buildDispatchNote(proposal, byId([fault('F1', { fault_type: 'lamp_out' })]))).toBe(
      'Sửa chữa 1 cột trên tuyến Đường A: Đèn tắt hoàn toàn'
    )
  })

  it('ca cập nhật vị trí: đếm cột cần định vị trên tuyến', () => {
    const proposal: DispatchProposal = {
      task_kind: 'pole_gps_update',
      segment_id: 'SEG-002',
      segment_name: 'Phước Thiện 2',
      pole_ids: ['P1', 'P2', 'P3'],
      fault_ids: [],
      note: 'Phân lịch tự động',
    }
    expect(buildDispatchNote(proposal, {})).toBe('Cập nhật vị trí và trạng thái đèn 3 cột trên tuyến Phước Thiện 2')
  })

  it('giữ nguyên ghi chú backend nếu không còn là chuỗi mặc định', () => {
    const proposal: DispatchProposal = { task_kind: 'inspection', note: 'Ghi chú riêng', fault_ids: [] }
    expect(buildDispatchNote(proposal, {})).toBe('Ghi chú riêng')
  })
})
