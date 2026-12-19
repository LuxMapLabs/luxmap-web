import React, { useCallback, useMemo, useState } from 'react'
import { X, Map as MapIcon, AlertTriangle, CheckCircle2, RotateCcw, Save, Loader2, WandSparkles } from 'lucide-react'
import { toast } from 'sonner'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import { saveEditedGpsLocations } from '../../../feature/work-schedule/workScheduleSlice'
import type { WorkOrderPoleLocation } from '../../../types/workorders/orders'
import type { PoleListItem, SetPoleLocationRequest } from '../../../types/assets/poles'
import { SegmentRouteMap, type SegmentPoleItem } from '../../../components/SegmentRouteMap'
import { Modal } from '../../../components/Modal'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import { calculateDistanceMeters } from '../../../utils/gis-map/routeUtils'
import { ROUTE_CORRIDOR_M } from '../../../utils/gis-map/poleMove'
import {
  buildInitialRoute,
  checkGpsRoute,
  gpsIssueMessage,
  insertPoleNode,
  isBlockingIssue,
  isTangledRoute,
  movePoleNode,
  nearbyOtherSegmentPoles,
  routeLengthM,
  routeLine,
  tidyRoute,
  withSegmentLabel,
  MIN_POLE_CLEARANCE_M,
  NEAR_POLE_WARNING_M,
  NEIGHBOR_RADIUS_M,
  type GpsRouteNode,
  type LngLat,
  type PoleRef,
} from '../../../utils/work-schedule/gpsReportRoute'

interface GisPreviewPopupProps {
  workOrderId: string
  title: string
  segmentLabel: string
  segmentId: string
  communeId?: string | null
  /** Phiếu chưa nghiệm thu: Quản lý kéo cột / điểm uốn được. Đã nghiệm thu thì chỉ xem. */
  canEdit: boolean
  /** Đang tải hình tuyến hoặc danh sách cột: chưa dựng được tuyến ban đầu */
  isLoading: boolean
  reportedLocations: WorkOrderPoleLocation[]
  assetPoles: PoleListItem[]
  /** Hình tuyến đang lưu trên hệ thống (rỗng nếu tuyến chưa có hình) */
  storedLine: LngLat[]
  /** Vị trí đang lưu trên bản đồ của một cột */
  storedLocationOf: (poleId: string) => LngLat | undefined
  savedEdits: Record<string, SetPoleLocationRequest>
  savedRoute?: GpsRouteNode[]
  onClose: () => void
}

const isFiniteCoord = (lat?: number | null, lng?: number | null): boolean =>
  typeof lat === 'number' &&
  typeof lng === 'number' &&
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lng) <= 180

// Tọa độ tạm của một cột dưới dạng [lng, lat], hoặc undefined nếu không hợp lệ
const draftCoord = (d?: SetPoleLocationRequest): LngLat | undefined =>
  d && typeof d.lat === 'number' && typeof d.lng === 'number' && isFiniteCoord(d.lat, d.lng) ? [d.lng, d.lat] : undefined

const sameCoord = (a: LngLat, b: LngLat) => Math.abs(a[0] - b[0]) <= 0.0000005 && Math.abs(a[1] - b[1]) <= 0.0000005

const sameNodes = (a: GpsRouteNode[], b: GpsRouteNode[]) =>
  a.length === b.length && a.every((n, i) => n.poleId === b[i].poleId && calculateDistanceMeters(n.coord, b[i].coord) < 0.01)

const sameDrafts = (a: Record<string, SetPoleLocationRequest>, b: Record<string, SetPoleLocationRequest>) => {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((k) => b[k] && a[k].lat === b[k].lat && a[k].lng === b[k].lng)
}

const meters = (m: number) => `${m.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m`
/**
 * Popup Xem GIS của báo cáo GPS cột: kéo cột báo cáo thì tuyến đi theo, chỉnh tay bằng điểm uốn.
 * Chỉ lưu tạm vào store; khi Quản lý bấm Duyệt, hình tuyến được lưu trước rồi mới nghiệm thu và ghi tọa độ.
 */
