import { expect, it } from 'vitest'
import { readDelay, transferDelay, wikiStep } from '../src/integrations/recovery'
import { ddl, digest, Journal } from '../src/server/journal'
import { once } from '../src/server/operations'
import { Problem } from '../src/shared/errors'
import { database, sqliteQuery } from './db'

it('only resumes bounded, explicitly throttled file operations', () => {
  for (const name of ['filePart', 'upload', 'authorisedFiles', 'compareForm']) {
    expect(transferDelay(name, 'retry', readDelay('12', 0))).toBe(12000)
    for (const code of ['unknown', 'invalid', 'access', 'changed'])
      expect(transferDelay(name, code, 12000)).toBeUndefined()
    for (const ms of [undefined, -1, 0, Infinity, 30001])
      expect(transferDelay(name, 'retry', ms)).toBeUndefined()
  }
  for (const name of [
    'attestPacket',
    'responseFile',
    'reviseCalendar',
    'approvePacket',
    'configure',
  ])
    expect(transferDelay(name, 'retry', 12000)).toBeUndefined()
})

it('recovers only a timed-out create-only attachment with the same parent, token and bytes', async () => {
  const sql = sqliteQuery(ddl)
  const journal = new Journal('tenant', 'officer', sql)
  const key = 'file:123:output:programme'
  const id = digest([journal.tenant, key])
  const input = { title: 'review.pdf', fingerprint: 'version-one' }
  const plan = {
    key,
    input,
    createOnlyAttachment: true,
    lookup: async () => undefined,
    create: async (token: string) => token,
  }
  await journal.append('operation', id, 0, 'Started', 'start', {
    phase: 'started',
    fingerprint: digest(input),
  })
  await expect(once(journal, plan)).rejects.toThrow(/90 seconds/)
  await sql('UPDATE kyoo_history SET recorded=recorded-91000 WHERE resource_id=?', [id])
  await expect(once(journal, { ...plan, input: { ...input, title: 'other.pdf' } })).rejects.toThrow(
    /different/,
  )
  await expect(once(journal, { ...plan, createOnlyAttachment: false })).rejects.toThrow(
    /confirmation/,
  )
  expect(await once(journal, plan)).toBe('kyoo-' + id.slice(0, 32))
  expect((await journal.get('operation', id))?.version).toBe(3)
})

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
