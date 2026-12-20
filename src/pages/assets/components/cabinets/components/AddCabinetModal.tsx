import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import {
  Zap,
  CheckCircle2,
  Trash2,
  Route,
  PlusCircle,
  Cpu,
  MapPin,
  HelpCircle,
} from 'lucide-react'
import { AssetModalFrame, AssetModalHeader, AssetModalFooter, AssetModalError } from '../../common/AssetModal'
import { AddCabinetMap } from './AddCabinetMap'
import { parseLineStringWkt } from '../../../../../utils/gis-map/routeUtils'
import { fetchMapLayersRequest } from '../../../../../feature/map/mapSlice'
import type { RootState } from '../../../../../redux/rootReducer'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import { useCloseAfterMutation } from '../../../../../hooks/assets/useCloseAfterMutation'
import { AssetRegisterFields } from '../../common/AssetRegisterFields'
import {
  parseAssetRegister,
  toAssetRegisterDraft,
  type AssetRegisterDraft,
  type AssetRegisterField,
} from '../../../../../utils/assets/assetRegister'

const CABINET_REGISTER_FIELDS: AssetRegisterField[] = [
  'install_date',
  'managing_unit',
  'rated_capacity_kva',
  'maintenance_interval_months',
]

interface CabinetRowDraft {
  rowId: string
  /** Mã tham chiếu (external_ref) do Quản lý nhập, bắt buộc */
  external_ref: string
  cabinet_name: string
  lat: string
  lng: string
  /** Sổ tài sản (không bắt buộc) */
  register: AssetRegisterDraft
}

/** Một kiểu ô nhập cho cả hàng: cùng chiều cao, cùng cỡ chữ, có viền focus. */
const CELL_INPUT_CLASS =
  'w-full h-8 px-2 bg-white dark:bg-slate-950 border border-purple-200 hover:border-purple-300 dark:border-purple-900 rounded-lg text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus-visible:border-purple-500 focus-visible:ring-2 focus-visible:ring-purple-500/30'

/** Nhãn nhỏ đặt ngay trên ô nhập. */
const FIELD_LABEL_CLASS = 'block mb-1 text-[11px] font-medium text-slate-600 dark:text-slate-400'

interface AddCabinetModalProps {
  isOpen: boolean
  onClose: () => void
  onAddCabinet?: (data: CabinetListItem) => void
  onAddCabinets?: (cabinets: CabinetListItem[]) => void
  existingCount: number
  availableSegments?: SegmentListItem[]
  availableCabinets?: CabinetListItem[]
}