export const GisPreviewPopup: React.FC<GisPreviewPopupProps> = ({
  workOrderId,
  title,
  segmentLabel,
  segmentId,
  communeId,
  canEdit,
  isLoading,
  reportedLocations,
  assetPoles,
  storedLine,
  storedLocationOf,
  savedEdits,
  savedRoute,
  onClose,
}) => {
  const dispatch = useDispatch()
  const code = usePoleCode()
  const segments = useSelector((state: RootState) => state.assets.segments)
  const [drafts, setDrafts] = useState<Record<string, SetPoleLocationRequest>>(() => ({ ...savedEdits }))
  // null = chưa chỉnh gì trong lần mở này, dùng tuyến ban đầu
  const [editedNodes, setEditedNodes] = useState<GpsRouteNode[] | null>(null)
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false)

  const reported = useMemo(
    () =>
      reportedLocations
        .filter((g) => g.pole_id && isFiniteCoord(g.lat, g.lng))
        .map((g) => ({ id: g.pole_id as string, engineerCoord: [g.lng as number, g.lat as number] as LngLat, report: g })),
    [reportedLocations]
  )
  const reportedIds = useMemo(() => new Set(reported.map((r) => r.id)), [reported])

  // Cột của tuyến đang có vị trí trên bản đồ (kể cả vị trí cũ của cột báo cáo)
  const segmentPoles = useMemo<PoleRef[]>(
    () =>
      assetPoles
        .filter((p) => p.pole_id && p.segment_id === segmentId && isFiniteCoord(p.location?.lat, p.location?.lng))
        .map((p) => ({ id: p.pole_id as string, coord: [p.location.lng, p.location.lat] as LngLat })),
    [assetPoles, segmentId]
  )
  const otherPoles = useMemo(() => segmentPoles.filter((p) => !reportedIds.has(p.id)), [segmentPoles, reportedIds])

  // Cột của tuyến khác nằm gần tuyến hoặc gần GPS kỹ sư gửi (ngã ba, đường song song): chỉ hiện và kiểm tra khoảng cách
  const neighborPoles = useMemo(
    () =>
      nearbyOtherSegmentPoles({
        assetPoles,
        segmentId,
        excludeIds: reportedIds,
        anchors: reported.map((r) => r.engineerCoord),
        line: storedLine,
      }),
    [assetPoles, segmentId, reportedIds, reported, storedLine]
  )

  const clearancePoles = useMemo<PoleRef[]>(() => [...otherPoles, ...neighborPoles], [otherPoles, neighborPoles])

  // Mã cột kèm tuyến cho cột của tuyến khác, để thông báo nói rõ đó là cột nào
  const issueLabel = useCallback(
    (poleId: string) => {
      const neighbor = neighborPoles.find((p) => p.id === poleId)
      return neighbor ? withSegmentLabel(code(poleId), neighbor.segmentId, segments) : code(poleId)
    },
    [neighborPoles, segments, code]
  )

  // Tuyến đang lưu có chèn các cột báo cáo tại GPS kỹ sư gửi
  const freshRoute = useMemo(
    () =>
      buildInitialRoute(
        storedLine,
        otherPoles,
        reported.map((r) => ({ id: r.id, coord: r.engineerCoord, oldCoord: storedLocationOf(r.id) }))
      ),
    [storedLine, otherPoles, reported, storedLocationOf]
  )

  // Tuyến tạm đã lưu, hoặc tuyến ban đầu có áp tọa độ tạm; cột nào chưa có điểm trên tuyến thì chèn vào
  const initialNodes = useMemo(() => {
    const base = savedRoute && savedRoute.length >= 2 ? savedRoute : freshRoute
    return reported.reduce((nodes, r) => {
      return insertPoleNode(nodes, r.id, draftCoord(savedEdits[r.id]) ?? r.engineerCoord)
    }, base)
  }, [savedRoute, reported, savedEdits, freshRoute])

  const nodes = editedNodes ?? initialNodes

  const currentCoordOf = useCallback(
    (r: (typeof reported)[number]): LngLat => {
      if (!canEdit) return storedLocationOf(r.id) ?? r.engineerCoord
      return draftCoord(drafts[r.id]) ?? r.engineerCoord
    },
    [canEdit, drafts, storedLocationOf]
  )

  const issues = useMemo(() => {
    if (!canEdit || isLoading) return []
    return checkGpsRoute({
      route: routeLine(nodes),
      reported: reported.map((r) => ({ id: r.id, engineerCoord: r.engineerCoord, coord: currentCoordOf(r) })),
      corridorPoles: segmentPoles,
      clearancePoles,
    })
  }, [canEdit, isLoading, nodes, reported, currentCoordOf, segmentPoles, clearancePoles])

  const blockingIssues = useMemo(() => issues.filter(isBlockingIssue), [issues])
  const warningIssues = useMemo(() => issues.filter((i) => !isBlockingIssue(i)), [issues])
  const invalidPoleIds = useMemo(() => Array.from(new Set(blockingIssues.map((i) => i.poleId))), [blockingIssues])
  const warningPoleIds = useMemo(() => warningIssues.map((i) => i.poleId), [warningIssues])
  const farMovedPoleIds = useMemo(
    () => warningIssues.filter((i) => i.kind === 'far_moved').map((i) => i.poleId),
    [warningIssues]
  )
  const errorMessages = useMemo(() => blockingIssues.map((i) => gpsIssueMessage(i, issueLabel)), [blockingIssues, issueLabel])
  const warningMessages = useMemo(() => warningIssues.map((i) => gpsIssueMessage(i, issueLabel)), [warningIssues, issueLabel])

  const mapPoles = useMemo<SegmentPoleItem[]>(() => {
    const items: SegmentPoleItem[] = [
      ...otherPoles.map((p) => ({ id: p.id, code: code(p.id), coord: p.coord, variant: 'segment' as const })),
      ...neighborPoles.map((p) => ({ id: p.id, code: code(p.id), coord: p.coord, variant: 'neighbor' as const })),
    ]
    reported.forEach((r) => {
      items.push({
        id: r.id,
        code: code(r.id),
        coord: currentCoordOf(r),
        status: r.report.observed_lamp_state === 'off' ? 'out' : 'normal',
      })
    })
    return items
  }, [otherPoles, neighborPoles, reported, currentCoordOf, code])

  const editablePoleIds = useMemo(() => (canEdit && !isLoading ? reported.map((r) => r.id) : []), [canEdit, isLoading, reported])
  const labeledPoleIds = useMemo(
    () => Array.from(new Set([...reported.map((r) => r.id), ...invalidPoleIds])),
    [reported, invalidPoleIds]
  )

  const mapCoords = useMemo<LngLat[]>(() => {
    if (canEdit) return nodes.map((n) => n.coord)
    return storedLine.length >= 2 ? storedLine : routeLine(buildInitialRoute([], segmentPoles, []))
  }, [canEdit, nodes, storedLine, segmentPoles])
  const lockedVertexIndices = useMemo(
    () => nodes.flatMap((n, i) => (n.poleId ? [i] : [])),
    [nodes]
  )

  const updateNodes = useCallback(
    (fn: (base: GpsRouteNode[]) => GpsRouteNode[]) => setEditedNodes((prev) => fn(prev ?? initialNodes)),
    [initialNodes]
  )

  const handlePoleDrag = useCallback(
    (poleId: string, lng: number, lat: number) => {
      const r = reported.find((item) => item.id === poleId)
      if (!canEdit || !r) return
      setDrafts((prev) => {
        const next = { ...prev }
        if (sameCoord(r.engineerCoord, [lng, lat])) delete next[poleId]
        else next[poleId] = { lat, lng }
        return next
      })
      updateNodes((base) => movePoleNode(base, poleId, [lng, lat]))
    },
    [canEdit, reported, updateNodes]
  )

  const handleMoveVertex = useCallback(
    (index: number, coord: [number, number]) =>
      updateNodes((base) => base.map((n, i) => (i === index && !n.poleId ? { coord } : n))),
    [updateNodes]
  )
  const handleInsertVertex = useCallback(
    (index: number, coord: [number, number]) =>
      updateNodes((base) => [...base.slice(0, index), { coord }, ...base.slice(index)]),
    [updateNodes]
  )
  const handleRemoveVertex = useCallback(
    (index: number) =>
      updateNodes((base) => (base.length <= 2 || base[index]?.poleId ? base : base.filter((_, i) => i !== index))),
    [updateNodes]
  )

  const handleRestorePole = useCallback(
    (poleId: string) => {
      const r = reported.find((item) => item.id === poleId)
      if (!r) return
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[poleId]
        return next
      })
      updateNodes((base) => movePoleNode(base, poleId, r.engineerCoord))
    },
    [reported, updateNodes]
  )

  // Hình tuyến hiện tại có chỗ đi lùi / cắt nhau (thường do hình tuyến đang lưu vẽ lệch thứ tự)
  const isTangled = useMemo(
    () => canEdit && !isLoading && isTangledRoute(routeLine(nodes)),
    [canEdit, isLoading, nodes]
  )

  const handleTidyRoute = useCallback(() => {
    const before = routeLengthM(nodes)
    const tidy = tidyRoute(nodes)
    updateNodes(() => tidy)
    toast.success(
      `Đã làm gọn tuyến: ${meters(before)} → ${meters(routeLengthM(tidy))}. Chỗ đường cong thật, kéo chấm mờ để thêm điểm uốn.`
    )
  }, [nodes, updateNodes])

  const handleRestoreAll = useCallback(() => {
    setDrafts({})
    setEditedNodes(freshRoute)
  }, [freshRoute])

  const isDirty =
    canEdit && ((editedNodes !== null && !sameNodes(editedNodes, initialNodes)) || !sameDrafts(drafts, savedEdits))
  const isRouteChanged = !sameNodes(nodes, freshRoute)
  const canSave = canEdit && !isLoading && blockingIssues.length === 0

  const handleSave = () => {
    if (!canSave) {
      toast.error('Còn lỗi vị trí (xem thông báo đỏ trên bản đồ). Vui lòng chỉnh lại trước khi lưu!')
      return
    }
    dispatch(saveEditedGpsLocations({ workOrderId, locations: drafts, route: isRouteChanged ? nodes : [] }))
    const editedCount = Object.keys(drafts).length
    if (isRouteChanged) {
      toast.success(
        `Đã lưu tạm hình tuyến${editedCount > 0 ? ` và tọa độ của ${editedCount} cột` : ''}. Khi bấm Duyệt, hình tuyến được lưu trước rồi mới cập nhật cột lên bản đồ GIS.`
      )
    } else {
      toast.info('Không có thay đổi so với GPS kỹ sư gửi; khi Duyệt, các cột được nối vào tuyến đang lưu.')
    }
    onClose()
  }

  const requestClose = () => {
    if (isDirty) {
      setIsDiscardConfirmOpen(true)
      return
    }
    onClose()
  }

  return (
    <>
      {/* Bám mép trên, không căn giữa: cảnh báo hiện / ẩn khi đang kéo cột làm popup đổi chiều cao,
          căn giữa thì cả bản đồ bị đẩy lên xuống dưới con trỏ */}
      <div
        className="fixed inset-0 z-70 flex items-start justify-center p-3 sm:p-5 sm:pt-[4vh] animate-in fade-in duration-150"
        onClick={requestClose}
      >
        <div
          className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] md:max-h-[92vh] overflow-hidden animate-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-4 bg-linear-to-r from-indigo-700 via-violet-700 to-indigo-800 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0">
                <MapIcon className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs bg-white/20 px-2 py-0.5 rounded-md font-bold">{workOrderId}</span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/30">
                    {canEdit ? 'Kéo cột (✥) hoặc điểm uốn để chỉnh tuyến' : 'Phiếu đã nghiệm thu — Chế độ chỉ xem'}
                  </span>
                </div>
                <h3 className="font-extrabold text-sm sm:text-base mt-0.5 truncate">Xem &amp; chỉnh tuyến GIS: {title}</h3>
              </div>
            </div>
            <button
              type="button"
              aria-label="Đóng"
              onClick={requestClose}
              className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer shrink-0"
              title="Đóng bản đồ xem trước"
            >
              <X className="w-4 h-4 text-white" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-3.5 custom-scrollbar bg-slate-50/60">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs shrink-0">
              <div className="p-2.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
                <span className="text-slate-500 font-semibold">Tuyến đường:</span>
                <span className="font-extrabold text-slate-900 truncate ml-2">{segmentLabel}</span>
              </div>
              <div className="p-2.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
                <span className="text-slate-500 font-semibold">Số cột kỹ sư gửi:</span>
                <span className="font-extrabold text-indigo-700 font-mono">{reported.length} cột</span>
              </div>
              <div className="p-2.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
                <span className="text-slate-500 font-semibold">Quy tắc kiểm tra:</span>
                <span
                  className="font-extrabold text-emerald-700 font-mono"
                  title={`Cột cách nhau dưới ${NEAR_POLE_WARNING_M} m thì cảnh báo, dưới ${MIN_POLE_CLEARANCE_M} m thì chặn`}
                >
                  Cách tuyến ≤ {ROUTE_CORRIDOR_M} m • Cách nhau ≥ {MIN_POLE_CLEARANCE_M} m
                </span>
              </div>
            </div>

            {canEdit && (
              <div className="px-3 py-2 rounded-2xl bg-indigo-50/80 border border-indigo-200 text-[11px] text-indigo-900 leading-relaxed shrink-0">
                Kéo ghim cột <strong>✥</strong> thì tuyến đi theo cột. Chỗ tuyến lệch đường: kéo <strong>chấm trắng</strong> để
                uốn, kéo <strong>chấm mờ</strong> giữa hai điểm để thêm điểm uốn, <strong>nhấp đúp</strong> chấm trắng để xoá.
              </div>
            )}

            {/* Bản đồ */}
            <div className="relative w-full h-[350px] shrink-0 rounded-2xl overflow-hidden border border-slate-300 shadow-xs bg-slate-900">
              {isLoading ? (
                <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs font-bold text-slate-200">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tải hình tuyến và danh sách cột…</span>
                </div>
              ) : (
                <SegmentRouteMap
                  height="350px"
                  coordinates={mapCoords}
                  poles={mapPoles}
                  hideVertices={!canEdit}
                  communeId={communeId}
                  editablePoleIds={editablePoleIds}
                  invalidPoleIds={invalidPoleIds}
                  warningPoleIds={warningPoleIds}
                  labeledPoleIds={labeledPoleIds}
                  onPoleLocationChange={canEdit ? handlePoleDrag : undefined}
                  lockedVertexIndices={canEdit ? lockedVertexIndices : undefined}
                  onMoveVertex={canEdit ? handleMoveVertex : undefined}
                  onInsertVertex={canEdit ? handleInsertVertex : undefined}
                  onRemoveVertex={canEdit ? handleRemoveVertex : undefined}
                />
              )}

              {!isLoading && canEdit && (
                <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-12 z-40 flex items-center">
                  {errorMessages.length > 0 ? (
                    <div
                      className="px-3 py-1.5 rounded-xl bg-rose-600/95 text-white text-[11px] font-bold shadow-lg border border-rose-300/60 flex items-center gap-2 backdrop-blur-xs"
                      title={errorMessages.join('\n')}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-200" />
                      <span className="truncate">
                        {errorMessages[0]}
                        {errorMessages.length > 1 ? ` (+${errorMessages.length - 1} lỗi khác)` : ''}
                      </span>
                    </div>
                  ) : (
                    <div className="px-3 py-1.5 rounded-xl bg-slate-900/80 text-emerald-300 text-[11px] font-bold shadow-md border border-white/15 flex items-center gap-1.5 backdrop-blur-xs">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                      <span>Tuyến và vị trí các cột hợp lệ</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Đặt dưới bản đồ: hiện / ẩn giữa lúc kéo cột cũng không đẩy bản đồ */}
            {isTangled && (
              <div className="px-3 py-2 rounded-2xl bg-amber-50 border border-amber-300 text-[11px] text-amber-900 leading-relaxed flex items-center gap-3 flex-wrap shrink-0">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span className="flex-1 min-w-48">
                  Hình tuyến đang đi lùi hoặc chồng lên chính nó ({meters(routeLengthM(nodes))}). Làm gọn sẽ bỏ các điểm uốn cũ, giữ
                  hai đầu mút xa nhất của tuyến và nối qua các cột kỹ sư gửi theo đường ngắn nhất.
                </span>
                <button
                  type="button"
                  onClick={handleTidyRoute}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition active:scale-95"
                >
                  <WandSparkles className="w-3.5 h-3.5" />
                  <span>Làm gọn tuyến theo cột</span>
                </button>
              </div>
            )}

            {!isLoading && (
              <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-[11px] text-slate-600 font-semibold shrink-0">
                <span className="inline-flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded-md bg-violet-600 text-white text-[10px] font-bold">✥ Mã</span>
                  Cột kỹ sư gửi
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-teal-400/30 border-[3px] border-teal-500 ring-1 ring-slate-900" />
                  Cột đã có trên tuyến ({otherPoles.length})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-slate-200/30 border-[3px] border-slate-200 ring-1 ring-slate-900" />
                  Cột tuyến khác trong {NEIGHBOR_RADIUS_M} m ({neighborPoles.length})
                </span>
                {canEdit && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-white border-2 border-sky-600" />
                    Điểm uốn
                  </span>
                )}
              </div>
            )}

            {canEdit && (errorMessages.length > 1 || warningMessages.length > 0) && (
              <ul className="flex flex-col gap-1 text-[11px] font-semibold shrink-0">
                {errorMessages.slice(1).map((msg) => (
                  <li key={msg} className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                    {msg}
                  </li>
                ))}
                {warningMessages.map((msg) => (
                  <li key={msg} className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                    {msg}
                  </li>
                ))}
              </ul>
            )}

            {/* Bảng tọa độ */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs shrink-0">
              <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-slate-800">Tọa độ các cột kỹ sư gửi</span>
                {canEdit && !isLoading && (Object.keys(drafts).length > 0 || isRouteChanged) && (
                  <button
                    type="button"
                    onClick={handleRestoreAll}
                    className="text-[11px] font-bold text-amber-700 hover:text-amber-900 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Khôi phục tuyến và tọa độ gốc của kỹ sư</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto max-h-48">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10.5px] uppercase">
                      <th className="py-2 px-3 font-extrabold">Mã cột</th>
                      <th className="py-2 px-3 font-extrabold">Tọa độ kỹ sư gửi (gốc)</th>
                      <th className="py-2 px-3 font-extrabold">Tọa độ trên bản đồ</th>
                      <th className="py-2 px-3 font-extrabold">Độ dời</th>
                      {canEdit && <th className="py-2 px-3 font-extrabold text-right">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reported.length === 0 ? (
                      <tr>
                        <td colSpan={canEdit ? 5 : 4} className="py-4 px-3 text-center text-slate-400">
                          Báo cáo không có tọa độ cột hợp lệ.
                        </td>
                      </tr>
                    ) : (
                      reported.map((r) => {
                        const cur = currentCoordOf(r)
                        const isMod = !sameCoord(cur, r.engineerCoord)
                        const hasErr = invalidPoleIds.includes(r.id)
                        const isFar = farMovedPoleIds.includes(r.id)
                        const g = r.report
                        return (
                          <tr
                            key={r.id}
                            className={hasErr ? 'bg-rose-50/70' : isFar ? 'bg-amber-50/80' : isMod ? 'bg-amber-50/40' : 'hover:bg-slate-50'}
                          >
                            <td className="py-2 px-3 font-mono font-black text-slate-900">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{code(r.id)}</span>
                                {canEdit && isMod && !hasErr && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-sans text-[10px] font-bold">
                                    Đã kéo chỉnh
                                  </span>
                                )}
                                {hasErr && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-sans text-[10px] font-bold">
                                    Lỗi vị trí
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-500">
                              <div>{`${r.engineerCoord[1].toFixed(6)}, ${r.engineerCoord[0].toFixed(6)}`}</div>
                              {typeof g.accuracy_m === 'number' && (
                                <span
                                  className={`mt-0.5 inline-block px-1.5 rounded text-[10px] font-bold ${
                                    g.accuracy_m > 10 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  Sai số GPS: ±{g.accuracy_m.toFixed(1)} m
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono font-extrabold text-indigo-700">
                              {`${cur[1].toFixed(6)}, ${cur[0].toFixed(6)}`}
                            </td>
                            <td className={`py-2 px-3 text-[11px] font-semibold ${isFar ? 'text-amber-800' : 'text-slate-700'}`}>
                              {meters(calculateDistanceMeters(r.engineerCoord, cur))}
                            </td>
                            {canEdit && (
                              <td className="py-2 px-3 text-right">
                                {isMod ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRestorePole(r.id)}
                                    className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                                    title="Đưa cột về GPS kỹ sư gửi"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Gốc</span>
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Tọa độ gốc</span>
                                )}
                              </td>
                            )}
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-[11px] text-slate-600 max-w-xl leading-relaxed">
              💡 <strong>Lưu ý:</strong> Thay đổi ở đây là <strong>dữ liệu tạm</strong>. Khi bấm{' '}
              <strong className="text-emerald-700">Duyệt</strong> trên phiếu, hình tuyến được lưu trước, sau đó mới nghiệm thu và
              cập nhật tọa độ cột lên Bản đồ GIS.
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={requestClose}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                Đóng
              </button>
              {canEdit && (
                <button
                  type="button"
                  disabled={!canSave}
                  onClick={handleSave}
                  title={blockingIssues.length > 0 ? 'Còn lỗi vị trí, xem thông báo đỏ trên bản đồ' : undefined}
                  className={`flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold rounded-xl shadow-xs transition ${
                    canSave
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer active:scale-95'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu tuyến &amp; tọa độ</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Hỏi lại trước khi đóng khi còn thay đổi chưa lưu */}
      <Modal
        isOpen={isDiscardConfirmOpen}
        onClose={() => setIsDiscardConfirmOpen(false)}
        title="Bỏ thay đổi chưa lưu?"
        maxWidth="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsDiscardConfirmOpen(false)}
              className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition cursor-pointer"
            >
              Tiếp tục chỉnh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition cursor-pointer"
            >
              Bỏ thay đổi
            </button>
          </>
        }
      >
        Bạn đã chỉnh tuyến hoặc kéo cột nhưng chưa bấm <strong>Lưu tuyến &amp; tọa độ</strong>. Đóng bản đồ bây giờ sẽ bỏ
        các thay đổi này.
      </Modal>
    </>
  )
}

export default GisPreviewPopup
