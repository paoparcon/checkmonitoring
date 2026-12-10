import type { Prisma, PrismaClient } from '@prisma/client'
import type { LoadedSettings } from '@/lib/settings/read'

type Db = PrismaClient | Prisma.TransactionClient

/** A person whose approval an availability change waits on. */
export type Approver = { id: string; name: string; email: string }

export type ApproverInForce = {
  /**
   * The ACTIVE users the setting names, by name. Empty: nobody, and no
   * approval step. Since 2026-12-10 (user ruling: "Both of us approve") the
   * setting holds several people and any ONE of them decides a request.
   */
  approvers: Approver[]
  /** The setting holds at least one id. */
  configured: boolean
  /** How many stored ids name no ACTIVE user — ignored, and said on screen. */
  inactive: number
  /** The setting holds ids but none names an active user — treated as nobody. */
  invalid: boolean
}

export const APPROVER_SETTING = 'approval.availabilityApprover' as const

/** The ids a stored value names: comma-separated, blanks dropped, duplicates folded. A single id (the pre-2026-12-10 shape) is a list of one. */
export function approverIds(stored: string): string[] {
  const ids = stored.split(',').map((s) => s.trim()).filter((s) => s !== '')
  return [...new Set(ids)]
}

/**
 * Resolves `approval.availabilityApprover` to people (spec
 * 2026-11-05-availability-approval-design §3, widened 2026-12-10). An id that
 * names a deactivated or missing user is left out: the gate must never queue a
 * request nobody can decide. Read per request, like every setting.
 */
export async function loadApprover(db: Db, settings: LoadedSettings): Promise<ApproverInForce> {
  const ids = approverIds(settings.values[APPROVER_SETTING])
  if (ids.length === 0) return { approvers: [], configured: false, inactive: 0, invalid: false }
  const users = await db.user.findMany({
    where: { id: { in: ids }, active: true }, select: { id: true, name: true, email: true }, orderBy: { name: 'asc' },
  })
  return { approvers: users, configured: true, inactive: ids.length - users.length, invalid: users.length === 0 }
}

/** True when `actorId` is one of the approvers in force. */
export function isApprover(actorId: string, approvers: readonly Approver[]): boolean {
  return approvers.some((a) => a.id === actorId)
}

/** True when `actor` may decide requests: an approver in force, or — when none is set — a Finance Admin, so requests left over from a cleared setting can still be closed. */
export function canDecide(actor: { id: string; role: 'FINANCE_USER' | 'FINANCE_ADMIN' }, approvers: readonly Approver[]): boolean {
  if (approvers.length > 0) return isApprover(actor.id, approvers)
  return actor.role === 'FINANCE_ADMIN'
}

/** "Paolo Parcon", "Maureen Felix or Paolo Parcon", "A, B or C" — the approvers as a sentence says them. */
export function approverNames(approvers: readonly { name: string }[]): string {
  const names = approvers.map((a) => a.name)
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}
