import { MOBILE_ASSET_TABLE, MOBILE_ASSET_WRAP } from '../../../../../utils/ui/mobileTable'
import { useShowCommune } from '../../../../../hooks/useShowCommune'
import React from 'react'
import { RowActions } from '../../common/RowActions'
import { Trash2, Database } from 'lucide-react'
import type { SegmentListItem } from '../../../../../types/assets/segments'
import { SegmentTableSkeleton } from './SegmentTableSkeleton'
import { formatFriendlyCommuneName } from '../../../../../utils/assets/communeUtils'
import { getDataSourceDisplayName } from '../../../../../constants/enums'

export interface SegmentTableProps {
  segments: SegmentListItem[]
  isLoading?: boolean
  onViewDetail: (segment: SegmentListItem) => void
  onEdit: (segment: SegmentListItem) => void
  onDelete?: (segment: SegmentListItem) => void
  onDraw?: (segment: SegmentListItem) => void
  drawableSegmentIds?: ReadonlySet<string>
}

export const SegmentTable: React.FC<SegmentTableProps> = ({
  segments,
  isLoading = false,
  onViewDetail,
  onEdit,
  onDelete,
  onDraw,
  drawableSegmentIds,
}) => {
  const showCommune = useShowCommune()
  return (
    <div className={`ops-rise bg-white dark:bg-slate-900 rounded-[20px] shadow-ops overflow-hidden ${MOBILE_ASSET_WRAP}`}>
      <div className="overflow-x-auto">
        <table className={`w-full text-left text-xs ${MOBILE_ASSET_TABLE}`}>
          <thead className="bg-[#f8fafc] dark:bg-slate-950/80 text-slate-500 dark:text-slate-200 font-semibold border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="p-3.5">Mã tuyến</th>
              <th className="p-3.5">Tên tuyến đường</th>
              <th className="p-3.5">Cấp đường</th>
              <th className="p-3.5">Chiều dài (m)</th>
              <th className="p-3.5">Số cột chiếu sáng</th>
              {showCommune && <th className="p-3.5">Địa bàn</th>}
              <th className="p-3.5">Nguồn dữ liệu</th>
              <th className="p-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
            {isLoading ? (
              <SegmentTableSkeleton rowCount={8} />
            ) : segments.length === 0 ? (
              <tr>
                <td colSpan={showCommune ? 8 : 7} className="p-8 text-center text-slate-400 dark:text-slate-400 text-xs">
                  Không tìm thấy tuyến đường nào phù hợp với bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              segments.map((seg) => (
                <tr key={seg.external_ref || seg.segment_id || Math.random()} className="hover:bg-teal-50/40 dark:hover:bg-slate-800/80 hover:shadow-[inset_3px_0_0_var(--color-blue-600)] transition-all">
                  <td className="max-md:order-[-1] max-md:col-span-2 max-md:-mt-1.5 max-md:text-slate-500! max-md:font-medium! p-3.5 font-bold font-mono text-slate-900 dark:text-white">
                    {seg.external_ref || seg.segment_id}
                  </td>
                  <td className="max-md:order-[-2] max-md:col-span-2 max-md:text-[15px]! p-3.5 font-bold text-slate-900 dark:text-white max-w-60 truncate">
                    {seg.segment_name}
                  </td>
                  <td data-label="Cấp đường" className="p-3.5">
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                        seg.road_class === 'inter_commune'
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300 border-blue-200 dark:border-blue-800/60'
                          : seg.road_class === 'inter_village'
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {seg.road_class === 'inter_commune'
                        ? 'Đường liên xã'
                        : seg.road_class === 'inter_village'
                        ? 'Đường liên thôn'
                        : 'Đường ngõ xóm'}
                    </span>
                  </td>
                  <td data-label="Chiều dài (m)" className="p-3.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {seg.has_geometry && seg.length_m
                      ? `${seg.length_m.toLocaleString()} m (${(seg.length_m / 1000).toFixed(1)} km)`
                      : '-'}
                    {!seg.has_geometry && seg.segment_id && drawableSegmentIds?.has(seg.segment_id) && (
                      <div className="mt-1 flex items-center gap-2 font-sans">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                          Đủ GPS, chưa vẽ hình
                        </span>
                        {onDraw && (
                          <button
                            type="button"
                            onClick={() => onDraw(seg)}
                            className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-600 text-white hover:bg-blue-700"
                          >
                            Vẽ tuyến
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                  <td data-label="Số cột chiếu sáng" className="p-3.5 font-bold text-slate-800 dark:text-slate-200 font-mono">
                    {seg.pole_count} cột
                  </td>
                  {showCommune && (
                    <td data-label="Địa bàn" className="p-3.5 text-slate-600 dark:text-slate-300 font-medium">
                      {formatFriendlyCommuneName(seg.commune_name, seg.commune_id)}
                    </td>
                  )}
                  <td data-label="Nguồn dữ liệu" className="p-3.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-sky-300 border border-blue-200/60 dark:border-blue-800/60 whitespace-nowrap">
                      <Database className="w-3 h-3 text-blue-500 shrink-0" />
                      <span>{getDataSourceDisplayName(seg.data_source)}</span>
                    </span>
                  </td>
                  <td className="max-md:col-span-2 max-md:static! max-md:w-full max-md:shadow-none max-md:[&>div]:justify-end p-3.5 text-right whitespace-nowrap">
                    <RowActions
                      viewLabel="Xem chi tiết tuyến đường"
                      editLabel="Chỉnh sửa tuyến đường"
                      onView={() => onViewDetail(seg)}
                      onEdit={() => onEdit(seg)}
                      menuItems={onDelete ? [{ key: 'delete', label: 'Xóa tuyến đường', icon: <Trash2 />, danger: true, onClick: () => onDelete?.(seg) }] : []}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
