import type { DirectoryRow } from '../shared/directory'
import { ensure, permit } from '../shared/errors'
import {
  type Assessment,
  type Check,
  distinct,
  isActive,
  isGap,
  type PresentedItem,
  type Review,
  type Work,
} from '../shared/review'
import { revKey, type SourceData } from '../shared/source'
import type { Need, Proposal } from '../shared/work'
import { type Authority, allow, assigned, mayDecide } from './authority'
import { type Access, activeRequest, newRound, responded, visibleCheck } from './coverage'
import { topicPrompt } from './criteria'
import { guardMatch, openReview, stamp, unfinished } from './decisions'
import { assess, identifyDuplicates, makeCandidate, upsertCandidate } from './evidence'
import { checkFor, itemFor, shortId } from './expectations'

export function workFor(r: Review, id: string) {
  const w = r.work.find((x) => x.id === id)
  permit(w)
  return w
}
// Only the expected values intentionally shared by the coordinator belong in the
// recipient's view. Do not include the timetable, candidate contents, filenames or authors.
export function shareNeed(item: PresentedItem): Need {
  const { id, kind, title, period, course } = item
  const code = course?.code
  const bad = item.options.find(
    (x) => !x.rejected && !x.retired && !x.stale && x.result === 'wrong',
  )
  const reason =
    bad?.duplicateOf || bad?.reason.startsWith('Duplicate content.')
      ? 'A duplicate was supplied. Send the distinct original for this entry.'
      : bad && /session|This paper is from|calendar covers/i.test(bad.reason)
        ? 'The session does not match. Supply the record for the stated period.'
        : bad
          ? 'The supplied record does not match this requirement.'
          : item.status === 'Unreadable'
            ? 'The copy could not be read. Send an accessible original.'
            : item.status === 'Access needed'
              ? 'The review team needs a copy it can open.'
              : item.status === 'Changed'
                ? 'The source changed. Send the current approved version.'
                : item.status === 'Needs checking'
                  ? 'The existing evidence needs clarification or a replacement.'
                  : item.kind === 'baseline'
                    ? 'The review team needs the approved timetable to identify the expected papers.'
                    : 'The review team has not found this record.'
  return { id, kind, title, code, period, reason }
}
export function proposeWork(
  r: Review,
  review: string,
  p: Proposal,
  actor: string,
  op: string,
  can: Access,
  programme?: DirectoryRow,
) {
  openReview(r)
  unfinished(r)
  const { check } = checkFor(r, p.check)
  ensure(!check.exception, 'Restore this requirement before requesting changes.')
  ensure(
    p.items.length && p.items.length === distinct(p.items).length,
    'Select each missing item once.',
  )
  const view = visibleCheck(r, check, can, programme)
  ensure(!view.reason, 'Update the baseline before requesting evidence.')
  ensure(view.status !== 'Approved', 'Reopen this requirement before requesting changes.')
  if (check.approved) delete check.approved
  const needs = p.items.map((id) => {
    ensure(
      !activeRequest(r, id),
      'There is already an open request. Open it from Requests.',
      'changed',
    )
    const i = view.items.find((i) => i.id === id)
    ensure(
      i &&
        !i.missing &&
        (isGap(i.status) || i.status === 'Needs checking' || i.status === 'Not checked'),
      'Check the current gaps before sending this request.',
      'changed',
    )
    const original = itemFor(check, id)
    permit(!original.basis || i.basisRecord)
    ensure(!i.basis || !can(i.basis).stale, 'Check the updated timetable first.', 'changed')
    ensure(!i.accepted || i.status === 'Changed', 'Review the existing acceptance first.')
    if (i.status === 'Changed' || i.status === 'Access needed') delete original.accepted
    const need = shareNeed(i)
    const prompt = topicPrompt(view.rule, i)
    if (prompt) need.reason = prompt
    else if (i.kind === 'baseline' && view.rule.course)
      need.reason =
        'Supply the approved schedule with course codes, periods and the required offerings.'
    return need
  })
  ensure(
    !needs.some((i) => i.kind === 'baseline') || needs.every((i) => i.kind === 'baseline'),
    'Request the baseline before the individual documents.',
  )
  const w: Work = {
    assigned: p.assigned,
    due: p.due,
    items: p.items,
    check: p.check,
    note: p.note,
    id: shortId([review, actor, op]),
    created: Date.now(),
    by: actor,
    phase: 'creating',
    rounds: [],
    needs,
  }
  r.work.unshift(w)
  return w
}
export function openWork(r: Review, w: Work) {
  if (w.extra?.purpose === 'finding')
    ensure(r.filed, 'Only a filed review can receive a follow-up response.')
  else openReview(r)
}
// A review shares one journal across many departments. Compare only the dependencies
// of this assignment before accepting an older contributor view on the latest row.
// Decisions and handoff still require the exact review revision.
export function requireSameAssignment(before: Review, current: Review, id: string) {
  const dependencies = (r: Review) => {
    const work = r.work.find((x) => x.id === id)
    if (!work) return
    const finding =
      work.extra?.purpose === 'finding'
        ? r.follow?.findings.find((x) => x.id === work.extra?.target)
        : undefined
    return JSON.stringify({
      work: { ...work, lastSync: undefined },
      finding,
      name: r.name,
      owner: r.owner,
      campus: r.campus,
      programme: r.programme,
      profile: r.profile,
      programmeVersion: r.programmeVersion,
      plan: r.plan,
      edition: r.edition,
      selected: r.selected,
      replacedBy: r.replacedBy,
      filed: r.filed,
      check: work.extra ? undefined : r.checks.find((x) => x.id === work.check),
    })
  }
  const previous = dependencies(before)
  ensure(
    previous && previous === dependencies(current),
    'The assignment, requested evidence or responses changed. Reopen the request to check the current details.',
    'changed',
  )
}
export function workCheck(r: Review, w: Work) {
  return w.extra ? { check: w.extra.check, rule: undefined } : checkFor(r, w.check)
}
export function askForRecord(
  r: Review,
  id: string,
  request: { assigned: string; title: string; due: string; note: string },
  actor: Authority,
  op: string,
  finding?: string,
) {
  allow(actor, 'lead')
  if (finding) ensure(r.filed, 'File the review before assigning a finding.')
  else {
    openReview(r)
    unfinished(r)
  }
  const target = finding ?? request.title.trim().toLowerCase().replace(/\s+/g, ' ')
  const purpose = finding ? 'finding' : 'support'
  ensure(
    !r.work.some((w) => w.extra?.purpose === purpose && w.extra.target === target && isActive(w)),
    'Another request covers this record. Open Requests to continue.',
    'changed',
  )
  const key = shortId([id, purpose, target, actor.actor, op])
  const item = shortId([key, 'evidence'])
  const need: Need = {
    id: item,
    kind: finding ? 'finding' : 'additional',
    title: request.title,
    period: '',
    reason: finding
      ? 'Provide the requested corrective evidence.'
      : 'Provide the current supporting document for review.',
  }
  const extra: Work['extra'] = {
    purpose,
    target,
    check: { id: key, items: [{ ...need, options: [] }] },
  }
  const w: Work = {
    id: key,
    check: key,
    items: [item],
    created: Date.now(),
    by: actor.actor,
    assigned: request.assigned,
    due: request.due,
    note: request.note,
    phase: 'creating',
    needs: [need],
    rounds: [],
    extra,
  }
  r.work.unshift(w)
  return w
}
export function acceptRecord(
  w: Work,
  d: { id: string; matches: string[]; reason: string },
  user: Authority,
  separate: boolean,
  author?: string,
) {
  const round = newRound(w, d.id)
  ensure(
    w.extra &&
      w.phase === 'open' &&
      w.items.includes(d.id) &&
      round &&
      d.matches.length === 1 &&
      d.matches[0] === revKey(round.proof),
    'Check the current submitted revision before approving.',
    'changed',
  )
  mayDecide(user, separate, round.actor)
  mayDecide(user, separate, author)
  ensure(d.reason.trim().length >= 8, 'Explain what the source establishes and give its location.')
  round.review = { ...stamp(user.actor, d.reason), decision: 'accepted' }
  return round.proof
}
export function correctable(r: Review, w: Work, id: string, user: Authority) {
  assigned(user, w.assigned)
  openWork(r, w)
  ensure(
    w.phase === 'open' && w.jira,
    'This request is no longer open for responses. Refresh it.',
    'changed',
  )
  permit(w.items.includes(id))
  const { rule, check } = workCheck(r, w)
  const item = itemFor(check, id)
  ensure(!responded(w, id), 'This item is already approved.', 'changed')
  ensure(
    !newRound(w, id),
    'The review team has your response. Wait for their decision before replacing it.',
    'changed',
  )
  return { item, rule, check }
}
export function validateResponse(
  r: Review,
  w: Work,
  id: string,
  user: Authority,
  s: Pick<SourceData, 'document'> & { proof: { sha: string } },
) {
  const { item, rule, check } = correctable(r, w, id, user)
  const assessment: Assessment = rule
    ? assess(rule, item, s, r.profile)
    : s.document.issue || !s.document.parts.some((x) => x.trim())
      ? {
          result: 'unreadable',
          reason: s.document.issue || 'Supply a readable copy of the requested record.',
          points: [],
          location: 'Source document',
        }
      : {
          result: 'question',
          reason:
            'Check the requested details against the original record. Record the relevant page or section.',
          points: [],
          location: 'Full record',
        }
  ensure(assessment.result !== 'wrong' && assessment.result !== 'unreadable', assessment.reason)
  guardMatch(r, check, item, s.proof)
  ensure(
    !w.rounds.some((x) => x.item === id && x.proof.sha === s.proof.sha),
    'This is the same copy as the previous response. Choose a revised file or contact the coordinator.',
  )
  if (['calendar', 'exam'].includes(item.kind))
    ensure(
      !check.items.some(
        (i) =>
          i.id !== item.id &&
          i.options.some(
            (c) => c.proof.sha === s.proof.sha && c.result === 'match' && !c.rejected && !c.retired,
          ),
      ),
      'That copy already belongs to a different entry. Choose the distinct record for this one.',
    )
  return { item, assessment, check }
}
export function respond(
  r: Review,
  w: Work,
  id: string,
  user: Authority,
  s: SourceData,
  note: string,
) {
  const { item, assessment, check } = validateResponse(r, w, id, user, s)
  upsertCandidate(item, makeCandidate(s, assessment, { via: 'Department' }, user.actor, w.id))
  identifyDuplicates(check)
  const matched = item.options.find((m) => revKey(m.proof) === revKey(s.proof))
  ensure(
    matched && !matched.duplicateOf,
    'This duplicates another record. Choose the correct original.',
  )
  w.rounds.push({ actor: user.actor, at: Date.now(), item: id, note, proof: s.proof })
  delete check.approved
}
export function sendBack(
  r: Review,
  w: Work,
  id: string,
  actor: Authority,
  separate: boolean,
  reason: string,
) {
  openWork(r, w)
  ensure(
    w.phase === 'open' && w.items.includes(id),
    'Check the current request before returning evidence.',
    'changed',
  )
  const { check } = workCheck(r, w)
  const item = itemFor(check, id)
  const round = newRound(w, id)
  ensure(round, 'This response already has a decision.', 'changed')
  mayDecide(actor, separate, round.actor)
  ensure(reason.trim().length >= 4, 'Tell the contributor what needs to change.')
  round.review = { ...stamp(actor.actor, reason), decision: 'returned' }
  const m = item.options.find((m) => revKey(round.proof) === revKey(m.proof))
  if (m) m.rejected = stamp(actor.actor, reason)
  delete check.approved
  identifyDuplicates(check)
}
export function checkClosure(w: Work) {
  if (w.phase === 'open' && w.items.length > 0 && w.items.every((id) => responded(w, id)))
    w.phase = 'closing'
  return w.phase === 'closing'
}
export function withdrawWork(r: Review, w: Work, user: Authority, reason: string) {
  ensure(user.roles.includes('lead'), 'Ask the coordinator to withdraw this request.', 'access')
  ensure(
    isActive(w) && !w.withdrawn && w.phase !== 'closing',
    'This request has already been resolved.',
    'changed',
  )
  ensure(reason.trim().length >= 4, 'Record why the remainder is being withdrawn.')
  w.withdrawn = stamp(user.actor, reason)
  w.phase = w.jira ? 'closing' : 'withdrawn'
  const check = r.checks.find((c) => c.id === w.check)
  if (check)
    for (const i of check.items)
      for (const m of i.options)
        if (m.request === w.id && !m.rejected && !i.accepted?.matches.includes(revKey(m.proof)))
          m.retired = w.withdrawn
}
export function originalSource(check: Check, id: string, w: Work) {
  const i = check.items.find((x) => x.id === id)
  return (
    i?.options.find(
      (c) => c.request !== w.id && c.when <= w.created && (c.duplicateOf || c.result === 'wrong'),
    ) || i?.options.find((c) => c.when <= w.created)
  )
}
