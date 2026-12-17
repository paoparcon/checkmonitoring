import type { ColumnFilters } from './queries'
import type { SortKey } from './list-sort'
import { isIsoDay } from './domain/details'
import { manilaDayStart, manilaDayEnd } from './audit-view'
import { DISPLAY_STATUSES, type DisplayStatus } from './display-status'
import { LIST_MESSAGE, parseListNeedle, type ValueList } from './table-kit/values'

/**
 * The LIST screen's filter row (spec 2026-10-01, part C2), as URL parameters.
 *
 * Pure and BROWSER-SAFE: the filter row's controls import it, so it must never
 * import a server-only module or the database client. From `./queries` and
 * `@prisma/client` it takes types only; its runtime imports (`./domain/details`,
 * `./audit-view`, `./domain/check-status`) are pure modules.
 *
 * AN UNREADABLE VALUE REFUSES. An amount `12x` or a day that is not a day is
 * reported against its box and the list shows nothing until it is corrected —
 * never dropped, because a silently ignored filter reads as an applied one.
 */

/** The form the bar and the filter row's controls belong to (`form=` attribute). */
export const LIST_FILTER_FORM = 'list-filters'

/**
 * The columns an Excel-style value list can filter (user request 2026-12-17):
 * every list column but STATUS, whose ticked boxes are `f.status`. Each one's
 * parameter is `f.list.<key>`, holding the needle itself (`$[...]` keep these,
 * `![...]` all but these — `lib/table-kit/values.ts`).
 */
export const LIST_KEYS = [
  'checkNumber', 'apvNumbers', 'poNumbers', 'payeeName', 'companyCode', 'bank',
  'checkDate', 'amount', 'readyRequestedAt', 'readyAt', 'availablePickupDate', 'releasedAt',
] as const satisfies readonly Exclude<SortKey, 'status'>[]
export type ListKey = (typeof LIST_KEYS)[number]

export const listParam = <K extends ListKey>(key: K) => `f.list.${key}` as const
type ListParam = ReturnType<typeof listParam<ListKey>>
const LIST_PARAMS = LIST_KEYS.map((k) => listParam(k)) as ListParam[]

export const F_PARAMS = [
  'f.checkNumber', 'f.apv', 'f.po', 'f.payee', 'f.status',
  'f.checkDateFrom', 'f.checkDateTo',
  'f.availablePickupDateFrom', 'f.availablePickupDateTo',
  'f.readyAtFrom', 'f.readyAtTo',
  'f.readyRequestedAtFrom', 'f.readyRequestedAtTo',
  'f.amountMin', 'f.amountMax',
  ...LIST_PARAMS,
] as const
export type FParam = (typeof F_PARAMS)[number]

/**
 * Which parameters filter which column. COMPANY, BANK and DATE RELEASED keep
 * their pre-existing names (`company`, `cashAccount`, `releasedFrom/To`), so
 * `TOTALS_KEYS`, `totalsHref` and the TOTALS screen's own bar are unaffected.
 */
export const COLUMN_FILTER_PARAMS = {
  checkNumber: ['f.checkNumber', 'f.list.checkNumber'],
  apvNumbers: ['f.apv', 'f.list.apvNumbers'],
  poNumbers: ['f.po', 'f.list.poNumbers'],
  payeeName: ['f.payee', 'f.list.payeeName'],
  companyCode: ['company', 'f.list.companyCode'],
  bank: ['cashAccount', 'f.list.bank'],
  checkDate: ['f.checkDateFrom', 'f.checkDateTo', 'f.list.checkDate'],
  amount: ['f.amountMin', 'f.amountMax', 'f.list.amount'],
  status: ['f.status'],
  readyRequestedAt: ['f.readyRequestedAtFrom', 'f.readyRequestedAtTo', 'f.list.readyRequestedAt'],
  readyAt: ['f.readyAtFrom', 'f.readyAtTo', 'f.list.readyAt'],
  availablePickupDate: ['f.availablePickupDateFrom', 'f.availablePickupDateTo', 'f.list.availablePickupDate'],
  releasedAt: ['releasedFrom', 'releasedTo', 'f.list.releasedAt'],
} as const satisfies Record<SortKey, readonly string[]>

export const FILTER_MESSAGES = {
  day: 'NOT A DAY — TYPE YYYY-MM-DD',
  amount: 'NOT AN AMOUNT — DIGITS, AT MOST TWO DECIMALS (E.G. 1250.50)',
  status: 'NOT A STATUS',
  list: LIST_MESSAGE,
} as const

