import type { ImportPreviewData } from '../../../../feature/assetImport/importSlice'
import type { ReviewedImportConflict, ReviewedImportItem } from '../../../../types/assets/import'
import type { PoleListItem } from '../../../../types/assets/poles'
import { parsePointWkt, type LngLat } from '../../../../utils/assets/importPositions'

export type Decisions = Record<string, string>
export type Change = 'new' | 'changed' | 'kept' | 'unchanged'

export const FIELD_LABELS: Record<string, string> = {
  external_ref: 'Mã',
  segment_name: 'Tên tuyến',
  road_class: 'Cấp đường',
  length_m: 'Chiều dài (m)',
  geom_wkt: 'Vị trí',
  cabinet_name: 'Tên tủ',
  feeder_name: 'Tên mạch',
  cabinet_external_ref: 'Mã tủ',
  segment_external_ref: 'Mã tuyến',
  feeder_external_ref: 'Mã mạch',
  pole_external_ref: 'Mã cột',
  note: 'Ghi chú',
  near_sensitive_poi: 'Gần điểm nhạy cảm',
  lamp_code: 'Mã đèn',
  lamp_model: 'Model đèn',
  lamp_watt: 'Công suất (W)',
  install_date: 'Ngày lắp',
  warranty_expiry: 'Hết bảo hành',
  lamp_count: 'Số bóng',
  removed_date: 'Ngày tháo',
  managing_unit: 'Đơn vị quản lý',
  is_owned: 'Thuộc đơn vị quản lý',
  material: 'Chất liệu trụ',
  height_m: 'Chiều cao trụ (m)',
  cross_section_size_mm: 'Kích thước ngang trụ (mm)',
  cross_section_shape: 'Hình dạng tiết diện trụ',
  rated_capacity_kva: 'Công suất định mức (kVA)',
  maintenance_interval_months: 'Chu kỳ bảo trì (tháng)',
  rated_lifetime_hours: 'Tuổi thọ danh định (giờ)',
  initial_status: 'Trạng thái ban đầu',
  cabinet_source: 'Độ tin cậy liên kết tủ',
  feeder_source: 'Độ tin cậy liên kết mạch',
  fixture_type: 'Loại đèn',
  power_source: 'Nguồn điện',
}

export const ASSET_LABELS: Record<string, string> = {
  segment: 'Tuyến đường',
  cabinet: 'Tủ điện',
  feeder: 'Mạch điện',
  pole: 'Cột điện',
  fixture: 'Bóng đèn',
}

export const assetKey = (type: string | null | undefined, code: string | null | undefined) =>
  `${type}:${code}`

/** Xung đột nằm dưới một nhánh đã chọn "Bỏ cả nhánh" thì không cần quyết định. */
export function isSkippedByBranch(conflict: ReviewedImportConflict, decisions: Decisions): boolean {
  return (conflict.dependencies ?? []).some((id) => decisions[id] === 'SKIP_BRANCH')
}

const NEW_NAMES: Record<string, string> = {
  segment: 'tuyến',
  cabinet: 'tủ',
  feeder: 'mạch',
  pole: 'cột',
}
const KEEP_ACTIONS = ['KEEP_EXISTING', 'SKIP_BRANCH']

/** Gán mã chỉ ghi mã và model vào đèn đang lắp, nên chỉ dùng được khi không còn gì khác. */
function onlyAddsCode({ existing_data, incoming_data }: ReviewedImportConflict) {
  return Object.entries(incoming_data ?? {}).every(
    ([field, value]) =>
      ['lamp_code', 'lamp_model'].includes(field) ||
      !value ||
      !(field in (existing_data ?? {})) ||
      existing_data?.[field] === value
  )
}

