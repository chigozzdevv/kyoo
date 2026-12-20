import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  abandonCreation,
  closeIssue,
  creatable,
  createIssue,
  observe,
  requireJira,
} from '../integrations/jira'
import { rawSource, verifyCurrent } from '../integrations/sources'
import { account, key, line, today } from '../shared/access'
import { changed, ensure, permit } from '../shared/errors'
import { decision, explanation, type Review, type Work } from '../shared/review'
import { revKey } from '../shared/source'
import { job, note } from '../shared/work'
import { mayDecide } from './authority'
import { type Active, active, endpoint } from './context'
import { newRound } from './coverage'
import { acceptEvidence, stamp } from './decisions'
import { itemFor, periodId, structure } from './expectations'
import type { Revision } from './journal'
import { claim, packetInput, writable } from './packets'
import { commitReview, detail, linkedProgramme, loadReview, modify, reviewInput } from './reviews'
import { reserveCalendars } from './sharedCalendar'
import { issueMessage } from './tasks'
import {
  acceptRecord,
  askForRecord,
  checkClosure,
  openWork,
  proposeWork,
  sendBack,
  withdrawWork,
  workCheck,
  workFor,
} from './workflow'

const workInput = { ...reviewInput, work: key }
async function finishSync(c: Active, row: Revision<Review>, w: Work) {
  const review = row.id
  let action = 'Checked Jira'
  if (w.phase === 'creating') {
    permit(c.roles.includes('lead'))
    w.jira = await createIssue(c, review, w)
    w.phase = 'open'
    action = 'Sent request in Jira'
  }
  ensure(w.jira, 'There is no Jira work item for this request.')
  if (w.phase === 'closing' || w.phase === 'closed' || w.phase === 'withdrawn') {
    if (!w.withdrawn) {
      const accepted = w.items.map((id) =>
        w.rounds.findLast((m) => m.item === id && m.review?.decision === 'accepted'),
      )
      ensure(accepted.every(Boolean), 'Check each outstanding response before closing.')
      await verifyCurrent(
        c,
        accepted.flatMap((t) => (t ? [t.proof] : [])),
      )
    }
    await closeIssue(c, review, w)
    w.phase = w.withdrawn ? 'withdrawn' : 'closed'
    w.confirmedAt ??= Date.now()
    action = w.withdrawn ? 'Confirmed Jira withdrawal' : 'Confirmed Jira completion'
  }
  const status = await observe(c, review, w)
  w.lastSync = Date.now()
  w.conflict = status.conflict
  const saved = await commitReview(c, row, action, randomUUID())
  return { ...saved, work: w.id, issue: status.conflict }
}
export async function syncAfterSave(
  c: Active,
  row: Revision<Review>,
  w: Work,
  action: string,
  op: string,
) {
  const reservation =
    w.phase === 'creating' ? await reserveCalendars(c, row, w, action, op) : undefined
  const saved = reservation || (await commitReview(c, row, action, op))
  if (['closing', 'creating'].includes(w.phase)) {
    try {
      return await finishSync(c, { ...row, version: saved.version }, w)
    } catch (e) {
      return { ...saved, work: w.id, issue: issueMessage(e) }
    }
  }
  return { ...saved, work: w.id, issue: undefined }
}
export const requestMethods = {
  requestSupport: endpoint(
    z.strictObject({
      ...packetInput,
      review: z.number().int().positive(),
      title: line,
      assigned: account,
      due: z.iso.date(),
      note,
    }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const { row, info } = await claim(c, p)
      writable(info)
      ensure(row.version === p.review, changed, 'changed')
      ensure(p.due >= today(c.cfg.zone), 'Select today or a future date.')
      ensure(p.note.length >= 4, 'Explain what the contributor should supply.')
      await creatable(c, p.assigned)
      const w = askForRecord(row.data, row.id, p, c, p.op)
      w.project = c.cfg.project
      w.issueType = c.cfg.issueType
      return syncAfterSave(c, row, w, 'Requested a supporting record', p.op)
    },
  ),
  sendRequest: endpoint(z.strictObject({ ...reviewInput, request: job }), async (ctx, p) => {
    const c = active(ctx, 'lead')
    const row = await modify(c, p)
    const { can, programme } = await detail(c, row)
    const data = p.request
    ensure(data.due >= today(c.cfg.zone), 'Choose today or a date in the future.')
    const w = proposeWork(row.data, p.id, data, c.actor, p.op, can, programme)
    w.project = c.cfg.project
    w.issueType = c.cfg.issueType
    await creatable(c, w.assigned)
    return syncAfterSave(c, row, w, 'Confirmed evidence request', p.op)
  }),
  syncRequest: endpoint(z.strictObject(workInput), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer')
    const row = await modify(c, p, true)
    const w = workFor(row.data, p.work)
    if (w.phase === 'creating') await creatable(c, w.assigned)
    if (w.phase === 'withdrawn' || w.phase === 'closed') permit(c.roles.includes('lead'))
    return finishSync(c, row, w)
  }),
  alignRequest: endpoint(
    z.strictObject({ ...workInput, updated: z.string().max(80), reason: explanation }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const row = await modify(c, p, true)
      const w = workFor(row.data, p.work)
      ensure(
        w.jira && ['open', 'closing'].includes(w.phase),
        'Check the current Jira assignment first.',
      )
      const state = await observe(c, p.id, w)
      ensure(state.updated === p.updated, changed, 'changed')
      ensure(
        state.assigned &&
          state.due &&
          c.cfg.members.some((m) => m.roles.includes('contributor') && m.id === state.assigned),
        'Choose an active Kyoo contributor and due date in Jira before continuing.',
      )
      ensure(
        !state.done || w.phase === 'closing',
        'Reopen the Jira item before changing the assignment.',
      )
      w.due = state.due
      w.assigned = state.assigned
      w.lastSync = Date.now()
      delete w.conflict
      row.data.corrections = [...(row.data.corrections || []), stamp(c.actor, p.reason)]
      return commitReview(c, row, 'Confirmed Jira changes', p.op)
    },
  ),
  withdrawRequest: endpoint(
    z.strictObject({ ...workInput, reason: explanation }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const row = await modify(c, p, true)
      const w = workFor(row.data, p.work)
      openWork(row.data, w)
      if (w.jira) {
        const now = await observe(c, p.id, w)
        ensure(
          now.assigned === w.assigned && now.due === w.due,
          'Check the changed assignment in Jira before withdrawing this request.',
        )
      } else await abandonCreation(c, p.id, w)
      withdrawWork(row.data, w, c, p.reason)
      return syncAfterSave(c, row, w, 'Withdrew outstanding evidence request', p.op)
    },
  ),
  decideResponse: endpoint(
    z.strictObject({
      ...workInput,
      decision: z.discriminatedUnion('action', [
        z.strictObject({ action: z.literal('return'), id: key, reason: explanation }),
        z.strictObject({ action: z.literal('accept'), choice: decision }),
      ]),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer'),
        row = await modify(c, p, true)
      const r = row.data,
        w = workFor(r, p.work)
      openWork(r, w)
      ensure(w.phase === 'open', 'This request is no longer open.', 'changed')
      await requireJira(c, row.id, w)
      const choice = p.decision
      let baseline = false
      if (choice.action === 'return') sendBack(r, w, choice.id, c, c.cfg.separate, choice.reason)
      else {
        const d = choice.choice
        const { check } = workCheck(r, w)
        const item = itemFor(check, d.id)
        if (w.extra) {
          const round = newRound(w, d.id)
          ensure(round, 'This evidence has already been reviewed.', 'changed')
          const source = await rawSource(c, round.proof)
          const proof = acceptRecord(w, d, c, c.cfg.separate, source.author)
          await verifyCurrent(c, [proof])
        } else if (item.kind === 'baseline') {
          baseline = true
          const round = newRound(w, item.id)
          ensure(
            round &&
              w.items.includes(item.id) &&
              d.matches.length === 1 &&
              d.matches[0] === revKey(round.proof),
            'Review this exact timetable first.',
          )
          mayDecide(c, c.cfg.separate, round.actor)
          const programme = (await linkedProgramme(c, r))?.data
          const schedule = programme?.timetables.find(
            (t) => revKey(t.proof) === revKey(round.proof) && t.proof.sha === round.proof.sha,
          )
          ensure(
            schedule?.rows.some(
              (o) => !item.period || periodId(item.period) === periodId(o.session),
            ),
            'Approve this timetable in the programme register first.',
          )
          ensure(d.reason.trim().length >= 4, 'Record where the approved timetable was verified.')
          await verifyCurrent(c, [round.proof])
          round.review = { ...stamp(c.actor, d.reason), decision: 'accepted' }
        } else {
          const { can, programme } = await detail(c, row)
          const proofs = acceptEvidence(r, w.check, [d], c, c.cfg.separate, can, programme, w)
          await verifyCurrent(c, proofs)
        }
      }
      await requireJira(c, row.id, w)
      w.lastSync = Date.now()
      if (checkClosure(w) && baseline) {
        const q = await linkedProgramme(c, r)
        ensure(q, 'Link the programme and timetable first.')
        r.checks = structure(r, q.data)
        r.programmeVersion = q.version
      }
      return syncAfterSave(
        c,
        row,
        w,
        choice.action === 'return'
          ? 'Returned evidence with feedback'
          : 'Accepted a department response',
        p.op,
      )
    },
  ),
  checkAssignment: endpoint(z.strictObject({ id: key, work: key }), async (ctx, p) => {
    const c = active(ctx, 'contributor')
    const row = await loadReview(c, p.id)
    const w = workFor(row.data, p.work)
    permit(w.assigned === c.actor)
    await requireJira(c, row.id, w)
    return w.phase
  }),
}
