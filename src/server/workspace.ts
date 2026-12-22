import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import {
  activePerson,
  checks,
  me,
  newPrivatePage,
  pages,
  projects,
  projectTypes,
  searchPeople,
  spaces,
} from '../integrations/setup'
import { type Auth, account, key, localPerson, numeric, settings } from '../shared/access'
import { ensure } from '../shared/errors'
import { contributorOnly } from './authority'
import { administrator, empty, endpoint, mutation } from './context'
import { modelBalance } from './modelUsage'

export const workspace = {
  welcome: endpoint(empty, async (ctx): Promise<Auth> => {
    const [actor, admin] = await Promise.all([me(ctx.actor), ctx.admin().catch(() => false)])
    const cfg = ctx.config?.data
    const profile = cfg?.members.find((m) => m.id === actor.id)
    const site =
      cfg && (admin || ctx.roles.length)
        ? { name: cfg.name, zone: cfg.zone, campus: cfg.campus }
        : undefined
    return {
      actor: localPerson(actor, profile),
      position: profile?.position,
      roles: ctx.roles,
      admin,
      site,
      revision: ctx.config?.version ?? 0,
      connected: ctx.connected,
    }
  }),
  setup: endpoint(empty, async (ctx) => {
    await administrator(ctx)
    const [sources, work, budget] = await Promise.all([
      spaces(),
      projects(),
      modelBalance(ctx.store),
    ])
    return {
      budget,
      settings: ctx.config?.data,
      version: ctx.config?.version ?? 0,
      spaces: sources,
      projects: work,
    }
  }),
  types: endpoint(z.strictObject({ project: key }), async (ctx, p) => {
    await administrator(ctx)
    return projectTypes(p.project)
  }),
  createHome: endpoint(z.strictObject({ space: numeric, op: z.uuid() }), async (ctx, p) => {
    await administrator(ctx)
    return newPrivatePage(ctx.store, p.space, 'setup:' + ctx.actor + ':' + p.op, [])
  }),
  pages: endpoint(
    z.strictObject({ space: numeric, title: z.string().trim().max(250) }),
    async (ctx, p) => {
      await administrator(ctx)
      return pages(p.space, p.title)
    },
  ),
  people: endpoint(z.strictObject({ query: z.string().trim().min(2).max(150) }), async (ctx, p) => {
    await administrator(ctx)
    return searchPeople(p.query)
  }),
  check: endpoint(settings, async (ctx, p) => {
    await administrator(ctx)
    return checks(p, ctx.actor)
  }),
  addContributor: endpoint(z.strictObject({ ...mutation, account }), async (ctx, p) => {
    await administrator(ctx)
    ensure(
      ctx.config && ctx.config.version === p.version,
      'Settings changed. Reopen university settings and retry.',
      'changed',
    )
    const selected = await activePerson(p.account)
    const next = contributorOnly(ctx.config.data, selected)
    next.members[next.members.length - 1].retrievedAt = Date.now()
    const saved = await ctx.store.append(
      'settings',
      'installation',
      p.version,
      'Granted contributor access only',
      p.op,
      next,
    )
    return { version: saved.version, member: next.members[next.members.length - 1] }
  }),
  configure: endpoint(z.strictObject({ ...mutation, settings }), async (ctx, p) => {
    await administrator(ctx)
    ensure(
      (ctx.config?.version ?? 0) === p.version,
      'Someone changed the setup. Refresh and compare your changes.',
      'changed',
    )
    const known = new Map(ctx.config?.data.members.map((m) => [m.id, m]))
    const members = await mapLimit(p.settings.members, async (m) => {
      const saved = known.get(m.id)
      return {
        ...m,
        name: saved?.name ?? (await activePerson(m.id)).name,
        retrievedAt: saved ? (saved.retrievedAt ?? ctx.config?.at) : Date.now(),
      }
    })
    const next = settings.parse({ ...p.settings, members })
    const failures = (await checks(next, ctx.actor)).filter((r) => !r.ok)
    ensure(!failures.length, failures.map((f) => f.label + ' — ' + f.message).join(' '))
    const r = await ctx.store.append(
      'settings',
      'installation',
      p.version,
      'Configured university',
      p.op,
      next,
    )
    return { version: r.version }
  }),
}