export const AddCabinetModal: React.FC<AddCabinetModalProps> = ({
  isOpen,
  onClose,
  onAddCabinet,
  onAddCabinets,
  availableSegments,
  availableCabinets = [],
}) => {
  const dispatch = useDispatch()
  const segmentList = availableSegments || []

  // Map segments from Redux for real GIS line
  const mapSegments = useSelector((state: RootState) => state.map.segments)
  const currentUser = useSelector((state: RootState) => state.auth.user)
  const communes = useSelector((state: RootState) => state.adminCommunes.communes)
  const managerCommuneId =
    currentUser?.communes?.[0]?.commune_id || currentUser?.commune_ids?.[0] || ''

  // Top Section: Segment (Tùy chọn)
  const { isSaving, markSent } = useCloseAfterMutation(onClose)
  const [selectedSegmentId, setSelectedSegmentId] = useState('')

  // Cabinets Rows Draft List
  const [rows, setRows] = useState<CabinetRowDraft[]>([])
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const currentSegment = segmentList.find((s) => s.segment_id === selectedSegmentId)
  const activeCommuneId = currentSegment?.commune_id || managerCommuneId

  // Fetch map layers if empty
  useEffect(() => {
    if (isOpen && (!mapSegments || mapSegments.length === 0)) {
      dispatch(fetchMapLayersRequest())
    }
  }, [isOpen, mapSegments, dispatch])

  // Extract real coordinates of current route
  const segmentCoords = useMemo<[number, number][]>(() => {
    if (!selectedSegmentId) return []

    // 1. PostGIS backend LineString
    const mapSeg = mapSegments.find((s) => s.properties?.segment_id === selectedSegmentId)
    if (mapSeg && mapSeg.geometry?.type === 'LineString' && Array.isArray(mapSeg.geometry.coordinates)) {
      const valid = mapSeg.geometry.coordinates.filter(
        (c) => Array.isArray(c) && c.length === 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])
      ) as [number, number][]
      if (valid.length >= 2) return valid
    }

    // 2. Fallback to geom_wkt
    if (currentSegment && 'geom_wkt' in currentSegment && typeof currentSegment.geom_wkt === 'string') {
      const parsed = parseLineStringWkt(currentSegment.geom_wkt)
      if (parsed.length >= 2) return parsed
    }

    return []
  }, [selectedSegmentId, mapSegments, currentSegment])

  // Tuyến được tô sáng trên bản đồ và lưu làm tuyến đặt tủ; tên và mã tủ do người dùng tự nhập
  const handleSegmentChange = (newSegmentId: string) => {
    setSelectedSegmentId(newSegmentId)
    setErrorMsg(null)
  }

  // Reset when open
  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null)
      setSelectedSegmentId('')
      setRows([])
      setSelectedRowId(null)
    }
  }, [isOpen])

  // Thêm hàng: chỉ có tọa độ khi bấm lên bản đồ, không tự đặt vị trí đoán
  const handleAddRow = useCallback((coords?: { lat: number; lng: number }) => {
    setErrorMsg(null)
    const hasCoords = !!coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)

    const newId = `cab-row-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
    const newDraft: CabinetRowDraft = {
      rowId: newId,
      external_ref: '',
      cabinet_name: '',
      lat: hasCoords ? coords.lat.toFixed(6) : '',
      lng: hasCoords ? coords.lng.toFixed(6) : '',
      register: toAssetRegisterDraft(),
    }

    setRows((prev) => [...prev, newDraft])
    setSelectedRowId(newId)
  }, [])

  const handleDeleteRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId))
    if (selectedRowId === rowId) {
      setSelectedRowId(null)
    }
  }

  const handleUpdateRow = <K extends keyof CabinetRowDraft>(rowId: string, field: K, value: CabinetRowDraft[K]) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r))
    )
  }

  const handleUpdateRegister = (rowId: string, field: AssetRegisterField, value: string) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, register: { ...r.register, [field]: value } } : r))
    )
  }

  // Update coords from map (drag or map click)
  const handleMapUpdateCoords = useCallback((rowId: string, coords: { lat: number; lng: number }) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              lat: coords.lat.toFixed(6),
              lng: coords.lng.toFixed(6),
            }
          : r
      )
    )
  }, [])

  // Map click when no row is selected or user wants to add by map click
  const handleMapClickAdd = useCallback((coords: { lat: number; lng: number }) => {
    if (selectedRowId) {
      // If a row is already selected, update its position to the clicked point
      handleMapUpdateCoords(selectedRowId, coords)
    } else {
      // If no row is selected, add a new row at this clicked location
      handleAddRow(coords)
    }
  }, [selectedRowId, handleMapUpdateCoords, handleAddRow])

  // Submit Handler
  const handleFinalSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (rows.length === 0) {
      setErrorMsg('Vui lòng bấm "Thêm Tủ Điện" hoặc nhấp chuột lên bản đồ để thêm ít nhất một tủ điện!')
      return
    }

    const idSet = new Set<string>()
    const cabinetsToSave: CabinetListItem[] = []
    const resolvedCommuneName =
      currentSegment?.commune_name ||
      currentUser?.communes?.find((c) => c.commune_id === activeCommuneId)?.name ||
      communes.find((c) => c.commune_id === activeCommuneId)?.name ||
      null

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const trimmedName = row.cabinet_name.trim()
      const ref = row.external_ref.trim()

      if (!trimmedName) {
        setErrorMsg(`Hàng #${i + 1}: Tên tủ điện không được để trống!`)
        return
      }

      // Mã tham chiếu bắt buộc và không được trùng (BE chặn trùng trong cùng xã)
      if (!ref) {
        setErrorMsg(`Hàng #${i + 1}: Mã tham chiếu không được để trống!`)
        return
      }

      const key = ref.toLowerCase()
      if (idSet.has(key)) {
        setErrorMsg(`Hàng #${i + 1}: Mã tham chiếu "${ref}" bị trùng với hàng khác trong danh sách.`)
        return
      }
      idSet.add(key)

      const existing = availableCabinets.find(
        (c) =>
          (!activeCommuneId || !c.commune_id || c.commune_id === activeCommuneId) &&
          c.external_ref?.trim().toLowerCase() === key
      )
      if (existing) {
        setErrorMsg(
          `Hàng #${i + 1}: Mã tham chiếu "${ref}" đã dùng cho tủ "${existing.cabinet_name || '-'}". Vui lòng nhập mã khác.`
        )
        return
      }

      const parsedLat = parseFloat(row.lat)
      const parsedLng = parseFloat(row.lng)

      if (isNaN(parsedLat) || isNaN(parsedLng)) {
        setErrorMsg(`Hàng #${i + 1} (${trimmedName}): Chưa có vị trí. Chọn hàng rồi bấm lên bản đồ, hoặc nhập Vĩ độ và Kinh độ.`)
        return
      }

      const parsedRegister = parseAssetRegister(row.register)
      if (parsedRegister.error !== null) {
        setErrorMsg(`Hàng #${i + 1} (${trimmedName}): ${parsedRegister.error}`)
        return
      }

      cabinetsToSave.push({
        ...parsedRegister.values,
        cabinet_id: null,
        external_ref: ref,
        cabinet_name: trimmedName,
        commune_id: activeCommuneId || null,
        commune_name: resolvedCommuneName,
        segment_id: selectedSegmentId || null,
        data_source: 'field',
        location: {
          lat: parsedLat,
          lng: parsedLng,
        },
        feeder_ids: [],
        iot_node_ids: [],
        updated_at: new Date().toISOString(),
      })
    }

    if (onAddCabinets) {
      onAddCabinets(cabinetsToSave)
    } else if (onAddCabinet && cabinetsToSave.length > 0) {
      onAddCabinet(cabinetsToSave[0])
    }

    markSent()
  }

  if (!isOpen) return null

  return (
    <AssetModalFrame widthClass="max-w-6xl">
      <AssetModalHeader
        icon={<Cpu className="w-5 h-5" />}
        accent="purple"
        title="Khai báo danh sách tủ điện điều khiển tuyến"
        subtitle="Thiết lập vị trí tọa độ GIS trực quan và thông tin tủ điện trên tuyến đường"
        onClose={onClose}
      />

      <AssetModalError message={errorMsg} />

      {/* Modal 2-Column Split Body */}
      <form onSubmit={handleFinalSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="p-4 sm:p-5 overflow-y-auto flex-1 text-xs text-slate-800 dark:text-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column (6/12 cols): Route setup & Cabinets list */}
            <div className="lg:col-span-6 flex flex-col space-y-4">
              {/* SECTION 1: TUYẾN ĐƯỜNG ĐẶT TỦ (TÙY CHỌN), ĐỒNG THỜI LỌC BẢN ĐỒ */}
              <div className="p-3.5 bg-purple-50/50 hover:bg-purple-50/70 dark:bg-purple-950/20 dark:hover:bg-purple-950/30 rounded-2xl border border-purple-200/80 hover:border-purple-300 dark:border-purple-900/50 space-y-2.5 shadow-2xs transition-all duration-200">
                <div className="flex items-center justify-between border-b border-purple-200/60 dark:border-purple-900/40 pb-2">
                  <div className="flex items-center gap-2 font-bold text-purple-950 dark:text-purple-200 text-xs">
                    <Route className="w-4 h-4 text-purple-700 dark:text-purple-400 drop-shadow-2xs" />
                    <span>1. Tuyến đường đặt tủ (tùy chọn):</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <select
                    value={selectedSegmentId}
                    onChange={(e) => handleSegmentChange(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl font-bold text-xs cursor-pointer shadow-2xs transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-600 text-slate-900 dark:text-slate-100"
                  >
                    <option value="" className="text-slate-400 font-normal">
                      -- Không gắn tuyến (Xem toàn bộ mạng lưới) --
                    </option>
                    {segmentList.map((seg) => (
                      <option key={seg.segment_id || ''} value={seg.segment_id || ''} className="text-slate-900 dark:text-slate-100">
                        {seg.segment_name} ({seg.external_ref || '-'} • {seg.pole_count || 0} cột)
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                    💡 Tuyến đã chọn được lưu cho các tủ thêm bên dưới, giúp gợi ý tủ khi thêm cột. Vị trí tủ chọn trên bản đồ.
                  </p>
                </div>
              </div>

              {/* SECTION 2: DANH SÁCH TỦ ĐIỆN THUỘC TUYẾN */}
              <div className="space-y-2.5 flex-1 flex flex-col">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-100 text-xs flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                      <span>2. Danh Sách Tủ Điện</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                      {rows.length} tủ điện
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAddRow()}
                    className="px-3 py-1.5 bg-primary hover:bg-primary/90 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-2xs hover:shadow-xs transition-all duration-150 cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Thêm Tủ Điện</span>
                  </button>
                </div>

                {/* Danh sách tủ: mỗi tủ một khối; huy hiệu ⚡A trùng nhãn ghim trên bản đồ */}
                <div className="border border-purple-200/80 dark:border-purple-900/60 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 flex-1 min-h-[180px]">
                  {rows.length === 0 ? (
                    <div className="py-8 px-4 flex flex-col items-center justify-center gap-2 text-center text-slate-400 dark:text-slate-500">
                      <Zap className="w-7 h-7 text-purple-300 dark:text-purple-800 stroke-[1.5]" />
                      <p className="font-medium text-xs">Chưa có tủ điện nào trong danh sách.</p>
                      <p className="text-[11px] text-slate-400">
                        Bấm <strong className="text-purple-600 font-bold">"Thêm Tủ Điện"</strong> hoặc bấm lên bản đồ bên phải để thêm tủ.
                      </p>
                    </div>
                  ) : (
                    <ul className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {rows.map((row, index) => {
                        const isSelected = row.rowId === selectedRowId
                        const letter = String.fromCharCode(65 + (index % 26))
                        const fieldId = (name: string) => `cab-${row.rowId}-${name}`
                        return (
                          <li
                            key={row.rowId}
                            onClick={() => setSelectedRowId(row.rowId)}
                            className={`relative flex items-start gap-3 p-3 cursor-pointer transition-colors duration-100 ${
                              isSelected
                                ? 'bg-purple-50 dark:bg-purple-950/30'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            {isSelected && (
                              <span aria-hidden="true" className="absolute left-0 inset-y-0 w-0.5 bg-purple-600" />
                            )}
                            <span
                              aria-hidden="true"
                              className={`mt-[22px] shrink-0 inline-flex items-center justify-center h-8 min-w-10 px-1.5 rounded-lg text-[11px] font-bold ${
                                isSelected
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-200'
                              }`}
                            >
                              ⚡{letter}
                            </span>

                            <div className="flex-1 min-w-0 space-y-2">
                              <div>
                                <label htmlFor={fieldId('name')} className={FIELD_LABEL_CLASS}>
                                  Tên tủ điện <span className="text-rose-500">*</span>
                                </label>
                                <input
                                  id={fieldId('name')}
                                  type="text"
                                  value={row.cabinet_name}
                                  maxLength={256}
                                  aria-label={`Tên tủ điện hàng ${index + 1}`}
                                  onFocus={() => setSelectedRowId(row.rowId)}
                                  onChange={(e) => handleUpdateRow(row.rowId, 'cabinet_name', e.target.value)}
                                  placeholder="Ví dụ: Tủ 3 - Nguyễn Xiển"
                                  className={CELL_INPUT_CLASS}
                                />
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                <div className="min-w-0">
                                  <label htmlFor={fieldId('ref')} className={FIELD_LABEL_CLASS}>
                                    Mã tham chiếu <span className="text-rose-500">*</span>
                                  </label>
                                  <input
                                    id={fieldId('ref')}
                                    type="text"
                                    value={row.external_ref}
                                    maxLength={64}
                                    aria-label={`Mã tham chiếu hàng ${index + 1}`}
                                    onFocus={() => setSelectedRowId(row.rowId)}
                                    onChange={(e) => handleUpdateRow(row.rowId, 'external_ref', e.target.value)}
                                    placeholder="VD: CAB-01"
                                    className={CELL_INPUT_CLASS}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <label htmlFor={fieldId('lat')} className={FIELD_LABEL_CLASS}>
                                    Vĩ độ
                                  </label>
                                  <input
                                    id={fieldId('lat')}
                                    type="text"
                                    inputMode="decimal"
                                    value={row.lat}
                                    placeholder="Bấm bản đồ"
                                    aria-label={`Vĩ độ hàng ${index + 1}`}
                                    onFocus={() => setSelectedRowId(row.rowId)}
                                    onChange={(e) => handleUpdateRow(row.rowId, 'lat', e.target.value)}
                                    className={`${CELL_INPUT_CLASS} tabular-nums`}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <label htmlFor={fieldId('lng')} className={FIELD_LABEL_CLASS}>
                                    Kinh độ
                                  </label>
                                  <input
                                    id={fieldId('lng')}
                                    type="text"
                                    inputMode="decimal"
                                    value={row.lng}
                                    placeholder="Bấm bản đồ"
                                    aria-label={`Kinh độ hàng ${index + 1}`}
                                    onFocus={() => setSelectedRowId(row.rowId)}
                                    onChange={(e) => handleUpdateRow(row.rowId, 'lng', e.target.value)}
                                    className={`${CELL_INPUT_CLASS} tabular-nums`}
                                  />
                                </div>
                              </div>
                              <AssetRegisterFields
                                fields={CABINET_REGISTER_FIELDS}
                                value={row.register}
                                onChange={(field, value) => handleUpdateRegister(row.rowId, field, value)}
                                onFocus={() => setSelectedRowId(row.rowId)}
                                idPrefix={fieldId('register')}
                                inputClassName={CELL_INPUT_CLASS}
                                labelClassName={FIELD_LABEL_CLASS}
                              />
                            </div>

                            <button
                              type="button"
                              aria-label={`Xóa hàng ${index + 1}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDeleteRow(row.rowId)
                              }}
                              className="mt-[22px] shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>

                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2">
                  <HelpCircle className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Mẹo:</strong> Chọn một tủ rồi bấm lên bản đồ để đặt vị trí, hoặc kéo ghim ⚡ của tủ đó. Chưa chọn tủ nào thì bấm lên bản đồ sẽ thêm tủ mới.
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column (6/12 cols): Interactive GIS Map */}
            <div className="lg:col-span-6 flex flex-col space-y-2 min-h-[380px] lg:min-h-0">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-100 text-xs flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span>Vị Trí Tủ Điện Trên Bản Đồ Vệ Tinh (GIS)</span>
                </span>
                {selectedRowId ? (
                  <span className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 animate-pulse">
                    Đang chọn: {rows.find((r) => r.rowId === selectedRowId)?.cabinet_name || '-'}
                  </span>
                ) : null}
              </div>

              <div className="flex-1 rounded-2xl overflow-hidden border border-purple-200 dark:border-purple-900/60 shadow-inner flex flex-col min-h-[380px]">
                <AddCabinetMap
                  segmentCoords={segmentCoords}
                  existingCabinets={availableCabinets}
                  rows={rows}
                  selectedRowId={selectedRowId}
                  communeId={activeCommuneId}
                  onSelectRow={setSelectedRowId}
                  onUpdateCoords={handleMapUpdateCoords}
                  onMapClickAdd={handleMapClickAdd}
                />
              </div>
            </div>
          </div>

          <AssetModalFooter
            onCancel={onClose}
            submitLabel={isSaving ? 'Đang lưu…' : `Lưu danh sách tủ (${rows.length})`}
            loading={isSaving}
            submitIcon={<CheckCircle2 className="w-4 h-4" />}
            disabled={rows.length === 0}
          />
        </form>
    </AssetModalFrame>
  )
}
