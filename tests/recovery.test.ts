import { expect, it } from 'vitest'
import { readDelay, wikiStep } from '../src/integrations/recovery'
import { once } from '../src/server/operations'
import { Problem } from '../src/shared/errors'
import { database } from './db'

it('allows the same upload after a failed permission read without replaying a confirmed write', async () => {
  const store = database()()
  let reads = 0
  let writes = 0
  const plan = {
    key: 'destination:paper',
    input: 'exam',
    lookup: async () => undefined,
    preflight: async () => {
      if (++reads === 1) throw new Problem('Confluence busy', 'retry')
    },
    create: async () => ++writes,
  }
  await expect(once(store, plan)).rejects.toThrow('busy')
  expect(writes).toBe(0)
  expect(await once(store, plan)).toBe(1)
  expect(await once(store, plan)).toBe(1)
  expect([reads, writes]).toEqual([2, 1])
})
it('keeps external write timeouts pending until the exact record can be verified', async () => {
  const store = database()()
  let writes = 0
  const plan = {
    key: 'attachment',
    input: 'paper',
    lookup: async () => undefined,
    preflight: async () => {},
    create: async () => {
      writes++
      throw new Problem('timeout', 'unknown')
    },
  }
  await expect(once(store, plan)).rejects.toThrow('timeout')
  await expect(once(store, plan)).rejects.toThrow('confirmation')
  expect(writes).toBe(1)
})
it('respects both HTTP retry formats and never exposes document paths in diagnostics', () => {
  expect(readDelay('2', 0)).toBe(2000)
  expect(readDelay(new Date(30000).toUTCString(), 1, 1000)).toBe(29000)
  expect(readDelay('bad value', 1)).toBe(800)
  expect(readDelay(null, 0)).toBe(400)
  expect(wikiStep('/wiki/api/v2/pages/238/attachments?filename=confidential')).toBe('list-files')
  expect(wikiStep('/wiki/api/v2/pages/42/permissions?limit=10')).toBe('permissions')
  expect(wikiStep('/wiki/api/v2/attachments/123')).toBe('file')
})
