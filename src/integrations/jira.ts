import { getAppContext, route } from '@forge/api'
import type { Active } from '../server/context'
import { digest } from '../server/journal'
import { abandon, once } from '../server/operations'
import { ensure, Problem, permit } from '../shared/errors'
import { type JobLink, requestPath, type Work } from '../shared/review'
import { jira, json } from './http'
import { permissions } from './setup'

type Field = {
  key: string
  fieldId: string
  required: boolean
  hasDefaultValue?: boolean
  name: string
}
type Status = { name: string; statusCategory: { key: string } }
type User = { accountId: string; active?: boolean }
type Issue = {
  id: string
  key: string
  fields: {
    labels: string[]
    description?: unknown
    project: { key: string }
    issuetype: { id: string }
    assignee?: User | null
    duedate?: string
    status: Status
    updated: string
  }
}
export type Observation = {
  assigned?: string
  due?: string
  status: string
  done: boolean
  updated: string
  conflict?: string
}
const fields = [
  'project',
  'issuetype',
  'description',
  'labels',
  'assignee',
  'duedate',
  'status',
  'updated',
]
const attrs = fields.join(',')
const keyOf = (review: string, w: Work) => 'create-issue:' + review + ':' + w.id
function marker(c: Active, review: string, w: Work) {
  return 'kyoo-' + digest([c.store.tenant, keyOf(review, w)]).slice(0, 32)
}
export async function siteOrigin() {
  const { baseUrl } = await jira<{ baseUrl: string }>(route`/rest/api/3/serverInfo`)
  const url = new URL(baseUrl)
  ensure(
    url.protocol === 'https:' && /^[a-z0-9-]+\.atlassian\.net$/i.test(url.hostname) && !url.port,
    'Check the Jira site address before sending this request.',
  )
  return url.origin
}
export function appPath(path: string) {
  const { appAri, environmentAri } = getAppContext()
  return (
    '/wiki/apps/' + appAri.appId + '/' + environmentAri.environmentId + '/accreditation/' + path
  )
}
async function checkAssignable(project: string, id: string) {
  const users = await jira<User[]>(
    route`/rest/api/3/user/assignable/search?project=${project}&accountId=${id}`,
  )
  ensure(
    users.some((x) => x.active && x.accountId === id),
    'This person cannot be assigned work in ' +
      project +
      '. Add them to the Jira project or choose another contributor.',
  )
}
export async function creatable(c: Active, assigned: string) {
  const { project, issueType } = c.cfg
  ensure(/^[A-Z][A-Z0-9_]*$/.test(project), 'Check the Jira project key.')
  ensure(c.connected, 'Connect Jira in University settings before sending requests.')
  ensure(
    c.cfg.members.some((m) => m.id === assigned && m.roles.includes('contributor')),
    'Choose someone with the contributor role.',
  )
  const [rights] = await Promise.all([permissions(project), checkAssignable(project, assigned)])
  for (const p of ['BROWSE_PROJECTS', 'CREATE_ISSUES', 'ASSIGN_ISSUES', 'SCHEDULE_ISSUES'])
    ensure(
      rights.includes(p),
      'Ask a Jira administrator for the ' +
        p.toLowerCase().replaceAll('_', ' ') +
        ' permission in ' +
        project +
        '.',
      'access',
    )
  const all: Field[] = []
  for (let i = 0; i < 15; i++) {
    const result = await jira<{ fields?: Field[]; values?: Field[]; total: number }>(
      route`/rest/api/3/issue/createmeta/${project}/issuetypes/${issueType}?maxResults=100&startAt=${all.length}`,
    )
    const page = result.fields || result.values || []
    all.push(...page)
    if (all.length >= result.total || !page.length) break
  }
  const expected = ['summary', 'description', 'labels', 'assignee', 'duedate']
  const missing = expected.filter((k) => !all.some((f) => f.fieldId === k || f.key === k))
  ensure(
    !missing.length,
    'Enable ' +
      missing.join(', ') +
      ' on the create screen for the selected Jira work type, or choose another work type in University settings.',
  )
  const extra = all.filter(
    (f) =>
      f.required &&
      !f.hasDefaultValue &&
      ![...expected, 'project', 'issuetype', 'reporter'].includes(f.fieldId || f.key),
  )
  ensure(
    !extra.length,
    'Set defaults for these required Jira fields before requesting evidence — ' +
      extra.map((f) => f.name).join(', ') +
      '.',
  )
}
function description(href: string) {
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Open the request in Kyoo to see what is needed, supply records and review progress.',
          },
        ],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Open request', marks: [{ type: 'link', attrs: { href } }] },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Use Kyoo for all evidence and feedback. Keep files and private details out of Jira.',
          },
        ],
      },
    ],
  }
}
function linked(issue: Issue, c: Active, w: Work, review: string) {
  const project = w.project || w.jira?.project
  ensure(
    issue.fields.project.key === project && project === c.cfg.project,
    'This request is in a different Jira project. Check the move or restore the original project.',
    'changed',
  )
  ensure(
    issue.fields.issuetype.id === w.issueType,
    'The Jira work type changed. Restore the original type before continuing.',
    'changed',
  )
  ensure(
    issue.fields.labels?.includes(marker(c, review, w)) &&
      JSON.stringify(issue.fields.description || '').includes(appPath(requestPath(review, w.id))),
    'The Jira link or tracking label changed. Restore it from Jira history, then check again.',
    'changed',
  )
  return { id: issue.id, key: issue.key, project: issue.fields.project.key }
}
export async function createIssue(c: Active, review: string, w: Work) {
  const { project, issueType, assigned, due } = w
  ensure(
    project && issueType && project === c.cfg.project && issueType === c.cfg.issueType,
    'Restore the original Jira configuration to finish sending this request.',
  )
  const href = (await siteOrigin()) + appPath(requestPath(review, w.id))
  return once<JobLink>(c.store, {
    key: keyOf(review, w),
    input: { project, issueType, href, assigned, due },
    lookup: async (token) => {
      const result = await jira<{ issues: Issue[]; nextPageToken?: string }>(
        route`/rest/api/3/search/jql`,
        json({
          jql: 'project = "' + project + '" AND labels = "' + token + '"',
          fields,
          maxResults: 2,
        }),
        true,
      )
      ensure(
        result.issues.length <= 1 && !result.nextPageToken,
        'More than one work item has this request label. Check Jira and restore the original before retrying.',
        'changed',
      )
      const issue = result.issues[0]
      return issue ? linked(issue, c, w, review) : undefined
    },
    create: async (token) => {
      const result = await jira<{ id: string; key: string }>(
        route`/rest/api/3/issue`,
        json({
          fields: {
            project: { key: project },
            issuetype: { id: issueType },
            summary: 'Kyoo evidence request · ' + token.slice(-8),
            description: description(href),
            labels: [token],
            duedate: due,
            assignee: { accountId: assigned },
          },
        }),
      )
      if (!result.id || !result.key)
        throw new Problem(
          'Jira did not return the work item. Check the request before retrying.',
          'unknown',
        )
      return { id: result.id, key: result.key, project }
    },
  })
}
export async function safeToAbandon(c: Active, review: string, w: Work) {
  if (w.jira) return false
  const saved = await c.store.get<{ phase: string }>(
    'operation',
    digest([c.store.tenant, keyOf(review, w)]),
  )
  return !saved || ['rejected', 'cancelled'].includes(saved.data.phase)
}
export async function abandonCreation(c: Active, review: string, w: Work) {
  await abandon(c.store, keyOf(review, w))
}
export async function observe(c: Active, review: string, w: Work): Promise<Observation> {
  permit(w.jira && w.jira.project === c.cfg.project)
  const issue = await jira<Issue>(route`/rest/api/3/issue/${w.jira.id}?fields=${attrs}`)
  const link = linked(issue, c, w, review)
  permit(link.id === w.jira.id && link.key === w.jira.key)
  const f = issue.fields
  const assigned = f.assignee?.active ? f.assignee.accountId : undefined
  const done = f.status.statusCategory.key === 'done'
  const conflict =
    assigned !== w.assigned ||
    f.duedate !== w.due ||
    !c.cfg.members.some((m) => m.id === assigned && m.roles.includes('contributor'))
      ? 'The Jira assignee or due date changed. Ask the coordinator to check the assignment.'
      : done && w.phase === 'open'
        ? 'Jira was closed before the academic review finished. Reopen the work in Jira and check again.'
        : !done && ['withdrawn', 'closed'].includes(w.phase)
          ? 'This item was reopened in Jira. The recorded decisions are preserved. Review the request before closing it again.'
          : undefined
  return { assigned, due: f.duedate, status: f.status.name, done, updated: f.updated, conflict }
}
export async function requireJira(c: Active, review: string, w: Work) {
  const state = await observe(c, review, w)
  ensure(!state.conflict, state.conflict || 'Check this request in Jira.', 'changed')
  return state
}
export async function closeIssue(c: Active, review: string, w: Work) {
  ensure(
    w.jira && (w.phase === 'closing' || w.phase === 'closed' || w.phase === 'withdrawn'),
    'Check the remaining responses first.',
  )
  const state = await observe(c, review, w)
  ensure(
    state.assigned === w.assigned && state.due === w.due,
    'Verify the changed owner and due date in Jira first.',
    'changed',
  )
  if (state.done) return
  const path = route`/rest/api/3/issue/${w.jira.id}/transitions`
  const { transitions } = await jira<{
    transitions: { id: string; name: string; to: Status; isAvailable?: boolean }[]
  }>(path)
  const name = c.cfg.closedTransition.trim().toLowerCase()
  const choices = transitions.filter(
    (t) =>
      t.to.statusCategory.key === 'done' &&
      t.isAvailable !== false &&
      (!name || t.name.toLowerCase() === name || t.id === name),
  )
  ensure(
    choices.length === 1,
    'Complete the transition in Jira, or ask the administrator to choose one available completion transition. Then check Jira here.',
  )
  const last = await observe(c, review, w)
  if (last.done) return
  ensure(
    last.updated === state.updated,
    'Jira changed. Verify the updated request before completing it.',
    'changed',
  )
  await once(c.store, {
    key: 'transition:' + w.jira.id + ':' + last.updated,
    input: { id: w.jira.id, updated: last.updated, transition: choices[0].id },
    lookup: async () => ((await observe(c, review, w)).done ? true : undefined),
    create: async () => {
      await jira(path, json({ transition: { id: choices[0].id } }))
      return true
    },
  })
  ensure(
    (await observe(c, review, w)).done,
    'The Jira transition is still pending. Check it again shortly.',
    'retry',
  )
}
