import { expect, it } from 'vitest'
import { database } from './db'

it('either publishes both related revisions or leaves both unchanged, with replay safety', async () => {
  const people = database(),
    a = people('reviewer'),
    b = people('second')
  const row = (id: string, expected = 0) => ({
    kind: 'related',
    expected,
    id,
    action: 'revise',
    op: id + expected,
    data: { n: expected },
  })
  const start = [row('one'), row('two')]
  await a.together(start)
  await a.together(start)
  expect((await b.require('related', 'one')).version).toBe(1)
  await expect(a.together([row('one', 1), row('two', 0)])).rejects.toThrow()
  expect((await b.require('related', 'one')).version).toBe(1)
  await expect(a.together([row('one', 1), row('one', 1)])).rejects.toThrow()
  expect((await b.require('related', 'one')).version).toBe(1)
  const next = [row('one', 1), row('two', 1)]
  const results = await Promise.allSettled([a.together(next), b.together(next)])
  expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
  expect((await b.require('related', 'one')).by).toBe((await b.require('related', 'two')).by)
  expect(await people('b', 'other').get('related', 'one')).toBeUndefined()
})