/** The labels a refusal names its box by. */
const PARAM_LABELS: Record<string, string> = {
  'f.checkNumber': 'CHECK NUMBER', 'f.apv': 'APV NUMBER', 'f.po': 'PO NUMBER', 'f.payee': 'SUPPLIER NAME',
  'f.status': 'STATUS', 'f.checkDateFrom': 'CHECK DATE (FROM)', 'f.checkDateTo': 'CHECK DATE (TO)',
  'f.readyAtFrom': 'READY ON (FROM)', 'f.readyAtTo': 'READY ON (TO)', 'f.list.readyAt': 'READY ON (VALUES)',
  'f.readyRequestedAtFrom': 'UPLOADED ON (FROM)', 'f.readyRequestedAtTo': 'UPLOADED ON (TO)', 'f.list.readyRequestedAt': 'UPLOADED ON (VALUES)',
  'f.availablePickupDateFrom': 'AVAILABLE DATE (FROM)', 'f.availablePickupDateTo': 'AVAILABLE DATE (TO)',
  'f.amountMin': 'AMOUNT (MIN)', 'f.amountMax': 'AMOUNT (MAX)',
  releasedFrom: 'DATE RELEASED (FROM)', releasedTo: 'DATE RELEASED (TO)',
  'f.list.checkNumber': 'CHECK NUMBER (VALUES)', 'f.list.apvNumbers': 'APV NUMBER (VALUES)',
  'f.list.poNumbers': 'PO NUMBER (VALUES)', 'f.list.payeeName': 'SUPPLIER NAME (VALUES)',
  'f.list.companyCode': 'COMPANY (VALUES)', 'f.list.bank': 'BANK (VALUES)', 'f.list.checkDate': 'CHECK DATE (VALUES)',
  'f.list.amount': 'AMOUNT (VALUES)', 'f.list.availablePickupDate': 'AVAILABLE DATE (VALUES)',
  'f.list.releasedAt': 'DATE RELEASED (VALUES)',
}

// CLEARED is pickable here (2026-11-05): a RELEASED cheque the bank has cleared.
const STATUSES: readonly DisplayStatus[] = DISPLAY_STATUSES

/**
 * Plain digits, or thousands grouped correctly by commas or by spaces (one
 * separator throughout), then at most two decimals. Checked on the typed value
 * BEFORE the separators are stripped: stripping first read "1,5" as 15.
 */
const AMOUNT_SHAPE = /^(?:\d{1,16}|\d{1,3}(?:,\d{3}){1,5}|\d{1,3}(?: \d{3}){1,5})(?:\.\d{1,2})?$/

/** A decimal STRING (rule 8), thousands separators allowed, or null. Never a JS number. */
export function parseAmountBound(raw: string): string | null {
  const t = raw.trim()
  if (!AMOUNT_SHAPE.test(t)) return null
  const v = t.replace(/[, ]/g, '')
  // Grouping can reach 18 integer digits; the column holds 16 (Decimal(18,2)).
  return /^\d{1,16}(\.\d{1,2})?$/.test(v) ? v : null
}

export type ParsedColumnFilters = {
  filters: ColumnFilters
  /**
   * STATUS, on ALL CHEQUES only: the ticked statuses, at least one. It narrows
   * `CheckFilters.status` (one) or `statusIn` (several), not a column filter of its own.
   */
  status: DisplayStatus[] | undefined
  /** Every non-empty box as typed (valid or not), for `base` and to render back. */
  values: Record<string, string>
  /** Parameter name → message, for each box that could not be read. */
  errors: Record<string, string>
}

