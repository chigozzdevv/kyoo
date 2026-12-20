import type { Probe } from '../integrations/monitor'
import { type Settings, today } from '../shared/access'
import { compare, editionDelta } from '../shared/changes'
import { blankFollow } from '../shared/follow'
import { type Review, reviewPath } from '../shared/review'
import type { Ref } from '../shared/source'
import type { Edition } from '../shared/standards'
import { type Packet, submissionPath } from '../shared/submission'
import { type Checks, dayMs } from './checkStore'
import { digest, type Journal } from './journal'
import { type Reminder, remindersFor } from './reminders'
import { successor } from './revision'
import { affected, relatedKeys, type SourceSignal, topicKey } from './sourceEvents'
import { newestRefs } from './versions'

export type RunMode = 'Manual' | 'Scheduled' | 'Event'
export type Totals = {
  reviews: number
  checked: number
  skipped: number
  failed: number
  changes: number
  reminders: number
}
export type Sweep = Totals & {
  id: string
  mode: RunMode
  started: number
  after: string
  offset: number
}
export type CheckResult = Totals & {
  mode: RunMode
  started: number
  status: 'Queued' | 'Complete' | 'Partial' | 'Failed' | 'Skipped' | 'Retrying' | 'Checking'
  attempt: number
}
export function firstPage(mode: RunMode, id: string, at = Date.now()): Sweep {
  return {
    id,
    mode,
    started: at,
    after: '',
    offset: 0,
    reviews: 0,
    checked: 0,
    skipped: 0,
    failed: 0,
    changes: 0,
    reminders: 0,
  }
}
export async function logRun(
  checks: Checks,
  page: Sweep,
  status: CheckResult['status'],
  attempt = 0,
) {
  const { id, after, offset, ...rest } = page
  return checks.save<CheckResult>('job', [id, after, offset, status, attempt], page.mode, {
    ...rest,
    attempt,
    status,
  })
}
export function matchingEdition(from: Edition, options: Edition[]) {
  return options.find(
    (ed) =>
      successor(from, ed) &&
      (editionDelta(from, ed).length > 0 || compare(from.rules, ed.rules).length > 0),
  )
}
export function watchedRefs(r: Review, p?: Packet) {
  const sources: Ref[] = []
  if (r.plan.notice) sources.push(r.plan.notice)
  for (const doc of r.edition.sources) if (doc.proof) sources.push(doc.proof)
  for (const ch of r.checks) {
    if (!r.selected.includes(ch.id)) continue
    if (ch.exception) sources.push(ch.exception.source)
    for (const i of ch.items) {
      if (i.basis) sources.push(i.basis)
      for (const option of i.options) {
        if (option.retired || option.rejected) continue
        sources.push(option.proof)
        if (option.trace.from) sources.push(option.trace.from)
      }
    }
  }
  for (const w of r.work) {
    for (const round of w.rounds)
      if (round.review?.decision !== 'returned') sources.push(round.proof)
    if (w.jira)
      sources.push({
        kind: 'jira',
        id: w.jira.id,
        page: w.jira.id,
        space: w.jira.project,
        version: w.lastSync ?? w.created,
      })
  }
  if (p) {
    for (const source of [p.blank, p.prepared?.proof, p.sign?.proof, p.receipt?.proof])
      if (source) sources.push(source)
    for (const doc of [...p.sources, ...(p.enclosures ?? []), ...(p.receipt?.files ?? [])])
      sources.push(doc.proof)
  }
  const f = r.follow ?? blankFollow()
  for (const visit of f.visits) for (const plan of visit.plans) sources.push(plan.notice.proof)
  for (const item of f.supplements) sources.push(item.proof, item.accepted.proof)
  for (const report of f.reports) sources.push(report.source.proof)
  for (const item of f.findings) {
    if (item.approval) sources.push(item.approval.proof)
    if (item.response) sources.push(item.response.proof)
  }
  for (const entry of f.checks) sources.push(entry.source.proof)
  if (f.outcome) {
    sources.push(f.outcome.source.proof)
    if (f.outcome.report?.filed)
      sources.push(f.outcome.report.filed.proof, f.outcome.report.filed.document)
    for (const c of f.outcome.conditions) if (c.met) sources.push(c.met.source.proof)
  }
  return [...newestRefs(sources).values()]
}
type Engine = {
  store: Journal
  checks: Checks
  cfg: Settings
  editions: Edition[]
  inspect: (cfg: Settings, ref: Ref) => Promise<Probe>
}
export const sourceRoute = (id: string, r: Review) =>
  r.filed ? submissionPath(id) + '/submission' : reviewPath(id)
