import React from 'react'
import { IotInspectionConclusion } from '../../../components/IotInspectionConclusion'
import { iotAnomalyLabel } from '../../../constants/iot'
import { useAssetCodes } from '../../../hooks/assets/useAssetCodes'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import type {
  EvidenceItem,
  WorkOrderDetail,
  WorkOrderFaultDetail,
  WorkOrderFixtureChangeItem,
} from '../../../types/workorders/orders'
import { FAULT_TYPE_LABELS_VN } from '../../../utils/citizen-report/citizenReviewFormat'
import { evidenceCaption } from '../../../utils/work-schedule/evidenceLabel'
import { repairFaultResult } from '../../../utils/work-schedule/fixtureChanges'
import { inspectionOutcomeBadge } from '../../../utils/work-schedule/inspectionOutcome'
import { groupPhotosByPole } from '../../../utils/work-schedule/photoGroups'
import { EvidenceImage } from './EvidenceImage'
import { FixtureChangeDetails, FixtureStageNote } from './FixtureChangesPanel'
import { MaterialsLine } from './MaterialsLine'
import { OpenReportButton } from './OpenReportButton'
import { ReportNoteText } from './ReportNoteText'

const faultTypeLabel = (fault: WorkOrderFaultDetail): string =>
  [
    (fault.fault_type && FAULT_TYPE_LABELS_VN[fault.fault_type]) || fault.fault_type || '-',
    fault.iot_anomaly_code ? iotAnomalyLabel(fault.iot_anomaly_code) : '',
  ]
    .filter(Boolean)
    .join(', ')

/** Nơi có sự cố: mã cột, hoặc node / mạch / tủ với sự cố IoT không gắn cột */
function useFaultPlace() {
  const code = usePoleCode()
  const { cabinetCode, feederCode } = useAssetCodes()
  return (fault: WorkOrderFaultDetail): string => {
    if (fault.pole_id) return code(fault.pole_id)
    const parts = [
      fault.origin_node_id,
      fault.feeder_id ? `Mạch ${feederCode(fault.feeder_id)}` : '',
      fault.cabinet_id ? `Tủ ${cabinetCode(fault.cabinet_id)}` : '',
    ].filter(Boolean)
    return parts.join(', ') || fault.fault_id || '-'
  }
}

