import { describe, it, expect } from 'vitest'
import type { KitColumn } from '@/lib/table-kit/types'
import {
  BLANK, canonicalAmount, dateTree, humanList, listNeedle, needleToTicks, normaliseValue, parseListNeedle, sortValues,
  ticksToNeedle, valueLabel,
} from '@/lib/table-kit/values'
import { applyKit, distinctValues, humanNeedle, matches, needleError } from '@/lib/table-kit/match'

const text: KitColumn = { key: 'payee', label: 'PAYEE', kind: 'text' }
const date: KitColumn = { key: 'd', label: 'DATE', kind: 'date' }
const amount: KitColumn = { key: 'a', label: 'AMOUNT', kind: 'amount' }

describe('value-list needles (Excel checklist, 2026-12-17)', () => {
  it('round-trips include and exclude lists, commas and quotes included', () => {
    const n = listNeedle({ mode: 'in', values: ['ACME, INC.', 'O"NEIL', BLANK] })
    expect(parseListNeedle(n)).toEqual({ mode: 'in', values: ['ACME, INC.', 'O"NEIL', ''] })
    expect(parseListNeedle('![]')).toEqual({ mode: 'out', values: [] })
    expect(parseListNeedle('$[1,2]')).toBeNull()
    expect(parseListNeedle('$[oops')).toBeNull()
    expect(parseListNeedle('acme')).toBeNull()
  })

  it('writes no filter when every value is ticked, and the shorter list otherwise', () => {
    const u = ['A', 'B', 'C', 'D']
    expect(ticksToNeedle(u, new Set(u))).toBe('')
    expect(parseListNeedle(ticksToNeedle(u, new Set(['A'])))).toEqual({ mode: 'in', values: ['A'] })
    expect(parseListNeedle(ticksToNeedle(u, new Set(['A', 'B', 'C'])))).toEqual({ mode: 'out', values: ['D'] })
    expect([...needleToTicks(u, { mode: 'out', values: ['D'] })]).toEqual(['A', 'B', 'C'])
  })

  it('normalises dates, amounts and blanks the way the list compares them', () => {
    expect(normaliseValue(date, '2026-12-17T08:00:00Z')).toBe('2026-12-17')
    expect(normaliseValue(amount, '1,234.5')).toBe('1234.50')
    expect(normaliseValue(text, '  ')).toBe(BLANK)
    expect(normaliseValue(text, null)).toBe(BLANK)
    expect(canonicalAmount('-5')).toBe('-5.00')
    expect(valueLabel(amount, '1234567.50')).toBe('1,234,567.50')
    expect(valueLabel(text, BLANK)).toBe('(Blanks)')
  })

  it('sorts amounts by size, dates newest first, text A to Z, blanks last', () => {
    expect(sortValues(amount, ['100.00', BLANK, '9.00'])).toEqual(['9.00', '100.00', BLANK])
    expect(sortValues(date, ['2025-01-02', '2026-03-04'])).toEqual(['2026-03-04', '2025-01-02'])
    expect(sortValues(text, ['b', BLANK, 'A'])).toEqual(['A', 'b', BLANK])
  })

  it('groups dates as Excel does: year, month, day', () => {
    expect(dateTree(['2026-12-17', '2026-12-01', '2026-11-30', '2025-01-02', BLANK])).toEqual([
      { year: '2026', months: [{ month: '12', days: ['2026-12-17', '2026-12-01'] }, { month: '11', days: ['2026-11-30'] }] },
      { year: '2025', months: [{ month: '01', days: ['2025-01-02'] }] },
    ])
  })

  it('matches rows on a list, blanks included, and refuses an unreadable list', () => {
    const keep = listNeedle({ mode: 'in', values: ['ACME', BLANK] })
    expect(matches(text, 'ACME', keep)).toBe(true)
    expect(matches(text, null, keep)).toBe(true)
    expect(matches(text, 'ZETA', keep)).toBe(false)
    expect(matches(amount, '1,000', listNeedle({ mode: 'out', values: ['1000.00'] }))).toBe(false)
    expect(needleError(text, '$[oops')).not.toBeNull()
    expect(applyKit([{ v: 'ACME' }], [text], (r) => r.v, { payee: '$[oops' }, null)).toEqual([])
  })

  it('lists a column\'s values under every OTHER column\'s filter, as Excel does', () => {
    const rows = [
      { payee: 'ACME', d: '2026-12-01' },
      { payee: 'ZETA', d: '2026-12-02' },
      { payee: null, d: '2026-12-02' },
    ]
    const cols = [text, date]
    const v = (r: (typeof rows)[number], k: string) => (k === 'payee' ? r.payee : r.d)
    const filters = { payee: listNeedle({ mode: 'in', values: ['ACME'] }), d: '~eq:2026-12-02' }
    // PAYEE's own filter is ignored; DATE's is not.
    expect(distinctValues(rows, cols, v, filters, 'payee').values).toEqual(['ZETA', BLANK])
  })

  it('reads a list on a chip', () => {
    expect(humanNeedle(text, listNeedle({ mode: 'in', values: ['A', 'B', 'C', 'D'] }))).toBe('A, B, C +1 MORE')
    expect(humanList(text, { mode: 'out', values: [BLANK] })).toBe('ALL EXCEPT (Blanks)')
  })
})
