'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RANGE_OPS, type KitColumn, type RangeOp } from '@/lib/table-kit/types'
import { enumValues, manilaToday, parseRangeNeedle, rangeNeedle, thisMonth } from '@/lib/table-kit/match'
import {
  BLANK, dateTree, isListNeedle, monthName, needleToTicks, parseListNeedle, ticksToNeedle, valueLabel, type ValueSet,
} from '@/lib/table-kit/values'

const OP_LABELS: Record<RangeOp, string> = {
  eq: 'Equals', ne: 'Does Not Equal', gt: 'Is Greater Than', ge: 'Is Greater Than or Equal To',
  lt: 'Is Less Than', le: 'Is Less Than or Equal To', between: 'Is Between',
}

const item = 'block w-full rounded px-3 py-1.5 text-left text-sm hover:bg-navy-bg disabled:opacity-40 disabled:hover:bg-transparent'
const field = 'h-8 w-full rounded-md border border-hairline bg-white px-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy'
const rowClass = 'flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-navy-bg'

/** How many checklist lines are drawn at once; (Select All) still covers every value. */
const RENDER_LIMIT = 500

/** Where the checklist's values come from: the rows in hand, or the server. */
export type ValueSource = () => ValueSet | Promise<ValueSet>

type TriState = boolean | 'mixed'

function TriCheck({ state, onChange, label, bold, autoFocus, onKeyDown }: {
  state: TriState
  onChange: () => void
  label: string
  bold?: boolean
  autoFocus?: boolean
  onKeyDown?: (e: React.KeyboardEvent) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'mixed' }, [state])
  return (
    <label className={`${rowClass} ${bold ? 'font-medium' : ''}`}>
      <input ref={ref} type="checkbox" autoFocus={autoFocus} checked={state === true} onChange={onChange} onKeyDown={onKeyDown}
        aria-checked={state === 'mixed' ? 'mixed' : state} className="h-4 w-4 shrink-0 accent-navy" />
      <span className="truncate">{label}</span>
    </label>
  )
}

const triOf = (values: readonly string[], ticked: ReadonlySet<string>): TriState => {
  const n = values.filter((v) => ticked.has(v)).length
  return n === 0 ? false : n === values.length ? true : 'mixed'
}

/**
 * The header menu, Excel's AutoFilter dropdown (user request 2026-12-17: "All
 * modules on this portal should have a excel like filter"): Sort A to Z / Z to
 * A, Clear Filter, the column's Text / Number / Date Filters, a search box,
 * (Select All), and a tick list of the column's own values with (Blanks) last
 * — a date column's values as Excel's year › month › day tree. Rendered into
 * document.body so the table's overflow cannot clip it; Escape or a click
 * outside closes it.
 *
 * OK applies whichever part was used last: the tick list (a value-list needle,
 * `lib/table-kit/values.ts`, or `=a,b` on a `multi` enum column, whose server
 * parameter takes that) or the condition. While a search is typed, OK keeps
 * only the ticked values the search shows — as Excel does.
 */
