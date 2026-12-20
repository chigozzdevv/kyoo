import type { DirectoryRow } from '../shared/directory'
import { ensure, permit } from '../shared/errors'
import {
  accepted,
  type Check,
  canApproveTogether,
  type Expected,
  type ItemDecision,
  isActive,
  type Review,
  type Work,
} from '../shared/review'
import { type AccountProof, type Proof, revKey } from '../shared/source'
import type { Rule } from '../shared/standards'
import { type Authority, mayDecide } from './authority'
import { type Access, activeRequest, newRound, visibleCheck, visibleItem } from './coverage'
import { identifyDuplicates } from './evidence'
import { checkFor, itemFor } from './expectations'
export const stamp = (actor: string, reason: string): AccountProof => ({
  actor,
  at: Date.now(),
  reason,
})
export const openReview = (r: Review) =>
  ensure(
    !r.filed && !r.replacedBy,
    r.filed
      ? 'This copy has been filed. Record a supplement or start a linked review.'
      : 'Use the linked revision to continue this review.',
    'changed',
  )
export function noWorkOn(r: Review, check: string) {
  ensure(
    !r.work.some((w) => isActive(w) && w.check === check),
    'Complete or withdraw the open request before changing this requirement.',
  )
}
export function unfinished(s: Review) {
  ensure(
    !s.scan || s.scan.completed || s.scan.paused,
    'Pause the evidence search before changing the checklist.',
    'changed',
  )
}
export function guardMatch(r: Review, check: Check, item: Expected, proof: Pick<Proof, 'sha'>) {
  if (!['exam', 'calendar'].includes(item.kind)) return
  const used = check.items.some(
    (i) => i.id !== item.id && accepted(i).some((c) => c.proof.sha === proof.sha),
  )
  ensure(
    !used,
    'This document has already been accepted for a different entry. Supply the distinct record for this one.',
  )
  const previous = r.work
    .flatMap((w) => w.rounds)
    .some(
      (s) =>
        s.proof.sha === proof.sha && s.item !== item.id && check.items.some((i) => i.id === s.item),
    )
  ensure(
    !previous,
    'This matches a paper or calendar already supplied for a different entry. Inspect the original and choose a distinct record.',
  )
}
export const manualChecks = (rule: Rule) => rule.checks
export function acceptEvidence(
  r: Review,
  id: string,
  decisions: ItemDecision[],
  actor: Authority,
  separate: boolean,
  can: Access,
  p?: DirectoryRow,
  request?: Work,
) {
  openReview(r)
  unfinished(r)
  const { check, rule } = checkFor(r, id)
  ensure(!check.exception, 'Restore this requirement before reviewing its records.')
  ensure(
    decisions.length && new Set(decisions.map((d) => d.id)).size === decisions.length,
    'Choose distinct evidence items.',
  )
  const batch = decisions.length > 1
  if (batch) ensure(canApproveTogether(rule), 'Review these records individually.')
  const view = visibleCheck(r, check, can, p)
  ensure(!view.reason, 'Update the baseline before approving evidence.')
  const selected: Proof[] = []
  for (const d of decisions) {
    const item = itemFor(check, d.id)
    const w = activeRequest(r, d.id)
    ensure(!w || w.id === request?.id, 'Review the replacement from the linked request.')
    const round = request && newRound(request, d.id)
    if (request)
      ensure(
        round &&
          request.items.includes(d.id) &&
          d.matches.length === 1 &&
          revKey(round.proof) === d.matches[0],
        'Review the exact response version before deciding.',
        'changed',
      )
    ensure(
      item.kind !== 'baseline',
      'Confirm the baseline on the programme before checking the evidence.',
    )
    const state = visibleItem(item, can, w)
    ensure(
      state.status !== 'Accepted' || !batch,
      'An item was already accepted. Refresh this list.',
      'changed',
    )
    ensure(
      !item.basis || (can(item.basis).record && !can(item.basis).stale),
      'The approved schedule changed or is unavailable. Review it first.',
      'changed',
    )
    if (item.basis) selected.push(item.basis)
    ensure(
      d.matches.length && new Set(d.matches).size === d.matches.length,
      'Select each version once.',
    )
    if (['calendar', 'exam'].includes(item.kind))
      ensure(d.matches.length === 1, 'Accept one distinct record for this entry.')
    const checks = manualChecks(rule)
    ensure(
      checks.every((x) => d.checks.includes(x)) && d.checks.every((x) => checks.includes(x)),
      'Confirm every required check against the source.',
    )
    if (batch)
      ensure(
        item.kind === rule.method &&
          d.matches[0] === state.ready &&
          !state.denied &&
          !state.work &&
          state.status === 'For review',
        'Only unambiguous current records are eligible for batch approval. Review exceptions one at a time.',
      )
    for (const rev of d.matches) {
      const m = item.options.find((c) => revKey(c.proof) === rev)
      ensure(
        m && !m.rejected && !m.retired,
        'The selected record is no longer available for approval.',
        'changed',
      )
      const a = can(m.proof)
      permit(a.record)
      ensure(!a.stale, 'The selected version changed. Inspect the latest record.', 'changed')
      ensure(
        m.result !== 'wrong' && !m.duplicateOf,
        'Resolve the conflicting record or duplicate before acceptance.',
      )
      ensure(m.result !== 'unreadable', 'Request a readable copy before accepting this record.')
      mayDecide(actor, separate, m.submittedBy)
      // A second source path or a renamed copy cannot defeat separation of duties.
      if (separate)
        ensure(
          !r.work.some((w) =>
            w.rounds.some((s) => s.actor === actor.actor && s.proof.sha === m.proof.sha),
          ),
          'A different reviewer must decide evidence you supplied.',
          'access',
        )
      guardMatch(r, check, item, m.proof)
      if (m.result === 'question' || state.status === 'Needs checking' || checks.length)
        ensure(
          d.reason.trim().length >= 8 && (!batch || m.result === 'match'),
          'Record how you resolved the question and where you verified it in the original.',
        )
      selected.push(m.proof)
    }
    const reason = d.reason || 'Checked against the approved baseline and selected exact version.'
    item.accepted = { ...stamp(actor.actor, reason), checks: d.checks, matches: d.matches }
    if (round) round.review = { ...stamp(actor.actor, reason), decision: 'accepted' }
  }
  delete check.approved
  identifyDuplicates(check)
  return selected
}
export function approveCheck(
  r: Review,
  id: string,
  actor: Authority,
  separate: boolean,
  can: Access,
  p?: DirectoryRow,
) {
  openReview(r)
  unfinished(r)
  mayDecide(actor, separate)
  const { check } = checkFor(r, id)
  const visible = visibleCheck(r, check, can, p)
  noWorkOn(r, id)
  const changed = visible.items.find((i) => i.status === 'Changed')
  ensure(
    !changed,
    (changed?.period || changed?.title || 'An evidence version') +
      ' changed. Recheck current versions and approve the updated record first.',
    'changed',
  )
  ensure(
    !check.exception &&
      !visible.reason &&
      visible.items.length &&
      visible.items.every((x) => x.status === 'Accepted'),
    'Each required item needs a current acceptance before this requirement can be approved.',
  )
  const refs: Proof[] = []
  for (const i of check.items) {
    if (i.basis) refs.push(i.basis)
    for (const option of accepted(i)) {
      mayDecide(actor, separate, option.submittedBy)
      refs.push(option.proof)
    }
  }
  ensure(refs.length, 'No evidence is linked to this requirement.')
  check.approved = stamp(
    actor.actor,
    'Confirmed all ' + check.items.length + ' accepted entries against this requirement.',
  )
  return refs
}
