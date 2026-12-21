import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { type Observation, observe, safeToAbandon } from '../integrations/jira'
import { present } from '../integrations/sources'
import { academic, key } from '../shared/access'
import { Problem, permit } from '../shared/errors'
import { isActive, type Review, type Work } from '../shared/review'
import { type Proof, revKey } from '../shared/source'
import { type ResponseView, stage, type Ticket } from '../shared/work'
import { mayReadEdition, sourcesOf } from './catalogue'
import { type Active, active, type Context, endpoint } from './context'
import { type Access, redactCandidate, responded } from './coverage'
import { digest, type Revision } from './journal'
import { loadReview, reviews } from './reviews'
import { originalSource, workFor } from './workflow'

export const workActor = (ctx: Context) => active(ctx, 'lead', 'reviewer', 'officer', 'contributor')
export const target = { id: key, work: key }
export const privateDraft = (actor: string, w: Work) => digest(['draft', w.id, actor])
export type Draft = { chosen: Record<string, Proof>; note: string }
export const issueMessage = (e: unknown) =>
  e instanceof Problem ? e.message : 'Jira could not be checked. Try again shortly.'
const person = (c: Active, id: string) =>
  c.cfg.members.find((m) => m.id === id)?.name || 'University contact'
export function ticket(
  c: Active,
  row: Revision<Review>,
  w: Work,
  state?: Observation,
  error?: string,
): Ticket {
  const r = row.data
  const rule = r.edition.rules.find((l) => l.id === w.check)
  const issue = state?.conflict || error
  return {
    review: row.id,
    id: w.id,
    version: row.version,
    name: r.name,
    rule: w.extra
      ? (state && !issue && w.extra.check.items[0]?.title.trim()) ||
        (w.extra.purpose === 'support' ? 'Submission documents' : 'Inspection follow-up')
      : rule?.title || 'Follow-up',
    purpose: w.extra?.purpose,
    target: w.extra?.purpose === 'finding' ? w.extra.target : undefined,
    check: w.check,
    type: r.edition.code,
    cycle: r.plan.cycle,
    assigned: person(c, w.assigned),
    coordinator: person(c, w.by),
    by: w.by,
    due: w.due,
    created: w.created,
    phase: w.phase,
    requestKey: state ? w.jira?.key : undefined,
    status: issue ? 'Check Jira' : stage(w),
    issue,
    accepted: w.items.filter((id) => responded(w, id)).length,
    total: w.items.length,
    pending: w.rounds.filter((m) => !m.review).length,
  }
}
async function viewJob(c: Active, row: Revision<Review>, w: Work, staff: boolean) {
  if (!staff) permit(w.jira && w.assigned === c.actor)
  let state: Observation | undefined, error: string | undefined
  if (w.jira) {
    try {
      state = await observe(c, row.id, w)
    } catch (e) {
      error = issueMessage(e)
    }
    if (!staff) permit(state?.assigned === c.actor)
  }
  return { state, error, info: ticket(c, row, w, state, error) }
}
export async function ticketPage(c: Active, after?: string, onlyOpen = false) {
  const staff = academic(c.roles)
  const rows = await reviews(c, after, 16)
  const can = staff
    ? await present(
        c,
        rows.flatMap((row) => sourcesOf(row.data.edition)),
      )
    : undefined
  const group = rows
    .filter((row) => !staff || (can && mayReadEdition(row.data.edition, can)))
    .flatMap((row) =>
      row.data.work
        .filter((w) => (!onlyOpen || isActive(w)) && (staff || (w.assigned === c.actor && w.jira)))
        .map((w) => ({ row, w })),
    )
  const result = await mapLimit(group, async ({ row, w }) => {
    try {
      return (await viewJob(c, row, w, staff)).info
    } catch {
      return undefined
    }
  })
  return {
    list: result.filter((t): t is Ticket => !!t),
    more: rows.length === 16 ? rows.at(-1)?.id : undefined,
    unchecked: result.some((r) => !r),
  }
}
async function dossier(c: Active, id: string, work: string) {
  const row = await loadReview(c, id)
  const r = row.data
  const w = workFor(r, work)
  const staff = academic(c.roles)
  const { state, error, info } = await viewJob(c, row, w, staff)
  const mine =
    w.assigned === c.actor && state?.assigned === c.actor && c.roles.includes('contributor')
  const respond = mine && w.phase === 'open' && !info.issue
  const draft = respond
    ? await c.store.get<Draft>('response-draft', privateDraft(c.actor, w))
    : undefined
  const check = w.extra?.check ?? r.checks.find((ch) => ch.id === w.check)
  const rule = r.edition.rules.find((rule) => rule.id === w.check)
  const refs = staff
    ? [
        ...sourcesOf(r.edition),
        ...(check?.items
          .filter((i) => w.items.includes(i.id))
          .flatMap((i) => [
            ...(i.basis ? [i.basis] : []),
            ...i.options.flatMap((m) => [
              m.proof,
              ...(m.trace.from ? [m.trace.from] : []),
              ...(m.duplicateOf ? [m.duplicateOf] : []),
            ]),
          ]) || []),
      ]
    : []
  const can: Access = await present(c, [
    ...refs,
    ...w.rounds.filter((t) => staff || t.actor === c.actor).map((t) => t.proof),
    ...Object.values(draft?.data.chosen || {}),
  ])
  if (staff) permit(mayReadEdition(r.edition, can))
  const items = w.needs.map((need) => {
    const i = check?.items.find((i) => i.id === need.id)
    const prior = staff && check && originalSource(check, need.id, w)
    const history = w.rounds.filter((t) => t.item === need.id)
    const rounds = history.map((t): ResponseView => {
      const mine = t.actor === c.actor
      const view = staff || mine ? can(t.proof) : undefined
      const review = t.review
        ? {
            at: t.review.at,
            decision: t.review.decision,
            reason: staff || (t.review.decision === 'returned' && mine) ? t.review.reason : '',
          }
        : undefined
      return {
        at: t.at,
        mine,
        actor: staff ? person(c, t.actor) : undefined,
        note: view?.record ? t.note : undefined,
        record: view?.record,
        proof: view?.record ? t.proof : undefined,
        stale: view?.stale,
        review,
      }
    })
    const last = history.at(-1)
    const option = staff && last && i?.options.find((m) => revKey(m.proof) === revKey(last.proof))
    const chosen = draft?.data.chosen[need.id]
    const entry = chosen && can(chosen)
    const ready = !last || last.review?.decision === 'returned'
    const unsent =
      chosen && ready && (!last || draft.at > last.at) && (!last || chosen.sha !== last.proof.sha)
    return {
      need,
      rounds,
      ready,
      draft:
        unsent && entry?.record && !entry.stale
          ? { record: entry.record, proof: chosen }
          : undefined,
      draftChanged: !!unsent && (!entry?.record || entry.stale),
      original: prior ? redactCandidate(prior, can) : undefined,
      basis:
        staff && i?.basis && can(i.basis).record
          ? { record: can(i.basis).record, proof: i.basis, location: i.basisLocation }
          : undefined,
      candidate: option ? redactCandidate(option, can) : undefined,
    }
  })
  const canWithdraw =
    c.roles.includes('lead') &&
    ['open', 'creating'].includes(w.phase) &&
    (!!w.jira || (await safeToAbandon(c, id, w)))
  return {
    info,
    staff,
    mine,
    respond,
    canWithdraw,
    items,
    rule: staff ? rule : undefined,
    note: w.note,
    withdrawn: w.withdrawn?.reason,
    draftVersion: draft?.version ?? 0,
    draftNote: draft && draft.at > (w.rounds.at(-1)?.at || 0) ? draft.data.note : '',
    confirmed: w.confirmedAt,
    lastSync: w.lastSync,
    separate: c.cfg.separate,
    upload: !!c.cfg.responseSpace,
    changed:
      staff && state
        ? {
            status: state.status,
            updated: state.updated,
            assigned: state.assigned && person(c, state.assigned),
            due: state.due,
            done: state.done,
            accept:
              c.roles.includes('lead') &&
              !!state.due &&
              c.cfg.members.some(
                (m) => m.id === state.assigned && m.roles.includes('contributor'),
              ) &&
              (state.assigned !== w.assigned || state.due !== w.due),
          }
        : undefined,
    issue: error,
    programme: staff ? r.programme : undefined,
  }
}
export const taskMethods = {
  reviewRequests: endpoint(z.strictObject({ id: key }), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer')
    const row = await loadReview(c, p.id)
    permit(mayReadEdition(row.data.edition, await present(c, sourcesOf(row.data.edition))))
    return mapLimit(row.data.work, async (w) => (await viewJob(c, row, w, true)).info)
  }),
  tickets: endpoint(
    z.strictObject({ after: key.optional(), onlyOpen: z.boolean().optional() }),
    async (ctx, p) => ticketPage(workActor(ctx), p.after, p.onlyOpen),
  ),
  requestDetail: endpoint(z.strictObject(target), async (ctx, p) =>
    dossier(workActor(ctx), p.id, p.work),
  ),
}