/** Người nhập chỉ chọn giữ cũ hoặc dùng mới; lệnh cụ thể gửi cho BE được chọn ở đây. */
export function choicesOf(conflict: ReviewedImportConflict) {
  const actions = conflict.available_actions ?? []
  const keep = actions.find((action) => KEEP_ACTIONS.includes(action))
  const others = actions.filter((action) => !KEEP_ACTIONS.includes(action))
  const preferred = onlyAddsCode(conflict) ? 'ASSIGN_CODE_TO_EXISTING' : 'REPLACE_LAMP'
  const use = others.includes(preferred) ? preferred : others[0]
  return [
    ...(keep
      ? [{ action: keep, label: keep === 'SKIP_BRANCH' ? 'Không thêm' : 'Giữ dữ liệu cũ' }]
      : []),
    ...(use
      ? [
          {
            action: use,
            label:
              use === 'MERGE_BRANCH'
                ? `Thêm ${NEW_NAMES[conflict.asset_type ?? ''] ?? 'mới'}`
                : 'Dùng dữ liệu mới',
          },
        ]
      : []),
  ]
}

const isNew = (item: ReviewedImportItem) => item.status === 'NEW' || item.status === 'NEW_CHILD'

function changeOf(item: ReviewedImportItem, decisions: Decisions): Change {
  if (decisions[item.conflict_id ?? ''] === 'KEEP_EXISTING') return 'kept'
  if (isNew(item)) return 'new'
  return item.status === 'UNCHANGED' ? 'unchanged' : 'changed'
}

/** Những dòng sẽ không được nhập: dòng chọn "Không thêm", và đèn của cột mới không được thêm. */
export function skippedKeys(data: ImportPreviewData, decisions: Decisions): Set<string> {
  const items = data.preview.items ?? []
  const skipped = new Set(
    items
      .filter((i) => decisions[i.conflict_id ?? ''] === 'SKIP_BRANCH')
      .map((i) => assetKey(i.asset_type, i.asset_code))
  )
  for (const item of items) {
    const code = item.asset_code ?? ''
    if (item.asset_type !== 'fixture' || !isNew(item)) continue
    if (skipped.has(assetKey('pole', data.file.lampPole[code])))
      skipped.add(assetKey('fixture', code))
  }
  return skipped
}

export interface AssetPoint {
  code: string
  change: Change
  before: LngLat | null
  after: LngLat | null
  /** Tài sản có một dòng trong tệp, để bản đồ viền riêng giữa các tài sản khác. */
  inFile?: boolean
}

interface Existing {
  code: string
  position: LngLat | null
}

const toPosition = (location: { lat?: number | null; lng?: number | null } | null | undefined) =>
  location?.lng != null && location.lat != null ? ([location.lng, location.lat] as LngLat) : null

function buildPoints(
  data: ImportPreviewData,
  decisions: Decisions,
  type: 'pole' | 'cabinet',
  existing: Existing[],
  filePositions: Record<string, LngLat>
): AssetPoint[] {
  const conflicts = new Map((data.preview.conflicts ?? []).map((c) => [c.conflict_id, c]))
  const items = new Map(
    (data.preview.items ?? [])
      .filter((item) => item.asset_type === type)
      .map((item) => [item.asset_code ?? '', item])
  )
  const skipped = skippedKeys(data, decisions)

  const points: AssetPoint[] = existing.map(({ code, position }) => {
    const item = items.get(code)
    items.delete(code)
    if (!item) return { code, change: 'unchanged', before: position, after: position }
    const change = changeOf(item, decisions)
    const incoming =
      parsePointWkt(conflicts.get(item.conflict_id ?? '')?.incoming_data?.geom_wkt) ??
      filePositions[code]
    return {
      code,
      change,
      before: position,
      after: change === 'kept' ? position : (incoming ?? position),
      inFile: true,
    }
  })

  // Còn lại trong items là tài sản chưa có trên hệ thống
  for (const code of items.keys()) {
    if (skipped.has(assetKey(type, code))) continue
    const after = filePositions[code] ?? null
    points.push({ code, change: 'new', before: null, after, inFile: true })
  }
  return points
}

