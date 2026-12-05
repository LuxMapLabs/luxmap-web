import { call, type CallEffect } from 'redux-saga/effects'
import type { AssetQueryParams } from './assetAPI'

/** Backend cắt page_size ở 200 mà không báo lỗi, nên phải đọc lần lượt từng trang. */
export const ASSET_PAGE_SIZE = 200

interface PagedItems<T> {
  items?: T[] | null
  total?: number
}

/** Đọc mọi trang của một danh sách tài sản, dừng ở trang thiếu hoặc khi đủ `total`. */
export function* fetchAllPages<T>(
  fetchPage: (params: AssetQueryParams) => Promise<PagedItems<T>>
): Generator<CallEffect, T[], PagedItems<T>> {
  const all: T[] = []
  for (let page = 1; ; page++) {
    const res = yield call(fetchPage, { page, page_size: ASSET_PAGE_SIZE })
    const items = res.items ?? []
    all.push(...items)
    const total = typeof res.total === 'number' ? res.total : all.length
    if (items.length < ASSET_PAGE_SIZE || all.length >= total) return all
  }
}
