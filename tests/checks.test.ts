import { expect, it } from 'vitest'
import { Checks, checksDdl } from '../src/server/checkStore'
import { remindersFor, urgency } from '../src/server/reminders'
import { affected, sourceSignal, topicKey } from '../src/server/sourceEvents'
import type { Review, Work } from '../src/shared/review'
import type { Ref } from '../src/shared/source'
import { sqliteQuery } from './db'

const scope = { spaces: ['7'], project: 'QA' }
const ref: Ref = { kind: 'file', page: '54', space: '7', id: 'att89', version: 3 }
const edit = {
  eventType: 'avi:confluence:updated:attachment',
  attachment: {
    id: '89',
    space: { id: 7 },
    version: { number: 4 },
    title: 'Restricted material',
    author: 'private',
  },
  atlassianId: 'private',
  timestamp: 998,
}
it('normalises Confluence event IDs without retaining the payload and isolates installations', () => {
  const signal = sourceSignal('a', edit, scope, 1000)
  if (!signal) throw Error('Missing signal')
  expect(JSON.stringify(signal)).not.toMatch(/private|Restricted/)
  expect(affected('a', [ref], signal)).toBe(true)
  expect(affected('a', [{ ...ref, version: 4 }], signal)).toBe(false)
  expect(affected('b', [ref], signal)).toBe(false)
  expect(sourceSignal('a', edit, { ...scope, spaces: ['8'] })).toBeUndefined()
  expect(
    sourceSignal('a', { ...edit, eventType: 'avi:confluence:viewed:attachment' }, scope),
  ).toBeUndefined()
  expect(sourceSignal('a', { ...edit, attachment: { id: 'untrusted' } }, scope)).toBeUndefined()
})
it('invalidates file permissions on a parent change without treating a page edit as a new file version', () => {
  const event = { eventType: 'avi:confluence:permissions_updated:page', content: { id: '54' } }
  const signal = sourceSignal('a', event, scope)
  if (!signal) throw Error('Missing access change')
  expect(affected('a', [ref], signal)).toBe(true)
  expect(affected('a', [ref], { ...signal, reason: 'content' })).toBe(false)
  expect(affected('a', [ref], { ...signal, reason: 'removed' })).toBe(true)
  const issue = {
    eventType: 'avi:jira:updated:issue',
    issue: { id: '54', fields: { project: { key: 'QA' }, updated: '2026-11-10T13:00:00Z' } },
  }
  expect(sourceSignal('a', issue, scope)?.key).toBe(topicKey('a', 'jira', '54'))
  expect(sourceSignal('a', issue, { ...scope, project: 'OTHER' })).toBeUndefined()
})
it('keeps retries idempotent, acknowledgements private and expiration scoped to the installation', async () => {
  const query = sqliteQuery(checksDdl)
  const first = new Checks('one', query),
    other = new Checks('other', query)
  const message = { type: 'due' }
  const write = (q: Checks) => q.save('notice', 'op', q.person('person'), message, 200, 500)
  expect(await write(first)).toBe(true)
  expect(await write(first)).toBe(false)
  expect(await write(other)).toBe(true)
  const [saved] = await first.list('notice', { unseen: true, now: 400 })
  await first.dismiss('someone else', [saved.id], 401)
  expect(await first.list('notice', { unseen: true, now: 405 })).toHaveLength(1)
  await first.dismiss('person', [saved.id], 410)
  expect(await first.list('notice', { unseen: true, now: 415 })).toHaveLength(0)
  expect(await write(first)).toBe(false)
  expect(await other.list('notice', { unseen: true, now: 499 })).toHaveLength(1)
  await first.expire(711)
  expect(await first.list('notice', { now: 600 })).toEqual([])
  expect(await other.list('notice', { now: 600 })).toHaveLength(1)
  await first.save('signal', 'event', 'topic', message, 200, 500)
  expect(await first.signals(['unrelated'], 500)).toEqual([])
  expect(await first.signals(['topic', 'topic'], 500)).toHaveLength(1)
  expect(await other.signals(['topic'], 500)).toEqual([])
})
it('routes actionable work to the assigned person and sends one stable deadline stage', () => {
  const work = {
    id: 'w',
    assigned: 'author',
    by: 'owner',
    phase: 'open',
    due: '2027-03-01',
    items: ['1'],
    jira: { id: '22' },
    rounds: [],
  } as unknown as Work
  const r = { work: [work], plan: { milestones: [] }, owner: 'owner' } as unknown as Review
  const list = (day: string) => remindersFor('abc', r, undefined, day)
  expect(list('2027-02-25').map((x) => x.actor)).toEqual(['author'])
  expect(list('2027-02-27')).toEqual(list('2027-02-25'))
  expect(list('2027-03-01')[0].notice).toMatchObject({ type: 'due', due: '2027-03-01' })
  expect(list('2027-03-02').map((x) => x.actor)).toEqual(['author', 'owner'])
  expect(list('2027-03-03')).toEqual(list('2027-03-02'))
  expect(urgency('2027-02-22', '2027-03-01', [14, 7])).toEqual({ type: 'reminder', offset: 7 })
  work.phase = 'closed'
  expect(list('2027-03-04')).toEqual([])
})
