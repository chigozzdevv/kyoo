import { describe, expect, it } from 'vitest'
import { allow, assigned, contributorOnly, mayDecide, mayShowPanel } from '../src/server/authority'
import { once } from '../src/server/operations'
import { type Bounds, restrictedPage } from '../src/server/restrictions'
import { localPerson, localSettings, type Settings, settings, today } from '../src/shared/access'
import { Problem } from '../src/shared/errors'
import { database } from './db'

describe('Kyoo access boundaries', () => {
  it('keeps exercise profiles local and resolves assignments by account even when names change', async () => {
    const person = { id: 'staff', name: 'Directory name' }
    const original = settings.parse({
      name: 'College',
      campus: 'North',
      zone: 'UTC',
      sessions: [],
      spaces: ['12'],
      home: '14',
      project: 'QA',
      issueType: '124',
      closedTransition: '',
      separate: true,
      retention: 7,
      ai: false,
      assets: '',
      graphQuery: '',
      members: [
        { id: 'planning', name: 'Lead', roles: ['lead'] },
        { ...person, roles: ['contributor'] },
      ],
    })
    const profile = { ...original.members[1], alias: 'Acting Head', position: 'Department head' }
    const config = settings.parse({ ...original, members: [original.members[0], profile] })
    const connect = database(),
      one = connect(),
      two = connect('b', 'two')
    await one.append('settings', 'installation', 0, 'Save', 'save', config)
    await two.append('settings', 'installation', 0, 'Save', 'save', original)
    const saved = (await one.require<Settings>('settings', 'installation')).data
    const displayed = localSettings(saved).members[1]
    expect(displayed).toEqual({
      id: person.id,
      name: profile.alias,
      position: profile.position,
      roles: ['contributor'],
    })
    expect(saved.members[1].name).toBe(person.name)
    expect(
      localSettings((await two.require<Settings>('settings', 'installation')).data).members[1].name,
    ).toBe(person.name)
    expect(localPerson({ id: 'other', name: 'Another' }, profile).name).toBe('Another')
    const actor = { actor: displayed.id, roles: displayed.roles }
    assigned(actor, person.id)
    expect(() => assigned(actor, profile.alias)).toThrow()
    expect(() => allow(actor, 'officer', 'reviewer')).toThrow()
    for (const alias of [' LEAD ', 'Lead\nOfficer', 'acting   HEAD']) {
      const added = { id: 'intern', name: 'Other', roles: ['contributor'], alias }
      expect(settings.safeParse({ ...config, members: [...config.members, added] }).success).toBe(
        false,
      )
    }
  })
  it('requires the assigned contributor, an explicit reviewer and a distinct officer', () => {
    const user = { actor: 'academics', roles: ['contributor' as const] }
    assigned(user, user.actor)
    expect(() => assigned(user, 'other')).toThrow()
    expect(() => mayDecide(user, false)).toThrow()
    const both = { actor: 'academics', roles: ['contributor' as const, 'reviewer' as const] }
    expect(() => mayDecide(both, true, both.actor)).toThrow(/different/)
    mayDecide(both, true, 'other')
    expect(() => allow(both, 'officer')).toThrow()
    expect(() => allow({ actor: 'third', roles: [] }, 'reviewer')).toThrow()
    expect(() =>
      allow({ actor: 'editor', roles: ['editor'] }, 'lead', 'reviewer', 'officer'),
    ).toThrow()
  })
  it('requires an explicit panel grant within the permitted visit', () => {
    const guest = { actor: 'guest', roles: ['panel' as const] }
    mayShowPanel(guest, ['guest'], 10, 12, 11)
    for (const now of [9, 12]) expect(() => mayShowPanel(guest, ['guest'], 10, 12, now)).toThrow()
    expect(() => mayShowPanel(guest, [], 10, 12, 11)).toThrow()
  })
  it('rejects group access, incomplete visibility, extra users, inherited-only restrictions and edit-only restrictions', () => {
    const grant = (user: string, operation = 'update', principalType = 'user') => ({
      operation,
      principal: { principalId: user, principalType },
    })
    const ok: Bounds = { state: 'VIEW_RESTRICTED', results: [grant('a')] }
    expect(restrictedPage(ok, ['a'], 'a', true)).toEqual(['a'])
    for (const bad of [
      { state: 'OPEN' },
      { state: 'EDIT_RESTRICTED' },
      { next: 'other' },
      { results: [grant('a', 'read')] },
      { results: [grant('a'), grant('b')] },
      { results: [grant('a', 'update', 'group')] },
      { results: [] },
    ]) {
      expect(() => restrictedPage({ ...ok, ...bad }, ['a'], 'a', true)).toThrow()
    }
  })
  it('observes cross-year sessions and local office time', () => {
    expect(today('Africa/Lagos', Date.parse('2026-12-31T23:30Z'))).toBe('2027-01-01')
    const cfg = {
      name: 'Test',
      campus: 'A',
      zone: 'UTC',
      sessions: [
        { name: '2026/27', terms: [{ name: 'First', start: '2026-10-01', end: '2027-03-01' }] },
      ],
      spaces: ['12'],
      home: '14',
      project: 'QA',
      issueType: '124',
      closedTransition: '',
      members: [{ id: 'abc', name: 'Lead', roles: ['lead'] }],
      separate: true,
      retention: 7,
      ai: false,
      assets: '',
      graphQuery: '',
    }
    expect(settings.safeParse(cfg).success).toBe(true)
    const original = settings.parse(cfg)
    const candidate = { id: 'new', name: 'Member', roles: ['officer', 'reviewer', 'lead'] }
    const updated = contributorOnly(original, candidate)
    expect(updated).toStrictEqual({
      ...original,
      members: [original.members[0], { id: 'new', name: 'Member', roles: ['contributor'] }],
    })
    expect(original.members).toHaveLength(1)
    expect(() => contributorOnly(updated, candidate)).toThrow(/already/)
    expect(() => contributorOnly(updated, original.members[0])).toThrow(/already/)
    expect(settings.safeParse({ ...cfg, members: [] }).success).toBe(false)
    expect(
      settings.safeParse({ ...cfg, sessions: [...cfg.sessions, ...cfg.sessions] }).success,
    ).toBe(false)
  })
})
describe('Durable operations', () => {
  it('isolates every query by tenant and preserves exact revisions', async () => {
    const connect = database(),
      a = connect(),
      b = connect('b', 'two')
    const first = await a.append('note', '1', 0, 'Add', 'op', { text: 'A' })
    expect(await a.append('note', '1', 0, 'Add', 'op', { text: 'A' })).toEqual(first)
    await expect(a.append('note', '1', 0, 'Add', 'op', { text: 'B' })).rejects.toThrow(/changed/)
    await a.append('note', '1', 1, 'Change', 'op2', { text: 'C' })
    expect(await a.get('note', '1', 1)).toEqual(first)
    expect(await a.history('note', '1')).toHaveLength(2)
    expect((await a.list('note'))[0].version).toBe(2)
    expect(await b.get('note', '1')).toBeUndefined()
    expect(await b.history('note', '1')).toEqual([])
    expect(await b.list('note')).toEqual([])
  })
  it('only allows one concurrent review of an exact version', async () => {
    const db = database()
    const results = await Promise.allSettled(
      ['a', 'b'].map((who) => db(who).append('review', '1', 0, 'Decision', 'action', who)),
    )
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await db().history('review', '1')).toHaveLength(1)
  })
  it('reconciles a lost response after a durable write and never resends an uncertain operation', async () => {
    const user = database()()
    const persisted: string[] = []
    let visible = false
    const op = {
      key: 'jira',
      input: ['issue'],
      lookup: async () => (visible ? persisted[0] : undefined),
      create: async (id: string) => {
        persisted.push(id)
        throw new Problem('timeout', 'unknown')
      },
    }
    await expect(once(user, op)).rejects.toThrow('timeout')
    await expect(once(user, op)).rejects.toThrow(/confirmation/)
    visible = true
    expect(await once(user, op)).toEqual(persisted[0])
    expect(await once(user, op)).toEqual(persisted[0])
    expect(persisted).toHaveLength(1)
  })
})
