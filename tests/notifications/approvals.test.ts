import { describe, it, expect, beforeEach } from 'vitest'
import { testDb, resetDb } from '../helpers/db'
import { makeUser, makeCheck } from '../helpers/factory'
import { notifyApprovalRequested } from '@/lib/notifications/approvals'

beforeEach(resetDb)

describe('notifyApprovalRequested', () => {
  it('tells every approver once (several approvers since 2026-12-10)', async () => {
    const paolo = await makeUser('FINANCE_ADMIN')
    const maureen = await makeUser()
    const ana = await makeUser()
    const check = await makeCheck({ status: 'SIGNED' })
    await notifyApprovalRequested(testDb, {
      approverIds: [paolo.id, maureen.id, paolo.id], requester: { name: ana.name }, kind: 'MAKE_AVAILABLE', checkIds: [check.id], pickupDay: '2026-12-11',
    })
    const rows = await testDb.notification.findMany({ where: { kind: 'APPROVAL_REQUESTED' } })
    expect(rows.map((r) => r.userId).sort()).toEqual([paolo.id, maureen.id].sort())
  })

  it('writes nothing with no approvers', async () => {
    const check = await makeCheck({ status: 'SIGNED' })
    await notifyApprovalRequested(testDb, { approverIds: [], requester: { name: 'A' }, kind: 'WITHDRAW', checkIds: [check.id] })
    expect(await testDb.notification.count()).toBe(0)
  })
})
