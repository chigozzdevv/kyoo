import { route } from '@forge/api'
import type { Journal } from '../server/journal'
import { once } from '../server/operations'
import { type Bounds, restrictedPage } from '../server/restrictions'
import type { Check, Option, Page, Person, Project, Settings, Space } from '../shared/access'
import { ensure, Problem, permit } from '../shared/errors'
import { jira, json, mapLimit, wiki } from './http'

type User = { accountId: string; displayName?: string; accountType?: string; active?: boolean }
const who = (u: User): Person => ({ id: u.accountId, name: u.displayName || 'Atlassian user' })
export async function me(actor: string) {
  const u = await wiki<User>(route`/wiki/rest/api/user/current`)
  permit(u.accountId === actor)
  return who(u)
}
export async function permissions(project?: string) {
  const p = project
    ? route`/rest/api/3/mypermissions?projectKey=${project}&permissions=BROWSE_PROJECTS,CREATE_ISSUES,ASSIGN_ISSUES,EDIT_ISSUES,SCHEDULE_ISSUES,TRANSITION_ISSUES`
    : route`/rest/api/3/mypermissions?permissions=ADMINISTER`
  const r = await jira<{ permissions: Record<string, { havePermission: boolean }> }>(p)
  return Object.keys(r.permissions).filter((k) => r.permissions[k].havePermission)
}
export async function searchPeople(query: string) {
  const r = await jira<User[]>(route`/rest/api/3/user/search?query=${query}&maxResults=25`)
  return r.filter((x) => x.accountType === 'atlassian' && x.active).map(who)
}
export async function activePerson(id: string) {
  const p = await jira<User>(route`/rest/api/3/user?accountId=${id}`)
  ensure(
    p.accountId === id && p.active && p.accountType === 'atlassian',
    'Choose an active Atlassian account with access to this site.',
  )
  return who(p)
}
export async function getSpace(id: string) {
  const { key, name, id: actual } = await wiki<Space>(route`/wiki/api/v2/spaces/${id}`)
  permit(id === actual)
  return { key, name, id }
}
export async function spaces() {
  const all: Space[] = []
  let cursor = ''
  do {
    const params = new URLSearchParams({ limit: '100', status: 'current' })
    if (cursor) params.set('cursor', cursor)
    const r = await wiki<{ results: Space[]; _links?: { next?: string } }>(
      route`/wiki/api/v2/spaces?${params}`,
    )
    all.push(
      ...r.results
        .filter((s) => !s.key.startsWith('~'))
        .map(({ id, key, name }) => ({ id, key, name })),
    )
    const next = r._links?.next
      ? new URL(r._links.next, 'https://local.invalid').searchParams.get('cursor')
      : ''
    ensure(
      !next || next !== cursor,
      'Confluence returned an incomplete space list. Retry the connection.',
    )
    cursor = next || ''
  } while (cursor && all.length < 1500)
  return all
}
export async function projects() {
  const all: Project[] = []
  while (all.length < 1500) {
    const r = await jira<{ values: Project[]; isLast: boolean }>(
      route`/rest/api/3/project/search?startAt=${all.length}&maxResults=100&action=browse`,
    )
    all.push(...r.values.map(({ id, key, name }) => ({ id, key, name })))
    if (r.isLast || !r.values.length) break
  }
  return all
}
export async function projectTypes(key: string) {
  const project = await jira<{
    id: string
    key: string
    issueTypes: Array<Option & { subtask: boolean }>
  }>(route`/rest/api/3/project/${key}`)
  permit(project.key === key)
  return project.issueTypes.filter((i) => !i.subtask).map(({ id, name }) => ({ id, name }))
}
type PageData = {
  id: string
  spaceId: string
  title: string
  version: { number: number }
  status: string
  subtype?: string
  authorId: string
}
function pageInfo(p: PageData): Page {
  ensure(
    p.status === 'current' && p.subtype !== 'live',
    'Select a published Confluence page with a stable version.',
  )
  return { id: p.id, space: p.spaceId, title: p.title, version: p.version.number }
}
export async function page(id: string) {
  const p = await wiki<PageData>(route`/wiki/api/v2/pages/${id}`)
  permit(p.id === id)
  return pageInfo(p)
}
export async function pages(id: string, query: string) {
  const params = new URLSearchParams({ limit: '100', status: 'current' })
  if (query) params.set('title', query)
  const found = await wiki<{ results: PageData[] }>(
    route`/wiki/api/v2/spaces/${id}/pages?${params}`,
  )
  return found.results
    .filter((p) => p.status === 'current' && p.subtype !== 'live' && p.spaceId === id)
    .map(pageInfo)
}
export async function privatePage(id: string, allowed: string[], actor: string, write = false) {
  const [r, p] = await Promise.all([
    wiki<{ state: string }>(route`/wiki/api/v2/pages/${id}/restriction-state`),
    wiki<{ results: Bounds['results']; _links?: { next?: string } }>(
      route`/wiki/api/v2/pages/${id}/permissions?limit=250`,
    ),
  ])
  return restrictedPage(
    { state: r.state, results: p.results, next: p._links?.next },
    allowed,
    actor,
    write,
  )
}
// Set explicit access on a newly created empty page before uploading any documents.
// Reconcile an interrupted create by exact title and author. Never modify an existing destination.
export async function newPrivatePage(
  store: Journal,
  space: string,
  purpose: string,
  editors: string[],
  viewers: string[] = [],
) {
  await getSpace(space)
  const uds = [...new Set([store.actor, ...editors])].sort()
  const reads = [...new Set(viewers)].filter((id) => !uds.includes(id)).sort()
  const name = (token: string) => 'Kyoo records · ' + token.slice(5, 21)
  const id = await once<string>(store, {
    key: 'page:' + space + ':' + purpose,
    input: { space, uds, reads },
    lookup: async (token) => {
      const matches = await pages(space, name(token))
      const record = matches.find((m) => m.title === name(token))
      if (!record) return
      const p = await wiki<PageData>(route`/wiki/api/v2/pages/${record.id}`)
      ensure(
        p.authorId === store.actor && p.version.number === 1,
        'An existing page needs review. Choose a different restricted destination.',
      )
      return p.id
    },
    create: async (token) =>
      (
        await wiki<PageData>(
          route`/wiki/api/v2/pages`,
          json({
            spaceId: space,
            status: 'current',
            title: name(token),
            body: { representation: 'storage', value: '<p></p>' },
          }),
        )
      ).id,
  })
  const prior = await store.get<{ id: string }>('destination', id)
  if (!prior) {
    const current = await wiki<PageData>(route`/wiki/api/v2/pages/${id}`)
    ensure(
      current.authorId === store.actor && current.spaceId === space && current.version.number === 1,
      'This destination changed. Select a restricted page manually.',
    )
    const group = (operation: string, who: string[]) => ({
      operation,
      principals: who.map((principalId) => ({ principalType: 'user', principalId })),
    })
    await wiki(
      route`/wiki/api/v2/pages/${id}/permissions`,
      json(
        { permissions: [group('update', uds), ...(reads.length ? [group('read', reads)] : [])] },
        'PUT',
      ),
    )
    await wiki(
      route`/wiki/api/v2/pages/${id}/restriction-state`,
      json({ state: 'VIEW_RESTRICTED' }, 'PUT'),
    )
  }
  const granted = await privatePage(id, [...uds, ...reads], store.actor, true)
  ensure(
    [...uds, ...reads].every((u) => granted.includes(u)),
    'Confluence did not grant everyone the required access. Check page permissions.',
  )
  if (!prior) await store.append('destination', id, 0, 'Verified destination', id, { id })
  return page(id)
}
export async function checkHome(cfg: Settings, actor: string) {
  const p = await page(cfg.home)
  ensure(
    cfg.spaces.includes(p.space) && (!cfg.homeSpace || cfg.homeSpace === p.space),
    'Choose a storage page in an approved source space.',
  )
  const people = cfg.members.filter((m) =>
    m.roles.some((r) => r === 'lead' || r === 'reviewer' || r === 'officer'),
  )
  await privatePage(
    cfg.home,
    people.map((m) => m.id),
    actor,
    true,
  )
  return p
}
export async function checks(cfg: Settings, actor: string): Promise<Check[]> {
  const tests: Array<[string, () => Promise<string>]> = [
    [
      'Jira project',
      async () => {
        const [types, rights] = await Promise.all([
          projectTypes(cfg.project),
          permissions(cfg.project),
        ])
        ensure(
          types.some((t) => t.id === cfg.issueType),
          'Choose a work type available in the project.',
        )
        const missing = [
          'BROWSE_PROJECTS',
          'CREATE_ISSUES',
          'ASSIGN_ISSUES',
          'EDIT_ISSUES',
          'SCHEDULE_ISSUES',
          'TRANSITION_ISSUES',
        ].filter((r) => !rights.includes(r))
        ensure(
          !missing.length,
          'Ask a Jira administrator to grant ' +
            missing.map((r) => r.toLowerCase().replaceAll('_', ' ')).join(', ') +
            '.',
        )
        return cfg.project + ' · ' + types.find((t) => t.id === cfg.issueType)?.name
      },
    ],
    ['Restricted evidence page', async () => (await checkHome(cfg, actor)).title],
    ...[...new Set([...cfg.spaces, ...(cfg.responseSpace ? [cfg.responseSpace] : [])])].map(
      (id): [string, () => Promise<string>] => [
        'Confluence space',
        async () => (await getSpace(id)).name,
      ],
    ),
  ]
  return mapLimit(tests, async ([label, run]) => {
    try {
      return { label, ok: true, message: await run() }
    } catch (e) {
      return {
        label,
        ok: false,
        message:
          e instanceof Problem ? e.message : 'Connection unavailable. Check access and retry.',
      }
    }
  })
}

