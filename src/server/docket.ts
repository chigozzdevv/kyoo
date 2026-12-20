import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { observe } from '../integrations/jira'
import { present, rawSource } from '../integrations/sources'
import { academic, key, today } from '../shared/access'
import { changed, ensure, permit } from '../shared/errors'
import {
  activeShare,
  blankFollow,
  type Docket,
  type Exhibit,
  exhibitList,
  type Follow,
} from '../shared/follow'
import type { Review, Work } from '../shared/review'
import { type Proof, revKey } from '../shared/source'
import type { Packet } from '../shared/submission'
import { type Active, active, endpoint } from './context'
import type { Access } from './coverage'
import { authorizePanel, type CaseData, visitFor } from './inspections'
import { claim, linkedFiles } from './packets'
import { recordsOfficer, retentionReview } from './retention'
import { loadReview, reviewer, reviews } from './reviews'
import { issueMessage } from './tasks'

export const docketKey = {
  id: key,
  version: z.number().int().positive(),
  packet: z.number().int().positive(),
}
export function dependencies(f: Follow): Proof[] {
  const list: (Proof | undefined)[] = [
    ...f.visits.flatMap((v) => [
      ...v.plans.map((p) => p.notice.proof),
      ...v.shown.map((s) => s.proof),
    ]),
    ...f.supplements.flatMap((x) => [x.proof, x.accepted.proof]),
    ...f.reports.map((r) => r.source.proof),
    ...f.findings.flatMap((x) => [x.approval?.proof, x.response?.proof]),
    f.outcome?.source.proof,
    f.outcome?.report?.filed?.proof,
    f.outcome?.report?.filed?.document,
    ...(f.outcome?.conditions.map((x) => x.met?.source.proof) ?? []),
    ...f.checks.map((x) => x.source.proof),
  ]
  return [...new Map(list.flatMap((x) => (x ? [[revKey(x), x] as const] : []))).values()]
}
export const hosts = (c: Active) =>
  c.cfg.members.filter((m) => academic(m.roles)).map(({ name, id }) => ({ name, id }))
export const acceptedReply = (w: Work) =>
  w.phase === 'closed'
    ? w.rounds.findLast((x) => x.review?.decision === 'accepted')?.proof
    : undefined