export function HeaderMenu({
  anchor, column, sortDir, needle, values: source, onSort, onFilter, onClose,
}: {
  anchor: HTMLElement
  column: KitColumn
  sortDir: 'asc' | 'desc' | null
  needle: string
  /** The column's distinct values. Absent: an enum column lists its options; any other offers only its condition. */
  values?: ValueSource
  onSort: (dir: 'asc' | 'desc' | null) => void
  onFilter: (needle: string) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: -9999, top: -9999 })
  const isRange = column.kind === 'date' || column.kind === 'amount'
  const ops = column.ops ?? RANGE_OPS
  const n = needle.trim()
  const list = parseListNeedle(n)
  const isEnumNeedle = n.startsWith('=')
  const condNeedle = n !== '' && !list && !isListNeedle(n) && !isEnumNeedle
  const parsed = isRange && condNeedle ? parseRangeNeedle(n) : null
  const [op, setOp] = useState<RangeOp>(parsed && ops.includes(parsed.op) ? parsed.op : ops.includes('between') ? 'between' : ops[0])
  const [a, setA] = useState(parsed?.a ?? '')
  const [b, setB] = useState(parsed?.b ?? '')
  const [text, setText] = useState(!isRange && condNeedle ? n : '')
  const [condOpen, setCondOpen] = useState(condNeedle)
  const [mode, setMode] = useState<'list' | 'cond' | null>(null)

  // The checklist's values: from the source, else an enum's options.
  const optionValues = useMemo(() => (column.options ?? []).map((o) => o.value), [column.options])
  const [loaded, setLoaded] = useState<ValueSet | null>(source ? null : column.kind === 'enum' ? { values: optionValues } : null)
  const [loadError, setLoadError] = useState(false)
  // Read once, when the menu opens: the parent hands a new function on every render.
  const sourceRef = useRef(source)
  useEffect(() => {
    const load = sourceRef.current
    if (!load) return
    let live = true
    Promise.resolve()
      .then(load)
      .then((v) => {
        if (!live) return
        // An enum lists its values in the options' order, as the old ticked boxes did.
        if (column.kind === 'enum' && column.options) {
          const present = new Set(v.values)
          setLoaded({ values: [...optionValues.filter((o) => present.has(o)), ...(present.has(BLANK) ? [BLANK] : [])] })
        } else setLoaded(v)
      })
      .catch(() => { if (live) setLoadError(true) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [])
  const universe = useMemo(() => {
    const vs = loaded?.values ?? []
    // A value the filter names stays listed even when other filters hid it, so it can be unticked.
    const named = list?.mode === 'in' ? list.values : isEnumNeedle ? enumValues({ multi: true }, n) : []
    const extra = named.filter((v) => !vs.includes(v))
    return [...vs, ...extra]
  }, [loaded, list, isEnumNeedle, n])
  const hasList = loaded !== null || loadError || source !== undefined

  const [ticked, setTicked] = useState<ReadonlySet<string> | null>(null)
  const ticks: ReadonlySet<string> = ticked
    ?? (list ? needleToTicks(universe, list) : isEnumNeedle ? new Set(enumValues({ multi: true }, n)) : new Set(universe))
  const [search, setSearch] = useState('')
  const q = search.trim().toLowerCase()
  const shown = useMemo(
    () => (q ? universe.filter((v) => valueLabel(column, v).toLowerCase().includes(q) || v.toLowerCase().includes(q)) : universe),
    [universe, q, column],
  )
  const [openNodes, setOpenNodes] = useState<ReadonlySet<string>>(new Set())
  const flip = (k: string) => setOpenNodes((prev) => {
    const next = new Set(prev)
    if (next.has(k)) next.delete(k)
    else next.add(k)
    return next
  })

  const setMany = (vs: readonly string[], on: boolean) => {
    setMode('list')
    setTicked(() => {
      const next = new Set(ticks)
      for (const v of vs) if (on) next.add(v); else next.delete(v)
      return next
    })
  }
  const toggleMany = (vs: readonly string[]) => setMany(vs, triOf(vs, ticks) !== true)

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect()
    const el = ref.current
    const w = el?.offsetWidth ?? 300
    const h = el?.offsetHeight ?? 300
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)),
      top: Math.max(8, Math.min(r.bottom + 2, window.innerHeight - h - 8)),
    })
  }, [anchor, loaded, condOpen])

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose()
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', outside, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('mousedown', outside, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [anchor, onClose])

  const apply = (v: string) => { onClose(); onFilter(v) }
  // What OK would keep from the list: while searching, only the ticked values the search shows.
  const kept = q ? new Set(shown.filter((v) => ticks.has(v))) : ticks
  const listNeedle = (): string => {
    if (column.kind === 'enum' && column.multi) {
      if (kept.size === universe.length && !q) return ''
      return `=${optionValues.filter((v) => kept.has(v)).join(',')}`
    }
    return ticksToNeedle(universe, kept)
  }
  const condValue = (): string => {
    if (isRange) return rangeNeedle(op, a.trim(), op === 'between' ? b.trim() : '')
    return text.trim()
  }
  const okDisabled = mode === 'list' && kept.size === 0
  const ok = () => {
    if (okDisabled) return
    if (mode === 'list') apply(listNeedle())
    else if (mode === 'cond') apply(condValue())
    else onClose()
  }
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); ok() } }
  const inputType = column.kind === 'date' ? 'date' : 'text'
  const today = manilaToday()
  const condLabel = column.kind === 'date' ? 'Date Filters' : column.kind === 'amount' ? 'Number Filters' : 'Text Filters'
  const hasCond = column.kind !== 'enum'

  const tree = column.kind === 'date' && !q ? dateTree(universe) : null
  const blanksListed = universe.includes(BLANK) && (!q || shown.includes(BLANK))
  const flat = shown.filter((v) => v !== BLANK)
  const drawn = flat.slice(0, RENDER_LIMIT)

  return createPortal(
    <div
      ref={ref} role="menu" aria-label={`${column.label} menu`}
      style={{ position: 'fixed', left: pos.left, top: pos.top }}
      className="z-50 w-80 rounded-xl bg-white p-2 text-slate-800 shadow-lg ring-1 ring-hairline"
    >
      {!column.noSort && (
        <>
          <button type="button" className={`${item} ${sortDir === 'asc' ? 'font-semibold text-navy' : ''}`}
            onClick={() => { onClose(); onSort(sortDir === 'asc' ? null : 'asc') }}>
            {column.kind === 'amount' ? 'Sort Smallest to Largest' : column.kind === 'date' ? 'Sort Oldest to Newest' : 'Sort A to Z'}
          </button>
          <button type="button" className={`${item} ${sortDir === 'desc' ? 'font-semibold text-navy' : ''}`}
            onClick={() => { onClose(); onSort(sortDir === 'desc' ? null : 'desc') }}>
            {column.kind === 'amount' ? 'Sort Largest to Smallest' : column.kind === 'date' ? 'Sort Newest to Oldest' : 'Sort Z to A'}
          </button>
        </>
      )}
      {!column.noFilter && (
        <>
          {!column.noSort && <div className="my-1 border-t border-hairline" />}
          <button type="button" className={item} disabled={!n} onClick={() => apply('')}>Clear Filter From &ldquo;{column.label}&rdquo;</button>
          {hasCond && (
            <>
              <button type="button" aria-expanded={condOpen} className={`${item} flex items-center justify-between ${condNeedle ? 'font-semibold text-navy' : ''}`}
                onClick={() => setCondOpen((o) => !o)}>
                <span>{condLabel}</span><span aria-hidden>{condOpen ? '▾' : '▸'}</span>
              </button>
              {condOpen && (
                <div className="ml-2 border-l border-hairline pl-1">
                  {isRange && (
                    <>
                      {ops.map((o) => (
                        <button key={o} type="button" className={`${item} ${o === op && mode !== 'list' && (condNeedle || mode === 'cond') ? 'font-semibold text-navy' : ''}`}
                          onClick={() => { setOp(o); setMode('cond') }}>
                          {OP_LABELS[o]}
                        </button>
                      ))}
                      {column.kind === 'date' && ops.includes('between') && (
                        <>
                          <button type="button" className={item} onClick={() => apply(rangeNeedle('between', today, today))}>Today</button>
                          <button type="button" className={item} onClick={() => { const [f, t] = thisMonth(today); apply(rangeNeedle('between', f, t)) }}>This Month</button>
                        </>
                      )}
                      <label className="block px-3 py-1 text-xs font-semibold tracking-wide text-slate-500">
                        {op === 'between' ? 'FROM' : column.kind === 'date' ? 'DATE' : 'AMOUNT'}
                        <input type={inputType} inputMode={column.kind === 'amount' ? 'decimal' : undefined}
                          value={a} onChange={(e) => { setA(e.target.value); setMode('cond') }} onKeyDown={enter} className={`${field} mt-1`} />
                      </label>
                      {op === 'between' && (
                        <label className="block px-3 py-1 text-xs font-semibold tracking-wide text-slate-500">
                          TO
                          <input type={inputType} inputMode={column.kind === 'amount' ? 'decimal' : undefined}
                            value={b} onChange={(e) => { setB(e.target.value); setMode('cond') }} onKeyDown={enter} className={`${field} mt-1`} />
                        </label>
                      )}
                    </>
                  )}
                  {column.kind === 'text' && (
                    <label className="block px-3 py-1 text-xs font-semibold tracking-wide text-slate-500">
                      CONTAINS
                      <input autoFocus={!hasList} type="text" value={text} onChange={(e) => { setText(e.target.value); setMode('cond') }} onKeyDown={enter}
                        placeholder={`Text in ${column.label}…`} aria-label={`Filter ${column.label} by text it contains`} className={`${field} mt-1`} />
                    </label>
                  )}
                </div>
              )}
            </>
          )}
          {hasList && (
            <>
              <div className="my-1 border-t border-hairline" />
              <div className="px-2 py-1">
                <input type="search" autoFocus value={search} onChange={(e) => { setSearch(e.target.value); if (e.target.value.trim()) setMode('list') }} onKeyDown={enter}
                  placeholder="Search" aria-label={`Search the ${column.label} values`} className={field} />
              </div>
              <div className="mx-2 max-h-64 overflow-y-auto rounded-md border border-hairline px-1 py-1" role="group" aria-label={`Values of ${column.label}`}>
                {loadError && <p className="px-1 py-1 text-xs text-red-700">The values could not be loaded. The filters above still work.</p>}
                {!loadError && loaded === null && <p className="px-1 py-1 text-xs text-slate-500">Loading values…</p>}
                {loaded !== null && (
                  <>
                    {universe.length === 0 && <p className="px-1 py-1 text-xs text-slate-500">No values.</p>}
                    {universe.length > 0 && (
                      <TriCheck bold label={q ? '(Select All Search Results)' : '(Select All)'} state={triOf(shown, ticks)} onChange={() => toggleMany(shown)} onKeyDown={enter} />
                    )}
                    {tree ? tree.map((y) => {
                      const yDays = y.months.flatMap((m) => m.days)
                      const yOpen = openNodes.has(y.year)
                      return (
                        <div key={y.year}>
                          <div className="flex items-center">
                            <button type="button" aria-label={`${yOpen ? 'Collapse' : 'Expand'} ${y.year}`} onClick={() => flip(y.year)} className="w-5 shrink-0 text-xs text-slate-500">{yOpen ? '−' : '+'}</button>
                            <TriCheck label={y.year} state={triOf(yDays, ticks)} onChange={() => toggleMany(yDays)} onKeyDown={enter} />
                          </div>
                          {yOpen && y.months.map((m) => {
                            const k = `${y.year}-${m.month}`
                            const mOpen = openNodes.has(k)
                            return (
                              <div key={k} className="ml-5">
                                <div className="flex items-center">
                                  <button type="button" aria-label={`${mOpen ? 'Collapse' : 'Expand'} ${monthName(Number(m.month))} ${y.year}`} onClick={() => flip(k)} className="w-5 shrink-0 text-xs text-slate-500">{mOpen ? '−' : '+'}</button>
                                  <TriCheck label={monthName(Number(m.month))} state={triOf(m.days, ticks)} onChange={() => toggleMany(m.days)} onKeyDown={enter} />
                                </div>
                                {mOpen && m.days.map((d) => (
                                  <div key={d} className="ml-10">
                                    <TriCheck label={d.slice(8, 10)} state={ticks.has(d)} onChange={() => toggleMany([d])} onKeyDown={enter} />
                                  </div>
                                ))}
                              </div>
                            )
                          })}
                        </div>
                      )
                    }) : drawn.map((v) => (
                      <TriCheck key={v} label={valueLabel(column, v)} state={ticks.has(v)} onChange={() => toggleMany([v])} onKeyDown={enter} />
                    ))}
                    {!tree && flat.length > drawn.length && (
                      <p className="px-1 py-1 text-xs text-slate-500">
                        Showing {drawn.length.toLocaleString('en-PH')} of {flat.length.toLocaleString('en-PH')}. Type in Search to find the rest; (Select All) covers every one.
                      </p>
                    )}
                    {blanksListed && <TriCheck label="(Blanks)" state={ticks.has(BLANK)} onChange={() => toggleMany([BLANK])} onKeyDown={enter} />}
                    {loaded.truncated && (
                      <p className="px-1 py-1 text-xs text-slate-500">Not every value is listed. Use Search or the filters above to narrow.</p>
                    )}
                  </>
                )}
              </div>
            </>
          )}
          <div className="mt-2 flex items-center justify-end gap-2 px-2 pb-1">
            {okDisabled && <span className="mr-auto text-xs text-slate-500">Tick at least one value.</span>}
            <button type="button" onClick={ok} disabled={okDisabled} className="h-8 rounded-lg bg-navy px-4 text-xs font-medium tracking-wide text-white disabled:opacity-40">OK</button>
            <button type="button" onClick={onClose} className="h-8 rounded-lg px-3 text-xs font-medium tracking-wide text-slate-600 ring-1 ring-hairline">CANCEL</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  )
}