export function escapeXml(s: string) {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
// New pages stay blank until explicit restrictions have been confirmed. A retry only
// adopts the confirmed second version written by this actor for this operation.
export async function createProgrammePage(
  store: Journal,
  cfg: Settings,
  reference: string,
  code: string,
  programme: string,
) {
  const home = await checkHome(cfg, store.actor)
  const space = await getSpace(home.space)
  const target = await newPrivatePage(
    store,
    space.id,
    'register:' + reference + ':' + store.actor,
    [],
  )
  const title =
    'Programme register · ' + programme.replace(/[[\]{}#|]/g, ' ').slice(0, 140) + ' · ' + target.id
  const marker = 'Kyoo programme register ' + reference.slice(0, 40)
  const link =
    '<ac:link><ri:page ri:space-key="' +
    escapeXml(space.key) +
    '" ri:content-title="' +
    escapeXml(home.title) +
    '" /><ac:plain-text-link-body><![CDATA[Restricted evidence collection]]></ac:plain-text-link-body></ac:link>'
  const body =
    '<p><strong>' +
    escapeXml(code) +
    '</strong> · ' +
    escapeXml(programme) +
    '</p><p>' +
    link +
    '</p>'
  await privatePage(target.id, [store.actor], store.actor, true)
  await once(store, {
    key: 'register-page:' + target.id,
    input: { title, body },
    lookup: async () => {
      const q = await wiki<
        PageData & { version: { number: number; authorId: string; message: string } }
      >(route`/wiki/api/v2/pages/${target.id}`)
      if (q.version.number === 1 && q.authorId === store.actor) return
      ensure(
        q.version.number === 2 &&
          q.version.authorId === store.actor &&
          q.title === title &&
          q.version.message === marker,
        'This page changed. Inspect the programme page in Confluence and link it manually.',
        'changed',
      )
      return q.id
    },
    create: async () => {
      const q = await wiki<PageData>(
        route`/wiki/api/v2/pages/${target.id}`,
        json(
          {
            id: target.id,
            status: 'current',
            title,
            body: { representation: 'storage', value: body },
            version: { number: 2, message: marker },
          },
          'PUT',
        ),
      )
      return q.id
    },
  })
  const fresh = await page(target.id)
  ensure(
    fresh.version === 2 && fresh.title === title,
    'The new page changed. Check its content before linking it.',
  )
  return fresh
}
