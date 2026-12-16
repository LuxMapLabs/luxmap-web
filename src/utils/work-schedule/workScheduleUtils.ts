import type { WorkOrderItem, WorkOrderDetail, WorkOrderAssignee, MaintenanceTarget } from '../../types/workorders/orders'
import type { TaskKind } from '../../types/common/enums'
import type { ScheduleCase, SchedulePhase } from '../../feature/work-schedule/workScheduleSlice'

type WorkOrderRawItem = WorkOrderItem & Partial<WorkOrderDetail> & {
  segment_name?: string | null
  assignee_name?: string | null
  end_reason?: string | null
  lux_measured?: string | null
  video_url?: string | null
  ai_detections?: any
}

/** segment_id -> tên tuyến, lấy từ danh sách tuyến của backend */
export type SegmentNameMap = Record<string, string>

/**
 * Nhãn hiển thị cho một hay nhiều tuyến của lệnh: tên tuyến tra theo mã, thiếu tên thì giữ mã.
 * Lệnh khảo sát có thể gắn nhiều tuyến nên ghép bằng dấu phẩy.
 */
export function segmentLabelFromIds(
  ids: Array<string | null | undefined>,
  names: SegmentNameMap
): string | null {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  if (unique.length === 0) return null
  return unique.map((id) => names[id] || id).join(', ')
}

/**
 * Như segmentLabelFromIds nhưng thêm mã external_ref trong ngoặc: "Phước Thiện 2 (TD-PT-02)".
 * CHỈ để hiển thị — không dùng kết quả này để dò lại mã tuyến (các chỗ dò tuyến đọc chuỗi tên thuần).
 * Không có mã, hoặc mã trùng với tên đang hiện, thì giữ nguyên tên.
 */
export function segmentLabelWithRefs(
  ids: Array<string | null | undefined>,
  names: SegmentNameMap,
  refs: SegmentNameMap
): string | null {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  if (unique.length === 0) return null
  return unique
    .map((id) => {
      const name = names[id] || id
      const ref = refs[id]
      return ref && ref !== name ? `${name} (${ref})` : name
    })
    .join(', ')
}

/**
 * Định dạng tên hiển thị tuyến đường từ dữ liệu API.
 * Nếu lệnh công tác (như Khảo sát) chỉ có segment_id = null ở API danh sách nhưng tiêu đề chứa tên tuyến,
 * tự động đối chiếu với bảng tên tuyến segmentNames để giữ nguyên tên tuyến đường.
 */
export function formatSegmentDisplay(
  segIdOrName?: string | null,
  fallbackTitle?: string | null,
  segmentNames?: SegmentNameMap
): string {
  if (
    segIdOrName &&
    segIdOrName !== '-' &&
    segIdOrName !== '—' &&
    segIdOrName !== 'Tuyến chiếu sáng phụ trách'
  ) {
    if (segmentNames && segmentNames[segIdOrName]) {
      return segmentNames[segIdOrName]
    }
    return segIdOrName
  }

  if (fallbackTitle) {
    const match = fallbackTitle.match(/SEG-[A-Za-z0-9_-]+/i)
    if (match) {
      const matchedId = match[0].toUpperCase()
      return (segmentNames && segmentNames[matchedId]) || matchedId
    }

    if (segmentNames) {
      const normalizedTitle = fallbackTitle.toLowerCase()
      const matchedNames = Object.values(segmentNames).filter(
        (name) => Boolean(name) && normalizedTitle.includes(name.toLowerCase())
      )
      if (matchedNames.length > 0) {
        // Ưu tiên tên tuyến dài nhất khớp trong tiêu đề để tránh khớp chuỗi con ngắn
        matchedNames.sort((a, b) => b.length - a.length)
        return matchedNames[0]
      }
    }
  }

  return '-'
}

/**
 * Tóm tắt tài sản của phiếu bảo dưỡng để hiện ở ô tuyến (phiếu bảo dưỡng không có tuyến).
 * Ví dụ: "Tủ CAB-001 · 2 node", "3 tủ", "Node NODE-007". Không có tài sản thì '-'.
 */
