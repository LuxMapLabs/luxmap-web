import { MOBILE_ASSET_TABLE, MOBILE_ASSET_WRAP } from '../../../../../utils/ui/mobileTable'
import { useShowCommune } from '../../../../../hooks/useShowCommune'
import React from 'react'
import { RowActions } from '../../common/RowActions'
import { Trash2, Zap, AlertCircle, MapPin, Cable, History, Cpu } from 'lucide-react'
import type { FeederListItem } from '../../../../../types/assets/feeders'
import type { CabinetListItem } from '../../../../../types/assets/cabinets'
import { formatFriendlyCommuneName } from '../../../../../utils/assets/communeUtils'
import { findByIdOrRef } from '../../../../../utils/assets/findByIdOrRef'

export interface FeederTableProps {
  feeders: FeederListItem[]
  /** Để hiện mã tủ (external_ref) thay vì mã nội bộ */
  cabinets?: CabinetListItem[]
  isLoading?: boolean
  isFiltered?: boolean
  flashingFeederId?: string
  onViewDetail: (feeder: FeederListItem) => void
  onEdit: (feeder: FeederListItem) => void
  onDelete: (feeder: FeederListItem) => void
  onViewHistory?: (feeder: FeederListItem) => void
}

export const FeederTable: React.FC<FeederTableProps> = ({
  feeders,
  cabinets = [],
  isLoading = false,
  isFiltered = false,
  flashingFeederId,
  onViewDetail,
  onEdit,
  onDelete,
  onViewHistory,
}) => {
  const showCommune = useShowCommune()
  const flashingFeeder = findByIdOrRef(feeders, (f) => f.feeder_id, flashingFeederId)
  if (isLoading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
        <div className="inline-block animate-spin w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full mb-3" />
        <p className="text-slate-500 dark:text-slate-400 font-medium text-sm">
          Đang tải danh mục mạch điện chiếu sáng...
        </p>
      </div>
    )
  }

  if (feeders.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
        <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-emerald-100 dark:border-emerald-800/60 shadow-sm">
          <Zap className="w-8 h-8" />
        </div>
        <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-1">
          {isFiltered ? 'Không tìm thấy mạch điện phù hợp' : 'Chưa có mạch điện nào'}
        </h3>
        <p className="text-slate-500 dark:text-slate-400 text-xs max-w-sm mx-auto mb-4">
          {isFiltered
            ? 'Hãy thử từ khóa khác hoặc đổi bộ lọc tủ điện.'
            : 'Hệ thống chưa ghi nhận mạch xuất tuyến nào. Bạn có thể thêm mạch mới hoặc nạp dữ liệu từ file Excel.'}
        </p>
      </div>
    )
  }

  return (
    <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm ${MOBILE_ASSET_WRAP}`}>
      <div className="overflow-x-auto">
        <table className={`w-full text-left border-collapse text-xs ${MOBILE_ASSET_TABLE}`}>
          <thead>
            <tr className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold select-none uppercase tracking-wider text-[11px]">
              <th className="py-3 px-4">Mã mạch</th>
              <th className="py-3 px-4">Tên mạch xuất tuyến</th>
              <th className="py-3 px-4">Tủ điện cấp nguồn</th>
              {showCommune && <th className="py-3 px-4">Địa bàn</th>}
              <th className="py-3 px-4 text-center">Số cột đèn</th>
              <th className="py-3 px-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
            {feeders.map((feeder) => {
              const isFlashing = !!flashingFeederId && flashingFeeder === feeder
              const cabinetRef = findByIdOrRef(cabinets, (c) => c.cabinet_id, feeder.cabinet?.cabinet_id)?.external_ref

              return (
                <tr
                  key={feeder.feeder_id || feeder.external_ref || Math.random().toString()}
                  className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                    isFlashing
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-l-4 border-l-emerald-500 animate-pulse'
                      : ''
                  }`}
                >
                  {/* Mã Mạch */}
                  <td className="max-md:order-[-1] max-md:col-span-2 max-md:-mt-1.5 max-md:text-slate-500! max-md:font-medium! py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-slate-100">
                    {feeder.external_ref || 'Chưa cấp mã'}
                  </td>

                  {/* Tên Mạch */}
                  <td className="max-md:order-[-2] max-md:col-span-2 max-md:text-[15px]! py-3.5 px-4">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200/50 dark:border-emerald-800/50">
                        <Cable className="w-3.5 h-3.5" />
                      </div>
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {feeder.feeder_name || '-'}
                      </span>
                      {feeder.node_id && (
                        <span
                          title="Thiết bị IoT gắn trên mạch"
                          className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                        >
                          <Cpu className="w-3 h-3" />
                          {feeder.node_id}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Tủ Điện Cấp Nguồn */}
                  <td data-label="Tủ điện cấp nguồn" className="py-3.5 px-4">
                    {feeder.cabinet?.cabinet_id ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          ⚡ {feeder.cabinet.cabinet_name || '-'}
                        </span>
                        {cabinetRef && (
                          <span className="font-mono text-[10px] bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded-full font-bold">
                            {cabinetRef}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400 italic text-[11px] flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 text-amber-500" />
                        Chưa gắn tủ điện
                      </span>
                    )}
                  </td>

                  {/* Địa bàn */}
                  {showCommune && (
                    <td data-label="Địa bàn" className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{formatFriendlyCommuneName(feeder.commune_name, feeder.commune_id)}</span>
                      </div>
                    </td>
                  )}

                  {/* Số Cột Đèn */}
                  <td data-label="Số cột đèn" className="py-3.5 px-4 text-center">
                    <span
                      className={`inline-flex items-center justify-center font-bold px-2.5 py-0.5 rounded-full text-xs font-mono ${
                        feeder.pole_count > 0
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {feeder.pole_count} cột
                    </span>
                  </td>

                  {/* Thao Tác */}
                  <td className="max-md:col-span-2 max-md:static! max-md:w-full max-md:shadow-none max-md:[&>div]:justify-end py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {onViewHistory && (
                        <button
                          type="button"
                          onClick={() => onViewHistory(feeder)}
                          title="Xem lịch sử mạch"
                          data-short="Lịch sử"
                          aria-label="Xem lịch sử mạch"
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                        >
                          <History className="w-4 h-4" />
                        </button>
                      )}
                      <RowActions
                        viewLabel="Xem chi tiết mạch điện"
                        editLabel="Chỉnh sửa mạch điện"
                        onView={() => onViewDetail(feeder)}
                        onEdit={() => onEdit(feeder)}
                        menuItems={[
                          {
                            key: 'delete',
                            label: 'Xóa mạch điện',
                            icon: <Trash2 />,
                            danger: true,
                            // Backend không cho xoá mạch còn cột đấu vào
                            disabledReason: feeder.pole_count
                              ? `Mạch còn ${feeder.pole_count} cột. Chuyển các cột sang mạch khác trước khi xoá.`
                              : undefined,
                            onClick: () => onDelete(feeder),
                          },
                        ]}
                      />
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