export const buildPolePoints = (data: ImportPreviewData, decisions: Decisions) =>
  buildPoints(
    data,
    decisions,
    'pole',
    data.existingPoles.map((p) => ({
      code: p.external_ref ?? p.pole_id ?? '',
      position: toPosition(p.location),
    })),
    data.file.poles
  )

export const buildCabinetPoints = (data: ImportPreviewData, decisions: Decisions) =>
  buildPoints(
    data,
    decisions,
    'cabinet',
    data.existingCabinets.map((c) => ({
      code: c.external_ref ?? c.cabinet_id ?? '',
      position: toPosition(c.location),
    })),
    data.file.cabinets
  )

export interface DiffLine {
  kind: 'road' | 'feeder'
  change: Change
  line: LngLat[]
  /** Mã mạch, để zoom đúng đường của mạch đó. */
  code?: string
}

export interface DiffLines {
  before: DiffLine[]
  after: DiffLine[]
}

/** Đường tuyến trước và sau khi nhập, theo đúng lựa chọn đang đánh dấu. */
export function buildSegmentLines(data: ImportPreviewData, decisions: Decisions): DiffLines {
  const items = new Map(
    (data.preview.items ?? [])
      .filter((item) => item.asset_type === 'segment')
      .map((item) => [item.asset_code ?? '', item])
  )
  const road = (change: Change, line: LngLat[]): DiffLine => ({ kind: 'road', change, line })
  const before = data.existingSegments.map(({ line }) => road('unchanged', line))
  const after = data.existingSegments.map(({ code, line }) => {
    const item = items.get(code)
    items.delete(code)
    if (!item) return road('unchanged', line)
    const change = changeOf(item, decisions)
    return road(change, change === 'kept' ? line : (data.file.segments[code] ?? line))
  })
  const skipped = skippedKeys(data, decisions)
  for (const [code, item] of items) {
    const line = data.file.segments[code]
    if (line && isNew(item) && !skipped.has(assetKey('segment', code)))
      after.push(road('new', line))
  }
  return { before, after }
}

const distance = (a: LngLat, b: LngLat) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Đường mạch: từ tủ lần lượt qua các cột của mạch, gần trước xa sau. */
export function buildFeederLines(
  data: ImportPreviewData,
  decisions: Decisions,
  poles: AssetPoint[],
  cabinets: AssetPoint[]
): DiffLines {
  const feederCode = new Map(data.existingFeeders.map((f) => [f.feeder_id, f.external_ref ?? '']))
  const cabinetCode = new Map(
    data.existingCabinets.map((c) => [c.cabinet_id, c.external_ref ?? c.cabinet_id ?? ''])
  )
  const existingCabinet: Record<string, string> = {}
  for (const f of data.existingFeeders) {
    existingCabinet[f.external_ref ?? ''] = cabinetCode.get(f.cabinet?.cabinet_id ?? null) ?? ''
  }
  const existingFeeder: Record<string, string> = {}
  for (const p of data.existingPoles) {
    existingFeeder[p.external_ref ?? p.pole_id ?? ''] = feederCode.get(p.feeder_id ?? null) ?? ''
  }
  const items = new Map(
    (data.preview.items ?? []).map((item) => [assetKey(item.asset_type, item.asset_code), item])
  )
  const skipped = skippedKeys(data, decisions)
  // Liên kết trong tệp chỉ được dùng khi dòng được ghi và tài sản cha không bị bỏ
  const fromFile = (key: string, parentType: string, parent: string | undefined) => {
    const item = items.get(key)
    if (!item || skipped.has(key) || skipped.has(assetKey(parentType, parent))) return undefined
    return decisions[item.conflict_id ?? ''] === 'KEEP_EXISTING' ? undefined : parent
  }

  const side = (
    position: 'before' | 'after',
    feederOf: (pole: string) => string | undefined,
    cabinetOf: (feeder: string) => string | undefined,
    changeFor: (feeder: string) => Change
  ) => {
    const groups = new Map<string, LngLat[]>()
    for (const pole of poles) {
      const point = pole[position]
      const feeder = feederOf(pole.code)
      if (!point || !feeder) continue
      groups.set(feeder, [...(groups.get(feeder) ?? []), point])
    }
    return [...groups].flatMap(([feeder, points]): DiffLine[] => {
      const start = cabinets.find((c) => c.code === cabinetOf(feeder))?.[position]
      if (!start) return []
      points.sort((a, b) => distance(start, a) - distance(start, b))
      const line = [start, ...points]
      return [{ kind: 'feeder', change: changeFor(feeder), code: feeder, line }]
    })
  }

  return {
    before: side(
      'before',
      (pole) => existingFeeder[pole],
      (feeder) => existingCabinet[feeder],
      () => 'unchanged'
    ),
    after: side(
      'after',
      (pole) =>
        fromFile(assetKey('pole', pole), 'feeder', data.file.poleFeeder[pole]) ??
        existingFeeder[pole],
      (feeder) =>
        fromFile(assetKey('feeder', feeder), 'cabinet', data.file.feederCabinet[feeder]) ??
        existingCabinet[feeder],
      (feeder) => {
        const item = items.get(assetKey('feeder', feeder))
        return item ? changeOf(item, decisions) : 'unchanged'
      }
    ),
  }
}

