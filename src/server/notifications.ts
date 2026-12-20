import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { observe } from '../integrations/jira'
import { present } from '../integrations/sources'
import { academic, today } from '../shared/access'
import { ensure } from '../shared/errors'
import { type Review, requestPath } from '../shared/review'
import type { Edition } from '../shared/standards'
import type { Packet } from '../shared/submission'
import { builtins, mayReadEdition, sourcesOf } from './catalogue'
import { Checks, type Entry } from './checkStore'
import { type Active, active, administrator, empty, endpoint, mutation } from './context'
import { ready, run } from './database'
import { startSweep } from './jobs'
import { digest } from './journal'
import { type Reminder, remindersFor } from './reminders'
import { affected } from './sourceEvents'
import { type CheckResult, matchingEdition, sourceRoute, watchedRefs } from './watch'

type Notice = {
  ids: string[]
  type: Reminder['type']
  to: string
  at: number
  due?: string
  task?: string
}
// Resolve dates only after checking current access and responsibility. Keep
// all free-text notes and document identifiers out of reminder text.
export function reminderSubject(route: string) {
  if (route.endsWith('/outcome/monitor')) return 'Internal review'
  if (route.endsWith('/outcome/report')) return 'Required report'
  if (route.includes('/outcome/condition/')) return 'Decision condition'
  if (route.includes('/follow-up')) return 'Follow-up'
  if (route.includes('/inspection')) return 'Inspection'
  if (route.startsWith('submissions/')) return 'Submission'
  return 'Review'
}
const view = async (c: Active, id: string, entries: Entry<Reminder>[]) => {
  const store = c.store
  const row = await store.get<Review>('review', id)
  if (!row || row.data.replacedBy) return []
  const r = row.data
  const staff = academic(c.roles)
  const mine =
    r.work.some((w) => w.assigned === c.actor && w.jira) && c.roles.includes('contributor')
  if (!staff && !mine) return []
  if (staff && !mayReadEdition(r.edition, await present(c, sourcesOf(r.edition)))) return []
  const p = staff ? (await store.get<Packet>('submission', id))?.data : undefined
  const now = today(c.cfg.zone)
  const activeNotices = remindersFor(id, r, p, now).filter((x) => x.actor === c.actor)
  const visible: Notice[] = []
  for (const item of entries) {
    const { data: n } = item
    const add = (to: string, due?: string, task?: string) =>
      visible.push({ ids: [item.id], type: n.type, to, at: item.at, due, task })
    if (n.type === 'change' && n.signal && r.owner === c.actor && staff) {
      const signal = n.signal
      const refs = watchedRefs(r, p).filter((ref) => affected(store.tenant, [ref], signal))
      if (!refs.length) continue
      const can = await present(c, refs)
      if (
        refs.some((ref) => {
          const v = can(ref)
          return (
            !v.record ||
            (ref.kind === 'jira' ? v.record.ref.version > ref.version : v.stale) ||
            signal.reason === 'access' ||
            signal.reason === 'returned'
          )
        })
      )
        add(sourceRoute(id, r))
    } else if (n.type === 'standard' && staff && r.owner === c.actor && !r.filed) {
      const latest = r.edition.private
        ? (await store.get<Edition>('edition', r.edition.id))?.data
        : undefined
      const ed = matchingEdition(r.edition, latest ? [latest] : builtins)
      if (
        ed &&
        n.token === digest([id, 'standard', ed.id, ed.rev]) &&
        mayReadEdition(ed, await present(c, sourcesOf(ed)))
      )
        add('standards/' + ed.id)
    } else {
      const current = activeNotices.find((x) => x.notice.token === n.token)
      if (!current) continue
      if (n.work) {
        const w = r.work.find((x) => x.id === n.work)
        if (!w || (!staff && w.assigned !== c.actor)) continue
        if (w.jira) {
          const seen = await observe(c, id, w)
          if (!staff && seen.assigned !== c.actor) continue
        } else if (!staff) continue
        add(requestPath(id, w.id), current.notice.due, 'Evidence request')
      } else if (staff)
        add(current.notice.route, current.notice.due, reminderSubject(current.notice.route))
    }
  }
  return visible
}
async function notifications(c: Active) {
  const checks = new Checks(c.store.tenant, run)
  const latest = await ready(() =>
    checks.list<Reminder>('notice', { audience: checks.person(c.actor), unseen: true, limit: 100 }),
  )
  const groups = new Map<string, Entry<Reminder>[]>()
  for (const n of latest) {
    const group = groups.get(n.data.review) ?? []
    group.push(n)
    groups.set(n.data.review, group)
  }
  const ignore: string[] = []
  const visible = await mapLimit(
    [...groups],
    async ([id, items]) => {
      try {
        const rows = await view(c, id, items)
        const kept = new Set(rows.flatMap((x) => x.ids))
        for (const item of items) if (!kept.has(item.id)) ignore.push(item.id)
        return rows
      } catch {
        return []
      }
    },
    3,
  )
  if (ignore.length) await checks.dismiss(c.actor, ignore)
  const result = new Map<string, Notice>()
  for (const n of visible.flat()) {
    const k = [n.type, n.to, n.due].join('|')
    const prior = result.get(k)
    if (prior) prior.ids.push(...n.ids)
    else result.set(k, n)
  }
  return [...result.values()].sort((a, b) => b.at - a.at)
}
export const notificationMethods = {
  reminders: endpoint(empty, async (ctx) =>
    notifications(active(ctx, 'reviewer', 'lead', 'officer', 'contributor')),
  ),
  acknowledge: endpoint(
    z.strictObject({
      ids: z
        .array(z.string().regex(/^[a-f0-9]{64}$/))
        .min(1)
        .max(100),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer', 'lead', 'officer', 'contributor')
      await new Checks(c.store.tenant, run).dismiss(c.actor, p.ids)
      return { ok: true }
    },
  ),
  checkStatus: endpoint(empty, async (ctx) => {
    await administrator(ctx)
    const checks = new Checks(ctx.store.tenant, run)
    const [scheduled, manual, events, signals] = await ready(() =>
      Promise.all([
        checks.list<CheckResult>('job', { audience: 'Scheduled', limit: 1 }),
        checks.list<CheckResult>('job', { audience: 'Manual', limit: 1 }),
        checks.list<CheckResult>('job', { audience: 'Event', limit: 1 }),
        checks.list('signal', { limit: 1 }),
      ] as const),
    )
    const records = [...scheduled, ...manual, ...events]
      .map((e) => ({ ...e.data, at: e.at }))
      .sort((a, b) => b.at - a.at)
    return { records, lastSignal: signals[0]?.at }
  }),
  runChecks: endpoint(z.strictObject({ op: mutation.op }), async (ctx, p) => {
    await administrator(ctx)
    ensure(ctx.config, 'Save university settings first.')
    const checks = new Checks(ctx.store.tenant, run)
    const [last] = await checks.list<CheckResult>('job', { audience: 'Manual', limit: 1 })
    ensure(
      !last ||
        last.at < Date.now() - 120000 ||
        ['Complete', 'Partial', 'Failed', 'Skipped'].includes(last.data.status),
      'A check is already running. Refresh to see progress.',
    )
    const { queued } = await startSweep(ctx.store, 'Manual', p.op)
    ensure(queued, 'Check the latest run before trying again.')
    return { queued }
  }),
}
