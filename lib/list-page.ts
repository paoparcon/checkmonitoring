import { filterHref } from '@/lib/filter-href'

/**
 * The LIST screen's pages (user request 2026-12-14: "Add pages"). Until then
 * the list drew the first 200 matching checks and told the reader to narrow
 * the filters for the rest. Now `page=N` (1-based) in the URL picks which 200.
 *
 * `page` is read only by the LIST screen. It is not a dashboard parameter:
 * `resolveDashboardQuery` never sees it, so the export and print still hold
 * every matching check (up to their own caps), and `dashboardScreen` is
 * unchanged — a pager link always carries the list's own parameters too.
 *
 * Any change of filter, search, view or sort drops `page`: the filter bar
 * builds its URL from its own fields, and the table's header menu names
 * `page` in `drop`. So a new filter always opens on page 1.
 *
 * Pure.
 */
export const LIST_PAGE_SIZE = 200

export const PAGE_PARAM = 'page'

/** A positive whole number, else 1. Anything unreadable is page 1, never an error. */
export function parsePage(raw: string | readonly string[] | undefined): number {
  const v = (Array.isArray(raw) ? raw[0] : raw) as string | undefined
  if (!v || !/^\d{1,6}$/.test(v.trim())) return 1
  const n = Number(v.trim())
  return n >= 1 ? n : 1
}

export type PageWindow = {
  /** The page shown: the requested one, clamped to 1..lastPage. */
  page: number
  lastPage: number
  /** Rows to skip. */
  offset: number
  /** 1-based number of the first and last row on this page; 0 and 0 when nothing matches. */
  from: number
  to: number
  matching: number
}

/** Which rows a page holds, for `matching` checks. A page past the end is the last page. */
export function pageWindow(requested: number, matching: number, size = LIST_PAGE_SIZE): PageWindow {
  const lastPage = Math.max(1, Math.ceil(matching / size))
  const page = Math.min(Math.max(1, Math.floor(requested)), lastPage)
  const offset = (page - 1) * size
  const from = matching === 0 ? 0 : offset + 1
  const to = Math.min(offset + size, matching)
  return { page, lastPage, offset, from, to, matching }
}

/**
 * The URL of page `page` of the list the reader is on: every current
 * parameter kept but `page` and `confirm` (a RELEASE ALL / SIGN ALL
 * confirmation step must not follow the reader to another page). Page 1
 * carries no `page` parameter, so it is the same URL a filter submit builds.
 */
export function pageHref(
  params: Readonly<Record<string, string | readonly string[] | undefined>>,
  page: number,
  base = '/',
): string {
  const entries: [string, string][] = []
  for (const [k, v] of Object.entries(params)) {
    if (k === PAGE_PARAM || k === 'confirm' || v === undefined) continue
    for (const one of Array.isArray(v) ? v : [v as string]) entries.push([k, one])
  }
  if (page > 1) entries.push([PAGE_PARAM, String(page)])
  return filterHref(entries, base)
}
