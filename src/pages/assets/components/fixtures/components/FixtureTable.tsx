import { MOBILE_ASSET_TABLE, MOBILE_ASSET_WRAP } from '../../../../../utils/ui/mobileTable'
import React from 'react'
import { RowActions } from '../../common/RowActions'
import { Archive, CheckCircle2, AlertCircle, Boxes, Lightbulb, PackageMinus } from 'lucide-react'
import type { ManagedFixture } from '../../../../../hooks/assets/useAssetData'
import type { PoleListItem } from '../../../../../types/assets/poles'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'
import { FixtureTableSkeleton } from './FixtureTableSkeleton'
import { isNoWarranty } from '../../../../../utils/assets/fixtureWarranty'

interface FixtureTableProps {
  fixtures: ManagedFixture[]
  poles: PoleListItem[]
  /** Để ghi tên / mã hiển thị của tuyến; `pole.segment_id` là mã nội bộ, không đưa thẳng ra màn hình. */
  segments?: SegmentListItem[]
  flashingFixtureCode?: string
  isLoading?: boolean
  onViewDetail?: (fixture: ManagedFixture) => void
  onEditFixture: (fixture: ManagedFixture) => void
  onRetireFixture?: (fixture: ManagedFixture) => void
  onSelectPole?: (poleCode: string) => void
}

