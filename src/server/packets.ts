import { z } from 'zod'
import { mapped, outstanding, templateFor } from '../forms/templates'
import { mapLimit } from '../integrations/http'
import { present, rawSource, verifyCurrent } from '../integrations/sources'
import { key } from '../shared/access'
import { indexOnly } from '../shared/delivery'
import { changed, ensure, permit } from '../shared/errors'
import { blankFollow, caseStatus, nextDeadline } from '../shared/follow'
import { explanation, type Review } from '../shared/review'
import { type Proof, ref, refKey, revKey } from '../shared/source'
import type { Packet, PacketCard, PacketInfo, SourceChoice } from '../shared/submission'
import { mayDecide } from './authority'
import { assertCurrent, checkReady, freeze, materials, progress, revise, unlink } from './binder'
import { requireEdition, sourcesOf } from './catalogue'
import { type Active, active, endpoint, mutation } from './context'
import { acceptedProofs } from './coverage'
import { stamp } from './decisions'
import type { Revision } from './journal'
import { requireOriginal } from './original'
import { detail, loadReview, manyCards, reviewer } from './reviews'
import { availableOriginal } from './templateSources'

export const packetInput = { id: key, ...mutation }
export const claim = async (c: Active, p: { id: string; version: number }, closed = false) => {
  const [packet, row] = await Promise.all([
    c.store.require<Packet>('submission', p.id),
    loadReview(c, p.id),
  ])
  ensure(packet.version === p.version, changed, 'changed')
  const info = packet.data
  const t = closed ? templateFor(info.mapping?.id) : assertCurrent(info, row)
  const saved = info.review === row.version ? row : await loadReview(c, p.id, info.review)
  const docs = materials(saved.data, info)
  const can = await requireEdition(
    c,
    saved.data.edition,
    await present(c, sourcesOf(saved.data.edition)),
  )
  if (!closed)
    ensure(
      sourcesOf(saved.data.edition).every((r) => !can(r).stale),
      'The standard changed. Resolve its version on the checklist first.',
    )
  return { packet, row, saved, info, t, docs }
}
export function writable(p: Packet) {
  ensure(
    !p.receipt && !p.sign && !p.approval,
    'Reopen the approved copy before making changes. This will require approval and sign-off again.',
  )
}
export async function ensureUnchanged(c: Active, packet: Revision<Packet>) {
  const [current, review] = await Promise.all([
    c.store.require<Packet>('submission', packet.id),
    loadReview(c, packet.id),
  ])
  ensure(current.version === packet.version, changed, 'changed')
  assertCurrent(packet.data, review)
}
export async function savePacket(c: Active, packet: Revision<Packet>, action: string, op: string) {
  await ensureUnchanged(c, packet)
  const next = await c.store.append(
    'submission',
    packet.id,
    packet.version,
    action,
    op,
    packet.data,
  )
  return { id: next.id, version: next.version }
}
export function linkedFiles(p: Packet) {
  return [
    p.prepared?.proof,
    p.sign?.proof,
    p.receipt?.proof,
    ...(p.enclosures ?? []).map((e) => e.proof),
  ].filter((f): f is Proof => Boolean(f))
}
export async function stable(c: Active, row: Revision<Review>, p: Packet, outputs = true) {
  const t = assertCurrent(p, row)
  ensure(
    p.institution === c.cfg.name,
    'The institution changed. Refresh the evidence before continuing.',
  )
  const { status } = await detail(c, row, [
    ...materials(row.data, p).map((s) => s.proof),
    ...(outputs ? linkedFiles(p) : []),
  ])
  checkReady(status)
  return t
}
export async function dossier(c: Active, id: string): Promise<PacketInfo> {
  const [packet, current] = await Promise.all([
    c.store.require<Packet>('submission', id),
    loadReview(c, id),
  ])
  const p = packet.data
  const row = p.review === current.version ? current : await loadReview(c, id, p.review)
  const docs = materials(row.data, p)
  const t = templateFor(p.mapping?.id)
  const refs = [...docs.map((d) => d.proof), ...linkedFiles(p)]
  const [result, found] = await Promise.all([detail(c, current), present(c, refs)])
  const can = await requireEdition(c, row.data.edition, found)
  const hidden = refs.filter((f) => !can(f).record).length
  const changed = refs.filter((f) => can(f).stale).length
  const blocked: string[] = []
  if (!p.receipt) {
    if (!result.status.eligible && !hidden)
      blocked.push('Resolve the open checklist items before preparing the final files.')
    if (
      p.review !== current.version ||
      p.institution !== c.cfg.name ||
      p.mapping?.revision !== mapped(current.data.edition)?.revision
    )
      blocked.push('Refresh the approved evidence to use the latest review.')
    if (hidden)
      blocked.push(
        'A required source is inaccessible. Restore permission or link an authorised replacement.',
      )
    if (changed)
      blocked.push('A source or prepared document changed. Recheck its revision before handoff.')
  }
  const available: SourceChoice[] = []
  for (const d of docs) {
    const { record, stale } = can(d.proof)
    if (record)
      available.push({
        ...d,
        record,
        changed: stale,
        approval: d.approval
          ? { actor: d.approval.actor, at: d.approval.at, reason: '' }
          : undefined,
      })
  }
  const deniedFields: string[] = []
  const fields: Packet['entries'] = {}
  const yes = new Set(available.map((d) => revKey(d.proof)))
  for (const [name, entry] of Object.entries(p.entries)) {
    if (entry.links.every((k) => yes.has(k))) fields[name] = entry
    else deniedFields.push(name)
  }
  const show = !hidden && !deniedFields.some((name) => p.entries[name].approved)
  const visible = { ...p, entries: fields }
  const remaining = outstanding(t, visible)
  const access = !hidden || Boolean(p.receipt)
  const progressAfter =
    p.guide && p.receipt
      ? caseStatus(current.data.follow ?? blankFollow(), p.guide.process)
      : undefined
  return {
    id,
    review: result.status,
    version: packet.version,
    number: p.number,
    basis: p.review,
    frozenAt: p.at,
    institution: p.institution,
    indexOnly: indexOnly(row.data),
    channel: row.data.edition.channel,
    template: t?.id,
    blank: p.blank && can(p.blank).record ? p.blank : undefined,
    available,
    hidden,
    unavailableExtras: p.sources.flatMap((s, i) => (can(s.proof).record ? [] : [i])),
    changed,
    blocked,
    fields,
    deniedFields,
    remaining,
    guide: show ? p.guide : undefined,
    prepared: show ? p.prepared : undefined,
    approval: show ? p.approval : undefined,
    sign: show ? p.sign : undefined,
    message: show ? p.message : undefined,
    receipt: show ? p.receipt : undefined,
    enclosures: show ? p.enclosures : undefined,
    contributors: c.roles.includes('lead')
      ? c.cfg.members
          .filter((m) => m.roles.includes('contributor'))
          .map(({ id, name }) => ({ id, name }))
      : [],
    requests: current.data.work
      .filter((w) => w.extra?.purpose === 'support')
      .map((w) => ({ id: w.id, title: w.needs[0].title, phase: w.phase })),
    officers: c.cfg.members
      .filter((m) => m.roles.includes('officer'))
      .map(({ id, name }) => ({ id, name })),
    stage: progressAfter?.stage ?? 'Submission',
    state: access ? (progressAfter?.state ?? progress(visible, t)) : 'Access needed',
    separate: c.cfg.separate,
    ai: c.cfg.ai,
  }
}
export const packetMethods = {
  submissionList: endpoint(z.strictObject({ after: key.optional() }), async (ctx, p) => {
    const c = reviewer(ctx)
    const list = await c.store.list<Packet>('submission', p.after, 30)
    const rows = await mapLimit(list, (v) => loadReview(c, v.id))
    const cards = await manyCards(c, rows)
    const items: PacketCard[] = []
    for (const s of list) {
      const review = cards.find((r) => r.id === s.id)
      if (!review) continue
      const row = rows.find((r) => r.id === s.id)
      const status =
        row && s.data.receipt && s.data.guide
          ? caseStatus(row.data.follow ?? blankFollow(), s.data.guide.process)
          : undefined
      const deadline = row && nextDeadline(row.data)
      items.push({
        review,
        version: s.version,
        at: row?.at ?? s.at,
        number: s.data.number,
        state: status?.state ?? progress(s.data, templateFor(s.data.mapping?.id)),
        stage: status?.stage ?? 'Submission',
        decided: status?.decided ?? false,
        next: deadline?.date,
        nextLabel: deadline?.label,
      })
    }
    return { items, after: list.length === 30 ? list.at(-1)?.id : undefined }
  }),
  packetHistory: endpoint(
    z.strictObject({ id: key, before: z.number().int().positive().optional() }),
    async (ctx, p) => {
      const c = reviewer(ctx)
      const row = await loadReview(c, p.id)
      await requireEdition(c, row.data.edition, await present(c, sourcesOf(row.data.edition)))
      const entries = await c.store.history('submission', p.id, p.before)
      return entries.map((s) => ({
        ...s,
        by: c.cfg.members.find((m) => m.id === s.by)?.name ?? 'Former member',
      }))
    },
  ),
  submission: endpoint(z.strictObject({ id: key }), async (ctx, p) => dossier(reviewer(ctx), p.id)),
  freezeEvidence: endpoint(
    z.strictObject({ ...packetInput, review: z.number().int().positive() }),
    async (ctx, p) => {
      const c = active(ctx, 'lead', 'reviewer')
      const [row, existing] = await Promise.all([
        loadReview(c, p.id),
        c.store.get<Packet>('submission', p.id),
      ])
      if (existing && p.version === 0) return { id: p.id, version: existing.version }
      ensure(row.version === p.review && p.version === (existing?.version ?? 0), changed, 'changed')
      const { status } = await detail(c, row)
      checkReady(status)
      await verifyCurrent(c, acceptedProofs(row.data))
      const previous = existing
        ? { r: (await loadReview(c, p.id, existing.data.review)).data, p: existing.data }
        : undefined
      const next = freeze(row, c.cfg.name, previous)
      const template = mapped(row.data.edition)
      if (!previous && template && next.mapping?.id === template.id) {
        const linked = await availableOriginal(c, template)
        if (linked.proof) next.blank = linked.proof
      }
      ensure((await loadReview(c, p.id)).version === row.version, changed, 'changed')
      const result = await c.store.append(
        'submission',
        p.id,
        p.version,
        'Approved evidence v' + next.number,
        p.op,
        next,
      )
      return { id: p.id, version: result.version }
    },
  ),
  reopenPacket: endpoint(
    z.strictObject({ ...packetInput, reason: explanation }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const packet = await c.store.require<Packet>('submission', p.id)
      ensure(packet.version === p.version && !packet.data.receipt, changed, 'changed')
      revise(packet.data)
      await c.store.append('submission', packet.id, packet.version, 'Reopened for changes', p.op, {
        ...packet.data,
        reopened: stamp(c.actor, p.reason),
      })
      return true
    },
  ),
  addSupport: endpoint(
    z.strictObject({ ...packetInput, source: ref, reason: explanation, original: z.boolean() }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const { packet, info, t, docs } = await claim(c, p)
      writable(info)
      const raw = await rawSource(c, p.source)
      const proof = raw.proof
      if (p.original) {
        info.blank = requireOriginal(t, proof)
        revise(info)
      } else {
        mayDecide(c, c.cfg.separate, raw.author)
        ensure(
          !docs.some((d) => d.scope !== 'extra' && refKey(d.proof) === refKey(proof)),
          'This record is already in the evidence version. Select it there or correct its checklist entry.',
        )
        ensure(
          proof.sha !== t?.official?.sha,
          'Use this file as the original template, not as evidence.',
        )
        const prior = info.sources.find((s) => refKey(s.proof) === refKey(proof))
        if (prior) {
          if (revKey(prior.proof) === revKey(proof))
            return { id: packet.id, version: packet.version }
          unlink(info, t, new Set([revKey(prior.proof)]))
          info.sources = info.sources.filter((s) => s !== prior)
        }
        ensure(
          info.sources.length < 500,
          'Consolidate related sources before adding another record.',
        )
        info.sources.push({ proof, accepted: stamp(c.actor, p.reason) })
        revise(info)
      }
      return savePacket(
        c,
        packet,
        p.original ? 'Verified blank form' : 'Approved supporting record',
        p.op,
      )
    },
  ),
  removeSupport: endpoint(
    z.strictObject({ ...packetInput, source: z.union([ref, z.number().int().min(0).max(499)]) }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const { packet, info, t } = await claim(c, p)
      writable(info)
      const requested = p.source
      const prior =
        typeof requested === 'number'
          ? info.sources[requested]
          : info.sources.find((s) => revKey(s.proof) === revKey(requested))
      if (prior && typeof requested === 'number')
        permit(!(await present(c, [prior.proof]))(prior.proof).record)
      permit(prior)
      unlink(info, t, new Set([revKey(prior.proof)]))
      info.sources = info.sources.filter((s) => s !== prior)
      return savePacket(c, packet, 'Removed supporting record', p.op)
    },
  ),
}
