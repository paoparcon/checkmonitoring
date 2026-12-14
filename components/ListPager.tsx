import Link from 'next/link'
import type { PageWindow } from '@/lib/list-page'

/**
 * FIRST / PREVIOUS / PAGE x OF y / NEXT / LAST over the LIST screen
 * (lib/list-page.ts). Plain links: a server render per page, no script
 * needed. Drawn above and below the table; the one below scrolls to the top.
 * Ticks belong to the page they were made on — a ticked check is never acted
 * on from a page the reader is no longer looking at.
 */
export function ListPager({
  win, hrefFor, scroll = false,
}: {
  win: PageWindow
  hrefFor: (page: number) => string
  /** False above the table, so paging keeps the reader where the pager is. */
  scroll?: boolean
}) {
  const fmt = (n: number) => n.toLocaleString('en-PH')
  const { page, lastPage, from, to, matching } = win
  const step = (label: string, target: number, enabled: boolean, rel?: string) =>
    enabled ? (
      <Link href={hrefFor(target)} scroll={scroll} rel={rel}
        className="rounded-lg px-2.5 py-1.5 font-medium text-navy ring-1 ring-hairline hover:bg-slate-50">
        {label}
      </Link>
    ) : (
      <span aria-disabled className="rounded-lg px-2.5 py-1.5 text-slate-300 ring-1 ring-hairline">{label}</span>
    )

  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <p className="text-xs font-medium tracking-wide text-slate-600">
        SHOWING {fmt(from)}–{fmt(to)} OF {fmt(matching)} MATCHING CHECKS
      </p>
      {lastPage > 1 && (
        <div className="flex items-center gap-1.5">
          {step('« FIRST', 1, page > 1)}
          {step('‹ PREVIOUS', page - 1, page > 1, 'prev')}
          <span className="px-2 text-xs font-semibold tracking-wide text-slate-700">
            PAGE {fmt(page)} OF {fmt(lastPage)}
          </span>
          {step('NEXT ›', page + 1, page < lastPage, 'next')}
          {step('LAST »', lastPage, page < lastPage)}
        </div>
      )}
    </nav>
  )
}
