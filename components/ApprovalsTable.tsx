'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { RequestView } from '@/lib/approvals/queries'
import { formatMoney } from '@/lib/money'
import type { KitColumn, KitSort } from '@/lib/table-kit/types'
import { applyKit, distinctValues, manilaDay, needleError } from '@/lib/table-kit/match'
import { ApprovalDecision } from './ApprovalDecision'
import { KitHeaderRow } from './table-kit/KitHeaderRow'
import { FilterChips } from './table-kit/FilterChips'

const fmt = (d: Date) =>
  new Date(d).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export const KIND_LABEL = { MAKE_AVAILABLE: 'READY FOR RELEASE', WITHDRAW: 'REVERT TO SIGNED' } as const
const EXPECTED = { MAKE_AVAILABLE: ['SIGNED'], WITHDRAW: ['READY_FOR_RELEASE', 'SCHEDULED'] } as const

/** The columns, in kit terms, so each header has the Excel-style menu (user request 2026-12-17). */
const COLUMNS: KitColumn[] = [
  { key: 'kind', label: 'REQUEST', kind: 'enum', options: Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })) },
  { key: 'check', label: 'CHECK', kind: 'text' },
  { key: 'payee', label: 'PAYEE', kind: 'text' },
  { key: 'amount', label: 'AMOUNT', kind: 'amount', align: 'right' },
  { key: 'now', label: 'NOW', kind: 'text' },
  { key: 'detail', label: 'DETAIL', kind: 'text' },
  { key: 'requestedBy', label: 'REQUESTED BY', kind: 'text' },
  { key: 'requestedAt', label: 'REQUESTED ON', kind: 'date' },
]

function valueOf(r: RequestView, key: string): string | null {
  switch (key) {
    case 'kind': return r.kind
    case 'check': return r.checkNumber
    case 'payee': return r.payeeName
    case 'amount': return r.amount
    case 'now': return r.checkStatus.replace(/_/g, ' ')
    case 'detail': return r.kind === 'MAKE_AVAILABLE' ? (r.pickupDay ? `Pickup ${r.pickupDay}` : null) : r.reason
    case 'requestedBy': return r.requestedBy
    case 'requestedAt': return manilaDay(new Date(r.requestedAt))
    default: return null
  }
}

/** The open requests, with APPROVE / REJECT per row and over the ticked rows for the approver. */
export function ApprovalsTable({ rows: allRows, canDecide }: { rows: RequestView[]; canDecide: boolean }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [sort, setSort] = useState<KitSort>(null)
  const errors: Record<string, string> = {}
  for (const c of COLUMNS) {
    const e = filters[c.key]?.trim() ? needleError(c, filters[c.key]) : null
    if (e) errors[c.key] = e
  }
  const rows = useMemo(() => applyKit(allRows, COLUMNS, valueOf, filters, sort), [allRows, filters, sort])
  // Only rows still shown count: a request a filter hid is never decided with the ticked ones.
  const ids = rows.filter((r) => selected.has(r.id)).map((r) => r.id)
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const all = rows.length > 0 && rows.every((r) => selected.has(r.id))

  return (
    <div className="space-y-3">
      <FilterChips
        columns={COLUMNS} filters={filters} errors={errors}
        onClear={(k) => setFilters((f) => ({ ...f, [k]: '' }))} onClearAll={() => setFilters({})}
        count={{ shown: rows.length, total: allRows.length, capped: false }}
      />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-[11px] font-semibold tracking-widest text-slate-400">
            <KitHeaderRow
              columns={COLUMNS} widths={{}} sort={sort} filters={filters} errors={errors} cellClassName="px-3 py-2"
              values={(key) => () => distinctValues(allRows, COLUMNS, valueOf, filters, key)}
              onSort={(key, dir) => setSort(dir ? { key, dir } : null)}
              onFilter={(key, n) => setFilters((f) => ({ ...f, [key]: n }))}
              onResize={() => {}} onResizeEnd={() => {}}
              leading={canDecide ? (
                <th className="px-3 py-2">
                  <input type="checkbox" checked={all} aria-label="Select every request shown"
                    onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))} />
                </th>
              ) : undefined}
              trailing={canDecide ? <th className="px-3 py-2">DECIDE</th> : undefined}
            />
          </thead>
          <tbody className="divide-y divide-hairline">
            {rows.length === 0 && (
              <tr><td colSpan={COLUMNS.length + (canDecide ? 2 : 0)} className="p-8 text-center text-sm text-slate-500">NO REQUESTS MATCH THESE FILTERS.</td></tr>
            )}
            {rows.map((r) => {
              const stale = !(EXPECTED[r.kind] as readonly string[]).includes(r.checkStatus)
              return (
                <tr key={r.id} className={stale ? 'bg-amber-50/60' : ''}>
                  {canDecide && (
                    <td className="px-3 py-2">
                      <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.checkNumber ?? r.id}`} />
                    </td>
                  )}
                  <td className="px-3 py-2 font-medium text-navy">{KIND_LABEL[r.kind]}</td>
                  <td className="px-3 py-2">
                    <Link href={`/checks/${r.checkId}`} className="font-mono text-navy underline-offset-2 hover:underline">{r.checkNumber ?? '—'}</Link>
                    <span className="ml-2 text-xs text-slate-400">{r.company}</span>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{r.payeeName ?? '—'}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.amount ? formatMoney(r.amount, r.currency) : '—'}</td>
                  <td className="px-3 py-2">
                    <span className={stale ? 'font-medium text-amber-800' : 'text-slate-600'}>{r.checkStatus.replace(/_/g, ' ')}</span>
                    {stale && <span className="block text-[11px] text-amber-800">moved since the request — reject it</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-600">
                    {r.kind === 'MAKE_AVAILABLE' ? `Pickup ${r.pickupDay ?? '—'}` : r.reason}
                    {r.fromUpload && <span className="block text-[11px] text-slate-400">from {r.fromUpload}</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{r.requestedBy}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-600">{fmt(r.requestedAt)}</td>
                  {canDecide && <td className="px-3 py-2"><ApprovalDecision requestIds={[r.id]} compact /></td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {canDecide && ids.length > 0 && (
        <div className="sticky bottom-0 z-10 rounded-2xl bg-white p-4 shadow-lg ring-1 ring-slate-300">
          <p className="mb-2 text-sm font-semibold tracking-wide text-slate-900">{ids.length} SELECTED</p>
          <ApprovalDecision requestIds={ids} onDone={() => setSelected(new Set())} />
        </div>
      )}
    </div>
  )
}
