import type { TaskKind } from '../../types/common/enums'
import type { FaultItem } from '../../types/faults/faults'
import type { CreateWorkOrderRequest, MaintenanceTarget } from '../../types/workorders/orders'
import { summarizeLabels } from './dispatchNote'
import { isInspectionCandidate, isRepairCandidate } from './nearbySegments'
import { extractSegmentId } from './poleUtils'

/** Backend từ chối phiếu kiểm tra / sửa chữa có quá 200 sự cố */
export const MAX_FAULTS_PER_ORDER = 200

/** Dữ liệu điền sẵn cho form "Tạo sự vụ mới" */
export interface CreateSchedulePrefill {
  initialPhase?: TaskKind
  initialSegmentId?: string
  initialPoleIds?: string[]
  initialFaultIds?: string[]
  initialTitle?: string
  initialNotes?: string
  initialIotTarget?: {
    cabinetId?: string | null
    nodeId?: string | null
    feederId?: string | null
    faultId?: string | null
    anomalyCode?: string | null
  }
  initialMaintenanceTargets?: MaintenanceTarget[]
}

/** Nội dung form "Tạo sự vụ mới" gửi ra khi bấm tạo */
export interface CreateSchedulePayload {
  title: string
  segment: string
  segmentIds?: string[]
  initPhase: TaskKind
  assigneeId: string
  assigneeName: string
  date: string
  notes?: string
  materialsNote?: string
  poleIds?: string[]
  faultIds?: string[]
  qrPdfRawFiles?: File[]
  maintenanceTargets?: MaintenanceTarget[]
}

/** Đổi nội dung form thành body tạo phiếu; thiếu dữ liệu bắt buộc thì trả câu báo lỗi */
export function buildCreateWorkOrderRequest(
  payload: CreateSchedulePayload,
  communeId: string
): { request: CreateWorkOrderRequest } | { error: string } {
  const segmentId = extractSegmentId(payload.segment)
  if ((payload.initPhase === 'pole_gps_update' || payload.initPhase === 'survey') && !segmentId) {
    return { error: 'Không xác định được mã tuyến đường hợp lệ.' }
  }
  const faultCount = payload.faultIds?.length ?? 0
  if ((payload.initPhase === 'inspection' || payload.initPhase === 'repair') && faultCount > MAX_FAULTS_PER_ORDER) {
    return { error: `Mỗi phiếu tối đa ${MAX_FAULTS_PER_ORDER} sự cố, đang chọn ${faultCount}. Vui lòng bỏ bớt.` }
  }

  const request: CreateWorkOrderRequest = {
    task_kind: payload.initPhase,
    title: payload.title?.trim() || 'Lệnh công tác mới',
    scheduled_date: payload.date,
    due_date: payload.date,
    assigned_to: payload.assigneeId || undefined,
    note: payload.notes?.trim() || undefined,
    materials_note: payload.materialsNote?.trim() || undefined,
  }

  if (payload.initPhase === 'pole_gps_update') {
    request.segment_id = segmentId
    request.pole_ids = payload.poleIds || []
  } else if (payload.initPhase === 'survey') {
    // Backend Survey: Yêu cầu commune_id và segment_ids[]
    request.commune_id = communeId
    request.segment_ids = [...new Set([segmentId, ...(payload.segmentIds || [])])]
  } else if (payload.initPhase === 'inspection') {
    // Backend Inspection: Nếu có fault_ids từ các cột đã chọn thì gửi fault_ids, nếu không có thì gửi segment_id
    if (payload.faultIds && payload.faultIds.length > 0) {
      request.fault_ids = payload.faultIds
    } else if (segmentId) {
      request.segment_id = segmentId
    } else {
      return { error: 'Vui lòng chọn tuyến đường hoặc sự cố cần kiểm tra.' }
    }
  } else if (payload.initPhase === 'repair') {
    // Backend Repair: Yêu cầu fault_ids[] của các sự cố đã xác nhận
    request.fault_ids = payload.faultIds || []
  } else if (payload.initPhase === 'maintenance') {
    // Backend tự suy xã từ tài sản; gửi kèm tuyến, cột, sự cố hay commune_id sẽ bị từ chối
    request.asset_targets = payload.maintenanceTargets || []
  }
  return { request }
}

