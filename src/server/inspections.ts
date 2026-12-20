import { today } from '../shared/access'
import { changed, ensure, permit } from '../shared/errors'
import {
  addDays,
  canRecordDecision,
  completeVisits,
  type Exhibit,
  type Finding,
  type Follow,
  type FollowAction,
  type Reference,
  scheduleOf,
  type Visit,
  type VisitPlan,
  type When,
} from '../shared/follow'
import { revKey } from '../shared/source'
import type { Handoff } from '../shared/submission'
import { type Authority, allow, mayShowPanel } from './authority'

export type CaseData = {
  f: Follow
  retentionYears: number
  process: Handoff['process']
  filed: string
  day: string
  actor: Authority
  stamp: When
  rules: string[]
  abet: boolean
}
export type Action<K extends FollowAction['action']> = Extract<FollowAction, { action: K }>
export const visitFor = (f: Follow, id: string) => {
  const visit = f.visits.find((v) => v.id === id)
  ensure(visit, 'Open the current inspection. This visit is unavailable.', 'changed')
  return visit
}
export const openFinding = (f: Follow, id: string) => {
  const item = f.findings.find((v) => v.id === id)
  ensure(
    item && !item.response && !f.outcome,
    'This finding is closed or unavailable. Open the current follow-up.',
    'changed',
  )
  return item
}
export const exhibitFor = (items: Exhibit[], id: string) => {
  const entry = items.find((x) => revKey(x.proof) === id)
  ensure(
    entry,
    'Select an accessible version from the filed review or its accepted supplements.',
    'access',
  )
  return entry
}
export function schedule(
  c: CaseData,
  id: string,
  a: Action<'schedule'>,
  notice: Reference,
  items: Exhibit[],
) {
  const { f, process, filed, stamp } = c
  allow(c.actor, 'lead')
  ensure(
    !f.outcome && process !== 'Decision only',
    'The recorded process does not allow another inspection.',
  )
  ensure(
    process === 'Several visits' || process === a.plan.mode,
    'Use the review process in the confirmed instructions.',
  )
  const { start, end, plan, exhibits } = a.plan
  ensure(
    start >= filed && end >= start,
    'The visit must start on or after filing and end on or after its start.',
  )
  ensure(
    plan.every((x) => x.date >= start && x.date <= end),
    'Give each activity a date within the visit.',
  )
  ensure(
    new Set(plan.map((x) => JSON.stringify(x))).size === plan.length,
    'Remove duplicate activities.',
  )
  const records = new Set<string>()
  for (const row of exhibits) {
    exhibitFor(items, row.record)
    ensure(!records.has(row.record), 'List each requested record once.')
    records.add(row.record)
  }
  const next: VisitPlan = { ...a.plan, ...stamp, notice, reason: a.reason }
  if (a.visit) {
    const v = visitFor(f, a.visit)
    ensure(
      !v.started && !v.finished,
      'The visit has started. Keep the schedule in the visit history.',
    )
    ensure(a.reason.length >= 4, 'Record why the date or plan changed.')
    for (const g of v.grants) g.revoked ??= stamp
    v.plans.push(next)
    return v
  }
  ensure(
    !f.visits.length || process === 'Several visits',
    'Use Change date on the scheduled inspection.',
  )
  ensure(!completeVisits(f, process), 'The final inspection is complete.')
  ensure(
    !f.visits.some((v) => {
      const old = scheduleOf(v)
      return (
        old.start === start &&
        old.end === end &&
        old.mode === a.plan.mode &&
        old.panel === a.plan.panel &&
        old.host === a.plan.host &&
        JSON.stringify(old.plan) === JSON.stringify(plan)
      )
    }),
    'This inspection is already on the calendar. Open it to continue.',
  )
  const v: Visit = { id, plans: [next], attendance: {}, shown: [], grants: [] }
  f.visits.push(v)
  return v
}
export function authorizeHost(c: CaseData, v: Visit) {
  allow(c.actor, 'lead', 'reviewer', 'officer')
  permit(c.actor.roles.includes('lead') || c.actor.actor === scheduleOf(v).host)
  ensure(!v.finished && !c.f.outcome, 'This inspection is complete.', 'changed')
  return v
}
export function runVisit(
  c: CaseData,
  a: Action<'begin' | 'attend' | 'show' | 'finish'>,
  items: Exhibit[],
) {
  const v = authorizeHost(c, visitFor(c.f, a.visit))
  const plan = scheduleOf(v)
  if (a.action === 'begin') {
    ensure(!v.started, 'This visit has already started.', 'changed')
    ensure(
      plan.start <= c.day,
      'The confirmed visit has not started. Check the schedule or change the date.',
    )
    v.started = c.stamp
    return v
  }
  ensure(v.started, 'Start the inspection first.')
  if (a.action === 'attend') {
    const activity = plan.plan[a.index]
    ensure(activity && activity.date <= c.day, 'Check the activity on or after its scheduled date.')
    if (a.attended) v.attendance[a.index] ??= c.stamp
    else delete v.attendance[a.index]
  } else if (a.action === 'show') {
    const record = exhibitFor(items, a.record)
    ensure(!v.shown.some((s) => s.record === a.record), 'This exact version is already in the log.')
    ensure(
      a.description.length >= 4 || plan.exhibits.some((x) => x.record === a.record),
      'Explain the additional request before logging it.',
    )
    v.shown.push({ record: a.record, proof: record.proof, description: a.description, ...c.stamp })
  } else {
    ensure(
      plan.plan.every((_, i) => v.attendance[i]),
      'Complete the scheduled activities first.',
    )
    ensure(
      plan.exhibits.every((x) => v.shown.some((s) => s.record === x.record)),
      'Open and log each requested evidence version first.',
    )
    ensure(
      c.process === 'Several visits' || a.last,
      'Complete the single inspection before continuing.',
    )
    ensure(
      !a.last || c.f.visits.every((r) => r === v || r.finished),
      'Complete the other scheduled inspections first or indicate that another visit is due.',
    )
    ensure(
      !c.abet || a.result !== 'No follow-up required',
      'Wait for the Draft Statement before closing ABET follow-up.',
    )
    v.finished = { ...c.stamp, result: a.result, notes: a.notes, last: a.last }
    for (const g of v.grants) g.revoked ??= c.stamp
  }
  return v
}
export function issueGrant(c: CaseData, a: Action<'share'>, items: Exhibit[], id: string) {
  allow(c.actor, 'lead')
  const v = visitFor(c.f, a.visit)
  const plan = scheduleOf(v)
  ensure(!v.finished && !c.f.outcome, 'This visit is closed.')
  ensure(
    plan.start <= a.from && a.from <= a.until && a.until <= plan.end && a.until >= c.day,
    'Choose dates within this visit. Access cannot end in the past.',
  )
  ensure(a.guest !== c.actor.actor, 'Select a visiting panel member.')
  ensure(new Set(a.records).size === a.records.length, 'Select each record once.')
  for (const key of a.records) {
    const x = exhibitFor(items, key)
    ensure(
      x.proof.kind === 'file',
      'Only approved individual files can be shared with a visiting panel.',
    )
    ensure(
      !v.grants.some(
        (g) =>
          g.guest === a.guest &&
          !g.revoked &&
          g.from <= a.until &&
          a.from <= g.until &&
          g.records.includes(key),
      ),
      'Access for this file already overlaps the chosen dates. Revoke the earlier grant first.',
    )
  }
  v.grants.push({
    id,
    guest: a.guest,
    from: a.from,
    until: a.until,
    records: a.records,
    reason: a.reason,
    ...c.stamp,
  })
}
export function revokeGrant(c: CaseData, a: Action<'revoke'>) {
  allow(c.actor, 'lead')
  const g = visitFor(c.f, a.visit).grants.find((g) => g.id === a.grant)
  ensure(g && !g.revoked, changed, 'changed')
  g.revoked = c.stamp
}
export function authorizePanel(
  user: Authority,
  v: Visit,
  id: string,
  zone: string,
  record?: string,
  at = Date.now(),
) {
  const g = v.grants.find((g) => g.id === id)
  permit(g && v.started && !v.finished && !g.revoked && (!record || g.records.includes(record)))
  const plan = scheduleOf(v)
  const day = today(zone, at)
  permit(plan.start <= day && day <= plan.end)
  mayShowPanel(user, [g.guest], Date.parse(g.from), Date.parse(g.until) + 86400000, Date.parse(day))
  return g
}
export function addReport(
  c: CaseData,
  a: Action<'report'>,
  source: Reference,
  id: string,
  ids: string[],
) {
  allow(c.actor, 'lead', 'reviewer')
  const { kind, received, visit, issues, complete } = a.report
  ensure(
    !c.f.outcome,
    'The official decision is on file. Record new obligations with the next review.',
  )
  const v = visit ? visitFor(c.f, visit) : undefined
  ensure(
    v?.finished || (!visit && c.process === 'Decision only'),
    'Choose a completed inspection for this report.',
  )
  const first = v ? scheduleOf(v).start : c.filed
  ensure(
    received >= first && received <= c.day,
    'Use the actual receipt date, between the inspection or filing and today.',
  )
  ensure(kind !== 'Exit meeting' || v, 'Link exit notes to a completed visit.')
  ensure(kind !== 'Draft Statement' || c.abet, 'Select the actual report type for this body.')
  if (c.abet && kind === 'Formal report')
    ensure(false, 'Use Draft Statement for ABET due process, with its actual date of receipt.')
  if (c.abet && complete)
    ensure(
      kind === 'Draft Statement',
      'Record receipt of the Draft Statement to complete ABET findings.',
    )
  ensure(
    issues.length || complete,
    'Add a finding or confirm that no further evidence was requested.',
  )
  ensure(
    !complete || kind !== 'Exit meeting' || v?.finished?.result !== 'Await formal report',
    'Keep exit notes separate until the formal report arrives.',
  )
  ensure(
    !c.f.reports.some(
      (r) => r.kind === kind && r.source.proof.sha === source.proof.sha && r.received !== received,
    ),
    'The receipt date differs from the earlier entry for this report.',
  )
  const seen = new Set(c.f.findings.map((i) => i.rule + '|' + i.concern.trim().toLowerCase()))
  const rows: Finding[] = issues.map((x, i) => {
    ensure(c.rules.includes(x.rule), 'Select the affected criterion from this review.')
    const key = x.rule + '|' + x.concern.trim().toLowerCase()
    ensure(!seen.has(key), 'This concern is already recorded for the criterion.')
    seen.add(key)
    ensure(x.deadline >= received, 'The response deadline cannot precede receipt.')
    if (kind === 'Draft Statement')
      ensure(
        x.deadline === addDays(received, 30),
        'The ABET deadline is 30 days from receipt of the Draft Statement.',
      )
    return { ...x, id: ids[i], report: id }
  })
  ensure(
    !c.f.reports.some(
      (r) =>
        r.visit === visit &&
        r.kind === kind &&
        r.source.proof.sha === source.proof.sha &&
        r.complete &&
        complete &&
        !rows.length,
    ),
    'This report has already been recorded.',
  )
  c.f.reports.push({ id, kind, visit, received, source, complete, ...c.stamp })
  c.f.findings.push(...rows)
}
export function saveOutcome(c: CaseData, a: Action<'outcome'>, source: Reference) {
  allow(c.actor, 'lead', 'officer')
  const { f, process } = c
  ensure(
    canRecordDecision(f, process),
    'Complete all inspections, findings and responses before recording a decision.',
  )
  const { source: _, ...letter } = a.letter
  const latest =
    [
      c.filed,
      ...f.visits.map((v) => scheduleOf(v).start),
      ...f.reports.map((r) => r.received),
      ...f.findings.map((x) => x.response?.date ?? ''),
    ]
      .sort()
      .at(-1) ?? c.filed
  ensure(
    letter.date >= latest && letter.date <= c.day,
    'Use the date on the letter, after the completed steps and no later than today.',
  )
  ensure(letter.next > letter.date, 'Set the next internal review after the decision.')
  ensure(
    !letter.report || letter.report.due >= letter.date,
    'Check the report deadline against the decision date.',
  )
  ensure(
    letter.conditions.every((x) => !x.due || x.due >= letter.date),
    'Check each condition deadline against the decision date.',
  )
  ensure(
    new Set(letter.conditions.map((x) => x.text.trim().toLowerCase())).size ===
      letter.conditions.length,
    'Record each condition once.',
  )
  f.outcome = { ...letter, source, ...c.stamp, retentionYears: c.retentionYears }
}
