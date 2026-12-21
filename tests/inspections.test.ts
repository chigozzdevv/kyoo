import { describe, expect, it } from 'vitest'
import type { Authority } from '../src/server/authority'
import {
  type Action,
  addReport,
  authorizePanel,
  type CaseData,
  issueGrant,
  revokeGrant,
  runVisit,
  saveOutcome,
  schedule,
} from '../src/server/inspections'
import { confirmRetention, recordsOfficer, retentionReview } from '../src/server/retention'
import {
  addDays,
  blankFollow,
  canRecordDecision,
  caseMilestones,
  caseStatus,
  followAction,
  nextDeadline,
  type Reference,
  scheduleOf,
} from '../src/shared/follow'
import type { Review } from '../src/shared/review'
import { baseRef, type Proof, revKey } from '../src/shared/source'

const proof: Proof = {
  kind: 'file',
  id: 'att2',
  space: '1',
  page: '7',
  version: 2,
  sha: 'a'.repeat(64),
  size: 91,
}
const notice: Reference = {
  proof,
  excerpt: 'Confirmed on 2026-11-20',
  location: 'Notice',
  part: 1,
  checked: true,
  transcribed: false,
}
const { proof: file, ...base } = notice
const input = { ...base, source: baseRef(file) }
const lead: Authority = { actor: 'lead', roles: ['lead'] }
const panel: Authority = { actor: 'member', roles: ['panel'] }
const day = '2026-11-20'
const now = Date.parse(day + 'T12:00:00Z')
const context = (): CaseData => ({
  day,
  retentionYears: 7,
  process: 'Several visits',
  filed: '2026-11-02',
  stamp: { by: lead.actor, at: now },
  actor: lead,
  abet: false,
  f: blankFollow(),
  rules: ['staff', 'exam'],
})
const record = revKey(proof)
const files = [{ title: '2025 register', proof }]
const plan: Action<'schedule'> = {
  action: 'schedule',
  plan: {
    mode: 'Visit',
    start: day,
    end: day,
    host: lead.actor,
    panel: 'Engineering team',
    plan: [{ title: 'Staff meeting', date: day, time: '10:30', venue: 'Room A' }],
    exhibits: [{ request: 'Lab register', record }],
  },
  notice: input,
  reason: '',
}
const grant: Action<'share'> = {
  action: 'share',
  visit: 'first',
  guest: 'member',
  from: day,
  until: day,
  confirmed: true,
  records: [record],
  reason: 'Host authorisation',
}
const start = { action: 'begin', visit: 'first' } as const
const attend = { action: 'attend', visit: 'first', index: 0, attended: true } as const
const shown = { action: 'show', visit: 'first', record, verified: true, description: '' } as const
const finish: Action<'finish'> = {
  action: 'finish',
  visit: 'first',
  notes: 'All activities carried out.',
  result: 'No follow-up required',
  last: true,
}
const report: Action<'report'> = {
  action: 'report',
  report: {
    visit: 'first',
    kind: 'Formal report',
    received: day,
    source: input,
    complete: true,
    issues: ['staff', 'exam'].map((rule, i) => ({
      rule,
      deadline: addDays(day, 14 + i),
      concern: 'Verify documentation for ' + rule,
      requested: 'Provide a corrected register',
      part: 1,
      location: 'Letter paragraph ' + i,
      excerpt: 'Provide a corrected register',
    })),
  },
}
const decision: Action<'outcome'> = {
  action: 'outcome',
  letter: {
    source: input,
    decision: 'Interim status',
    date: day,
    next: '2027-03-05',
    owner: 'lead',
    reminders: [7, 21],
    conditions: [{ text: 'Maintain current registers', due: '2027-02-03' }],
    report: { text: 'Send progress update', due: '2027-02-07' },
  },
}
function run(c: CaseData) {
  const v = schedule(c, 'first', plan, notice, files)
  for (const action of [start, attend, shown]) runVisit(c, action, files)
  return v
}
describe('retention after an official decision', () => {
  it('prevents early review, shortening the original period and overlooking a condition or report', () => {
    const c = context()
    const r = { follow: c.f, work: [] }
    expect(retentionReview(r, 7, day)).toBeUndefined()
    c.process = 'Decision only'
    saveOutcome(c, structuredClone(decision), notice)
    expect(retentionReview(r, 1, '2035-01-01')).toMatchObject({
      years: 7,
      due: '2033-11-20',
      held: true,
      ready: false,
    })
    expect(() => confirmRetention(r, 7, '2035-01-01')).toThrow(/obligations/)
    const result = c.f.outcome
    if (!result) throw Error('Missing decision')
    result.conditions[0].met = {
      actor: 'lead',
      at: now,
      reason: 'Verified',
      date: day,
      source: notice,
    }
    expect(retentionReview(r, 7, '2035-01-01')?.held).toBe(true)
    if (!result.report) throw Error('Missing report')
    result.report.filed = {
      ...c.stamp,
      date: day,
      reference: 'Sent',
      observed: 'Proof of delivery',
      confirmed: true,
      alreadySent: true,
      document: proof,
      proof,
    }
    expect(() => confirmRetention(r, 7, '2033-11-19')).toThrow(/elapsed/)
    expect(retentionReview(r, 7, '2033-11-20')?.ready).toBe(true)
    confirmRetention(r, 7, '2033-11-20')
    expect(retentionReview(r, 10, '2033-11-20')).toMatchObject({ ready: false, due: '2036-11-20' })
    const review = {
      ...c.stamp,
      source: notice,
      notes: 'Review record',
      date: '2033-11-20',
      owner: 'lead',
      next: '2034-01-01',
      reminders: [],
    }
    c.f.checks.push(review)
    expect(retentionReview(r, 7, review.date)?.ready).toBe(true)
    c.f.checks.push({ ...review, retentionChecked: true })
    expect(retentionReview(r, 7, review.date)).toMatchObject({
      ready: false,
      reviewed: review.date,
    })
    expect(() => confirmRetention(r, 7, review.date)).toThrow(/already/)
    expect(result.source).toEqual(notice)
  })
  it('projects leap-day decisions safely and limits records decisions to the right roles', () => {
    const c = context()
    c.process = 'Decision only'
    c.filed = '2024-02-29'
    saveOutcome(c, { ...decision, letter: { ...decision.letter, date: c.filed } }, notice)
    const r = { follow: c.f, work: [] }
    expect(retentionReview(r, 7, day)?.due).toBe('2031-03-01')
    expect(retentionReview(r, 8, day)?.due).toBe('2032-02-29')
    expect(recordsOfficer(panel, 'member')).toBe(false)
    expect(recordsOfficer(lead)).toBe(true)
    const officer: Authority = { actor: 'assigned', roles: ['officer'] }
    expect(recordsOfficer(officer, 'unassigned')).toBe(false)
    expect(recordsOfficer(officer, 'assigned')).toBe(true)
  })
})
describe('independent inspection records', () => {
  it('keeps a schedule history, invalidates previous sharing and blocks stale or future actions', () => {
    const c = context()
    expect(followAction.parse(plan)).toEqual(plan)
    const v = schedule(c, 'first', plan, notice, files)
    expect(() => schedule(c, 'copy', plan, notice, files)).toThrow(/already/)
    issueGrant(c, grant, files, 'permit')
    const shifted = { ...plan, plan: { ...plan.plan, end: '2026-11-21' }, visit: 'first' }
    expect(() => schedule(c, 'other', shifted, notice, files)).toThrow(/why/)
    schedule(c, 'other', { ...shifted, reason: 'Second session added' }, notice, files)
    expect(v.plans.map((s) => s.end)).toEqual([day, '2026-11-21'])
    expect(v.grants[0].revoked).toBeDefined()
    expect(() => runVisit({ ...c, day: '2026-11-19' }, start, files)).toThrow(/not started/)
    runVisit(c, start, files)
    expect(() => schedule(c, 'other', shifted, notice, files)).toThrow(/started/)
    expect(() => runVisit(c, finish, files)).toThrow(/activities/)
    runVisit(c, attend, files)
    expect(() => runVisit(c, finish, files)).toThrow(/log/)
    expect(() =>
      runVisit(c, { ...shown, record: revKey({ ...proof, version: 3 }) }, files),
    ).toThrow(/accessible/)
    runVisit(c, shown, files)
    expect(v.shown[0].proof.version).toBe(2)
    expect(() => runVisit(c, shown, files)).toThrow(/already/)
    runVisit(c, finish, files)
    expect(() => runVisit(c, attend, files)).toThrow(/complete/)
  })
  it('restricts each panel grant to a named guest, version and visit window in local time', () => {
    const c = context()
    const v = schedule(c, 'first', plan, notice, files)
    issueGrant(c, grant, files, 'permit')
    const read = (who = panel, date = now, ref = record) =>
      authorizePanel(who, v, 'permit', 'Africa/Lagos', ref, date)
    expect(() => read()).toThrow()
    runVisit(c, start, files)
    expect(read().guest).toEqual(panel.actor)
    expect(() => read({ ...panel, actor: 'other' })).toThrow()
    expect(() => read({ ...panel, roles: ['contributor'] })).toThrow()
    expect(() => read(panel, now, record + '1')).toThrow()
    expect(() => read(panel, Date.parse(day + 'T23:00:00Z'))).toThrow()
    expect(() => read(panel, Date.parse('2026-11-19T22:59:59Z'))).toThrow()
    revokeGrant(c, { action: 'revoke', visit: v.id, grant: 'permit' })
    expect(() => read()).toThrow()
  })
  it('allows multiple schedules and a final inspection with no findings', () => {
    const c = context()
    run(c)
    const v = schedule(
      c,
      'second',
      { ...plan, plan: { ...plan.plan, mode: 'Remote review', exhibits: [] } },
      notice,
      files,
    )
    expect(() => runVisit(c, finish, files)).toThrow(/other scheduled/)
    runVisit(c, { ...finish, last: false }, files)
    expect(canRecordDecision(c.f, c.process)).toBe(false)
    for (const a of [start, attend, finish]) runVisit(c, { ...a, visit: v.id }, files)
    expect(scheduleOf(v).mode).toBe('Remote review')
    expect(caseStatus(c.f, c.process).state).toBe('Awaiting decision')
    saveOutcome(c, decision, notice)
    const dates = caseMilestones({ follow: c.f } as Review)
    expect(dates.map((x) => x.date)).toEqual(['2027-02-03', '2027-02-07', '2027-03-05'])
    expect(dates.map((x) => x.path)).toEqual([
      'outcome/condition/0',
      'outcome/report',
      'outcome/monitor',
    ])
    expect(() => saveOutcome(c, decision, notice)).toThrow()
  })
  it('names the earliest outstanding obligation in the submission list', () => {
    const c = context()
    const next = () => nextDeadline({ follow: c.f } as Review)
    expect(next()).toBeUndefined()
    schedule(c, 'first', plan, notice, files)
    expect(next()?.label).toBe(plan.plan.mode)
    runVisit(c, start, files)
    expect(next()?.label).toBe('Complete inspection')
    runVisit(c, attend, files)
    runVisit(c, shown, files)
    runVisit(c, finish, files)
    saveOutcome(c, structuredClone(decision), notice)
    expect(next()).toEqual({ label: 'Decision condition', date: '2027-02-03' })
    const decisionState = c.f.outcome
    if (!decisionState) throw new Error('Decision was not saved')
    decisionState.conditions = []
    expect(next()).toEqual({ label: 'Required report', date: '2027-02-07' })
    decisionState.report = undefined
    expect(next()).toEqual({ label: 'Next review', date: '2027-03-05' })
  })
  it('respects a documented decision-only process', () => {
    const c = context()
    c.process = 'Decision only'
    expect(() => schedule(c, 'first', plan, notice, files)).toThrow(/process/)
    expect(canRecordDecision(c.f, c.process)).toBe(true)
    expect(() =>
      saveOutcome(c, { ...decision, letter: { ...decision.letter, next: day } }, notice),
    ).toThrow(/internal review/)
    saveOutcome(c, decision, notice)
    expect(caseStatus(c.f, c.process).decided).toBe(true)
  })
  it('keeps individual due dates and blocks a decision until every receipt is recorded', () => {
    const c = context()
    run(c)
    runVisit(c, { ...finish, result: 'Further evidence requested' }, files)
    expect(canRecordDecision(c.f, c.process)).toBe(false)
    addReport(c, report, notice, 'report', ['a', 'b'])
    expect(() => addReport(c, report, notice, 'again', ['x', 'y'])).toThrow(/already/)
    expect(caseMilestones({ follow: c.f, owner: 'lead' } as Review).map((x) => x.date)).toEqual([
      '2026-12-04',
      '2026-12-05',
    ])
    for (const finding of c.f.findings) {
      expect(() => saveOutcome(c, decision, notice)).toThrow(/findings/)
      finding.response = {
        ...c.stamp,
        proof,
        date: day,
        reference: 'Ref ' + finding.id,
        alreadySent: false,
        confirmed: true,
        observed: 'Received',
      }
    }
    expect(canRecordDecision(c.f, c.process)).toBe(true)
  })
  it('starts the ABET period on receipt of the Draft Statement, independently of exit notes', () => {
    const c = context()
    c.abet = true
    run(c)
    runVisit(c, { ...finish, result: 'Await formal report' }, files)
    c.day = '2026-12-10'
    const draft: Action<'report'> = {
      action: 'report',
      report: { ...report.report, kind: 'Draft Statement', received: '2026-12-09' },
    }
    expect(() => addReport(c, draft, notice, 'formal', ['x', 'y'])).toThrow(/precede receipt/)
    draft.report.issues = draft.report.issues.map((x) => ({ ...x, deadline: '2026-12-20' }))
    expect(() => addReport(c, draft, notice, 'formal', ['x', 'y'])).toThrow(/30 days/)
    const issues = draft.report.issues.map((x) => ({ ...x, deadline: '2027-01-08' }))
    addReport(c, { ...draft, report: { ...draft.report, issues } }, notice, 'formal', ['x', 'y'])
    expect(c.f.visits[0].finished?.notes).toBe(finish.notes)
    expect(c.f.reports[0].received).toBe('2026-12-09')
    expect(c.f.findings[0].deadline).toBe('2027-01-08')
    expect(addDays('2028-02-01', 30)).toBe('2028-03-02')
  })
})
