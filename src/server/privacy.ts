import { gzipSync } from 'node:zlib'
import type { Settings } from '../shared/access'
import { Checks, dayMs } from './checkStore'
import { digest, type Journal, type Query } from './journal'

type Account = { accountId: string; updatedAt: string }
type Update = { accountId: string; status: 'closed' | 'updated' }
type Report = (accounts: Account[]) => Promise<Update[]>

// Retain the role history and audit stamps without duplicating directory profiles
// in every settings snapshot. Only the current settings supply access and names.
async function clearProfiles(store: Journal, query: Query, through: number) {
  const cursor = await store.get<number>('privacy', 'redacted')
  const first = (cursor?.data ?? 0) + 1
  const last = Math.min(first + 39, through)
  if (first > last) return
  for (let version = first; version <= last; version++) {
    const { data } = await store.require<Settings>('settings', 'installation', version)
    const members = data.members.map(({ id, roles }) => ({ id, roles, name: 'Former member' }))
    const body = gzipSync(JSON.stringify({ ...data, members })).toString('base64')
    await query(
      'UPDATE kyoo_history SET body=? WHERE tenant=? AND kind=? AND resource_id=? AND revision=?',
      [body, store.tenant, 'settings', 'installation', version],
    )
  }
  await store.append(
    'privacy',
    'redacted',
    cursor?.version ?? 0,
    'Cleared old profiles',
    String(last),
    last,
  )
}

export async function syncProfiles(
  store: Journal,
  query: Query,
  report: Report,
  refresh: (accountId: string) => Promise<string | undefined>,
  now = Date.now(),
) {
  const current = await store.get<Settings>('settings', 'installation')
  if (!current) return
  await clearProfiles(store, query, current.version - 1)
  const checks = new Checks(store.tenant, query)
  const recent = await checks.list<string[]>('privacy', { now, limit: 200 })
  const reported = new Set(recent.flatMap((row) => row.data))
  const accounts = current.data.members
    .filter((m) => m.id !== 'unknown' && !reported.has(checks.person(m.id)))
    .slice(0, 90)
    .map((m) => ({
      accountId: m.id,
      updatedAt: new Date(m.retrievedAt ?? current.at).toISOString(),
    }))
  if (!accounts.length) return
  const updates = await report(accounts)
  const batch = new Set(accounts.map((a) => a.accountId))
  const names = new Map<string, string | null>()
  for (const { accountId, status } of updates) {
    if (!batch.has(accountId)) continue
    if (status === 'closed') names.set(accountId, null)
    else if (status === 'updated') {
      const name = await refresh(accountId).catch(() => undefined)
      names.set(accountId, name || 'Atlassian user')
    }
  }
  if (names.size) {
    const members = current.data.members.flatMap((m) => {
      const name = names.get(m.id)
      if (name === null) return []
      return name === undefined ? [m] : [{ ...m, name, retrievedAt: now }]
    })
    // A concurrent administrator edit must win. A later run will retry.
    await store.append(
      'settings',
      'installation',
      current.version,
      'Updated account privacy',
      digest([current.version, updates]),
      { ...current.data, members },
    )
    await clearProfiles(store, query, current.version)
  }
  const ids = accounts.map((a) => checks.person(a.accountId))
  await checks.save('privacy', [ids, now], 'system', ids, now, 7 * dayMs)
}