export const FixtureTable: React.FC<FixtureTableProps> = ({
  fixtures,
  poles,
  segments = [],
  flashingFixtureCode,
  isLoading = false,
  onViewDetail,
  onEditFixture,
  onRetireFixture,
  onSelectPole,
}) => {
  const segmentLabel = (segmentId: string) => {
    const seg = findByIdOrRef(segments, (s) => s.segment_id, segmentId)
    return seg?.segment_name || (seg?.external_ref ? `Tuyến ${seg.external_ref}` : 'Tuyến chưa rõ')
  }

  // Pre-build pole map by external_ref for metadata lookup
  const poleMap = React.useMemo(() => {
    const map = new Map<string, PoleListItem>()
    poles.forEach((p) => {
      if (p.external_ref) map.set(p.external_ref.toLowerCase(), p)
    })
    return map
  }, [poles])

  // Scroll to active flashing fixture row smoothly
  React.useEffect(() => {
    if (flashingFixtureCode) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`fixture-row-${flashingFixtureCode.toLowerCase()}`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [flashingFixtureCode])

  const getWattBadge = (watt: number) => {
    if (watt <= 60) {
      return 'bg-amber-50 text-amber-700 border-amber-200'
    } else if (watt <= 100) {
      return 'bg-blue-50 text-blue-700 border-blue-200'
    } else if (watt <= 120) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    } else {
      return 'bg-purple-50 text-purple-700 border-purple-200'
    }
  }

  return (
    // @container: ẩn dần cột ít quan trọng theo bề rộng khung bảng (đổi cả khi thu gọn sidebar), xem đủ trong modal chi tiết.
    // Ngưỡng đo với mã cột dài (KS-20260928-222537): đủ cột ~1274px, bỏ Ngày tháo dỡ ~1173px, bỏ thêm Loại đèn ~1027px.
    <div className={`@container w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs ${MOBILE_ASSET_WRAP}`}>
      <table className={`w-full text-left text-xs border-collapse ${MOBILE_ASSET_TABLE}`}>
        <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 sticky top-0 z-10 select-none">
          <tr>
            <th className="py-3 px-3.5">Mã bộ đèn</th>
            <th className="py-3 px-3.5">Cột lắp đặt</th>
            <th className="py-3 px-3.5">Tuyến đường</th>
            <th className="py-3 px-3.5 text-center">Số bóng / bộ</th>
            <th className="py-3 px-3.5 text-center">Công suất</th>
            <th className="py-3 px-3.5 hidden @min-[1180px]:table-cell">Loại đèn / nguồn</th>
            <th className="py-3 px-3.5 hidden @min-[1030px]:table-cell">Ngày lắp đặt</th>
            <th className="py-3 px-3.5 hidden @min-[1030px]:table-cell">Hạn bảo hành</th>
            {/* Ẩn đầu tiên: ngày tháo dỡ đã có trong badge "Tháo dỡ (…)" ở cột Trạng thái */}
            <th className="py-3 px-3.5 hidden @min-[1280px]:table-cell">Ngày tháo dỡ</th>
            <th className="py-3 px-3.5 text-center">Trạng thái</th>
            <th className="py-3 px-3.5 text-center w-24 sticky right-0 bg-slate-50 shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.15)]">Thao tác</th>
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100 text-slate-700">
          {isLoading ? (
            <FixtureTableSkeleton rowCount={8} />
          ) : fixtures.length === 0 ? (
            <tr>
              <td colSpan={11} className="py-12 text-center text-slate-400">
                <AlertCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="font-medium text-slate-500">Không tìm thấy bộ đèn nào phù hợp</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Thử thay đổi bộ lọc hoặc thêm bộ đèn mới</p>
              </td>
            </tr>
          ) : (
            fixtures.map((fixture, idx) => {
              const pole = fixture.pole_external_ref ? poleMap.get(fixture.pole_external_ref.toLowerCase()) : undefined
              const poleExternal = fixture.pole_external_ref || 'Chưa gán'
              const isRetired = Boolean(fixture.removed_date)
              const fixtureId = fixture.fixture_id || ''
              const isFlashing = Boolean(flashingFixtureCode && fixtureId && fixtureId.toLowerCase() === flashingFixtureCode.toLowerCase())

              return (
                <tr
                  key={fixtureId || fixture.pole_external_ref || idx}
                  id={fixtureId ? `fixture-row-${fixtureId.toLowerCase()}` : undefined}
                  className={`hover:bg-slate-50/80 transition-colors ${
                    isRetired ? 'bg-slate-50/50 opacity-75' : ''
                  } ${isFlashing ? 'animate-row-flash' : ''}`}
                >
                  {/* Mã bóng */}
                  <td className="max-md:col-span-2 max-md:text-[15px]! py-2.5 px-3.5 font-mono font-semibold text-slate-900">
                    {fixtureId || <span className="text-slate-400 font-normal italic">Chưa đặt</span>}
                    {(fixture.lamp_code || fixture.manufacturer || fixture.lamp_model) && (
                      <div className="font-sans text-[10.5px] font-medium text-slate-500 mt-0.5 leading-snug">
                        {fixture.lamp_code && (
                          <span className="font-mono text-slate-700" title="Mã đèn trên tem">
                            {fixture.lamp_code}
                          </span>
                        )}
                        {fixture.lamp_code && (fixture.manufacturer || fixture.lamp_model) && ' · '}
                        {[fixture.manufacturer, fixture.lamp_model].filter(Boolean).join(' ')}
                      </div>
                    )}
                  </td>

                  {/* Cột điện gắn bóng */}
                  <td data-label="Cột lắp đặt" className="py-2.5 px-3.5">
                    {fixture.pole_external_ref ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (onSelectPole && fixture.pole_external_ref) {
                            onSelectPole(fixture.pole_external_ref)
                          }
                        }}
                        className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 font-semibold shadow-2xs hover:border-blue-400 hover:bg-blue-100/80 active:scale-95 transition group"
                        title={`Cột điện: ${fixture.pole_external_ref} — Bấm để chuyển sang tab Cột điện`}
                      >
                        <Boxes className="w-3.5 h-3.5 text-blue-500 shrink-0 group-hover:scale-110 transition" />
                        <span className="font-bold font-mono text-xs">{fixture.pole_external_ref}</span>
                      </button>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500 font-normal italic text-xs">Chưa gán</span>
                    )}
                  </td>

                  {/* Tuyến đường (Lookup từ cột) */}
                  <td data-label="Tuyến đường" className="py-2.5 px-3.5">
                    <span className="text-slate-800 font-medium truncate block max-w-[160px]">
                      {pole?.segment_id ? (
                        <span>{segmentLabel(pole.segment_id)}</span>
                      ) : (
                        <span className="text-slate-400 italic">Theo cột {poleExternal || ''}</span>
                      )}
                    </span>
                  </td>

                  {/* Số lượng bóng */}
                  <td data-label="Số bóng / bộ" className="py-2.5 px-3.5 text-center">
                    {(() => {
                      const count = fixture.lamp_count || 1
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                            count > 1
                              ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                          }`}
                          title={`Bộ đèn gồm ${count} bóng`}
                        >
                          <Lightbulb className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                          <span>{count} bóng</span>
                        </span>
                      )
                    })()}
                  </td>

                  {/* Công suất */}
                  <td data-label="Công suất" className="py-2.5 px-3.5 text-center">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getWattBadge(
                        fixture.lamp_watt
                      )}`}
                    >
                      {fixture.lamp_watt} W
                    </span>
                    {(fixture.lamp_count || 1) > 1 && (
                      <div className="text-[10px] text-amber-700 font-bold mt-0.5" title="Tổng công suất trên cột">
                        Tổng: {fixture.lamp_watt * (fixture.lamp_count || 1)} W
                      </div>
                    )}
                  </td>

                  {/* Loại bóng & Nguồn */}
                  <td data-label="Loại đèn / nguồn" className="py-2.5 px-3.5 hidden @min-[1180px]:table-cell">
                    <div className="font-medium text-slate-800">
                      {fixture.fixture_type === 'led_road_lamp' ? 'Đèn LED đường phố' : fixture.fixture_type}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Nguồn: {fixture.power_source === 'grid' ? 'Điện lưới' : '-'}
                    </div>
                  </td>

                  {/* Ngày lắp đặt */}
                  <td data-label="Ngày lắp đặt" className="py-2.5 px-3.5 font-mono text-[11px] text-slate-600 hidden @min-[1030px]:table-cell">
                    {fixture.install_date || '—'}
                  </td>

                  {/* Hạn bảo hành */}
                  <td data-label="Hạn bảo hành" className="py-2.5 px-3.5 font-mono text-[11px] text-slate-600 hidden @min-[1030px]:table-cell">
                    {isNoWarranty(fixture) ? (
                      <span className="font-sans font-semibold text-slate-500">Không bảo hành</span>
                    ) : (
                      fixture.warranty_expiry || '—'
                    )}
                  </td>

                  {/* Ngày tháo dỡ */}
                  <td data-label="Ngày tháo dỡ" className="py-2.5 px-3.5 font-mono text-[11px] text-slate-600 hidden @min-[1280px]:table-cell">
                    {fixture.removed_date || '—'}
                  </td>

                  {/* Trạng thái (null = Đang hoạt động, có ngày = Đã tháo dỡ) */}
                  <td data-label="Trạng thái" className="py-2.5 px-3.5 text-center">
                    {!isRetired ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>Hoạt động</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
                        <Archive className="w-3 h-3 text-slate-500" />
                        <span>Tháo dỡ ({fixture.removed_date})</span>
                      </span>
                    )}
                  </td>

                  {/* Thao tác: ghim bên phải để không bị cuộn khuất khi bảng rộng hơn khung; nền đặc vì ô sticky đè lên nội dung cuộn bên dưới (màu hover ở index.css) */}
                  <td
                    className={`max-md:col-span-2 max-md:static! max-md:w-full max-md:shadow-none max-md:[&>div]:justify-end py-2.5 px-3.5 text-center sticky right-0 shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.15)] ${
                      isRetired ? 'bg-slate-50' : 'bg-white'
                    }`}
                  >
                    <RowActions
                      viewLabel="Xem chi tiết bộ đèn"
                      editLabel="Chỉnh sửa thông số"
                      onView={onViewDetail ? () => onViewDetail(fixture) : undefined}
                      onEdit={() => onEditFixture(fixture)}
                      align="center"
                      menuItems={
    !isRetired && onRetireFixture
      ? [{ key: 'retire', label: 'Tháo dỡ bộ đèn', icon: <PackageMinus />, danger: true, onClick: () => onRetireFixture(fixture) }]
      : []
  }
                    />
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
