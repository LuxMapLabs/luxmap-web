import { MOBILE_CARD_TABLE } from '../../../utils/ui/mobileTable'
import React, { useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import type { RootState } from '../../../redux/rootReducer'
import { lampCodeLabel } from '../../../utils/assets/fixtureLabel'
import { OpsTabs } from '../../../components/ops/OpsTabs'
import { usePoleCode } from '../../../hooks/assets/usePoleCode'
import type { WarrantyItem } from '../../../types/statistics/warranty'
import { formatDate } from '../../../utils/dateUtils'
import { filterWarrantyItems, paginate, WARRANTY_EXPIRING_WITHIN_DAYS } from '../../../utils/dashboard/warrantyList'
import { TableResultsFooter, TableSearchBox } from './TableCardControls'
import { WarrantyFixtureDialog } from './WarrantyFixtureDialog'

const WARRANTY_WINDOW_OPTIONS = [30, 60, WARRANTY_EXPIRING_WITHIN_DAYS] as const

export type WarrantyFilter = 'all' | 'expired' | `${(typeof WARRANTY_WINDOW_OPTIONS)[number]}`

function isExpiringWithin(item: WarrantyItem, days: number): boolean {
  return item.days_remaining != null && item.days_remaining >= 0 && item.days_remaining <= days
}

interface WarrantyTableCardProps {
  items: WarrantyItem[]
  activeTab: WarrantyFilter
  onTabChange: (tab: WarrantyFilter) => void
  segmentNameMap: Record<string, string>
}

/** Tab "Bảo hành bóng đèn" của thẻ "Bảo hành và bảo dưỡng" */
export const WarrantyTableCard: React.FC<WarrantyTableCardProps> = ({
  items,
  activeTab,
  onTabChange,
  segmentNameMap,
}) => {
  const code = usePoleCode()
  const poles = useSelector((state: RootState) => state.assets?.poles)
  // API bảo hành chưa trả lamp_code: tra theo fixture_id từ danh sách cột đã tải
  const lampCodeById = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of poles ?? []) {
      const f = p.active_fixture
      if (f?.fixture_id && f.lamp_code) map.set(f.fixture_id, f.lamp_code)
    }
    return map
  }, [poles])
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [opened, setOpened] = useState<WarrantyItem | null>(null)

  const expired = useMemo(() => items.filter((item) => item.days_remaining != null && item.days_remaining < 0), [items])
  const expiringDays = activeTab === 'all' || activeTab === 'expired' ? null : Number(activeTab)
  const filtered = useMemo(() => {
    const matchingStatus = expiringDays !== null
      ? items.filter((item) => isExpiringWithin(item, expiringDays))
      : activeTab === 'expired' ? expired : items

    return filterWarrantyItems(matchingStatus, query, {
      poleCode: code,
      segmentName: (segmentId) => segmentNameMap[segmentId || ''] || '',
    })
  }, [items, expired, activeTab, expiringDays, query, code, segmentNameMap])
  const view = paginate(filtered, page)
  const emptyMessage = query.trim()
    ? 'Không có bóng nào khớp với từ khóa tìm kiếm'
    : expiringDays !== null
      ? `Không có bóng đèn nào hết hạn bảo hành trong ${expiringDays} ngày tới`
      : activeTab === 'expired'
        ? 'Không có bóng đèn nào đã hết hạn bảo hành'
        : 'Không có bóng đèn nào trong diện cần xử lý bảo hành'

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-4 pt-4">
        <OpsTabs
          value={activeTab}
          onChange={(tab) => {
            setPage(1)
            onTabChange(tab)
          }}
          items={[
            { key: 'all', label: 'Tất cả', count: items.length },
            { key: 'expired', label: 'Đã hết hạn', count: expired.length },
            ...WARRANTY_WINDOW_OPTIONS.map((days) => ({
              key: `${days}` as const,
              label: `Trong ${days} ngày`,
              count: items.filter((item) => isExpiringWithin(item, days)).length,
            })),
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
                        {lampCodeLabel(lampCodeById.get(item.fixture_id ?? ''))}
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
                          Hết hạn {Math.abs(item.days_remaining!)} ngày
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/60 whitespace-nowrap">
                          {item.days_remaining === 0 ? 'Hết hạn hôm nay' : `Còn ${item.days_remaining} ngày`}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan={4} className="py-12 text-center text-xs text-slate-400">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <TableResultsFooter view={view} total={filtered.length} itemLabel="bóng đèn" onPageChange={setPage} />

      {opened && <WarrantyFixtureDialog item={opened} onClose={() => setOpened(null)} />}
    </>
  )
}