export interface EmptyRoute {
  code: string
  /** null: tuyến mới, chưa có trên hệ thống. */
  segmentId: string | null
  /** delete: hỏi xoá tuyến đang có; note: chỉ nhắc; new: tuyến mới trong tệp chưa có cột. */
  action: 'delete' | 'note' | 'new'
}

/** Các tuyến trong tệp mà sau khi nhập không có cột nào. */
export function emptyRoutes(data: ImportPreviewData, decisions: Decisions): EmptyRoute[] {
  const items = data.preview.items ?? []
  const skipped = skippedKeys(data, decisions)
  const poleItems = items.filter((item) => item.asset_type === 'pole')

  return items.flatMap((item): EmptyRoute[] => {
    const code = item.asset_code ?? ''
    // Tuyến mới đã chọn không thêm thì khỏi cảnh báo
    if (item.asset_type !== 'segment' || skipped.has(assetKey('segment', code))) return []
    const existing = data.segmentList.find((s) => s.external_ref === code)
    // Tuyến đang có mà không tải được danh sách thì không đoán
    if (!existing && !isNew(item)) return []

    let count = existing?.pole_count ?? 0
    for (const pole of poleItems) {
      const poleCode = pole.asset_code ?? ''
      const target = data.file.poleSegment[poleCode]
      if (!target || skipped.has(assetKey('pole', poleCode))) continue
      // Tuyến đích không được thêm thì cột đang có giữ tuyến hiện tại
      if (skipped.has(assetKey('segment', target))) continue
      if (decisions[pole.conflict_id ?? ''] === 'KEEP_EXISTING') continue
      const current = data.existingPoles.find((p) => p.external_ref === poleCode)
      const onThisRoute = Boolean(existing) && current?.segment_id === existing?.segment_id
      if (target === code && !onThisRoute) count += 1
      if (target !== code && onThisRoute) count -= 1
    }
    if (count > 0) return []

    const segmentId = existing?.segment_id ?? null
    if (segmentId) {
      const action = existing?.pole_count === 0 ? 'delete' : 'note'
      return [{ code, segmentId, action }]
    }
    return [{ code, segmentId, action: 'new' }]
  })
}

export interface LinkWarning {
  /** Khoá tài sản để bấm vào là bản đồ bay tới. */
  key: string
  text: string
}

/**
 * Liên kết sẽ thiếu sau khi nhập: tủ mới chưa có mạch, mạch mới chưa thuộc tủ, cột mới chưa thuộc
 * mạch hoặc tuyến, và tài sản đang có phải giữ liên kết cũ vì cha mới không được thêm.
 * Chỉ cảnh báo, không chặn lưu.
 */