const ResultBadge: React.FC<{ result: { label: string; cls: string } }> = ({ result }) => (
  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${result.cls}`}>{result.label}</span>
)

const PREVIEW_PHOTOS = 4

/** Phiếu kiểm tra và sửa chữa cùng báo cáo theo từng sự cố, chỉ khác cách ghi kết quả */
type FaultReportKind = 'inspection' | 'repair'

interface FaultReportSummaryProps {
  kind: FaultReportKind
  note: string
  faults: WorkOrderFaultDetail[]
  fixtureChanges: WorkOrderFixtureChangeItem[]
  evidence: EvidenceItem[]
  isVerified: boolean
  materialsPlanned?: string | null
  materialsUsed?: string | null
  onOpenReport: () => void
}

/** Tóm tắt báo cáo kiểm tra / sửa chữa trong chi tiết sự vụ; kết luận, bộ đèn và ảnh lớn nằm trong cửa sổ báo cáo */
export const FaultReportSummary: React.FC<FaultReportSummaryProps> = ({
  kind,
  note,
  faults,
  fixtureChanges,
  evidence,
  isVerified,
  materialsPlanned,
  materialsUsed,
  onOpenReport,
}) => {
  const code = usePoleCode()
  const { cabinetCode } = useAssetCodes()
  const placeOf = useFaultPlace()
  const hiddenPhotos = evidence.length - PREVIEW_PHOTOS

  return (
    <div className="flex flex-col gap-3">
      <ReportNoteText note={note} className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-line" />

      <OpenReportButton onClick={onOpenReport} />

      {faults.length > 0 && (
        <ul aria-label={kind === 'inspection' ? 'Kết quả kiểm tra' : 'Kết quả sửa chữa'} className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-xs">
          {faults.map((fault, idx) => (
            <li key={fault.fault_id || idx} title={fault.fault_id ?? undefined} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 text-slate-600">
                <strong className="mr-2 font-mono text-slate-900">{placeOf(fault)}</strong>
                {faultTypeLabel(fault)}
              </span>
              <ResultBadge
                result={
                  kind === 'inspection'
                    ? inspectionOutcomeBadge(fault.inspection_outcome)
                    : repairFaultResult(fault, fixtureChanges, isVerified)
                }
              />
            </li>
          ))}
        </ul>
      )}

      {evidence.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {evidence.slice(0, PREVIEW_PHOTOS).map((ev, idx) => {
            const caption = evidenceCaption(ev, code, cabinetCode)
            return (
              <button
                key={ev.evidence_id || idx}
                type="button"
                title={caption}
                onClick={onOpenReport}
                className="h-16 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 cursor-pointer"
              >
                <EvidenceImage
                  evidenceId={ev.evidence_id}
                  fallbackSrc={ev.thumbnail_url || ev.original_url || undefined}
                  alt={caption}
                  className="h-full w-full object-cover"
                />
              </button>
            )
          })}
          {hiddenPhotos > 0 && (
            <button
              type="button"
              onClick={onOpenReport}
              className="h-16 w-20 rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-700 transition hover:bg-slate-200 cursor-pointer"
            >
              +{hiddenPhotos} ảnh
            </button>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">Chưa có ảnh đính kèm.</p>
      )}

      <MaterialsLine planned={materialsPlanned} used={materialsUsed} />
    </div>
  )
}

export interface FaultReportPhoto {
  evidenceId?: string | null
  poleId?: string | null
  src?: string
  tag: string
  time: string
}

interface FaultReportViewProps {
  kind: FaultReportKind
  note: string
  /** Chi tiết của đúng phiếu này; null khi chưa tải được */
  detail: WorkOrderDetail | null
  photos: { current: FaultReportPhoto[]; previous: FaultReportPhoto[] }
  isVerified: boolean
  /** Còn đang tải hoặc tải lỗi: cửa sổ đã báo, không kết luận là thiếu dữ liệu */
  isUnavailable: boolean
  materialsPlanned?: string | null
  materialsUsed?: string | null
  /** Nội dung thay cho thẻ sự cố khi phiếu kiểm tra không kèm sự cố nào */
  noFaultContent?: React.ReactNode
  onZoom: (photo: FaultReportPhoto) => void
}

const CARD = 'rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3 text-xs'

/** Báo cáo kiểm tra / sửa chữa trên một trang: mỗi cột một thẻ gồm kết quả, bộ đèn và ảnh */
export const FaultReportView: React.FC<FaultReportViewProps> = ({
  kind,
  note,
  detail,
  photos,
  isVerified,
  isUnavailable,
  materialsPlanned,
  materialsUsed,
  noFaultContent,
  onZoom,
}) => {
  const code = usePoleCode()
  const placeOf = useFaultPlace()
  const faults = detail?.faults ?? []
  const changes = detail?.fixture_changes ?? []
  const iotFaults = faults.filter((f) => !f.pole_id)
  const photoGroups = groupPhotosByPole(photos.current, [...changes, ...faults].map((item) => item.pole_id))
  const loosePhotos = photoGroups.find((g) => !g.poleId)?.photos ?? []
  // Cột có khai báo bộ đèn, có sự cố hoặc có ảnh, không lặp lại
  const poleIds = [...changes, ...faults]
    .map((item) => item.pole_id)
    .concat(photoGroups.map((g) => g.poleId))
    .filter((id, i, all): id is string => Boolean(id) && all.indexOf(id) === i)
  const isEmpty = poleIds.length + iotFaults.length + loosePhotos.length + photos.previous.length === 0

  const renderFault = (fault: WorkOrderFaultDetail) => (
    <div key={fault.fault_id} title={fault.fault_id ?? undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-600">
          {faultTypeLabel(fault)}
          {fault.recovered_at && `, đã tự phục hồi lúc ${new Date(fault.recovered_at).toLocaleString('vi-VN')}`}
        </span>
        <ResultBadge
          result={
            kind === 'inspection'
              ? inspectionOutcomeBadge(fault.inspection_outcome)
              : repairFaultResult(fault, changes, isVerified)
          }
        />
      </div>
      {kind === 'inspection' && !fault.pole_id && fault.location?.lat != null && fault.location?.lng != null && (
        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
          GPS: {fault.location.lat.toFixed(6)}, {fault.location.lng.toFixed(6)}
        </p>
      )}
      <IotInspectionConclusion reports={detail?.inspection_reports} faultId={fault.fault_id} />
    </div>
  )

  const renderPhotos = (items: FaultReportPhoto[]) => (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {items.map((photo, idx) => (
        <button key={photo.evidenceId || idx} type="button" onClick={() => onZoom(photo)} className="text-left cursor-zoom-in">
          <span className="block aspect-4/3 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <EvidenceImage
              evidenceId={photo.evidenceId}
              fallbackSrc={photo.src}
              alt={photo.tag}
              className="h-full w-full object-cover"
            />
          </span>
          <span className="mt-1.5 block font-semibold text-slate-800">{photo.tag}</span>
          <span className="block text-[11px] text-slate-500">{photo.time}</span>
        </button>
      ))}
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      <ReportNoteText note={note} className="text-sm text-slate-800 leading-relaxed whitespace-pre-line" />
      <MaterialsLine planned={materialsPlanned} used={materialsUsed} />

      {changes.length > 0 ? (
        <FixtureStageNote status={detail?.wo_status} />
      ) : (
        kind === 'repair' &&
        detail &&
        faults.some((f) => f.pole_id) && (
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Kỹ sư chưa khai báo bộ đèn. Tài sản sẽ không thay đổi khi duyệt.
          </p>
        )
      )}

      {noFaultContent}

      {poleIds.map((poleId) => {
        const change = changes.find((c) => c.pole_id === poleId)
        const polePhotos = photoGroups.find((g) => g.poleId === poleId)?.photos ?? []
        return (
          <article key={poleId} aria-label={`Cột ${code(poleId)}`} className={CARD}>
            <h4 className="font-mono text-sm font-bold text-slate-900">{code(poleId)}</h4>
            {faults.filter((f) => f.pole_id === poleId).map(renderFault)}
            {change && <FixtureChangeDetails item={change} status={detail?.wo_status} />}
            {polePhotos.length > 0
              ? renderPhotos(polePhotos)
              : !isUnavailable && <p className="text-[11px] text-slate-500">Chưa có ảnh của cột này.</p>}
          </article>
        )
      })}

      {iotFaults.map((fault, idx) => (
        <article key={fault.fault_id || idx} aria-label={placeOf(fault)} className={CARD}>
          <h4 className="font-mono text-sm font-bold text-slate-900">{placeOf(fault)}</h4>
          {renderFault(fault)}
        </article>
      ))}

      {loosePhotos.length > 0 && (
        <article aria-label="Ảnh chưa gắn cột" className={CARD}>
          <h4 className="text-sm font-bold text-slate-900">Ảnh chưa gắn cột</h4>
          {renderPhotos(loosePhotos)}
        </article>
      )}

      {photos.previous.length > 0 && (
        <article aria-label="Ảnh lần nộp trước" className={CARD}>
          <h4 className="text-sm font-bold text-slate-900">Ảnh lần nộp trước (đã trả lại)</h4>
          {renderPhotos(photos.previous)}
        </article>
      )}

      {isEmpty && !noFaultContent && !isUnavailable && (
        <p className="py-8 text-center text-xs text-slate-500">Báo cáo này chưa có cột hoặc ảnh nào.</p>
      )}
    </div>
  )
}
