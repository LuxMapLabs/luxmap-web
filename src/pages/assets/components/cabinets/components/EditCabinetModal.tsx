import React, { useState, useEffect, useMemo } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { Zap, CheckCircle2, MapPin, Route } from 'lucide-react'
import { AssetModalFrame, AssetModalHeader, AssetModalFooter, AssetModalError } from '../../common/AssetModal'
import type { RootState } from '../../../../../redux/rootReducer'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import type { DataSource } from '../../../../../types/common/enums'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import { parseLineStringWkt } from '../../../../../utils/gis-map/routeUtils'
import { fetchMapLayersRequest } from '../../../../../feature/map/mapSlice'
import { EditCabinetMap } from './EditCabinetMap'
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

export interface EditCabinetModalProps {
  isOpen: boolean
  cabinet: CabinetListItem | null
  availableSegments?: SegmentListItem[]
  availableCabinets?: CabinetListItem[]
  onClose: () => void
  onSave: (updated: CabinetListItem) => void
}

const EditCabinetModalInner: React.FC<EditCabinetModalProps & { cabinet: CabinetListItem }> = ({
  cabinet,
  availableSegments = [],
  availableCabinets = [],
  onClose,
  onSave,
}) => {
  const dispatch = useDispatch()
  const mapSegments = useSelector((state: RootState) => state.map.segments)
  const currentUser = useSelector((state: RootState) => state.auth.user)
  const activeCommuneId =
    cabinet.commune_id ||
    currentUser?.communes?.[0]?.commune_id ||
    currentUser?.commune_ids?.[0] ||
    ''

  // Fetch map layers nếu chưa có dữ liệu GIS
  useEffect(() => {
    if (!mapSegments || mapSegments.length === 0) {
      dispatch(fetchMapLayersRequest())
    }
  }, [mapSegments, dispatch])

  const { isSaving, markSent } = useCloseAfterMutation(onClose)
  const [cabinetName, setCabinetName] = useState(() => cabinet.cabinet_name || '')
  const [externalRef, setExternalRef] = useState(() => cabinet.external_ref || '')
  // Tủ chưa định vị thì để trống, không điền tọa độ đoán
  const [lat, setLat] = useState(() => (cabinet.location?.lat ? String(cabinet.location.lat) : ''))
  const [lng, setLng] = useState(() => (cabinet.location?.lng ? String(cabinet.location.lng) : ''))
  const [dataSource, setDataSource] = useState<DataSource>(() => cabinet.data_source || 'field')
  const [register, setRegister] = useState<AssetRegisterDraft>(() => toAssetRegisterDraft(cabinet))
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [selectedSegmentId, setSelectedSegmentId] = useState<string>(() => cabinet.segment_id || '')

  useEffect(() => {
    if (cabinet) {
      setCabinetName(cabinet.cabinet_name || '')
      setExternalRef(cabinet.external_ref || '')
      if (cabinet.location?.lat) setLat(String(cabinet.location.lat))
      if (cabinet.location?.lng) setLng(String(cabinet.location.lng))
      setDataSource(cabinet.data_source || 'field')
      setRegister(toAssetRegisterDraft(cabinet))
      setSelectedSegmentId(cabinet.segment_id || '')
      setErrorMsg(null)
    }
  }, [cabinet])

  // Trích xuất tọa độ của tuyến đường đang chọn để highlight trên bản đồ
  const segmentCoords = useMemo<[number, number][]>(() => {
    if (!selectedSegmentId) return []

    // 1. LineString từ mapSegments PostGIS
    const mapSeg = mapSegments?.find((s) => s.properties?.segment_id === selectedSegmentId)
    if (
      mapSeg &&
      mapSeg.geometry?.type === 'LineString' &&
      Array.isArray(mapSeg.geometry.coordinates)
    ) {
      return mapSeg.geometry.coordinates as [number, number][]
    }

    // 2. LineString từ geom_wkt
    const found = availableSegments.find((s) => s.segment_id === selectedSegmentId)
    if (found && 'geom_wkt' in found && typeof found.geom_wkt === 'string') {
      const parsed = parseLineStringWkt(found.geom_wkt)
      if (parsed.length >= 2) return parsed
    }

    return []
  }, [selectedSegmentId, availableSegments, mapSegments])

  // NaN = chưa có vị trí: bản đồ tự lấy giữa xã làm tâm
  const parsedLat = parseFloat(lat)
  const parsedLng = parseFloat(lng)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    const trimmedName = cabinetName.trim()
    if (!trimmedName) {
      setErrorMsg('Vui lòng nhập tên tủ điện!')
      return
    }

    const trimmedRef = externalRef.trim()
    if (!trimmedRef) {
      setErrorMsg('Vui lòng nhập mã tủ điện!')
      return
    }

    // Backend luôn cần vị trí tủ: chưa có thì bắt chọn, không tự điền
    if (!lat.trim() || !lng.trim()) {
      setErrorMsg('Tủ chưa có vị trí. Kéo ghim hoặc bấm lên bản đồ để đặt vị trí tủ.')
      return
    }
    const nLat = parseFloat(lat.trim())
    const nLng = parseFloat(lng.trim())
    if (isNaN(nLat) || isNaN(nLng)) {
      setErrorMsg('Tọa độ GIS không hợp lệ! Vui lòng nhập số thực cho Vĩ độ và Kinh độ.')
      return
    }
    if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) {
      setErrorMsg('Tọa độ vượt quá phạm vi địa lý hợp lệ (Vĩ độ: -90..90, Kinh độ: -180..180)!')
      return
    }

    const parsedRegister = parseAssetRegister(register)
    if (parsedRegister.error !== null) {
      setErrorMsg(parsedRegister.error)
      return
    }

    const updated: CabinetListItem = {
      ...cabinet,
      ...parsedRegister.values,
      cabinet_name: trimmedName,
      external_ref: trimmedRef,
      commune_id: activeCommuneId || null,
      commune_name: cabinet.commune_name || currentUser?.communes?.[0]?.name || null,
      data_source: dataSource,
      segment_id: selectedSegmentId || null,
      location: {
        lat: nLat,
        lng: nLng,
      },
      updated_at: new Date().toISOString(),
    }

    onSave(updated)
    markSent()
  }

  return (
    <AssetModalFrame widthClass="max-w-6xl">
      <AssetModalHeader
        icon={<Zap className="w-5 h-5" />}
        accent="purple"
        title={`Chỉnh sửa tủ điện: ${cabinet.external_ref || '-'}`}
        subtitle={cabinet.cabinet_name || undefined}
        onClose={onClose}
      />

      <AssetModalError message={errorMsg} />

      {/* Main Content - 2 Columns (Form trái + Map phải) */}
      <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 max-md:block overflow-y-auto md:overflow-hidden">
            
            {/* CỘT TRÁI (~40%): THÔNG SỐ TỦ ĐIỆN & TỌA ĐỘ */}
            <div className="md:col-span-5 p-6 space-y-4 text-xs text-slate-800 dark:text-slate-200 overflow-y-auto border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div className="space-y-4">
                {/* Tên tủ điện */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300 text-xs">
                    Tên tủ điện <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    value={cabinetName}
                    onChange={(e) => setCabinetName(e.target.value)}
                    placeholder="Nhập tên tủ điện (VD: Tủ A - Hương lộ 2)"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-600 shadow-2xs"
                  />
                </div>

                {/* Tuyến đường đặt tủ (tùy chọn), đồng thời lọc bản đồ */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300 text-xs flex items-center gap-1.5">
                    <Route className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Tuyến đường đặt tủ (tùy chọn):</span>
                  </label>
                  <select
                    value={selectedSegmentId}
                    onChange={(e) => setSelectedSegmentId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-600 shadow-2xs cursor-pointer"
                  >
                    <option value="">-- Không gắn tuyến (Xem toàn bộ mạng lưới) --</option>
                    {availableSegments.map((seg) => (
                      <option key={seg.segment_id} value={seg.segment_id || ''}>
                        {seg.segment_name} ({seg.external_ref || '-'})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 italic">
                    💡 Được lưu cho tủ này, giúp gợi ý tủ khi thêm cột trên tuyến.
                  </p>
                </div>

                {/* Mã tham chiếu thực địa (External Ref) */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300 text-xs">
                    Mã tham chiếu <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    value={externalRef}
                    onChange={(e) => setExternalRef(e.target.value)}
                    placeholder="VD: CAB-TL8-A hoặc số hiệu sơn trên vỏ tủ"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-600 font-mono shadow-2xs"
                  />
                  <p className="text-[11px] text-slate-400 italic">
                    Mã quản lý do địa phương hoặc cán bộ hiện trường sơn thực tế trên tủ.
                  </p>
                </div>

                {/* Tọa độ vị trí GIS (WGS-84) */}
                <div className="space-y-1.5 p-3.5 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/60 dark:border-purple-900/40 rounded-2xl">
                  <label className="font-bold text-purple-900 dark:text-purple-300 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                      <span>Tọa độ vị trí GIS (WGS-84):</span>
                    </span>
                    <span className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold">
                      (Tự động cập nhật)
                    </span>
                  </label>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                        Vĩ độ (Lat):
                      </span>
                      <input
                        type="text"
                        value={lat}
                        onChange={(e) => setLat(e.target.value)}
                        placeholder="VD: 10.975210"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                        Kinh độ (Lng):
                      </span>
                      <input
                        type="text"
                        value={lng}
                        onChange={(e) => setLng(e.target.value)}
                        placeholder="VD: 106.491234"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-600"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-purple-700 dark:text-purple-300/80 pt-1 flex items-center gap-1">
                    <span>💡 Kéo ghim ⚡ hoặc nhấp chuột lên bản đồ vệ tinh bên phải để đổi vị trí.</span>
                  </p>
                </div>

                {/* Sổ tài sản: ngày lắp, đơn vị, công suất, chu kỳ bảo dưỡng (không bắt buộc) */}
                <div className="space-y-2 p-3.5 bg-cyan-50/40 dark:bg-cyan-950/10 border border-cyan-200/70 dark:border-cyan-900/50 rounded-2xl">
                  <p className="font-bold text-slate-700 dark:text-slate-300 text-xs">Thông tin quản lý & bảo dưỡng:</p>
                  <AssetRegisterFields
                    fields={CABINET_REGISTER_FIELDS}
                    value={register}
                    onChange={(field, value) => setRegister((prev) => ({ ...prev, [field]: value }))}
                    idPrefix={`edit-cabinet-${cabinet.cabinet_id || 'new'}`}
                    labelClassName="block mb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                    inputClassName="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-600"
                  />
                  <p className="text-[11px] text-slate-400 italic">
                    Để trống nếu chưa biết. Có chu kỳ bảo dưỡng thì hệ thống mới tính được hạn kế tiếp.
                  </p>
                </div>

                {/* Readonly Specs Box */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-1.5 text-slate-600 dark:text-slate-300 text-xs">
                  <div className="flex justify-between">
                    <strong>Số mạch nguồn:</strong>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {cabinet.feeder_ids?.length || 0} mạch xuất tuyến
                    </span>
                  </div>
                </div>
              </div>

            </div>

            {/* CỘT PHẢI (~60%): BẢN ĐỒ VỆ TINH GIS ĐỊNH VỊ */}
            <div className="md:col-span-7 h-[380px] md:h-full relative overflow-hidden bg-blue-50">
              <EditCabinetMap
                key={cabinet?.cabinet_id || cabinet?.external_ref || 'edit-cabinet-map'}
                lat={parsedLat}
                lng={parsedLng}
                currentCabinetId={cabinet?.cabinet_id}
                currentExternalRef={cabinet?.external_ref}
                communeId={activeCommuneId}
                activeSegmentId={selectedSegmentId}
                availableSegments={availableSegments}
                segmentCoords={segmentCoords}
                otherCabinets={availableCabinets}
                onChangeCoords={({ lat: newLat, lng: newLng }) => {
                  setLat(newLat.toFixed(6))
                  setLng(newLng.toFixed(6))
                }}
              />
            </div>

          </div>

          <AssetModalFooter
            onCancel={onClose}
            submitLabel={isSaving ? 'Đang lưu…' : 'Lưu thay đổi'}
            loading={isSaving}
            submitIcon={<CheckCircle2 className="w-4 h-4" />}
          />
        </form>
    </AssetModalFrame>
  )
}

export const EditCabinetModal: React.FC<EditCabinetModalProps> = (props) => {
  if (!props.isOpen || !props.cabinet) return null
  return (
    <EditCabinetModalInner
      key={props.cabinet.cabinet_id || props.cabinet.external_ref || 'edit-cabinet-dialog'}
      {...props}
      cabinet={props.cabinet}
    />
  )
}
