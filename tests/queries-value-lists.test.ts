import { describe, it, expect, beforeEach } from 'vitest'
import { testDb, resetDb } from './helpers/db'
import { makeCheck } from './helpers/factory'
import { countChecks, distinctColumnValues, listChecks } from '@/lib/queries'
import { manilaDayStart } from '@/lib/manila-day'

beforeEach(resetDb)

/** The check list's Excel checklist, server side (user request 2026-12-17). */
describe('value lists on the check list', () => {
  it('lists distinct values under the other filters, and filters on them, blanks included', async () => {
    const acme = await makeCheck({ payeeName: 'ACME', amount: '100.00', checkDate: manilaDayStart('2026-12-01') })
    const zeta = await makeCheck({ payeeName: 'ZETA', amount: '250.50', checkDate: manilaDayStart('2026-12-02') })
    const none = await makeCheck({ payeeName: null, amount: '100.00', checkDate: null })

    expect([...(await distinctColumnValues(testDb, {}, 'payeeName')).values].sort()).toEqual(['', 'ACME', 'ZETA'])
    expect([...(await distinctColumnValues(testDb, {}, 'amount')).values].sort()).toEqual(['100.00', '250.50'])
    expect([...(await distinctColumnValues(testDb, {}, 'checkDate')).values].sort()).toEqual(['', '2026-12-01', '2026-12-02'])
    // Another column's list narrows this one's values; its own does not.
    const onlyHundred = { valueLists: { amount: { mode: 'in' as const, values: ['100.00'] } } }
    expect([...(await distinctColumnValues(testDb, onlyHundred, 'payeeName')).values].sort()).toEqual(['', 'ACME'])
    expect([...(await distinctColumnValues(testDb, onlyHundred, 'amount')).values].sort()).toEqual(['100.00', '250.50'])

    const ids = async (f: Parameters<typeof listChecks>[1]) => (await listChecks(testDb, f)).map((c) => c.id).sort()
    expect(await ids({ valueLists: { payeeName: { mode: 'in', values: ['ACME', ''] } } })).toEqual([acme.id, none.id].sort())
    expect(await ids({ valueLists: { payeeName: { mode: 'out', values: ['ACME'] } } })).toEqual([zeta.id, none.id].sort())
    expect(await ids({ valueLists: { checkDate: { mode: 'in', values: ['2026-12-02'] } } })).toEqual([zeta.id])
    expect(await countChecks(testDb, { valueLists: { amount: { mode: 'in', values: [] } } })).toBe(0)
  })

  it('treats each APV as its own value and a check with none as (Blanks)', async () => {
    const two = await makeCheck({ apvNumbers: ['AP-1', 'AP-2'] })
    const one = await makeCheck({ apvNumbers: ['AP-2'] })
    const blank = await makeCheck({ apvNumbers: [] })
    expect([...(await distinctColumnValues(testDb, {}, 'apvNumbers')).values].sort()).toEqual(['', 'AP-1', 'AP-2'])
    const ids = async (values: string[], mode: 'in' | 'out' = 'in') =>
      (await listChecks(testDb, { valueLists: { apvNumbers: { mode, values } } })).map((c) => c.id).sort()
    expect(await ids(['AP-1'])).toEqual([two.id])
    expect(await ids(['AP-2', ''])).toEqual([two.id, one.id, blank.id].sort())
    expect(await ids(['AP-1'], 'out')).toEqual([one.id, blank.id].sort())
  })

  it('answers the shown statuses for STATUS, CLEARED apart from RELEASED', async () => {
    await makeCheck({ status: 'SIGNED' })
    const c = await makeCheck({ status: 'RELEASED' })
    await testDb.check.update({ where: { id: c.id }, data: { clearingStatus: 'CLEARED' } })
    expect([...(await distinctColumnValues(testDb, {}, 'status')).values].sort()).toEqual(['CLEARED', 'SIGNED'])
  })

  it('answers nothing for a refused filter', async () => {
    await makeCheck({ payeeName: 'ACME' })
    expect((await distinctColumnValues(testDb, { refused: true }, 'payeeName')).values).toEqual([])
  })
})

describe('READY ON (user request 2026-12-17)', () => {
  it('shows when a check was readied, filters on its Manila day, and lists those days', async () => {
    const a = await makeCheck({ status: 'READY_FOR_RELEASE' })
    const b = await makeCheck({ status: 'READY_FOR_RELEASE' })
    // 23:30 UTC on 16 Dec is 07:30 on 17 Dec in Manila.
    await testDb.check.update({ where: { id: a.id }, data: { readyAt: new Date('2026-12-16T23:30:00Z') } })
    await testDb.check.update({ where: { id: b.id }, data: { readyAt: new Date('2026-12-10T02:00:00Z') } })
    await makeCheck({ status: 'SIGNED' })
    expect([...(await distinctColumnValues(testDb, {}, 'readyAt')).values].sort()).toEqual(['', '2026-12-10', '2026-12-17'])
    const ids = async (f: Parameters<typeof listChecks>[1]) => (await listChecks(testDb, f)).map((c) => c.id)
    expect(await ids({ valueLists: { readyAt: { mode: 'in', values: ['2026-12-17'] } } })).toEqual([a.id])
    expect(await ids({ readyFrom: manilaDayStart('2026-12-17') })).toEqual([a.id])
  })
})
