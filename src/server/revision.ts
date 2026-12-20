import { subjectsFor } from '../shared/applicable'
import { compare } from '../shared/changes'
import type { DirectoryRow } from '../shared/directory'
import { ensure } from '../shared/errors'
import { accepted, isActive, type Review } from '../shared/review'
import type { Edition } from '../shared/standards'
import { type Access, visibleCheck } from './coverage'
import { stamp, unfinished } from './decisions'
import { emptyProfile, structure } from './expectations'
export function successor(a: Edition, b: Edition) {
  return (
    b.status === 'approved' &&
    a.subject === b.subject &&
    ((a.id === b.id && a.rev < b.rev) || b.prior === a.id)
  )
}
export function migrate(
  r: Review,
  prior: { id: string; version: number; reason: string },
  edition: Edition,
  cycle: string,
  actor: string,
  can: Access,
  p?: DirectoryRow,
): Review {
  ensure(
    !r.filed && !r.replacedBy,
    'Preserve the original review. Open the current edition to start a separate review.',
  )
  unfinished(r)
  ensure(
    !r.work.some(isActive),
    'Complete or withdraw outstanding requests before revising the review.',
  )
  ensure(successor(r.edition, edition), 'Choose the next approved edition for this review.')
  const next = subjectsFor(edition, p)
  const differences = new Set(
    compare(r.edition.rules, next.rules)
      .filter((d) => d.kinds.some((k) => k !== 'Template'))
      .map((d) => d.id),
  )
  const changedCycle = r.plan.cycle !== cycle
  const { visit, notice, target, milestones, confirmed, ...plan } = r.plan
  const revised: Review = {
    name: p?.name || r.name,
    campus: r.campus,
    programme: r.programme,
    profile: p && emptyProfile(p),
    owner: r.owner,
    prior,
    fromDecision: r.fromDecision,
    edition: next,
    plan: changedCycle
      ? { ...plan, cycle, milestones: [], confirmed: false }
      : { ...r.plan, cycle },
    opened: Date.now(),
    authority: stamp(actor, prior.reason),
    selected: next.rules.map((rule) => rule.id),
    reason: '',
    work: [],
    checks: [],
  }
  const anyScopeChange =
    changedCycle ||
    r.edition.level !== next.level ||
    r.edition.commission !== next.commission ||
    r.edition.issuer !== next.issuer ||
    (p &&
      r.profile &&
      (r.profile.name !== p.name ||
        r.profile.campus !== p.campus ||
        r.profile.award !== p.award ||
        r.profile.level !== p.level))
  const carry = r.checks.filter(
    (ch) =>
      r.selected.includes(ch.id) &&
      !anyScopeChange &&
      !differences.has(ch.id) &&
      next.rules.some((n) => n.id === ch.id),
  )
  revised.checks = carry.map((old) => {
    const state = visibleCheck(r, old, can, p)
    const copy = structuredClone(old)
    copy.items = copy.items.map((i) => {
      const status = state.items.find((v) => v.id === i.id)?.status
      if (status !== 'Accepted') delete i.accepted
      i.options = accepted(i).map((o) => ({
        ...o,
        request: undefined,
        trace: { via: 'Previous review' },
      }))
      return i
    })
    if (state.status !== 'Approved') delete copy.approved
    if (state.status !== 'Exempt') delete copy.exception
    return copy
  })
  revised.checks = structure(revised, p)
  return revised
}
