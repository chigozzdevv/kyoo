import { expect, it } from 'vitest'
import { checksDdl, dayMs } from '../src/server/checkStore'
import { ddl, Journal } from '../src/server/journal'
import { syncProfiles } from '../src/server/privacy'
import type { Member } from '../src/shared/access'
import { sqliteQuery } from './db'

const now = Date.UTC(2026, 10, 11)
const first = now - dayMs
const member = (id: string): Member => ({
  id,
  roles: ['contributor'],
  name: 'Display ' + id,
  alias: 'Local ' + id,
  position: 'Head',
  retrievedAt: first,
})
const config = { members: ['closed', 'renew', 'unknown', 'keep'].map(member) }
it('removes closed profiles from settings, refreshes names and leaves evidence and other installations alone', async () => {
  const run = sqliteQuery(ddl + ';' + checksDdl)
  const store = new Journal('one', 'system', run)
  const other = new Journal('two', 'system', run)
  for (const db of [store, other]) {
    await db.append('settings', 'installation', 0, 'Configured', 'initial', config)
    await db.append('settings', 'installation', 1, 'Update', 'second', config)
  }
  await store.append('evidence', 'record', 0, 'Approved', 'review', { by: 'closed' })
  const attempts: string[][] = []
  await syncProfiles(
    store,
    run,
    async (accounts) => {
      attempts.push(accounts.map((a) => a.accountId))
      expect(accounts.every((a) => a.updatedAt === new Date(first).toISOString())).toBe(true)
      return [
        { accountId: 'closed', status: 'closed' },
        { accountId: 'renew', status: 'updated' },
        { accountId: 'outside', status: 'updated' },
      ]
    },
    async (id) => {
      if (id !== 'renew') throw Error('Unexpected account')
      return 'Fresh'
    },
    now,
  )
  expect(attempts).toEqual([['closed', 'renew', 'keep']])
  const latest = await store.require<typeof config>('settings', 'installation')
  expect(latest.data.members.map((m) => m.id)).toEqual(['renew', 'unknown', 'keep'])
  expect(latest.data.members[0]).toMatchObject({ name: 'Fresh', retrievedAt: now })
  for (const v of [1, 2]) {
    const old = await store.require<typeof config>('settings', 'installation', v)
    expect(old.data.members[0]).toEqual({
      id: 'closed',
      name: 'Former member',
      roles: ['contributor'],
    })
  }
  expect((await other.require('settings', 'installation')).data).toEqual(config)
  expect((await store.require('evidence', 'record')).data).toEqual({ by: 'closed' })
  for (const delta of [dayMs, 7 * dayMs]) {
    await syncProfiles(
      store,
      run,
      async (a) => {
        attempts.push(a.map((r) => r.accountId))
        return []
      },
      async () => undefined,
      now + delta,
    )
  }
  expect(attempts).toEqual([
    ['closed', 'renew', 'keep'],
    ['renew', 'keep'],
  ])
})

it('reports in bounded batches and retries failed delivery without losing progress', async () => {
  const run = sqliteQuery(ddl + ';' + checksDdl)
  const store = new Journal('tenant', 'system', run)
  const members = Array.from({ length: 100 }, (_, i) => member('p' + i))
  await store.append('settings', 'installation', 0, 'Save', 'save', { members })
  await expect(
    syncProfiles(
      store,
      run,
      async () => {
        throw Error('Offline')
      },
      async () => undefined,
      now,
    ),
  ).rejects.toThrow('Offline')
  const seen: string[] = []
  for (let i = 0; i < 3; i++) {
    await syncProfiles(
      store,
      run,
      async (batch) => {
        expect(batch.length).toBeLessThanOrEqual(90)
        seen.push(...batch.map((a) => a.accountId))
        return []
      },
      async () => undefined,
      now + i * 3600000,
    )
  }
  expect(seen).toEqual(members.map((m) => m.id))
})