export function linkWarnings(data: ImportPreviewData, decisions: Decisions): LinkWarning[] {
  const { feederCabinet, poleFeeder, poleSegment } = data.file
  const skipped = skippedKeys(data, decisions)
  const items = (data.preview.items ?? []).filter(
    (item) => !skipped.has(assetKey(item.asset_type, item.asset_code))
  )
  const kept = (type: string, code: string) => !skipped.has(assetKey(type, code))

  // Tủ đã có mạch: mạch được ghi trong tệp trỏ tới tủ, hoặc mạch đang có trên hệ thống
  const cabinetCodeById = new Map(data.existingCabinets.map((c) => [c.cabinet_id, c.external_ref]))
  const cabinetsWithFeeder = new Set<string>()
  for (const [feeder, cabinet] of Object.entries(feederCabinet))
    if (kept('feeder', feeder)) cabinetsWithFeeder.add(cabinet)
  for (const feeder of data.existingFeeders) {
    const cabinet = cabinetCodeById.get(feeder.cabinet?.cabinet_id ?? null)
    if (cabinet) cabinetsWithFeeder.add(cabinet)
  }

  return items.flatMap((item): LinkWarning[] => {
    const code = item.asset_code ?? ''
    const type = item.asset_type ?? ''
    const key = assetKey(type, code)
    const warn = (text: string) => [{ key, text }]
    const links: [string, string, string | undefined][] =
      type === 'feeder'
        ? [['cabinet', 'tủ', feederCabinet[code]]]
        : type === 'pole'
          ? [
              ['feeder', 'mạch', poleFeeder[code]],
              ['segment', 'tuyến', poleSegment[code]],
            ]
          : []
    const name = type === 'feeder' ? 'Mạch' : 'Cột'

    if (!isNew(item)) {
      if (decisions[item.conflict_id ?? ''] !== 'USE_IMPORTED') return []
      return links.flatMap(([parentType, parentName, parent]) =>
        parent && !kept(parentType, parent)
          ? warn(
              `${name} ${code} giữ ${parentName} hiện tại vì ${parentName} ${parent} không được thêm.`
            )
          : []
      )
    }
    if (type === 'cabinet' && !cabinetsWithFeeder.has(code))
      return warn(`Tủ ${code} chưa có mạch nào.`)
    return links.flatMap(([parentType, parentName, parent]) =>
      parent && kept(parentType, parent)
        ? []
        : warn(`${name} ${code} chưa thuộc ${parentName} nào.`)
    )
  })
}

/**
 * Các toạ độ bản đồ phải ôm khi bấm một tài sản: cột, tủ (cả vị trí cũ và mới), đường của tuyến hay
 * mạch. Rỗng nghĩa là tài sản chưa có toạ độ nào.
 */
export function focusPositions(
  data: ImportPreviewData,
  key: string,
  poles: AssetPoint[],
  cabinets: AssetPoint[],
  lines: DiffLines
): LngLat[] {
  const split = key.indexOf(':')
  const type = key.slice(0, split)
  const code = key.slice(split + 1)
  // Dòng chọn "Không thêm" không có marker, vẫn zoom tới chỗ ghi trong tệp
  const at = (
    points: AssetPoint[],
    inFile: Record<string, LngLat>,
    target: string | undefined
  ): LngLat[] => {
    if (!target) return []
    const point = points.find((p) => p.code === target)
    const found = [point?.before, point?.after].filter((p): p is LngLat => Boolean(p))
    if (found.length > 0) return found
    return inFile[target] ? [inFile[target]] : []
  }
  const pole = (target: string | undefined) => at(poles, data.file.poles, target)
  const cabinet = (target: string | undefined) => at(cabinets, data.file.cabinets, target)

  if (type === 'pole') return pole(code)
  if (type === 'cabinet') return cabinet(code)
  if (type === 'fixture') return pole(data.file.lampPole[code])

  const polesOf = (inFile: Record<string, string>, existing: (p: PoleListItem) => boolean) => [
    ...Object.keys(inFile).filter((p) => inFile[p] === code),
    ...data.existingPoles.filter(existing).map((p) => p.external_ref ?? p.pole_id ?? ''),
  ]

  if (type === 'feeder') {
    const drawn = [...lines.before, ...lines.after].filter((l) => l.code === code)
    if (drawn.length > 0) return drawn.flatMap((l) => l.line)
    // Thiếu tủ nên mạch không vẽ được: ôm các cột của mạch
    const feeder = data.existingFeeders.find((f) => f.external_ref === code)
    const own = polesOf(
      data.file.poleFeeder,
      (p) => Boolean(feeder) && p.feeder_id === feeder?.feeder_id
    ).flatMap(pole)
    const existingCabinet = data.existingCabinets.find(
      (c) => c.cabinet_id === feeder?.cabinet?.cabinet_id
    )?.external_ref
    return [...own, ...cabinet(data.file.feederCabinet[code] ?? existingCabinet ?? undefined)]
  }

  const drawn = [
    ...(data.existingSegments.find((s) => s.code === code)?.line ?? []),
    ...(data.file.segments[code] ?? []),
  ]
  if (drawn.length > 0) return drawn
  const segment = data.segmentList.find((s) => s.external_ref === code)
  return polesOf(
    data.file.poleSegment,
    (p) => Boolean(segment) && p.segment_id === segment?.segment_id
  ).flatMap(pole)
}

