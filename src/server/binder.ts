import { dependentIds, type Template } from '../forms/schema'
import { mapped, outstanding } from '../forms/templates'
import { ensure } from '../shared/errors'
import { accepted, type Review, type ReviewCard } from '../shared/review'
import { type AccountProof, type Proof, refKey, revKey } from '../shared/source'
import type { Packet, Sourcing } from '../shared/submission'
import { currentRules } from './expectations'
import type { Revision } from './journal'

export function materials(r: Review, p: Pick<Packet, 'sources' | 'blank'>): Sourcing[] {
  const set = new Map<string, Sourcing>()
  const add = (
    proof: Proof,
    scope: Sourcing['scope'],
    rule?: string,
    label?: string,
    approval?: AccountProof,
  ) => {
    const key = revKey(proof)
    const entry = set.get(key) ?? { proof, scope, rules: [], labels: [], approval }
    if (rule && !entry.rules.includes(rule)) entry.rules.push(rule)
    if (label && !entry.labels.includes(label)) entry.labels.push(label)
    if (scope === 'rule') entry.scope = 'rule'
    set.set(key, entry)
  }
  for (const ch of currentRules(r)) {
    if (ch.exception) {
      add(ch.exception.source, 'exception', ch.id, undefined, ch.exception)
      continue
    }
    for (const item of ch.items) {
      for (const m of accepted(item)) {
        const a = item.accepted
        add(m.proof, 'rule', ch.id, item.title, a && { actor: a.actor, at: a.at, reason: '' })
      }
      if (item.basis) add(item.basis, 'baseline', undefined, 'Expected items')
    }
  }
  if (r.plan.notice) add(r.plan.notice, 'notice')
  for (const s of r.edition.sources) if (s.proof) add(s.proof, 'authority')
  for (const extra of p.sources) add(extra.proof, 'extra', undefined, undefined, extra.accepted)
  if (p.blank) add(p.blank, 'original')
  return [...set.values()]
}
export function checkReady(status: ReviewCard) {
  ensure(!status.partial, 'Restore the excluded requirements to submit a full review.')
  ensure(!status.open, 'Complete all open evidence requests first.')
  ensure(
    !status.changed && !status.needsAttention,
    'Recheck the changed or inaccessible sources in the checklist.',
  )
  ensure(
    status.eligible,
    'Finish the search and approve every requirement in the checklist before preparing a submission.',
  )
}
export function unseal(p: Packet) {
  ensure(
    !p.receipt,
    'This submission is filed. Keep the original and record a correction separately.',
  )
  p.approval = undefined
  p.sign = undefined
  p.message = undefined
  p.enclosures = undefined
}
export function revise(p: Packet) {
  unseal(p)
  p.prepared = undefined
}
export function invalidate(p: Packet, t: Template | undefined, ids: Iterable<string>) {
  revise(p)
  if (t) {
    for (const id of ids) {
      for (const affected of dependentIds(t, id)) {
        const entry = p.entries[affected]
        if (entry) entry.approved = undefined
      }
    }
  }
}
export function unlink(p: Packet, t: Template | undefined, removed: Set<string>) {
  const affected = Object.keys(p.entries).filter((k) =>
    p.entries[k].links.some((key) => removed.has(key)),
  )
  invalidate(p, t, affected)
  if (
    p.guide &&
    [p.guide.instructions.source, p.guide.primary, ...p.guide.extras.map((x) => x.source)].some(
      (k) => removed.has(k),
    )
  )
    p.guide = undefined
}
export function freeze(
  row: Revision<Review>,
  institution: string,
  previous?: { r: Review; p: Packet },
): Packet {
  const r = row.data
  const t = mapped(r.edition)
  const mapping = t ? { id: t.id, revision: t.revision } : undefined
  ensure(
    !r.filed && !r.replacedBy && !previous?.p.receipt,
    'Only an active, unfiled review can be prepared.',
  )
  ensure(
    r.selected.length === r.edition.rules.length && currentRules(r).length === r.selected.length,
    'Complete the full checklist first.',
  )
  const next: Packet = {
    review: row.version,
    number: (previous?.p.number ?? 0) + 1,
    at: Date.now(),
    institution,
    mapping,
    sources: [],
    entries: {},
  }
  if (!previous) return next
  const old = previous.p
  const built = materials(r, next)
  const used = new Set(built.map((v) => refKey(v.proof)))
  next.sources = old.sources.filter((v) => !used.has(refKey(v.proof)))
  const approved = new Set(previous.r.work.filter((w) => w.phase === 'closed').map((w) => w.id))
  for (const request of [...r.work].reverse()) {
    if (
      request.extra?.purpose !== 'support' ||
      request.phase !== 'closed' ||
      approved.has(request.id)
    )
      continue
    const round = request.rounds.findLast((s) => s.review?.decision === 'accepted')
    if (!round?.review || used.has(refKey(round.proof))) continue
    next.sources = next.sources.filter((s) => refKey(s.proof) !== refKey(round.proof))
    next.sources.push({
      proof: round.proof,
      accepted: { actor: round.review.actor, at: round.review.at, reason: round.review.reason },
    })
  }
  if (mapping?.id !== old.mapping?.id || mapping?.revision !== old.mapping?.revision) return next
  next.assisted = old.assisted
  next.guide = old.guide
  next.blank = old.blank
  next.entries = structuredClone(old.entries)
  const before = materials(previous.r, old)
  const after = new Set(materials(r, next).map((v) => revKey(v.proof)))
  const removed = new Set(before.map((v) => revKey(v.proof)).filter((id) => !after.has(id)))
  unlink(next, t, removed)
  if (institution !== old.institution) invalidate(next, t, ['university'])
  return next
}
export function assertCurrent(p: Packet, row: Revision<Review>) {
  ensure(
    !p.receipt && !row.data.filed && !row.data.replacedBy,
    'This copy is closed. Open its current record.',
  )
  ensure(
    row.version === p.review,
    'The checklist changed. Refresh the approved evidence version and review the affected answers.',
    'changed',
  )
  const t = mapped(row.data.edition)
  ensure(
    t?.id === p.mapping?.id && t?.revision === p.mapping?.revision,
    'The form mapping changed. Prepare a new version to continue.',
    'changed',
  )
  return t
}
export function progress(p: Packet, t?: Template) {
  if (p.receipt) return 'Submitted'
  if (p.sign) return p.sign.mode
  if (p.approval) return 'Approved'
  if (p.prepared) return 'Ready to review'
  if (!t) return 'Evidence index'
  const n = outstanding(t, p).length
  return n ? n + ' to review' : 'Ready to prepare'
}
