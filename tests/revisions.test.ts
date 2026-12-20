import { expect, it } from 'vitest'
import { type Access, coverage } from '../src/server/coverage'
import { acceptEvidence, approveCheck } from '../src/server/decisions'
import { assess, matchSource } from '../src/server/evidence'
import { structure } from '../src/server/expectations'
import { migrate } from '../src/server/revision'
import { proposeWork } from '../src/server/workflow'
import { pickDecision, type Review } from '../src/shared/review'
import { baseRef, type SourceData } from '../src/shared/source'
import { nuc } from '../src/standards/nuc'

const years = ['2020/21', '2021/22', '2022/23', '2023/24', '2024/25']
function calendar(index: number): SourceData {
  const ref = { id: 'att' + (index + 1), version: 1, page: '1', space: '1', kind: 'file' as const }
  return {
    ref,
    href: '/view',
    type: 'text/plain',
    title: 'Calendar ' + years[index],
    document: {
      parts: [
        'Approved university academic calendar ' +
          years[index] +
          '\nFirst semester teaching begins in October.',
      ],
    },
    proof: { ...ref, sha: 'hash' + index, size: 100 },
  }
}
const access: Access = (ref) => ({
  record: { title: 'Calendar', type: 'text/plain', ref: baseRef(ref), href: '/view' },
})
const changed: Access = (r) => ({ ...access(r), stale: r.id === 'att3' })
const reviewer = { actor: 'reviewer', roles: ['reviewer' as const] }
const prior = { id: 'archive', version: 1, reason: 'Revised scope' }
function calendarReview() {
  const r: Review = {
    name: 'Programme',
    campus: 'Main',
    owner: 'lead',
    opened: 1,
    selected: ['calendar'],
    reason: 'Tests',
    checks: [],
    work: [],
    edition: structuredClone(nuc),
    plan: {
      cycle: '2025',
      owner: 'lead',
      examSessions: [],
      calendarSessions: years,
      periodReason: '',
      confirmed: false,
      milestones: [],
    },
  }
  r.checks = structure(r)
  for (const i of years.keys()) matchSource(r, calendar(i), { via: 'Previous review' })
  const choices = coverage(r, access)[0].items.map(pickDecision)
  acceptEvidence(r, 'calendar', choices, reviewer, true, access)
  approveCheck(r, 'calendar', reviewer, true, access)
  return r
}
it('keeps uncertain approvals and incomplete teaching periods out of batch review', () => {
  const review = calendarReview()
  const rule = nuc.rules.find((r) => r.id === 'calendar')
  if (!rule) throw Error('Missing calendar rule')
  const item = review.checks.find((x) => x.id === rule.id)?.items[0]
  if (!item) throw Error('Missing expected calendar')
  const check = (
    header: string,
    term = 'First semester starts in October 2020.',
    checks: string[] = [],
  ) =>
    assess({ ...rule, checks }, item, {
      document: { parts: [header + ' academic calendar 2020/2021', term] },
    })
  expect(check('Approved').result, check('Approved').reason).toBe('match')
  for (const label of [
    'Not approved',
    'Approval pending',
    'Draft approved',
    'Approved, later withdrawn',
    'Approved: No',
    'Not yet ratified',
    'Yet to be approved',
    'To be adopted',
    'Hasn’t been approved',
  ]) {
    expect(check(label).result, label).toBe('question')
  }
  expect(check('Approved', 'Semester teaching dates.').result).toBe('question')
  expect(check('Approved', 'Senate approved this on 1 October 2020. Term dates TBC.').result).toBe(
    'question',
  )
  expect(check('Approved', 'First semester starts in October 2024.').result).toBe('question')
  const required = ['Exact teaching dates']
  expect(check('Approved', undefined, required).result).toBe('question')
  expect(check('Approved', 'Semester starts 04/10/2020.', required).result).toBe('question')
  expect(
    check('Approved', 'First semester from 1 October 2020 to 20 January 2021.', required).result,
  ).toBe('match')
})
it('five separate academic calendars, one replacement, stale decision rejected and archived version kept', () => {
  const r = calendarReview()
  expect(coverage(r, access)[0]).toMatchObject({ count: 5, status: 'Approved' })
  const archived = structuredClone(r)
  archived.filed = { id: 'submission', at: Date.now() }
  const active = coverage(r, changed)[0]
  expect(active).toMatchObject({ count: 4, status: 'Changed' })
  expect(() => approveCheck(r, 'calendar', reviewer, true, changed)).toThrow(/current/)
  expect(coverage(archived, changed)[0]).toMatchObject({ count: 5, status: 'Approved' })
  expect(coverage(archived, () => ({ denied: true }))[0].items[2].options).toEqual([])
  expect(coverage(archived, () => ({ denied: true }))[0].status).toEqual('Access needed')
  const job = proposeWork(
    r,
    'review',
    {
      check: 'calendar',
      items: [active.items[2].id],
      due: '2027-01-14',
      assigned: 'registry',
      note: '',
    },
    'lead',
    'action',
    changed,
  )
  expect(job.items).toEqual([active.items[2].id])
  expect(coverage(r, changed)[0].count).toBe(4)
})
it('moves only current approvals to unchanged rules while leaving all earlier decisions intact', () => {
  const r = calendarReview(),
    copy = structuredClone(r),
    next = { ...r.edition, rev: 2 }
  const change = (v: Review) => v.checks.find((ch) => ch.id === 'calendar')
  const inherited = migrate(r, prior, next, r.plan.cycle, 'editor', access)
  expect(change(inherited)?.approved).toEqual(change(r)?.approved)
  const stale = migrate(r, prior, next, r.plan.cycle, 'editor', changed)
  expect(change(stale)?.approved).toBeUndefined()
  expect(change(stale)?.items.filter((i) => !!i.accepted)).toHaveLength(4)
  const updated = {
    ...next,
    rules: next.rules.map((q) =>
      q.id === 'calendar' ? { ...q, exception: 'Requires a different review.' } : q,
    ),
  }
  expect(
    change(migrate(r, prior, updated, r.plan.cycle, 'editor', access))?.items.some(
      (i) => i.accepted,
    ),
  ).toBe(false)
  expect(change(migrate(r, prior, next, '2026', 'editor', access))?.approved).toBeUndefined()
  expect(r).toEqual(copy)
  expect(() =>
    migrate({ ...r, filed: { id: 'filed', at: 1 } }, prior, next, '2026', 'editor', access),
  ).toThrow(/original/)
})
