import api, { route } from '@forge/api'
import type { Active } from '../server/context'
import { ensure, Problem, permit } from '../shared/errors'
import type { Discovery, RecordInfo, Ref } from '../shared/source'
import { jira, json, mapLimit, response, wiki } from './http'
import { getSpace, permissions } from './setup'
import { approvedPage, current, cursor, issueRecord, pageRecord } from './sources'

export const queryWords = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 12)
    .join(' ')
export type Search = {
  source: Discovery['source']
  term: string
  anchor?: Ref
  after?: string
  space?: string
}
type CqlRow = {
  id: string
  type: string
  title: string
  version?: { number: number }
  space?: { id: string }
  container?: { id: string; space?: { id: string } }
}
async function confluence(c: Active, p: Search) {
  if (p.space) permit(c.cfg.spaces.includes(p.space))
  const spaces = await mapLimit(p.space ? [p.space] : c.cfg.spaces, async (id) =>
    getSpace(id).catch(() => undefined),
  )
  const keys = spaces
    .map((s) => s?.key)
    .filter((k): k is string => Boolean(k && /^[\w-]+$/.test(k)))
  ensure(keys.length, 'No approved Confluence spaces are available. Ask for access.', 'access')
  const term = queryWords(p.term)
  const cql =
    'space in (' +
    keys.map((k) => '"' + k + '"').join(',') +
    ') and type in (page,attachment)' +
    (term ? ' and text ~ "' + term + '"' : '') +
    ' order by lastmodified desc'
  const search = new URLSearchParams({
    cql,
    expand: 'space,version,container,container.space',
    limit: '18',
  })
  if (p.after) search.set('cursor', p.after)
  const data = await wiki<{ results: CqlRow[]; _links?: { next?: string } }>(
    route`/wiki/rest/api/content/search?${search}`,
  )
  const results: RecordInfo[] = []
  let skipped = false
  for (const row of data.results) {
    const space = String(row.space?.id || row.container?.space?.id || '')
    if (!c.cfg.spaces.includes(space) || (p.space && p.space !== space) || !row.version?.number) {
      skipped = true
      continue
    }
    const parent = row.type === 'page' ? row.id : row.container?.id
    if (!parent) {
      skipped = true
      continue
    }
    if (row.type === 'page')
      results.push(pageRecord({ id: row.id, title: row.title, space, version: row.version.number }))
    else if (row.type === 'attachment')
      results.push({
        title: row.title,
        href: '/wiki/pages/viewpage.action?pageId=' + parent,
        type: 'Confluence attachment',
        ref: { kind: 'file', page: parent, space, id: row.id, version: row.version.number },
      })
  }
  return {
    results,
    after: cursor(data._links?.next),
    issue:
      keys.length !== spaces.length || skipped
        ? 'Some spaces or records could not be checked. Verify access or attach the source directly.'
        : undefined,
  }
}
async function work(c: Active, p: Search) {
  const allowed = await permissions(c.cfg.project)
  permit(allowed.includes('BROWSE_PROJECTS'))
  const term = queryWords(p.term)
  const jql =
    'project = "' +
    c.cfg.project +
    '"' +
    (term ? ' AND text ~ "' + term + '"' : '') +
    ' ORDER BY updated DESC'
  const data = await jira<{
    issues: Parameters<typeof issueRecord>[0][]
    nextPageToken?: string
    isLast?: boolean
  }>(
    route`/rest/api/3/search/jql`,
    json({
      jql,
      maxResults: 20,
      fields: ['summary', 'project', 'updated'],
      nextPageToken: p.after,
    }),
    true,
  )
  ensure(
    data.isLast !== false || data.nextPageToken,
    'Jira returned an incomplete page. Retry this search.',
  )
  return {
    results: data.issues.filter((i) => i.fields.project.key === c.cfg.project).map(issueRecord),
    after: data.nextPageToken,
  }
}
const pages = `query Kyoo_linkedPages($id: ID!, $after: String){
  confluencePageLinkedConfluencePages(id:$id,first:15,after:$after){
    edges{node{... on ConfluencePage{id}}} pageInfo{hasNextPage endCursor}
  }
}`
const items = `query Kyoo_linkedItems($id: ID!, $after: String){
  jiraWorkItemHierarchy(id:$id,first:15,after:$after){
    edges{node{... on JiraWorkItem{id}}} pageInfo{hasNextPage endCursor}
  }
}`
const saved = `query Kyoo_savedPaths($queryKey:String!,$queryParams:CypherRequestParams,$after:String){
 customQuery(queryKey:$queryKey,queryParams:$queryParams,first:15,after:$after){
 edges{node{columns{value{
 ... on CypherQueryResultNode {id}
 ... on CypherQueryResultListNode { nodes{id} }
 }}}} pageInfo{hasNextPage endCursor}
 }
}`
type GraphValue = { id?: string; nodes?: { id: string }[] }
type GraphRow = { node?: GraphValue & { columns?: { value: GraphValue }[] } }
type GraphResult = {
  data?: Record<
    string,
    { edges: GraphRow[]; pageInfo: { hasNextPage: boolean; endCursor?: string } }
  >
  errors?: { message?: string }[]
}
export async function graph(c: Active, p: Search) {
  const anchor = p.anchor
  ensure(anchor, 'Choose a starting page or Jira work item to follow its links.')
  await current(c, anchor)
  const isJira = anchor.kind === 'jira'
  ensure(
    /^[\da-f-]{36}$/i.test(c.cloud),
    'This installation has no verified cloud identifier. Reconnect the app.',
  )
  const id =
    'ari:cloud:' +
    (isJira ? 'jira' : 'confluence') +
    ':' +
    c.cloud +
    (isJira ? ':issue/' : ':page/') +
    anchor.page
  const key = c.cfg.graphQuery
  const variables = key
    ? { queryKey: key, queryParams: { id }, after: p.after ?? null }
    : { id, after: p.after ?? null }
  const result = await response(
    () => api.asUser().requestTeamworkGraph(key ? saved : isJira ? items : pages, variables),
    'Teamwork Graph',
  )
  const body = (await result.json()) as GraphResult
  const conn =
    body.data?.[
      key ? 'customQuery' : isJira ? 'jiraWorkItemHierarchy' : 'confluencePageLinkedConfluencePages'
    ]
  if (!conn?.edges) {
    console.warn(
      'Teamwork Graph did not return a connection',
      key ? 'saved' : isJira ? 'work' : 'page',
      body.errors?.length ?? 0,
    )
    throw new Problem(
      'Teamwork Graph could not run this query. Check the connection, query key and scopes. Direct search is still available.',
      'unavailable',
    )
  }
  const ids = new Set<string>()
  for (const { node } of conn.edges) {
    if (node?.id) ids.add(node.id)
    for (const { value } of node?.columns || []) {
      if (value?.id) ids.add(value.id)
      for (const n of value?.nodes || []) ids.add(n.id)
    }
  }
  const accepted = await mapLimit([...ids].slice(0, 80), async (ari) => {
    const hit = /^ari:cloud:(confluence|jira):([0-9a-f-]+):(page|issue)\/([1-9]\d*)$/i.exec(ari)
    if (!hit || hit[2] !== c.cloud || ari === id) return
    try {
      if (hit[1] === 'confluence' && hit[3] === 'page')
        return pageRecord(await approvedPage(c, hit[4]))
      if (hit[1] === 'jira' && hit[3] === 'issue')
        return current(c, {
          kind: 'jira',
          id: hit[4],
          page: hit[4],
          space: c.cfg.project,
          version: 1,
        }).catch(() => undefined)
    } catch {
      return
    }
  })
  const results = accepted.filter((v): v is RecordInfo => Boolean(v))
  const after = conn.pageInfo?.hasNextPage ? conn.pageInfo.endCursor : undefined
  const issue =
    body.errors?.length || (conn.pageInfo?.hasNextPage && !after) || ids.size > 80
      ? 'Only part of the graph could be checked. Verify the approved sources directly.'
      : !results.length
        ? 'No accessible linked records returned. Links may still be indexing or outside your permissions. Check directly.'
        : undefined
  return { results, after, issue }
}
export async function discover(c: Active, p: Search): Promise<Discovery> {
  try {
    const found = await (p.source === 'Jira'
      ? work(c, p)
      : p.source === 'Confluence'
        ? confluence(c, p)
        : graph(c, p))
    return { source: p.source, checkedAt: Date.now(), ...found }
  } catch (e) {
    return {
      source: p.source,
      results: [],
      checkedAt: Date.now(),
      issue:
        e instanceof Problem
          ? e.message
          : 'This source is unavailable. Retry or link a permitted record directly.',
    }
  }
}
