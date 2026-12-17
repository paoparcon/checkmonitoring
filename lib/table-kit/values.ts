import { amountToCentavos } from '@/lib/transmittal'
import type { KitColumn } from './types'

/**
 * The Excel-style value list (user request 2026-12-17: "All modules on this
 * portal should have a excel like filter"). Pure and browser-safe.
 *
 * A value-list needle picks the column's own values the way Excel's
 * AutoFilter checklist does:
 *   $[...]  keep the rows whose value is one of these   (include)
 *   ![...]  keep the rows whose value is NONE of these  (exclude)
 * JSON arrays, so a value may hold commas, quotes or anything else. The empty
 * string is (Blanks). The menu writes whichever list is shorter, so unticking
 * one payee out of three thousand is a one-value URL, as Excel's "everything
 * but" would be. A list that cannot be read refuses, never widens.
 */

export type ValueList = { mode: 'in' | 'out'; values: string[] }

/** What a header menu lists: the column's distinct values, normalised; '' is (Blanks). */
export type ValueSet = { values: readonly string[]; truncated?: boolean }

export const BLANK = ''

/** At most this many distinct values are listed — Excel's own limit. */
export const VALUE_LIST_LIMIT = 10_000

export const LIST_MESSAGE = 'NOT A VALUE LIST'

export function isListNeedle(needle: string): boolean {
  const n = needle.trim()
  return n.startsWith('$[') || n.startsWith('![')
}

/** null when the needle is not a value list or cannot be read. */
export function parseListNeedle(needle: string): ValueList | null {
  const n = needle.trim()
  if (!isListNeedle(n)) return null
  try {
    const parsed: unknown = JSON.parse(n.slice(1))
    if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === 'string')) return null
    return { mode: n[0] === '$' ? 'in' : 'out', values: [...new Set(parsed as string[])] }
  } catch {
    return null
  }
}

export function listNeedle(list: ValueList): string {
  return `${list.mode === 'in' ? '$' : '!'}${JSON.stringify(list.values)}`
}

/**
 * The needle for a set of ticked values out of the values listed: '' when
 * every one is ticked (no filter), else the shorter of include and exclude.
 * An include list is never empty-but-meant-as-nothing: no ticks is `$[]`,
 * which matches no row, as Excel refuses to OK an empty checklist.
 */
export function ticksToNeedle(universe: readonly string[], ticked: ReadonlySet<string>): string {
  const picked = universe.filter((v) => ticked.has(v))
  if (picked.length === universe.length) return ''
  const unpicked = universe.filter((v) => !ticked.has(v))
  return unpicked.length < picked.length
    ? listNeedle({ mode: 'out', values: unpicked })
    : listNeedle({ mode: 'in', values: picked })
}

/** The ticks a needle stands for, over the values listed. */
export function needleToTicks(universe: readonly string[], list: ValueList): Set<string> {
  const set = new Set(list.values)
  return new Set(universe.filter((v) => (list.mode === 'in' ? set.has(v) : !set.has(v))))
}

/** "1234.5", "1,234.50" → "1234.50"; anything unreadable is kept as typed. */
export function canonicalAmount(v: string): string {
  const c = amountToCentavos(v.replace(/,/g, '').trim())
  if (c === null) return v.trim()
  const neg = c < BigInt(0)
  const abs = neg ? -c : c
  const hundred = BigInt(100)
  return `${neg ? '-' : ''}${(abs / hundred).toString()}.${(abs % hundred).toString().padStart(2, '0')}`
}

/** A cell's value as the list compares it: dates as YYYY-MM-DD, amounts canonical, text trimmed; null is (Blanks). */
export function normaliseValue(column: Pick<KitColumn, 'kind'>, value: string | null | undefined): string {
  const v = value?.trim() ?? ''
  if (!v) return BLANK
  if (column.kind === 'date') return v.slice(0, 10)
  if (column.kind === 'amount') return canonicalAmount(v)
  return v
}

/** Does one normalised value pass a list? */
export function listMatches(list: ValueList, value: string): boolean {
  const hit = list.values.includes(value)
  return list.mode === 'in' ? hit : !hit
}

/** The order a menu lists values in: (Blanks) last, amounts by size, dates newest first like Excel's tree, text A→Z. */
export function sortValues(column: Pick<KitColumn, 'kind'>, values: Iterable<string>): string[] {
  const out = [...new Set(values)]
  const cmp = (a: string, b: string): number => {
    if (a === BLANK || b === BLANK) return a === b ? 0 : a === BLANK ? 1 : -1
    if (column.kind === 'amount') {
      const x = amountToCentavos(a)
      const y = amountToCentavos(b)
      if (x !== null && y !== null) return x < y ? -1 : x > y ? 1 : 0
    }
    if (column.kind === 'date') return a < b ? 1 : a > b ? -1 : 0
    return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
  }
  return out.sort(cmp)
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const monthName = (m: number): string => MONTHS[m - 1] ?? String(m)

/** How a value reads in the list and on a chip. */
export function valueLabel(column: Pick<KitColumn, 'kind' | 'options'>, value: string): string {
  if (value === BLANK) return '(Blanks)'
  const option = column.options?.find((o) => o.value === value)
  if (option) return option.label
  if (column.kind === 'amount') {
    const c = canonicalAmount(value)
    const [whole, frac] = c.replace('-', '').split('.')
    if (frac === undefined) return value
    return `${c.startsWith('-') ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${frac}`
  }
  return value
}

/** A chip's words for a list: up to three values, then "+N MORE"; NOT for an exclude list. */
export function humanList(column: Pick<KitColumn, 'kind' | 'options'>, list: ValueList): string {
  const words = list.values.slice(0, 3).map((v) => valueLabel(column, v))
  const more = list.values.length > 3 ? ` +${list.values.length - 3} MORE` : ''
  const body = list.values.length === 0 ? 'NOTHING' : `${words.join(', ')}${more}`
  return list.mode === 'in' ? body : `ALL EXCEPT ${body}`
}

/** A date column's values grouped as Excel's tree: year, then month, then day. */
export type DateTree = { year: string; months: { month: string; days: string[] }[] }[]

export function dateTree(values: readonly string[]): DateTree {
  const years = new Map<string, Map<string, string[]>>()
  for (const v of values) {
    if (v === BLANK || !/^\d{4}-\d{2}-\d{2}$/.test(v)) continue
    const y = v.slice(0, 4)
    const m = v.slice(5, 7)
    if (!years.has(y)) years.set(y, new Map())
    const months = years.get(y)!
    if (!months.has(m)) months.set(m, [])
    months.get(m)!.push(v)
  }
  return [...years.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([year, months]) => ({
      year,
      months: [...months.entries()]
        .sort(([a], [b]) => (a < b ? 1 : -1))
        .map(([month, days]) => ({ month, days: [...days].sort((a, b) => (a < b ? 1 : -1)) })),
    }))
}