export function maintenanceTargetSummary(targets?: MaintenanceTarget[] | null): string {
  const list = targets || []
  const cabinetIds = list.filter((t) => t.asset_kind === 'cabinet').map((t) => t.asset_id || '')
  const nodeIds = list.filter((t) => t.asset_kind === 'iot_node').map((t) => t.asset_id || '')
  const parts: string[] = []
  if (cabinetIds.length === 1) parts.push(`Tủ ${cabinetIds[0] || '-'}`)
  else if (cabinetIds.length > 1) parts.push(`${cabinetIds.length} tủ`)
  if (nodeIds.length === 1) parts.push(`Node ${nodeIds[0] || '-'}`)
  else if (nodeIds.length > 1) parts.push(`${nodeIds.length} node`)
  return parts.length > 0 ? parts.join(' · ') : '-'
}


/**
 * Tiện ích chuyển đổi danh sách lệnh công tác (WorkOrderItem[]) từ Backend API
 * thành danh sách hồ sơ sự vụ (ScheduleCase[]) gom nhóm theo chuỗi tiến trình Stepper cho giao diện Calendar.
 */
export function mapWorkOrdersToScheduleCases(
  rawItems: WorkOrderItem[],
  assignees?: WorkOrderAssignee[],
  segmentNames: SegmentNameMap = {}
): ScheduleCase[] {
  if (!rawItems || rawItems.length === 0) return []

  // Xây dựng lookup map cho tên kỹ sư từ danh sách assignees thực tế
  const assigneeNameMap: Record<string, string> = {}
  if (assignees && assignees.length > 0) {
    assignees.forEach((a) => {
      if (a.user_id && a.full_name) {
        assigneeNameMap[a.user_id] = a.full_name
      }
    })
  }

  // 1. Lọc bỏ hoàn toàn các lệnh đã bị hủy (wo_status === 'cancelled')
  const activeItems = (rawItems as WorkOrderRawItem[]).filter((raw) => {
    const status = String(raw.wo_status || '').toLowerCase()
    return status !== 'cancelled'
  })

  if (activeItems.length === 0) return []

  // 2. Sắp xếp theo thứ tự thời gian tăng dần để chuỗi tiến trình (Survey -> Inspection -> Repair) đúng thứ tự
  const sortedItems = [...activeItems].sort((a, b) => {
    const timeA = new Date(a.created_at || 0).getTime()
    const timeB = new Date(b.created_at || 0).getTime()
    return timeA - timeB
  })

  const casesMap: Record<string, ScheduleCase> = {}

  sortedItems.forEach((raw) => {
    const workOrderId = raw.work_order_id || ''
    const caseKey = raw.case_id || workOrderId
    const title = raw.title || 'Lệnh công tác'
    const rawKind = String(raw.task_kind || 'inspection').toLowerCase()
    const isMaintenance = rawKind === 'maintenance'
    const segmentLabel =
      raw.segment_name || segmentLabelFromIds([raw.segment_id, ...(raw.segment_ids ?? [])], segmentNames)
    // Phiếu bảo dưỡng không có tuyến: ô tuyến hiện tóm tắt tủ / node thay vì dò tên tuyến từ tiêu đề
    const segment = isMaintenance
      ? maintenanceTargetSummary(raw.asset_targets)
      : formatSegmentDisplay(segmentLabel, title, segmentNames)
    const woStatus = String(raw.wo_status || 'open').toLowerCase()
    const assignedTo = raw.assigned_to || ''
    const assigneeName =
      raw.assignee_name ||
      (assignedTo ? assigneeNameMap[assignedTo] || assignedTo : 'Chưa phân công')
    const scheduledDate = raw.scheduled_date || raw.created_at || new Date().toISOString().slice(0, 10)
    const phaseDate = scheduledDate.substring(0, 10)
    const endReason = raw.end_reason || undefined

    if (!casesMap[caseKey]) {
      casesMap[caseKey] = {
        code: caseKey,
        title,
        segment,
        createdAt: raw.created_at || undefined,
        currentPhaseIndex: 0,
        isTerminated: Boolean(endReason),
        endReason,
        phases: [],
      }
    } else {
      if (segment && segment !== '-') {
        casesMap[caseKey].segment = segment
      }
      if (Boolean(endReason)) {
        casesMap[caseKey].isTerminated = true
        casesMap[caseKey].endReason = endReason
      }
    }

    const isPoleGpsUpdate = rawKind === 'pole_gps_update'
    const isRepair = rawKind.includes('repair')
    const isSurvey = rawKind.includes('survey')
    const phaseType: TaskKind = isMaintenance
      ? 'maintenance'
      : isPoleGpsUpdate
        ? 'pole_gps_update'
        : isRepair
          ? 'repair'
          : isSurvey
            ? 'survey'
            : 'inspection'
    const phaseName = isMaintenance
      ? 'Bảo dưỡng'
      : isPoleGpsUpdate
        ? 'Cập nhật vị trí và trạng thái đèn'
        : isRepair
          ? '3. Sửa chữa'
          : isSurvey
            ? '1. Khảo sát'
            : '2. Kiểm tra'

    let status: 'pending' | 'reported' | 'ended' = 'pending'
    if (woStatus === 'done') status = 'reported'
    else if (woStatus === 'verified') status = 'ended'

    const rawGpsLocations = raw.pole_locations && raw.pole_locations.length > 0 ? raw.pole_locations : undefined
    const rawLampReports =
      raw.pole_lamp_reports && raw.pole_lamp_reports.length > 0 ? raw.pole_lamp_reports : undefined
    const rawAttachments = raw.attachments && raw.attachments.length > 0 ? raw.attachments : undefined

    const phase: SchedulePhase = {
      phaseType,
      name: phaseName,
      date: phaseDate,
      dueDate: raw.due_date || undefined,
      createdAt: raw.created_at || undefined,
      rawStatus: woStatus,
      assigneeId: assignedTo || '',
      assigneeName,
      status,
      notes: raw.note || title,
      materialsNote: raw.materials_note || undefined,
      workOrderId,
      poleIds: raw.pole_ids || undefined,
      lampStatePoleIds: raw.lamp_state_pole_ids || undefined,
      segmentId: raw.segment_id || undefined,
      qrPdfFiles: rawAttachments,
      assetTargets: raw.asset_targets && raw.asset_targets.length > 0 ? raw.asset_targets : undefined,
      returnReason:
        woStatus !== 'done' && woStatus !== 'verified' && raw.review_note
          ? raw.review_note
          : undefined,
      cancellationRequest:
        raw.cancellation_request_status && raw.cancellation_request_status !== 'none'
          ? {
              status: raw.cancellation_request_status as 'none' | 'pending' | 'rejected',
              reason:
                raw.cancellation_request_note ||
                'Kỹ sư hiện trường xin hủy lịch vì sự cố phương tiện hoặc thiết bị.',
              requestedAt: raw.cancellation_requested_at || raw.updated_at || undefined,
              requestedBy: assigneeName,
              rejectReason: raw.cancellation_reject_note || undefined,
              rejectedAt: raw.cancellation_rejected_at || undefined,
            }
          : undefined,
      report:
        raw.report_note || woStatus === 'done' || woStatus === 'verified' || Boolean(rawGpsLocations) || Boolean(rawLampReports)
          ? {
              submittedAt: raw.completed_at || raw.created_at || `${phaseDate} 17:00`,
              summary: raw.report_note || 'Báo cáo kỹ thuật hiện trường',
              usedMaterialsNote: raw.materials_used || undefined,
              suggestedMaterialsNote: raw.materials_note || undefined,
              luxMeasured: raw.lux_measured || undefined,
              videoUrl: raw.video_url || undefined,
              aiDetections: raw.ai_detections || undefined,
              poleGpsLocations: rawGpsLocations,
              poleLampReports: rawLampReports,
            }
          : undefined,
    }

    casesMap[caseKey].phases.push(phase)
  })

  const result = Object.values(casesMap)
  result.forEach((c) => {
    c.currentPhaseIndex = Math.max(0, c.phases.length - 1)
    c.hasPendingCancellationRequest = c.phases.some(
      (p) => p.cancellationRequest?.status === 'pending'
    )
  })

  return result
}
