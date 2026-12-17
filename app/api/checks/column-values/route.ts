import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { distinctColumnValues, getFilterOptions } from '@/lib/queries'
import { resolveDashboardQuery, type DashboardSearchParams } from '@/lib/dashboard-params'
import { LIST_KEYS, type ListKey } from '@/lib/column-filters'
import { MAIN_LIST_KINDS } from '@/lib/table-kit/main-list'
import { sortValues } from '@/lib/table-kit/values'

/**
 * The Excel checklist's values for one column of the check list (user request
 * 2026-12-17). The list pages 200 at a time, so the values come from here —
 * every cheque the view's OTHER filters match — not from the rows on screen.
 *
 * Authenticates itself on its first line, as the export does: a route handler
 * has nothing in front of it locally (CLAUDE.md, middleware). It answers
 * payee names and amounts, so a 401 before any read.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function GET(request: Request): Promise<Response> {
  const user = await getSessionUser()
  if (!user) return json({ error: 'UNAUTHORISED' }, 401)

  const params = new URL(request.url).searchParams
  const col = params.get('col') ?? ''
  const key = col === 'status' || (LIST_KEYS as readonly string[]).includes(col) ? (col as ListKey | 'status') : null
  if (!key) return json({ error: 'UNKNOWN COLUMN' }, 400)

  const firstValues: Record<string, string> = {}
  for (const [k, v] of params.entries()) if (k !== 'col' && !(k in firstValues)) firstValues[k] = v
  const options = await getFilterOptions(prisma)
  const query = resolveDashboardQuery(firstValues as DashboardSearchParams, options)
  const set = await distinctColumnValues(prisma, query.filters, key)
  return json({ values: sortValues({ kind: MAIN_LIST_KINDS[key] }, set.values), truncated: set.truncated ?? false })
}
