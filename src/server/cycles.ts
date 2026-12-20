import { lookup } from '../shared/directory'
import { ensure } from '../shared/errors'
import { currentCheck } from '../shared/follow'
import type { Review } from '../shared/review'
import type { Edition } from '../shared/standards'
import type { Journal, Revision } from './journal'

export function sameAuthority(a: Edition, b: Edition) {
  return (
    a.subject === b.subject &&
    lookup(a.issuer) === lookup(b.issuer) &&
    lookup(a.commission) === lookup(b.commission)
  )
}

export function nextObligation(r: Review) {
  ensure(
    r.filed && r.follow?.outcome && !r.replacedBy,
    'Open the filed decision before planning the next cycle.',
  )
  const due = currentCheck(r.follow)?.next
  ensure(due, 'Confirm the next internal review date first.')
  ensure(
    !r.follow.cycles?.some((c) => c.due === due),
    'A review is already linked to this date. Open it from the decision.',
    'changed',
  )
  return due
}

// Linking a review is a planning action. It does not discharge an obligation,
// migrate an approval or change the package that was filed.
export async function linkCycle(
  store: Journal,
  parent: Revision<Review>,
  child: { id: string; version: number; data: Review },
  op: string,
) {
  const r = parent.data,
    n = child.data
  const due = nextObligation(r)
  ensure(r.filed && r.follow, 'Open the filed decision first.')
  ensure(
    parent.id !== child.id && lookup(r.plan.cycle) !== lookup(n.plan.cycle),
    'Choose a different review cycle.',
  )
  ensure(
    !n.filed && !n.replacedBy && !n.fromDecision && !n.prior && n.opened >= r.filed.at,
    'Choose an independent, open review started after the filing.',
  )
  ensure(
    r.programme === n.programme &&
      lookup(r.campus) === lookup(n.campus) &&
      sameAuthority(r.edition, n.edition),
    'Keep the programme or institution, campus and accreditation body from the filed decision.',
  )
  const follow = { ...r.follow, cycles: [...(r.follow.cycles ?? []), { due, id: child.id }] }
  await store.together([
    {
      kind: 'review',
      id: parent.id,
      expected: parent.version,
      action: 'Linked next review cycle',
      op,
      data: { ...r, follow },
    },
    {
      kind: 'review',
      id: child.id,
      expected: child.version,
      action: child.version ? 'Linked prior decision' : 'Started review from decision',
      op,
      data: { ...n, fromDecision: { id: parent.id, version: parent.version, due } },
    },
  ])
}
