import { academic } from '../shared/access'
import type { DirectoryRow } from '../shared/directory'
import { ensure } from '../shared/errors'
import {
  accepted,
  type Candidate,
  type Check,
  type Checkpoint,
  type Expected,
  isAccepted,
  isActive,
  isGap,
  type PresentedCandidate,
  type PresentedCheck,
  type PresentedItem,
  type PreviewScan,
  type Review,
  type ReviewCard,
  type Work,
} from '../shared/review'
import { baseRef, type Proof, type Ref, revKey, type Viewable } from '../shared/source'
import type { Rule } from '../shared/standards'
import { paperName } from './evidence'
import { currentRules, derive } from './expectations'
import type { Revision } from './journal'

export type Access = (r: Ref) => Viewable
export const references = (r: Review): Ref[] => [
  ...(r.plan.notice ? [r.plan.notice] : []),
  ...r.edition.sources.flatMap((s) => (s.proof ? [s.proof] : [])),
  ...r.checks.flatMap((ch) => [
    ...(ch.exception ? [ch.exception.source] : []),
    ...ch.items.flatMap((i) => [
      ...(i.basis ? [i.basis] : []),
      ...i.options.flatMap((m) => [
        m.proof,
        ...(m.trace.from ? [m.trace.from] : []),
        ...(m.duplicateOf ? [m.duplicateOf] : []),
      ]),
    ]),
  ]),
]
export const acceptedProofs = (r: Review): Proof[] => [
  ...(r.plan.notice ? [r.plan.notice] : []),
  ...r.edition.sources.flatMap((s) => (s.proof ? [s.proof] : [])),
  ...currentRules(r).flatMap((ch) =>
    ch.exception
      ? [ch.exception.source]
      : ch.items.flatMap((i) => [
          ...(i.basis ? [i.basis] : []),
          ...accepted(i).map((m) => m.proof),
        ]),
  ),
]
export function redactCandidate(c: Candidate, can: Access): PresentedCandidate | undefined {
  const { record, stale } = can(c.proof)
  if (!record) return
  const viaRecord = c.trace.from ? can(c.trace.from).record : undefined
  const duplicateRecord = c.duplicateOf ? can(c.duplicateOf).record : undefined
  const { trace, duplicateOf, ...data } = c
  return {
    ...data,
    record,
    stale,
    viaRecord,
    duplicateRecord,
    trace: { via: trace.via, from: viaRecord && trace.from ? baseRef(trace.from) : undefined },
    duplicateOf: duplicateRecord && duplicateOf ? baseRef(duplicateOf) : undefined,
    reason: c.duplicateOf ? 'Duplicate content. ' + c.reason : c.reason,
    result: c.duplicateOf ? 'wrong' : c.result,
  }
}
export function publicScan(r: Review, actor: string): PreviewScan | undefined {
  const s = r.scan
  if (!s) return
  const mine = s.by === actor
  return {
    id: s.id,
    mine,
    start: s.start,
    completed: s.completed,
    paused: s.paused,
    processed: mine ? s.processed : 0,
    remaining: s.read.length + s.pages.length,
    failed: s.failed.length,
    coverage: mine ? s.coverage : [],
    warnings: s.warnings,
    unchecked: s.unchecked,
  }
}
export function activeRequest(r: Review, item: string) {
  return r.work.find((w) => isActive(w) && w.items.includes(item))
}
export function newRound(w: Work, id: string) {
  return w.rounds.filter((s) => s.item === id && !s.review).at(-1)
}
export function lastRound(w: Work, id: string) {
  return w.rounds.filter((s) => s.item === id).at(-1)
}
export function responded(w: Work, id: string) {
  return lastRound(w, id)?.review?.decision === 'accepted'
}
export function visibleItem(
  item: Expected,
  can: Access,
  w?: Work,
  scanned = false,
  requiresSchedule = false,
): PresentedItem {
  const source = item.basis && can(item.basis)
  if (item.basis && !source?.record)
    return {
      id: item.id,
      kind: item.kind,
      period: '',
      title: 'Restricted schedule entry',
      options: [],
      denied: 1,
      status: 'Access needed',
      recheck: 'Restore access to the approved timetable before checking this entry.',
    }
  const list = item.options
    .map((m) => redactCandidate(m, can))
    .filter((c): c is PresentedCandidate => !!c)
  const base: PresentedItem = {
    ...item,
    options: list,
    basisRecord: source?.record,
    denied: item.options.length - list.length,
    work: w?.id,
    status: 'Not checked',
  }
  const mark = (status: Checkpoint, recheck?: string): PresentedItem => ({
    ...base,
    status,
    recheck,
  })
  const picks = accepted(item)
  const uncovered = picks.some((c) => !can(c.proof).record)
  if (uncovered || (item.accepted && picks.length !== item.accepted.matches.length)) {
    delete base.accepted
    return mark(
      'Access needed',
      'A previously accepted source is unavailable. Restore access or replace the record.',
    )
  }
  if (requiresSchedule || source?.stale) {
    delete base.accepted
    return mark('Changed', 'Verify the current timetable and update the expected records.')
  }
  if (item.kind === 'baseline') {
    if (w && newRound(w, item.id)) return mark('Received')
    if (w) return mark(lastRound(w, item.id)?.review ? 'Returned' : 'Requested')
    return mark('Baseline needed', item.missing || item.target)
  }
  if (item.accepted) {
    if (picks.some((c) => can(c.proof).stale || c.retired || c.rejected || c.duplicateOf))
      return mark(
        'Changed',
        'An approved source changed. Check the current version and record a fresh decision.',
      )
    return mark('Accepted')
  }
  if (w) {
    const cycle = lastRound(w, item.id)
    if (!cycle) return mark('Requested')
    if (cycle.review?.decision === 'returned') return mark('Returned')
    if (!can(cycle.proof).record)
      return mark(
        'Access needed',
        'Ask the department to allow this review team to see the replacement.',
      )
    if (can(cycle.proof).stale)
      return mark(
        'Changed',
        'The response changed after it was supplied. Return it for resubmission.',
      )
    return mark('Received')
  }
  const active = list.filter((m) => !m.rejected && !m.retired && !m.stale)
  const matches = active.filter((m) => m.result === 'match')
  if (matches.length) {
    if (distinctSHA(matches) > 1)
      return mark(
        'Needs checking',
        'More than one version fits this entry. Choose the authoritative one.',
      )
    const course = item.course
    if (course) {
      const score = (m: PresentedCandidate) => paperName(course, m.record.title)
      matches.sort((a, b) => score(b) - score(a))
      if (score(matches[0]) < 0)
        return mark(
          'Needs checking',
          'The filename conflicts with the timetable. Verify the course and session in the paper.',
        )
    }
    base.ready = revKey(matches[0].proof)
    return mark('For review')
  }
  if (active.some((m) => m.result === 'question')) return mark('Needs checking')
  if (active.some((m) => m.result === 'wrong')) return mark('Wrong file')
  if (active.some((m) => m.result === 'unreadable')) return mark('Unreadable')
  if (base.denied) return mark('Access needed', 'A linked record is unavailable.')
  if (list.some((c) => c.stale && !c.rejected && !c.retired))
    return mark('Changed', 'Check the latest source.')
  return mark(scanned || list.length ? 'Not found' : 'Not checked')
}
const distinctSHA = (ms: Candidate[]) => new Set(ms.map((c) => c.proof.sha)).size
export function scheduleDrift(r: Review, check: Check, rule: Rule, p?: DirectoryRow) {
  if ((rule.method !== 'exam' && !rule.course) || !p) return new Set<string>()
  const next = derive(rule, r.plan, p)
  const old = check.items.filter((i) => i.kind !== 'additional')
  const changed = new Set<string>()
  for (const i of old) {
    const replacement = next.find((n) => n.id === i.id)
    if (
      !replacement ||
      Boolean(i.basis) !== Boolean(replacement.basis) ||
      (i.basis && replacement.basis && revKey(i.basis) !== revKey(replacement.basis)) ||
      i.missing !== replacement.missing ||
      i.target !== replacement.target
    )
      changed.add(i.id)
  }
  for (const i of next) if (!old.some((n) => n.id === i.id)) changed.add(i.id)
  return changed
}
export function visibleCheck(r: Review, ch: Check, can: Access, p?: DirectoryRow): PresentedCheck {
  const rule = r.edition.rules.find((rule) => rule.id === ch.id)
  ensure(rule, 'The saved edition does not contain this rule.')
  const archived = !!(r.filed || r.replacedBy)
  if (archived) {
    const latest = can
    can = (ref) => {
      const v = latest(ref)
      return v.record ? { ...v, stale: false } : v
    }
  }
  const drift = archived ? new Set<string>() : scheduleDrift(r, ch, rule, p)
  const scanned = Boolean(r.scan?.completed)
  const items = ch.items.map((i) =>
    visibleItem(i, can, activeRequest(r, i.id), scanned, drift.has(i.id)),
  )
  let status: Checkpoint = 'Not checked',
    reason: string | undefined
  const count = items.filter((i) => isAccepted(i.status)).length
  const matched = items.filter((i) => i.ready || isAccepted(i.status)).length
  const pending = items.filter((i) => i.status === 'Received').length
  const exception = ch.exception && can(ch.exception.source).record ? ch.exception : undefined
  if (ch.exception)
    status = !exception ? 'Access needed' : can(ch.exception.source).stale ? 'Changed' : 'Exempt'
  else if (drift.size) {
    status = 'Changed'
    reason = 'The programme schedule changed. Refresh the expected records.'
  } else if (!items.length) {
    status = 'Baseline needed'
    reason = 'Establish what is required before approving this check.'
  } else if (count === items.length) status = ch.approved ? 'Approved' : 'For review'
  else {
    const rank: Checkpoint[] = [
      'Access needed',
      'Changed',
      'Received',
      'Returned',
      'Baseline needed',
      'Wrong file',
      'Unreadable',
      'Not found',
      'Requested',
      'Needs checking',
      'For review',
      'Not checked',
    ]
    status = rank.find((s) => items.some((i) => i.status === s)) || 'Not checked'
  }
  return {
    id: ch.id,
    items,
    approved: status === 'Approved' ? ch.approved : undefined,
    exception,
    status,
    count,
    matched,
    pending,
    rule,
    reason,
  }
}
export function coverage(r: Review, can: Access, p?: DirectoryRow) {
  return currentRules(r).map((ch) => visibleCheck(r, ch, can, p))
}
export function card(row: Revision<Review>, checks: PresentedCheck[], can: Access): ReviewCard {
  const r = row.data
  const count = checks.filter((c) => c.status === 'Approved' || c.status === 'Exempt').length
  const partial = r.selected.length !== r.edition.rules.length
  const open = r.work.filter(isActive).length
  const changed = checks.filter(
    (c) => c.status === 'Changed' || c.status === 'Access needed',
  ).length
  const sources = [
    ...(r.plan.notice ? [r.plan.notice] : []),
    ...r.edition.sources.flatMap((s) => (s.proof ? [s.proof] : [])),
  ]
  const outdated = sources.some((s) => !can(s).record || can(s).stale)
  const eligible =
    !r.filed &&
    !!checks.length &&
    r.edition.status === 'approved' &&
    !outdated &&
    !partial &&
    !open &&
    !r.replacedBy &&
    count === checks.length &&
    !r.scan?.paused &&
    (!r.scan || Boolean(r.scan.completed))
  return {
    id: row.id,
    version: row.version,
    name: r.name,
    programme: r.programme,
    code: r.edition.code,
    commission: r.edition.commission,
    edition: r.edition.edition,
    editionId: r.edition.id,
    cycle: r.plan.cycle,
    campus: r.campus,
    owner: r.owner,
    selected: r.selected.length,
    total: r.edition.rules.length,
    count,
    partial,
    eligible,
    open,
    changed,
    waiting: checks.filter((c) => c.pending || ['Needs checking', 'For review'].includes(c.status))
      .length,
    gaps: checks.reduce(
      (n, c) => n + (c.status === 'Exempt' ? 0 : c.items.filter((i) => isGap(i.status)).length),
      0,
    ),
    target: r.plan.target,
    fromDecision: r.fromDecision && { id: r.fromDecision.id, due: r.fromDecision.due },
    visit: r.plan.visit,
    confirmed: r.plan.confirmed,
    at: row.at,
    submitted: Boolean(r.filed),
    prior: r.prior?.id,
    newer: r.replacedBy,
    needsAttention: (!r.filed && !r.replacedBy && outdated) || undefined,
  }
}
export const canSeeReviews = (c: Parameters<typeof academic>[0]) => academic(c)
