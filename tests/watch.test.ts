import { expect, it } from 'vitest'
import { Checks, checksDdl } from '../src/server/checkStore'
import { ddl, Journal } from '../src/server/journal'
import type { Reminder } from '../src/server/reminders'
import { sourceSignal } from '../src/server/sourceEvents'
import { type CheckResult, firstPage, logRun, nextPage, watchedRefs } from '../src/server/watch'
import { settings } from '../src/shared/access'
import type { Review } from '../src/shared/review'
import type { Proof } from '../src/shared/source'
import { nuc } from '../src/standards/nuc'
import { sqliteQuery } from './db'

const file = (n: number, version = 1): Proof => ({
  kind: 'file',
  space: '7',
  page: '54',
  id: 'att' + n,
  version,
  sha: 'c'.repeat(64),
  size: 83,
})
const day = Date.parse('2027-01-18T11:00:00Z')
function setup() {
  const q = sqliteQuery(ddl + ';' + checksDdl)
  const checks = new Checks('installation', q)
  const store = new Journal('installation', 'system', q)
  const cfg = settings.parse({
    name: 'School',
    campus: 'Main',
    zone: 'Africa/Lagos',
    sessions: [],
    spaces: ['7'],
    home: '54',
    project: 'QA',
    issueType: '330',
    closedTransition: '',
    members: [{ id: 'lead', name: 'Planning', roles: ['lead'] }],
    separate: true,
    retention: 7,
    ai: false,
    graphQuery: '',
    assets: '',
  })
  const review: Review = {
    name: 'Science',
    campus: 'Main',
    owner: 'lead',
    opened: day - 1000,
    edition: nuc,
    selected: ['calendar'],
    reason: 'Check calendars',
    plan: {
      owner: 'lead',
      cycle: '2027',
      examSessions: [],
      calendarSessions: [],
      periodReason: '',
      confirmed: true,
      target: '2027-01-18',
      milestones: [],
      notice: file(1),
    },
    checks: [
      {
        id: 'calendar',
        items: [1, 2, 3, 4].map((n) => ({
          id: 'year' + n,
          title: 'Academic calendar',
          period: '202' + n,
          kind: 'calendar',
          options: [],
          basis: file(n, 2),
        })),
      },
    ],
    work: [],
  }
  const engine = {
    store,
    checks,
    cfg,
    editions: [nuc],
    inspect: async () => ({ state: 'skipped' as const }),
  }
  const notices = () =>
    checks.list<Reminder>('notice', { now: day + 500, audience: checks.person('lead') })
  return { checks, store, review, engine, notices }
}
it('paginates reviews and metadata, records partial coverage, and deduplicates retries and changes', async () => {
  const { checks, store, review, engine, notices } = setup()
  await store.append('review', 'a', 0, 'Started', 'a', review)
  await store.append('review', 'b', 0, 'Moved', 'b', { ...review, replacedBy: 'c' })
  const refs = watchedRefs(review)
  expect(refs).toHaveLength(4)
  expect(refs[0].version).toBe(2)
  const inspect = async (_: unknown, ref: Proof | Pick<Proof, 'id'>) => {
    if (ref.id === 'att3') return { state: 'skipped' as const }
    if (ref.id === 'att4') return { state: 'failed' as const }
    return { state: 'checked' as const, version: ref.id === 'att1' ? 3 : 2 }
  }
  const start = firstPage('Scheduled', 'job', day)
  const a = await nextPage({ ...engine, inspect }, start, day, 2)
  expect(a).toMatchObject({
    done: false,
    page: { checked: 2, offset: 2, reminders: 2, changes: 1 },
  })
  expect((await nextPage({ ...engine, inspect }, start, day, 2)).page.reminders).toBe(0)
  const b = await nextPage({ ...engine, inspect }, a.page, day, 2)
  expect(b).toMatchObject({ done: false, page: { after: 'a', offset: 0, skipped: 1, failed: 1 } })
  const c = await nextPage({ ...engine, inspect }, b.page, day, 2)
  expect(c).toMatchObject({ done: true, page: { reviews: 2, checked: 2, reminders: 2 } })
  expect((await notices()).map((e) => e.data.type).sort()).toEqual(['change', 'due'])
  expect(await logRun(checks, c.page, 'Partial')).toBe(true)
  expect(await logRun(checks, c.page, 'Partial')).toBe(false)
  const [job] = await checks.list<CheckResult>('job', { audience: 'Scheduled' })
  expect(job.data).toMatchObject({ status: 'Partial', failed: 1, skipped: 1, checked: 2 })
  expect((await store.require('review', 'a')).version).toBe(1)
})
it('reconciles a source event against the filed copy without background file reads or more than one alert', async () => {
  const { checks, store, review, engine, notices } = setup()
  const filed = { ...review, filed: { at: day - 900, id: 'a' } }
  await store.append('review', 'a', 0, 'Filed', 'a', filed)
  for (const [n, time, version] of [
    [1, day - 1100, 3],
    [2, day, 2],
    [3, day - 100, 4],
    [3, day, 5],
    [5, day, 2],
  ]) {
    const signal = sourceSignal(
      store.tenant,
      {
        eventType: 'avi:confluence:updated:attachment',
        timestamp: time,
        attachment: { id: String(n), version: { number: version } },
      },
      engine.cfg,
      day,
    )
    if (!signal) throw Error('Missing signal')
    await checks.save('signal', [time, version], signal.key, signal, day)
  }
  const result = await nextPage(engine, firstPage('Event', 'job', day), day)
  expect(result).toMatchObject({
    done: true,
    page: { checked: 0, skipped: 0, changes: 1, reminders: 1 },
  })
  expect((await notices()).map((x) => x.data)).toMatchObject([
    { type: 'change', route: 'submissions/a/submission', signal: { version: 5 } },
  ])
  expect((await store.require('review', 'a')).data).toEqual(filed)
})
it('surfaces a changed approved edition once, keeps drafts private and leaves decisions intact', async () => {
  const { store, review, engine, notices } = setup()
  review.edition = { ...nuc, private: true }
  const edition = {
    ...review.edition,
    rev: nuc.rev + 1,
    edition: 'New issue',
    rules: nuc.rules.slice(1),
  }
  await store.append('review', 'a', 0, 'Started', 'a', review)
  await store.append('edition', nuc.id, 0, 'Draft', 'draft', { ...edition, status: 'draft' })
  const page = firstPage('Manual', 'manual', day)
  await nextPage(engine, page, day)
  expect((await notices()).some((x) => x.data.type === 'standard')).toBe(false)
  await store.append('edition', nuc.id, 1, 'Approved', 'approved', edition)
  await nextPage(engine, page, day)
  await nextPage(engine, page, day)
  expect((await notices()).filter((x) => x.data.type === 'standard')).toHaveLength(1)
  expect((await store.require<Review>('review', 'a')).data.edition.rev).toBe(nuc.rev)
})
