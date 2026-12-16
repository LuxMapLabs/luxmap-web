import { MOBILE_CARD_TABLE } from '../../../utils/ui/mobileTable'
import React, { useMemo, useState } from 'react'
import { OpsTabs } from '../../../components/ops/OpsTabs'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import type { WarrantyItem } from '../../../types/statistics/warranty'
import { formatDate } from '../../../utils/dateUtils'
import { filterWarrantyItems, paginate, WARRANTY_EXPIRING_WITHIN_DAYS } from '../../../utils/dashboard/warrantyList'
import { TablePager, TableSearchBox } from './TableCardControls'
import { WarrantyFixtureDialog } from './WarrantyFixtureDialog'

interface WarrantyTableCardProps {
  items: WarrantyItem[]
  activeTab: 'all' | 'expired' | 'expiring'
  onTabChange: (tab: 'all' | 'expired' | 'expiring') => void
  segmentNameMap: Record<string, string>
  expiredCount: number
  expiringCount: number
  totalCount: number
}

/** Tab "Bảo hành bóng đèn" của thẻ "Bảo hành và bảo dưỡng" */
export const WarrantyTableCard: React.FC<WarrantyTableCardProps> = ({
  items,
  activeTab,
  onTabChange,
  segmentNameMap,
  expiredCount,
  expiringCount,
  totalCount,
}) => {
  const code = usePoleCode()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [opened, setOpened] = useState<WarrantyItem | null>(null)

  const filtered = useMemo(
    () =>
      filterWarrantyItems(items, query, {
        poleCode: code,
        segmentName: (segmentId) => segmentNameMap[segmentId || ''] || '',
      }),
    [items, query, code, segmentNameMap]
  )
  const view = paginate(filtered, page)
  const isSearching = query.trim() !== ''

  const handleTabChange = (tab: 'all' | 'expired' | 'expiring') => {
    setPage(1)
    onTabChange(tab)
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-4 pt-4">
        <OpsTabs
          value={activeTab}
          onChange={handleTabChange}
          items={[
            { key: 'all', label: 'Tất cả', count: totalCount },
            { key: 'expired', label: 'Quá hạn', count: expiredCount },
            { key: 'expiring', label: `Sắp hết ≤ ${WARRANTY_EXPIRING_WITHIN_DAYS} ngày`, count: expiringCount },
          ]}
        />
        <TableSearchBox
          value={query}
          onChange={(value) => {
            setQuery(value)
            setPage(1)
          }}
          placeholder="Tìm theo mã cột, mã bóng hoặc tuyến..."
          ariaLabel="Tìm bóng theo mã cột, mã bóng hoặc tuyến"
        />
      </div>

      <div className="overflow-x-auto custom-scrollbar">
        <table className={`w-full text-left text-xs border-collapse ${MOBILE_CARD_TABLE}`}>
          <thead className="bg-slate-50">
            <tr className="border-b border-slate-100 text-slate-500 font-semibold text-[11px]">
              <th className="py-2.5 px-6">Mã cột / mã bóng</th>
              <th className="py-2.5 px-3">Tuyến đường</th>
              <th className="py-2.5 px-3">Hạn bảo hành</th>
              <th className="py-2.5 px-6">Tình trạng hạn</th>
            </tr>
          </thead>
          <tbody>
            {view.rows.length > 0 ? (
              view.rows.map((item, rowIdx) => {
                const isOverdue = item.days_remaining != null && item.days_remaining < 0
                const segmentName = segmentNameMap[item.segment_id || ''] || item.segment_id || 'Chưa rõ tuyến'
                const canOpen = Boolean(item.pole_id && item.fixture_id)

                return (
                  <tr
                    key={`${item.pole_id ?? ''}-${item.fixture_id ?? ''}-${rowIdx}`}
                    onClick={canOpen ? () => setOpened(item) : undefined}
                    onKeyDown={
                      canOpen
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              setOpened(item)
                            }
                          }
                        : undefined
                    }
                    tabIndex={canOpen ? 0 : undefined}
                    title={canOpen ? 'Bấm vào hàng để xem chi tiết bóng' : undefined}
                    className={`group border-b ${canOpen ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-500' : ''} border-[#eef2f6] transition-colors duration-150 shadow-[inset_3px_0_0_transparent] hover:bg-teal-50/40 hover:shadow-[inset_3px_0_0_var(--color-blue-600)]`}
                  >
                    <td className="py-3 px-6">
                      <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-[#f1f5f9] text-slate-700 transition-colors group-hover:bg-teal-100 group-hover:text-teal-800">
                        {code(item.pole_id)}
                      </span>
                      <div className="text-[11px] font-mono text-teal-700 mt-0.5">
                        {item.fixture_id || 'Chưa gán mã'}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-800">{segmentName}</div>
                      <div className="text-[10px] text-slate-400">
                        {item.fixture_type === 'led_road_lamp' ? 'Đèn LED đường phố' : item.fixture_type || '-'}
                        {item.lamp_watt ? ` • ${item.lamp_watt}W` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-700">{formatDate(item.warranty_expiry) || '-'}</div>
                      <div className="text-[10px] text-slate-400">
                        Lắp đặt: {formatDate(item.install_date) || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-6">
                      {isOverdue ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200/60 whitespace-nowrap">
                          Quá hạn {Math.abs(item.days_remaining!)} ngày
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/60 whitespace-nowrap">
                          Còn {item.days_remaining} ngày
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan={4} className="py-12 text-center text-xs text-slate-400">
                  {isSearching
                    ? 'Không có bóng nào khớp với từ khóa tìm kiếm'
                    : 'Không có bóng đèn nào trong diện cần xử lý bảo hành trên tuyến này'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500">
        <span>
          {filtered.length > 0 ? (
            <>
              Hiển thị{' '}
              <strong className="text-slate-800 tabular-nums">
                {view.from}–{view.to}
              </strong>{' '}
              / <strong className="text-slate-800 tabular-nums">{filtered.length}</strong> bóng
              {isSearching && <> (trong {totalCount} bóng theo dõi)</>}
            </>
          ) : (
            <>
              Tổng số bóng theo dõi: <strong className="text-slate-800 tabular-nums">{totalCount}</strong>
            </>
          )}
        </span>
        <TablePager page={view.page} totalPages={view.totalPages} onPageChange={setPage} />
      </div>

      {opened && <WarrantyFixtureDialog item={opened} onClose={() => setOpened(null)} />}
    </>
  )
}