function metersBetween([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180
  const x = (lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad)
  const y = (lat2 - lat1) * rad
  return Math.hypot(x, y) * 6371000
}

/** Đổi WKT sang chữ người nhập đọc được: "vĩ độ, kinh độ" hoặc số điểm và chiều dài đường. */
export function formatGeometry(wkt: string): string {
  const point = parsePointWkt(wkt)
  if (point) return `${point[1].toFixed(6)}, ${point[0].toFixed(6)}`
  const line = /^\s*LINESTRING\s*\((.*)\)\s*$/i.exec(wkt)
  if (!line) return wkt
  const points = line[1].split(',').map((pair) => pair.trim().split(/\s+/).map(Number) as LngLat)
  const length = points.slice(1).reduce((sum, p, i) => sum + metersBetween(points[i], p), 0)
  return `đường ${points.length} điểm, dài ${Math.round(length)} m`
}

const BOOLEAN_TEXT: Record<string, string> = { true: 'Có', false: 'Không' }

const SOURCE_LABELS: Record<string, string> = {
  verified: 'Đã xác minh',
  inferred: 'Suy ra, chưa xác minh',
}

const FIELD_VALUE_LABELS: Record<string, Record<string, string>> = {
  road_class: {
    inter_commune: 'Đường liên xã',
    inter_village: 'Đường liên thôn',
  },
  initial_status: {
    normal: 'Đèn sáng bình thường',
    out: 'Đèn tắt',
  },
  fixture_type: { led_road_lamp: 'Đèn LED chiếu sáng đường' },
  power_source: { grid: 'Điện lưới' },
  cabinet_source: SOURCE_LABELS,
  feeder_source: SOURCE_LABELS,
  material: {
    reinforced_concrete: 'Bê tông cốt thép',
    wood: 'Gỗ',
    steel: 'Thép',
    other: 'Khác',
  },
  cross_section_shape: {
    round: 'Tròn',
    square: 'Vuông',
    polygon: 'Đa giác',
    other: 'Khác',
  },
}

/** Hiển thị giá trị trường trong bảng xem trước (boolean, enum trụ, WKT). */
export function formatFieldValue(
  field: string | null | undefined,
  value: string | null | undefined
): string {
  if (value == null || value === '') return '-'
  if (field && FIELD_VALUE_LABELS[field]?.[value]) return FIELD_VALUE_LABELS[field][value]
  return BOOLEAN_TEXT[value] ?? formatGeometry(value)
}

/** Số mét một điểm bị dời đi, null nếu không phải hai điểm. */
export function movedMeters(before: string | null | undefined, after: string | null | undefined) {
  const from = parsePointWkt(before)
  const to = parsePointWkt(after)
  return from && to ? Math.round(metersBetween(from, to)) : null
}