export function parseColumnFilters(
  read: (name: FParam) => string | undefined,
  opts: { statusApplies: boolean },
): ParsedColumnFilters {
  const filters: ColumnFilters = {}
  const values: Record<string, string> = {}
  const errors: Record<string, string> = {}
  let status: DisplayStatus[] | undefined

  const take = (name: FParam): string => {
    const v = read(name)?.trim() ?? ''
    if (v) values[name] = v
    return v
  }
  const text = (name: FParam): string | undefined => take(name) || undefined
  const day = (name: FParam, edge: 'start' | 'end'): Date | undefined => {
    const v = take(name)
    if (!v) return undefined
    if (!isIsoDay(v)) { errors[name] = FILTER_MESSAGES.day; return undefined }
    return edge === 'start' ? manilaDayStart(v) : manilaDayEnd(v)
  }
  const amount = (name: FParam): string | undefined => {
    const v = take(name)
    if (!v) return undefined
    const parsed = parseAmountBound(v)
    if (parsed === null) errors[name] = FILTER_MESSAGES.amount
    return parsed ?? undefined
  }

  const lists: Partial<Record<ListKey, ValueList>> = {}
  for (const key of LIST_KEYS) {
    const name = listParam(key)
    const v = take(name)
    if (!v) continue
    const list = parseListNeedle(v)
    if (list) lists[key] = list
    else errors[name] = FILTER_MESSAGES.list
  }

  const parsed: ColumnFilters = {
    checkNumberContains: text('f.checkNumber'),
    apvContains: text('f.apv'),
    poContains: text('f.po'),
    payeeContains: text('f.payee'),
    from: day('f.checkDateFrom', 'start'),
    to: day('f.checkDateTo', 'end'),
    availableFrom: day('f.availablePickupDateFrom', 'start'),
    availableTo: day('f.availablePickupDateTo', 'end'),
    readyFrom: day('f.readyAtFrom', 'start'),
    readyTo: day('f.readyAtTo', 'end'),
    readyRequestedFrom: day('f.readyRequestedAtFrom', 'start'),
    readyRequestedTo: day('f.readyRequestedAtTo', 'end'),
    amountMin: amount('f.amountMin'),
    amountMax: amount('f.amountMax'),
    valueLists: Object.keys(lists).length > 0 ? lists : undefined,
  }
  for (const [k, v] of Object.entries(parsed)) {
    if (v !== undefined) (filters as Record<string, unknown>)[k] = v
  }

  if (opts.statusApplies) {
    // The ticked boxes, comma separated. One unreadable value refuses the box
    // whole: dropping it would list more statuses than the reader asked for.
    const picked = [...new Set(take('f.status').split(',').map((s) => s.trim()).filter(Boolean))]
    if (picked.length > 0) {
      if (picked.every((s) => (STATUSES as readonly string[]).includes(s))) status = picked as DisplayStatus[]
      else errors['f.status'] = FILTER_MESSAGES.status
    }
  }

  return { filters, status, values, errors }
}

/** The column filters in words, column order, for line 3 of the export's title block. */
export function describeColumnFilters(values: Readonly<Record<string, string>>): string[] {
  const parts: string[] = []
  const contains = (p: string, label: string) => { if (values[p]) parts.push(`${label} CONTAINS "${values[p]}"`) }
  const range = (from: string, to: string, label: string) => {
    const a = values[from]
    const b = values[to]
    if (a && b) parts.push(`${label}: ${a} TO ${b}`)
    else if (a) parts.push(`${label}: FROM ${a}`)
    else if (b) parts.push(`${label}: TO ${b}`)
  }
  contains('f.checkNumber', 'CHECK NO.')
  contains('f.apv', 'APV')
  contains('f.po', 'PO')
  contains('f.payee', 'SUPPLIER')
  range('f.checkDateFrom', 'f.checkDateTo', 'CHECK DATE')
  range('f.amountMin', 'f.amountMax', 'AMOUNT')
  if (values['f.status']) {
    parts.push(`STATUS: ${values['f.status'].split(',').map((s) => s.trim().replace(/_/g, ' ')).filter(Boolean).join(', ')}`)
  }
  range('f.readyRequestedAtFrom', 'f.readyRequestedAtTo', 'UPLOADED ON')
  range('f.readyAtFrom', 'f.readyAtTo', 'READY ON')
  range('f.availablePickupDateFrom', 'f.availablePickupDateTo', 'AVAILABLE DATE')
  for (const key of LIST_KEYS) {
    const list = parseListNeedle(values[listParam(key)] ?? '')
    if (!list) continue
    // Ids (company, bank) are named by count here: the title block has no option labels.
    const label = (PARAM_LABELS[listParam(key)] ?? key).replace(' (VALUES)', '')
    const shown = key === 'companyCode' || key === 'bank'
      ? `${list.values.length} PICKED`
      : list.values.slice(0, 5).map((v) => (v === '' ? '(BLANKS)' : v)).join(', ') + (list.values.length > 5 ? ` +${list.values.length - 5} MORE` : '')
    parts.push(`${label}: ${list.mode === 'out' ? 'ALL EXCEPT ' : ''}${shown}`)
  }
  return parts
}

/** The `f.*` pairs of a `base` — what SIGN ALL's confirm form writes back as hidden fields. */
export function columnParamsOf(base: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(base).filter(([k]) => (F_PARAMS as readonly string[]).includes(k)))
}

/** A refusal, in words: the export's 400 body and the print sheet's notice. */
export function describeRefusal(errors: Readonly<Record<string, string>>): string {
  const lines = Object.entries(errors).map(([name, message]) => `${PARAM_LABELS[name] ?? name}: ${message}`)
  return ['A FILTER COULD NOT BE READ, SO NOTHING WAS LISTED.', ...lines].join('\n')
}