export async function nextPage(engine: Engine, page: Sweep, at = Date.now(), limit = 28) {
  const { store, checks, cfg, inspect } = engine
  const [item, more] = await store.heads('review', page.after, 2)
  if (!item) return { done: true, page }
  const [row, packet] = await Promise.all([
    store.require<Review>('review', item.id),
    store.get<Packet>('submission', item.id),
  ])
  const r = row.data,
    id = row.id,
    p = packet?.data
  const state = { ...page }
  const next = () => ({
    done: !more,
    page: { ...state, after: id, offset: 0, reviews: state.reviews + 1 },
  })
  if (r.replacedBy) return next()
  const refs = watchedRefs(r, p)
  const chunk = refs.slice(page.offset, page.offset + limit)
  const day = today(cfg.zone, at)
  const notify = async (actor: string, notice: Reminder) => {
    if (!cfg.members.some((m) => m.id === actor)) return
    if (await checks.save('notice', notice.token, checks.person(actor), notice, at, 90 * dayMs))
      state.reminders++
  }
  if (!page.offset && page.mode !== 'Event') {
    for (const { actor, notice } of remindersFor(id, r, p, day)) await notify(actor, notice)
    const current = r.edition.private
      ? (await store.get<Edition>('edition', r.edition.id))?.data
      : undefined
    const edition = !r.filed && matchingEdition(r.edition, current ? [current] : engine.editions)
    if (edition)
      await notify(r.owner, {
        review: id,
        route: 'standards/' + edition.id,
        type: 'standard',
        token: digest([id, 'standard', edition.id, edition.rev]),
      })
  }
  const changed = new Map<string, SourceSignal>()
  const keys = chunk.flatMap((ref) => relatedKeys(store.tenant, ref))
  const signals = await checks.signals<SourceSignal>(keys, at)
  for (const { data } of signals) {
    if (
      data.at >= r.opened &&
      affected(store.tenant, chunk, data) &&
      (changed.get(data.key)?.at ?? 0) < data.at
    )
      changed.set(data.key, data)
  }
  if (page.mode !== 'Event') {
    // Keep the number of outstanding platform calls small. App access may be
    // narrower than a reviewer's. Absence is recorded as a skipped check.
    for (let i = 0; i < chunk.length; i += 4) {
      await Promise.all(
        chunk.slice(i, i + 4).map(async (ref) => {
          const tested = await inspect(cfg, ref)
          state[tested.state]++
          if (
            tested.state !== 'checked' ||
            tested.version === ref.version ||
            (ref.kind === 'jira' && tested.version < ref.version)
          )
            return
          const key = topicKey(store.tenant, ref.kind, ref.id)
          if (key)
            changed.set(key, {
              key,
              topic: ref.kind,
              reason: 'content',
              at,
              version: tested.version,
            })
        }),
      )
    }
  }
  for (const signal of changed.values()) {
    state.changes++
    const token = digest([
      id,
      'change',
      signal.key,
      signal.reason,
      signal.reason === 'content' && signal.version ? signal.version : signal.at,
    ])
    await notify(r.owner, { type: 'change', review: id, route: sourceRoute(id, r), token, signal })
  }
  return refs.length > page.offset + limit
    ? { done: false, page: { ...state, offset: page.offset + limit } }
    : next()
}