function exhibitsFor(
  can: Access,
  materials: Awaited<ReturnType<typeof claim>>['docs'],
  p: Packet,
  f: Follow,
) {
  const items: Exhibit[] = []
  function add(proof: Proof, rule?: string, supplement?: boolean) {
    const view = can(proof)
    if (view.record)
      items.push({
        proof,
        latest: view.stale ? view.record : undefined,
        title: view.record.title,
        changed: view.stale,
        supplement,
        rule,
      })
  }
  for (const file of p.receipt?.files ?? []) add(file.proof)
  for (const doc of materials)
    if (doc.scope === 'rule' || doc.scope === 'extra') add(doc.proof, doc.rules[0])
  for (const s of f.supplements) if (can(s.accepted.proof).record) add(s.proof, s.rule, true)
  return exhibitList(items)
}
export async function loadCase(c: Active, p: { id: string; version: number; packet: number }) {
  const { row, saved, info, docs } = await claim(c, { id: p.id, version: p.packet }, true)
  ensure(
    info.guide && info.receipt && row.data.filed?.at === info.receipt.at,
    'Record the completed submission first.',
  )
  ensure(row.version === p.version, changed, 'changed')
  row.data.follow ??= blankFollow()
  const f = row.data.follow
  const stored = dependencies(f)
  const work = row.data.work.filter((w) => w.extra?.purpose === 'finding')
  const refs = [...docs.map((s) => s.proof), ...linkedFiles(info), ...stored]
  const can = await present(c, [...refs, ...work.flatMap((w) => w.rounds.map((r) => r.proof))])
  const unavailable = refs.filter((a) => !can(a).record).length
  const exhibits = exhibitsFor(can, docs, info, f)
  const stamp = { by: c.actor, at: Date.now() }
  const state: CaseData = {
    actor: c,
    retentionYears: c.cfg.retention,
    f,
    stamp,
    process: info.guide.process,
    filed: info.receipt.date,
    day: today(c.cfg.zone, stamp.at),
    rules: saved.data.selected,
    abet: saved.data.edition.code === 'ABET' && !saved.data.edition.private,
  }
  return {
    row,
    saved,
    info,
    docs,
    refs,
    stored,
    can,
    unavailable,
    work,
    exhibits,
    state,
    receipt: info.receipt,
    guide: info.guide,
  }
}
export type LoadedCase = Awaited<ReturnType<typeof loadCase>>
export function checkAccess(v: LoadedCase) {
  ensure(
    !v.unavailable,
    'Some sources are inaccessible. Restore Confluence access and refresh before recording this change.',
    'access',
  )
}
async function docket(
  c: Active,
  p: { id: string; version: number; packet: number },
): Promise<Docket> {
  const v = await loadCase(c, p)
  const { unavailable, state, row, can, stored } = v
  const data: Docket = {
    state: blankFollow(),
    version: row.version,
    unavailable,
    grants: state.f.visits.flatMap((visit) =>
      visit.grants
        .filter((g) => !g.revoked && g.until >= state.day)
        .map((g) => ({ visit: visit.id, grant: g.id, until: g.until })),
    ),
    hosts: [],
    exhibits: [],
    rules: [],
    work: [],
    changed: [],
    guests: [],
    abet: state.abet,
  }
  if (unavailable) return data
  if (recordsOfficer(c, v.guide.officer))
    data.retention = retentionReview(row.data, c.cfg.retention, state.day)
  data.state = state.f
  data.changed = stored.filter((r) => can(r).stale).map(revKey)
  data.exhibits = v.exhibits
  data.hosts = hosts(c)
  data.rules = row.data.edition.rules
    .filter((r) => state.rules.includes(r.id))
    .map((r) => ({ id: r.id, name: r.title }))
  if (c.roles.includes('lead'))
    data.guests = c.cfg.members
      .filter((x) => x.roles.includes('panel'))
      .map(({ id, name }) => ({ id, name }))
  data.work = await mapLimit(
    v.work.filter((w) => state.f.findings.some((x) => x.work === w.id)),
    async (w) => {
      const proof = acceptedReply(w)
      const seen = proof && can(proof)
      let problem: string | undefined
      let name: string | undefined
      let assigned = 'Contributor'
      if (w.jira) {
        try {
          const current = await observe(c, row.id, w)
          name = w.jira.key
          assigned = c.cfg.members.find((m) => m.id === w.assigned)?.name ?? 'Contributor'
          problem = current.conflict
        } catch (e) {
          problem = issueMessage(e)
        }
      } else problem = 'Check Jira creation in Requests.'
      return {
        id: w.id,
        key: name,
        phase: w.phase,
        due: w.due,
        assigned,
        problem,
        ...(!problem && seen?.record ? { proof, changed: seen.stale, record: seen.record } : {}),
      }
    },
  )
  return data
}
const panelInput = { id: key, visit: key, grant: key, record: z.string().min(1).max(400) }
async function shared(c: Active, p: { id: string; visit: string; grant: string; record: string }) {
  const row = await loadReview(c, p.id)
  permit(row.data.filed && row.data.follow && !row.data.follow.outcome)
  const visit = visitFor(row.data.follow, p.visit)
  authorizePanel(c, visit, p.grant, c.cfg.zone, p.record)
  const packet = await c.store.require<Packet>('submission', row.id)
  permit(packet.data.receipt?.at === row.data.filed.at)
  const proofs = approvedPanelRecords(row.data, packet.data)
  const proof = proofs.find((x) => revKey(x) === p.record)
  permit(proof && proof.kind === 'file')
  return { proof, version: row.version }
}
function approvedPanelRecords(r: Review, p: Packet) {
  const all: Proof[] = (p.receipt?.files ?? []).map((x) => x.proof)
  for (const ch of r.checks) {
    if (!r.selected.includes(ch.id) || !ch.approved) continue
    for (const it of ch.items)
      for (const o of it.options)
        if (it.accepted?.matches.includes(revKey(o.proof))) all.push(o.proof)
  }
  for (const s of p.sources) all.push(s.proof)
  for (const m of r.follow?.supplements ?? []) all.push(m.proof)
  return all.filter((x) => x.kind === 'file')
}
export const docketMethods = {
  inspectionRecords: endpoint(z.strictObject(docketKey), async (ctx, p) =>
    docket(reviewer(ctx), p),
  ),
  panelList: endpoint(z.strictObject({ after: key.optional() }), async (ctx, p) => {
    const c = active(ctx, 'panel')
    const rows = await reviews(c, p.after, 30)
    const day = today(c.cfg.zone)
    const items: {
      id: string
      visit: string
      grant: string
      until: string
      record: string
      title: string
      version: number
      size: number
    }[] = []
    let restricted = false
    for (const r of rows) {
      if (!r.data.filed || !r.data.follow || r.data.follow.outcome) continue
      for (const v of r.data.follow.visits) {
        for (const g of v.grants) {
          if (g.guest !== c.actor || !activeShare(v, g, day)) continue
          const packet = await c.store.require<Packet>('submission', r.id)
          permit(packet.data.receipt?.at === r.data.filed.at)
          const files = approvedPanelRecords(r.data, packet.data).filter((x) =>
            g.records.includes(revKey(x)),
          )
          const can = await present(c, files)
          if (files.length !== g.records.length) restricted = true
          const current = await loadReview(c, r.id)
          ensure(current.version === r.version, changed, 'changed')
          for (const file of files) {
            const key = revKey(file)
            authorizePanel(c, v, g.id, c.cfg.zone, key)
            const visible = can(file)
            if (!visible.record) {
              restricted = true
              continue
            }
            const title = visible.stale
              ? 'Filed copy · ' + (items.length + 1)
              : visible.record.title
            items.push({
              id: r.id,
              visit: v.id,
              grant: g.id,
              until: g.until,
              record: key,
              title,
              version: file.version,
              size: file.size,
            })
          }
        }
      }
    }
    return { items, restricted, after: rows.length === 30 ? rows.at(-1)?.id : undefined }
  }),
  panelPart: endpoint(
    z.strictObject({
      ...panelInput,
      offset: z
        .number()
        .int()
        .min(0)
        .max(12 * 1024 * 1024),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'panel')
      const { proof, version } = await shared(c, p)
      const raw = await rawSource(c, proof, true)
      const final = await shared(c, p)
      ensure(version === final.version && proof.sha === final.proof.sha, changed, 'changed')
      return {
        data: raw.bytesData.subarray(p.offset, p.offset + 2 * 1024 * 1024).toString('base64'),
        size: proof.size,
        sha: proof.sha,
        title: raw.title,
      }
    },
  ),
}
