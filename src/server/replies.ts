import { z } from 'zod'
import { requireJira } from '../integrations/jira'
import { newPrivatePage } from '../integrations/setup'
import { readSource, verifyCurrent, writeFile } from '../integrations/sources'
import { key } from '../shared/access'
import { ensure, Problem, permit } from '../shared/errors'
import { distinct, type Work } from '../shared/review'
import { type Proof, ref, revKey } from '../shared/source'
import { note } from '../shared/work'
import { assigned } from './authority'
import { type Active, active, endpoint, mutation } from './context'
import { lastRound } from './coverage'
import { run } from './database'
import { periodId } from './expectations'
import { digest } from './journal'
import { commitReview, linkedProgramme, loadReview } from './reviews'
import { readUpload, upload } from './sources'
import { type Draft, privateDraft, target } from './tasks'
import { extract } from './text'
import { offerings } from './timetable'
import { Transfer } from './transfer'
import {
  correctable,
  openWork,
  requireSameAssignment,
  respond,
  validateResponse,
  workFor,
} from './workflow'

const draftVersion = z.number().int().nonnegative()
const base = { ...target, version: mutation.version, item: key }
const draftKey = { ...target, version: mutation.version, draftVersion, note }
async function loadAssigned(c: Active, p: { id: string; version: number; work: string }) {
  const row = await loadReview(c, p.id)
  const r = row.data
  const w = workFor(r, p.work)
  assigned(c, w.assigned)
  openWork(r, w)
  ensure(w.phase === 'open' && w.jira, 'This request is no longer open for responses.', 'changed')
  await requireJira(c, p.id, w)
  if (row.version !== p.version) {
    const original = await loadReview(c, p.id, p.version)
    requireSameAssignment(original.data, r, w.id)
  }
  return { row, r, w }
}
const draftFor = (c: Active, w: Work) =>
  c.store.get<Draft>('response-draft', privateDraft(c.actor, w))
async function storeDraft(
  c: Active,
  w: Work,
  version: number,
  note: string,
  chosen: Draft['chosen'],
  op: string,
) {
  const res = await c.store.append<Draft>(
    'response-draft',
    privateDraft(c.actor, w),
    version,
    'Saved private response',
    op,
    { note, chosen },
  )
  return { version: res.version }
}
export const replies = {
  responseFile: endpoint(upload.extend(base), async (ctx, p) => {
    const c = active(ctx, 'contributor'),
      { row, r, w } = await loadAssigned(c, p)
    const space = c.cfg.responseSpace
    ensure(
      space,
      'Ask your administrator to configure a Confluence space for department replies. You can also choose an existing record.',
    )
    const bytes = await readUpload(c, p)
    const document = await extract(p.name, bytes)
    const { item } = validateResponse(r, w, p.item, c, { document, proof: { sha: p.sha } })
    if (item.kind === 'baseline' && r.profile) {
      const rows = offerings(document, r.profile, c.cfg).rows
      ensure(
        !item.period || rows.some((t) => periodId(t.session) === periodId(item.period)),
        'Choose the timetable for ' + item.period + '.',
      )
    }
    const readers = distinct(
      c.cfg.members
        .filter((m) => m.id === r.owner || m.id === w.by || m.roles.includes('reviewer'))
        .map((m) => m.id),
    )
    ensure(
      readers.some((id) => id !== c.actor) || !c.cfg.separate,
      'Ask the university to assign a separate reviewer before uploading.',
    )
    const destination = await newPrivatePage(
      c.store,
      space,
      'reply:' + w.id + ':' + digest([c.actor, readers.sort()]),
      [],
      readers,
    ).catch((error: unknown) => {
      if (
        error instanceof Problem &&
        error.code === 'access' &&
        error.message.startsWith('Confluence access')
      ) {
        throw new Problem(
          'Ask your space admin for permission to create and restrict pages in the department response space.',
          'access',
        )
      }
      throw error
    })
    const last = lastRound(w, p.item)
    const prior =
      last?.actor === c.actor &&
      last.review?.decision === 'returned' &&
      last.proof.page === destination.id
        ? last.proof
        : undefined
    await requireJira(c, p.id, w)
    const current = await loadReview(c, p.id)
    if (current.version !== row.version) requireSameAssignment(r, current.data, w.id)
    const saved = await writeFile(
      c,
      destination.id,
      distinct([c.actor, ...readers]),
      p.name,
      bytes,
      digest([w.id, c.actor, p.item, prior && revKey(prior), p.sha]),
      prior,
    )
    if (!p.data) await new Transfer(run, c.store).finish(p.op)
    return saved
  }),
  responseDraft: endpoint(
    z.strictObject({ ...draftKey, item: key.optional(), source: ref.optional(), op: mutation.op }),
    async (ctx, p) => {
      const c = active(ctx, 'contributor')
      const { r, w } = await loadAssigned(c, p)
      const previous = await draftFor(c, w)
      ensure(
        (previous?.version || 0) === p.draftVersion,
        'Your draft changed in another tab. Refresh to keep the latest copy.',
        'changed',
      )
      const chosen = previous?.data.chosen || {}
      let question: string | undefined
      if (p.item) {
        correctable(r, w, p.item, c)
        if (p.source) {
          const source = await readSource(c, p.source)
          const { assessment } = validateResponse(r, w, p.item, c, source)
          chosen[p.item] = source.proof
          question = assessment.result === 'question' ? assessment.reason : undefined
        } else delete chosen[p.item]
      }
      const result = await storeDraft(c, w, p.draftVersion, p.note, chosen, p.op)
      return { ...result, question }
    },
  ),
  sendResponse: endpoint(
    z.strictObject({ ...draftKey, items: z.array(key).min(1).max(30), op: mutation.op }),
    async (ctx, p) => {
      const c = active(ctx, 'contributor')
      const { row, r, w } = await loadAssigned(c, p)
      const draft = await draftFor(c, w)
      ensure(
        draft && draft.version === p.draftVersion,
        'Check your latest draft before sending.',
        'changed',
      )
      ensure(distinct(p.items).length === p.items.length, 'Choose each entry once.')
      const proofs: Proof[] = []
      const q = await linkedProgramme(c, r)
      for (const id of p.items) {
        permit(w.items.includes(id))
        const proof = draft.data.chosen[id]
        ensure(proof, 'Choose the current document for this item.')
        const s = await readSource(c, proof)
        const { item } = correctable(r, w, id, c)
        if (item.kind === 'baseline' && r.profile) {
          const schedule = offerings(s.document, r.profile, c.cfg)
          ensure(
            !item.period ||
              schedule.rows.some((o) => periodId(item.period) === periodId(o.session)),
            'Check the requested session on this timetable.',
          )
        }
        const basis = item.basis
        if (basis)
          ensure(
            q?.data.timetables.some((t) => revKey(t.proof) === revKey(basis)),
            'The university timetable changed. Ask the coordinator to review the request.',
            'changed',
          )
        respond(r, w, id, c, s, p.note)
        proofs.push(proof)
      }
      const [latestDraft] = await Promise.all([
        draftFor(c, w),
        requireJira(c, row.id, w),
        verifyCurrent(c, proofs),
      ])
      ensure(
        latestDraft?.version === draft.version,
        'Check your latest draft before sending.',
        'changed',
      )
      w.lastSync = Date.now()
      const sent = await commitReview(c, row, 'Received department response', p.op)
      const rest = { ...draft.data.chosen }
      for (const id of p.items) delete rest[id]
      // The journal entry above is authoritative even if an independent draft has moved on.
      await storeDraft(c, w, draft.version, '', rest, p.op).catch(() => undefined)
      return sent
    },
  ),
}
