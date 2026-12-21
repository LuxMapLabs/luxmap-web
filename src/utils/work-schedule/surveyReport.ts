import type { PolePhotoItem, WorkOrderPole } from '../../types/workorders/orders'
import { luxVerdict } from './luxVerdict'
import { parseSurveyPoleNotes, type SurveyPoleNote } from './reportNote'

export type SurveyCardGroup = 'off' | 'dim' | 'unclear' | 'on' | 'rejected'

/** Một thẻ trong báo cáo khảo sát: ảnh/video của một cột */
export interface SurveyPoleCard {
  poleId: string
  photo: PolePhotoItem
  group: SurveyCardGroup
  note: SurveyPoleNote
  /** Các bản gửi khác của cột đã được quyết định (bị từ chối, hoặc đã duyệt trước khi kỹ sư gửi lại) */
  previous: PolePhotoItem[]
}

export interface SurveyReport {
  cards: SurveyPoleCard[]
  /** Cột của phiếu không có ảnh/video; reason rỗng khi ghi chú không nêu lý do */
  skipped: { poleId: string; reason: string }[]
  totalPoles: number
  /** Số cột có ảnh/video mà kỹ sư không báo bỏ qua */
  surveyedPoles: number
  /** Số ảnh/video chưa xác nhận hoặc từ chối */
  pendingPhotos: number
  /** pole_id theo nhóm kết quả, mỗi cột chỉ nằm trong một nhóm */
  polesByGroup: Record<SurveyCardGroup, string[]>
}

export const SURVEY_GROUP_ORDER: SurveyCardGroup[] = ['off', 'dim', 'unclear', 'on', 'rejected']

function groupOf(photo: PolePhotoItem): SurveyCardGroup {
  if (photo.decision === 'reject') return 'rejected'
  const state = photo.final_cv_state || photo.cv_state
  if (state === 'off') return 'off'
  if (state === 'on') return luxVerdict(photo)?.tone === 'dim' ? 'dim' : 'on'
  return 'unclear'
}

/**
 * Gom báo cáo khảo sát theo cột. `photos` giữ đúng thứ tự backend trả về: bản có hiệu lực của một cột là bản
 * chưa bị từ chối nằm sau cùng (khớp `surveyFaultTargets`). Bản khác chưa quyết vẫn có thẻ riêng để Quản lý duyệt được.
 */
export function buildSurveyReport(
  photos: PolePhotoItem[],
  poles: WorkOrderPole[],
  reportNote: string | null | undefined
): SurveyReport {
  const notes = parseSurveyPoleNotes(reportNote)
  const photosByPole = new Map<string, PolePhotoItem[]>()
  for (const photo of photos) {
    if (photo.pole_id) photosByPole.set(photo.pole_id, [...(photosByPole.get(photo.pole_id) ?? []), photo])
  }

  const cards: SurveyPoleCard[] = []
  const polesByGroup: SurveyReport['polesByGroup'] = { off: [], dim: [], unclear: [], on: [], rejected: [] }
  photosByPole.forEach((list, poleId) => {
    const current = list.filter((p) => p.decision !== 'reject').pop() ?? list[list.length - 1]
    const others = list.filter((p) => p !== current)
    const note = notes.get(poleId) ?? {}
    const group = groupOf(current)
    polesByGroup[group].push(poleId)
    cards.push({ poleId, photo: current, group, note, previous: others.filter((p) => p.decision) })
    others
      .filter((p) => !p.decision)
      .forEach((photo) => cards.push({ poleId, photo, group: groupOf(photo), note, previous: [] }))
  })

  const withoutPhoto = new Set<string>()
  poles.forEach((p) => p.pole_id && withoutPhoto.add(p.pole_id))
  notes.forEach((note, poleId) => note.skipReason !== undefined && withoutPhoto.add(poleId))
  photosByPole.forEach((_, poleId) => withoutPhoto.delete(poleId))

  return {
    cards,
    skipped: Array.from(withoutPhoto, (poleId) => ({ poleId, reason: notes.get(poleId)?.skipReason ?? '' })),
    totalPoles: photosByPole.size + withoutPhoto.size,
    surveyedPoles: Array.from(photosByPole.keys()).filter((id) => notes.get(id)?.skipReason === undefined).length,
    pendingPhotos: photos.filter((p) => p.photo_id && !p.decision).length,
    polesByGroup,
  }
}

/**
 * Vì sao chưa xác nhận được một ảnh/video: kỹ sư và AI đều chưa chốt sáng/tắt, hoặc Quản lý này chưa mở xem video.
 * Backend chỉ nhận người mở video gần nhất (POLE_VIDEO_NOT_VIEWED), người khác đã xem thì vẫn phải tự mở lại.
 */
export function photoConfirmBlocker(
  photo: PolePhotoItem,
  managerId: string | null | undefined
): 'inconclusive' | 'video' | null {
  const state = photo.final_cv_state || photo.cv_state
  if (state !== 'on' && state !== 'off') return 'inconclusive'
  const viewedBy = photo.video?.viewed_by
  if (photo.video && (!viewedBy || (managerId && viewedBy !== managerId))) return 'video'
  return null
}

/** Các ảnh/video chưa quyết đang chặn việc duyệt cả phiếu khảo sát */
export function surveyApprovalBlockers(photos: PolePhotoItem[], managerId: string | null | undefined) {
  const pending = photos.filter((p) => p.photo_id && !p.decision)
  return {
    inconclusive: pending.filter((p) => photoConfirmBlocker(p, managerId) === 'inconclusive'),
    video: pending.filter((p) => photoConfirmBlocker(p, managerId) === 'video'),
  }
}

/** Dừng duyệt phiếu khảo sát trước khi xác nhận bất kỳ ảnh nào; message hiện thẳng cho Quản lý */
export class SurveyNotReadyError extends Error {}