interface AssetCodeLookup {
  poleCode: (poleId?: string | null) => string
  cabinetCode: (cabinetId?: string | null) => string
  feederCode: (feederId?: string | null) => string
}

/** Điền sẵn form từ một sự cố; `faultIds` gồm cả sự cố IoT cùng node được gom chung */
export function buildFaultPrefill(
  fault: FaultItem,
  taskKind: 'inspection' | 'repair',
  faultIds: string[],
  note: string,
  codes: AssetCodeLookup
): CreateSchedulePrefill {
  const poleId = fault.pole_id
  const segmentId = fault.segment_id || undefined
  const isIotFault = !poleId && !segmentId && Boolean(fault.origin_node_id || fault.cabinet_id || fault.feeder_id)
  const actionLabel = taskKind === 'repair' ? 'Sửa chữa' : 'Kiểm tra'

  const iotParts = [
    fault.cabinet_id && `Tủ ${codes.cabinetCode(fault.cabinet_id)}`,
    fault.origin_node_id && `Node ${fault.origin_node_id}`,
    fault.feeder_id && `Mạch ${codes.feederCode(fault.feeder_id)}`,
  ]
    .filter(Boolean)
    .join(' · ')

  const initialTitle = poleId
    ? `${actionLabel} sự cố mất sáng - Cột ${codes.poleCode(poleId)}`
    : isIotFault
    ? `${actionLabel} sự cố IoT - ${iotParts}`
    : `${actionLabel} sự cố hiện trường ${segmentId ? `(${segmentId})` : ''}`

  const initialNotes = isIotFault
    ? `[Sự cố IoT - ${iotParts}]: ${
        note || summarizeLabels([fault]) || `${actionLabel} thiết bị và tủ điện theo tọa độ GPS đính kèm.`
      }`
    : note
    ? `[Khảo sát hiện trường ghi nhận]: ${note}`
    : undefined

  return {
    initialPhase: taskKind,
    initialSegmentId: segmentId,
    initialPoleIds: poleId ? [poleId] : [],
    initialFaultIds: faultIds,
    initialTitle,
    initialNotes,
    initialIotTarget: isIotFault
      ? {
          cabinetId: fault.cabinet_id,
          nodeId: fault.origin_node_id,
          feederId: fault.feeder_id,
          faultId: faultIds[0] || fault.fault_id,
          anomalyCode: fault.iot_anomaly_code,
        }
      : undefined,
  }
}

/**
 * Chọn sẵn mọi sự cố mất sáng / sáng yếu chưa có phiếu của một tuyến. Một phiếu không gộp được sửa chữa với kiểm tra:
 * có sự cố sửa được thì tạo phiếu sửa chữa trước, `needsInspection` là số sự cố còn phải kiểm tra riêng.
 * Quá 200 sự cố thì chỉ lấy 200 sự cố đầu, `remaining` là số để lại cho phiếu sau.
 * Không còn sự cố nào để giao thì trả null.
 */
export function buildSegmentFaultsPrefill(
  segmentId: string,
  segmentName: string,
  faultType: 'lamp_out' | 'lamp_dim',
  faults: FaultItem[]
): { prefill: CreateSchedulePrefill; needsInspection: number; remaining: number } | null {
  const onSegment = faults.filter(
    (f) => f.segment_id === segmentId && f.fault_type === faultType && f.pole_id && f.fault_id
  )
  const repairable = onSegment.filter(isRepairCandidate)
  const inspectable = onSegment.filter(isInspectionCandidate)
  const isRepair = repairable.length > 0
  const candidates = isRepair ? repairable : inspectable
  const picked = candidates.slice(0, MAX_FAULTS_PER_ORDER)
  if (picked.length === 0) return null

  const poleIds = [...new Set(picked.map((f) => f.pole_id as string))]
  const faultLabel = faultType === 'lamp_out' ? 'mất sáng' : 'sáng yếu'
  return {
    prefill: {
      initialPhase: isRepair ? 'repair' : 'inspection',
      initialSegmentId: segmentId,
      initialPoleIds: poleIds,
      initialFaultIds: picked.map((f) => f.fault_id as string),
      initialTitle: `${isRepair ? 'Sửa chữa' : 'Kiểm tra'} ${poleIds.length} cột ${faultLabel} - ${segmentName}`,
    },
    needsInspection: isRepair ? inspectable.length : 0,
    remaining: candidates.length - picked.length,
  }
}
