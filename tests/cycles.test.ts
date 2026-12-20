import { expect, it } from 'vitest'
import { linkCycle, nextObligation } from '../src/server/cycles'
import { blankFollow, caseMilestones } from '../src/shared/follow'
import { plannedTarget, type Review } from '../src/shared/review'
import { nuc } from '../src/standards/nuc'
import { database } from './db'

async function start() {
  const make = database()
  const store = make('lead')
  const next: Review = {
    owner: 'lead',
    name: 'Science',
    programme: 'programme',
    campus: 'Main',
    opened: 10,
    edition: nuc,
    reason: '',
    selected: ['exam'],
    checks: [],
    work: [],
    plan: {
      owner: 'lead',
      cycle: '2027',
      confirmed: false,
      examSessions: [],
      calendarSessions: [],
      periodReason: '',
      milestones: [],
    },
  }
  const old: Review = {
    ...next,
    opened: 1,
    plan: { ...next.plan, cycle: '2026' },
    filed: { id: 'parent', at: 5 },
    follow: {
      ...blankFollow(),
      outcome: {
        decision: 'Review complete',
        date: '2026-06-01',
        next: '2027-03-01',
        conditions: [],
        owner: 'lead',
        reminders: [14],
        at: 6,
        by: 'officer',
        source: {
          part: 1,
          location: 'Letter',
          excerpt: 'Review complete',
          transcribed: false,
          checked: true,
          proof: {
            kind: 'file',
            id: 'att1',
            page: '1',
            space: '7',
            version: 1,
            size: 27,
            sha: '0'.repeat(64),
          },
        },
      },
    },
  }
  const parent = await store.append('review', 'parent', 0, 'Filed', 'file', old)
  return { make, store, parent, child: { id: 'new', version: 0, data: next } }
}
it('plans one distinct next cycle without discharging a deadline or changing the filed snapshot', async () => {
  const { store, parent, child } = await start()
  await linkCycle(store, parent, child, 'new cycle')
  await linkCycle(store, parent, child, 'new cycle')
  const next = (await store.require<Review>('review', 'new')).data
  const old = (await store.require<Review>('review', 'parent')).data
  expect(next.fromDecision).toEqual({ id: 'parent', version: 1, due: '2027-03-01' })
  expect(next.work).toEqual([])
  expect(next.filed).toBeUndefined()
  expect(old.follow?.cycles).toEqual([{ id: 'new', due: '2027-03-01' }])
  expect((await store.require('review', 'parent', 1)).data).toEqual(parent.data)
  expect(old.filed).toEqual(parent.data.filed)
  expect(caseMilestones(old)).toEqual(caseMilestones(parent.data))
  expect(() => nextObligation(old)).toThrow(/already linked/)
})
it('shows one calendar date for a linked cycle without hiding an independent, inaccessible or revised date', () => {
  const target = '2027-03-01'
  const due = [{ id: 'parent/internal', due: target }]
  const fromDecision = { id: 'parent', due: target }
  expect(plannedTarget({ target, fromDecision }, due)).toBeUndefined()
  expect(plannedTarget({ target }, due)).toBe(target)
  expect(plannedTarget({ target, fromDecision }, [])).toBe(target)
  expect(plannedTarget({ target, fromDecision }, [{ id: 'parent/condition-0', due: target }])).toBe(
    target,
  )
  expect(
    plannedTarget({ target, fromDecision }, [{ id: 'parent/internal', due: '2027-03-02' }]),
  ).toBe(target)
  expect(plannedTarget({ target: '2027-04-01', fromDecision }, due)).toBe('2027-04-01')
})
it('rejects unrelated reviews, reusing a filed cycle and following an earlier campus', async () => {
  const { store, parent, child } = await start()
  for (const differences of [
    { campus: 'Other' },
    { programme: 'another' },
    { opened: 4 },
    { edition: { ...nuc, issuer: 'Other' } },
    { plan: parent.data.plan },
    { filed: parent.data.filed },
  ]) {
    await expect(
      linkCycle(store, parent, { ...child, data: { ...child.data, ...differences } }, 'bad'),
    ).rejects.toThrow()
  }
  expect((await store.require('review', 'parent')).version).toBe(1)
  expect(await store.get('review', 'new')).toBeUndefined()
})
it('links existing open work only at the confirmed revision and never leaves a partial link', async () => {
  const { store, make, parent, child } = await start()
  const started = await store.append('review', 'new', 0, 'Started', 'start', child.data)
  const changed = await make('another').append('review', 'new', 1, 'Edited', 'edit', {
    ...child.data,
    reason: 'New scope',
  })
  await expect(linkCycle(store, parent, started, 'link')).rejects.toThrow(/changed/)
  expect((await store.require('review', 'parent')).version).toBe(1)
  await linkCycle(store, parent, changed, 'link-current')
  const result = (await store.require<Review>('review', 'new')).data
  expect(result.reason).toBe('New scope')
  expect(result.fromDecision?.id).toBe(parent.id)
  await expect(linkCycle(store, parent, { ...child, id: 'another' }, 'late')).rejects.toThrow(
    /changed/,
  )
  expect(await store.get('review', 'another')).toBeUndefined()
})
