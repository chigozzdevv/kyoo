import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import {
  present,
  rawSource,
  readSource,
  requireFresh,
  verifyCurrent,
} from '../integrations/sources'
import { key, line } from '../shared/access'
import { applicable, subjectsFor } from '../shared/applicable'
import { type DirectoryRow, lookup } from '../shared/directory'
import { changed, ensure, permit } from '../shared/errors'
import {
  distinct,
  explanation,
  isActive,
  type Planning,
  planning,
  type Review,
  type Work,
} from '../shared/review'
import { type Proof, ref, refKey, revKey } from '../shared/source'
import { catalogue, editionFor, mayReadEdition, requireEdition, sourcesOf } from './catalogue'
import { type Active, active, type Context, endpoint, mutation } from './context'
import { type Access, card, coverage, publicScan, references } from './coverage'
import { linkCycle, nextObligation, sameAuthority } from './cycles'
import { noWorkOn, openReview, stamp, unfinished } from './decisions'
import { contacts, directory, programme } from './directory'
import {
  checkFor,
  emptyProfile,
  knownSessions,
  reviewKey,
  shortId,
  structure,
  validateScope,
} from './expectations'
import type { Revision } from './journal'
import { startSearch } from './searchPlan'

export const reviewer = (ctx: Context) => active(ctx, 'lead', 'reviewer', 'officer')
export const academicUser = (ctx: Context) => active(ctx, 'lead', 'reviewer')
export const reviewInput = { id: key, ...mutation }
export const loadReview = (c: Active, id: string, version?: number) =>
  c.store.require<Review>('review', id, version)
export async function modify(c: Active, p: { id: string; version: number }, allowFiled = false) {
  const row = await loadReview(c, p.id)
  ensure(row.version === p.version, changed, 'changed')
  if (!allowFiled) openReview(row.data)
  const can = await present(c, sourcesOf(row.data.edition))
  await requireEdition(c, row.data.edition, can)
  return row
}
export async function commitReview(c: Active, row: Revision<Review>, action: string, op: string) {
  const saved = await c.store.append('review', row.id, row.version, action, op, row.data)
  return { id: saved.id, version: saved.version }
}
export async function linkedProgramme(c: Active, r: Review) {
  return r.programme ? await programme(c, r.programme) : undefined
}
export async function reviews(c: Active, after = '', limit = 50) {
  return c.store.list<Review>('review', after, limit)
}
export async function manyCards(c: Active, rows: Revision<Review>[]) {
  const ids = distinct(rows.flatMap((row) => (row.data.programme ? [row.data.programme] : [])))
  const [programmes, can] = await Promise.all([
    mapLimit(ids, (id) => programme(c, id)),
    present(
      c,
      rows.flatMap((row) => references(row.data)),
    ),
  ])
  const all = new Map(programmes.map((p) => [p.id, p.data]))
  return rows
    .filter((row) => mayReadEdition(row.data.edition, can))
    .map((row) => card(row, coverage(row.data, can, all.get(row.data.programme || '')), can))
}
export async function detail(c: Active, row: Revision<Review>, fresh: Proof[] = []) {
  const r = row.data
  const [found, q] = await Promise.all([
    present(c, [...references(r), ...fresh], fresh.length ? new Set(fresh.map(refKey)) : false),
    linkedProgramme(c, r),
  ])
  requireFresh(found, fresh)
  const can = await requireEdition(c, r.edition, found)
  const checks = coverage(r, can, q?.data)
  const status = card(row, checks, can)
  return { can, checks, status, programme: q?.data }
}
async function packPlan(c: Active, p: z.infer<typeof planning>, previous?: Planning) {
  const owner = c.cfg.members.find((m) => m.id === p.owner && m.roles.includes('lead'))
  ensure(owner, 'Choose an active Academic Planning lead for this review.')
  const notice = p.notice ? (await rawSource(c, p.notice)).proof : undefined
  if (previous?.notice && p.confirmed && !p.notice)
    ensure(false, 'Link the notice confirming this visit.')
  return { ...p, notice }
}
function disclosePlan(r: Review, can: Access) {
  const { notice, ...plan } = r.plan
  return { ...plan, notice: notice && can(notice).record ? notice : undefined }
}
export const requestBrief = (w: Work) => ({
  id: w.id,
  check: w.check,
  items: w.items,
  due: w.due,
  by: w.by,
  assigned: w.assigned,
  created: w.created,
  phase: w.phase,
  sent: Boolean(w.jira),
  responses: w.rounds.filter((x) => !x.review).length,
})
export async function permittedTerms(c: Active, q?: DirectoryRow) {
  if (!q) return []
  const can = await present(
    c,
    q.timetables.map((t) => t.proof),
  )
  return knownSessions({
    ...q,
    timetables: q.timetables.filter((t) => can(t.proof).record && !can(t.proof).stale),
  })
}
export async function lookupDraft(
  c: Active,
  p: { edition: string; revision: number; programme?: string; campus: string; cycle: string },
) {
  const edition = await editionFor(c, p.edition, p.revision)
  if (edition.private)
    ensure(
      (await c.store.require('edition', p.edition)).version === p.revision,
      'This standard has a newer version. Refresh and check the latest edition.',
      'changed',
    )
  ensure(lookup(p.cycle) && lookup(p.campus), 'Enter a campus and cycle.')
  if (edition.cycle)
    ensure(lookup(edition.cycle) === lookup(p.cycle), 'Choose the cycle for the selected edition.')
  const q = p.programme ? await programme(c, p.programme) : undefined
  ensure(
    edition.subject === 'Institution' ? !q : Boolean(q),
    'Select the right subject for this edition.',
  )
  if (q) {
    ensure(q.data.campus === p.campus, 'Verify the programme campus.')
    ensure(
      applicable(edition, q.data),
      'Check the commission, programme level and discipline against this edition.',
    )
  }
  const id = reviewKey(edition, p.programme, p.campus, p.cycle)
  const existing = await c.store.get<Review>('review', id)
  return { q, edition: subjectsFor(edition, q?.data), id, existing }
}
const choice = {
  edition: key,
  revision: z.number().int().positive(),
  campus: line,
  programme: key.optional(),
}
const selected = { selected: z.array(key).min(1).max(500), reason: z.string().trim().max(3000) }
const cycleRef = z.strictObject({ id: key, version: z.number().int().positive() })
async function previousCase(c: Active, from: z.infer<typeof cycleRef>) {
  permit(c.roles.includes('lead'))
  const row = await loadReview(c, from.id)
  ensure(
    row.version === from.version,
    'The decision or its follow-up has changed. Reopen the outcome before planning the next cycle.',
    'changed',
  )
  const due = nextObligation(row.data)
  const letter = row.data.follow?.outcome?.source.proof
  ensure(letter, 'Confirm the decision letter before planning another review.')
  const can = await present(c, [...sourcesOf(row.data.edition), letter], true)
  permit(mayReadEdition(row.data.edition, can) && can(letter).record)
  return { row, due }
}
export const reviewMethods = {
  reviewChoices: endpoint(z.strictObject({ from: cycleRef.optional() }), async (ctx, p) => {
    const c = academicUser(ctx)
    const previous = p.from ? await previousCase(c, p.from) : undefined
    const parent = previous?.row.data
    const [all, subjects] = await Promise.all([catalogue(c), directory(c)])
    return {
      previous: previous && {
        id: previous.row.id,
        version: previous.row.version,
        due: previous.due,
        cycle: previous.row.data.plan.cycle,
      },
      editions: all.filter(
        (e) => e.status === 'approved' && (!parent || sameAuthority(parent.edition, e)),
      ),
      subjects: subjects
        .filter((s) => !parent || parent.programme === s.id)
        .map(({ id, version, data }) => ({
          id,
          version,
          name: data.name,
          code: data.code,
          disciplines: data.disciplines,
          campus: data.campus,
          level: data.level,
          owner: data.owner,
        })),
      campus: parent?.campus ?? c.cfg.campus,
      members: contacts(c),
      sessions: c.cfg.sessions.map((x) => x.name),
    }
  }),
  reviewExists: endpoint(z.strictObject({ ...choice, cycle: line }), async (ctx, p) => {
    const c = academicUser(ctx)
    const { q, existing } = await lookupDraft(c, p)
    return {
      existing: existing?.data.replacedBy || existing?.id,
      linkable:
        existing &&
        !existing.data.replacedBy &&
        !existing.data.filed &&
        !existing.data.prior &&
        !existing.data.fromDecision
          ? existing.version
          : undefined,
      programmeVersion: q?.version,
      graduated: q?.data.graduated,
      terms: await permittedTerms(c, q?.data),
    }
  }),
  linkReviewCycle: endpoint(
    z.strictObject({ from: cycleRef, to: cycleRef, op: z.uuid() }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const { row } = await previousCase(c, p.from)
      const target = await modify(c, p.to)
      await linkCycle(c.store, row, target, p.op)
      return { id: target.id }
    },
  ),
  startReview: endpoint(
    z.strictObject({
      ...choice,
      ...selected,
      from: cycleRef.optional(),
      plan: planning,
      verified: z.boolean().optional(),
      programmeVersion: z.number().int().positive().optional(),
      op: z.uuid(),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const { q, edition, id, existing } = await lookupDraft(c, { ...p, cycle: p.plan.cycle })
      if (existing) {
        ensure(
          !p.from || existing.data.fromDecision?.id === p.from.id,
          'A review has already started. Reopen the decision and choose whether to link it.',
          'changed',
        )
        return { id: existing.data.replacedBy || existing.id, existing: true }
      }
      const parent = p.from ? await previousCase(c, p.from) : undefined
      validateScope(edition, p.selected, p.reason)
      ensure(
        !(edition.cohort || edition.track) || p.verified,
        'Verify the edition and scope against the applicable notice.',
      )
      ensure(
        q?.version === p.programmeVersion,
        'The programme changed. Check its profile before starting.',
        'changed',
      )
      const plan = await packPlan(c, p.plan)
      const name = q?.data.name || c.cfg.name
      const r: Review = {
        name,
        campus: p.campus,
        programme: p.programme,
        profile: q ? emptyProfile(q.data) : undefined,
        programmeVersion: q?.version,
        edition,
        owner: plan.owner,
        plan,
        opened: Date.now(),
        authority: p.verified
          ? stamp(c.actor, 'Confirmed edition, scope and applicability')
          : undefined,
        selected: p.selected,
        reason: p.reason,
        checks: [],
        work: [],
      }
      r.checks = structure(r, q?.data)
      const refs = [
        ...sourcesOf(edition),
        ...r.checks
          .filter((ch) => p.selected.includes(ch.id))
          .flatMap((ch) => ch.items.flatMap((i) => (i.basis ? [i.basis] : []))),
      ]
      requireFresh(await present(c, refs), refs)
      r.scan = startSearch(c, r, q?.data)
      if (parent) {
        await linkCycle(c.store, parent.row, { id, version: 0, data: r }, p.op)
        return { id, existing: false }
      }
      try {
        await c.store.append('review', id, 0, 'Started review', p.op, r)
      } catch (e) {
        if (await c.store.get('review', id)) return { id, existing: true }
        throw e
      }
      return { id, existing: false }
    },
  ),
  reviewList: endpoint(z.strictObject({ after: key.optional() }), async (ctx, p) => {
    const c = reviewer(ctx)
    const rows = await reviews(c, p.after, 30)
    return {
      list: await manyCards(c, rows),
      more: rows.length === 30 ? rows.at(-1)?.id : undefined,
    }
  }),
  review: endpoint(
    z.strictObject({ id: key, version: z.number().int().positive().optional() }),
    async (ctx, p) => {
      const c = reviewer(ctx)
      const row = await loadReview(c, p.id, p.version)
      const r = row.data
      const { can, checks, status, programme: q } = await detail(c, row)
      const header = {
        edition: r.edition,
        selected: r.selected,
        reason: r.reason,
        prior: r.prior,
        fromDecision: r.fromDecision && { id: r.fromDecision.id },
        filed: r.filed,
        replacedBy: r.replacedBy,
      }
      return {
        header,
        plan: disclosePlan(r, can),
        notice: r.plan.notice && can(r.plan.notice).record,
        hasNotice: !!r.plan.notice,
        status,
        checks,
        members: contacts(c),
        work: r.work.map(requestBrief),
        scan: publicScan(r, c.actor),
        history: await c.store.history('review', p.id, p.version ? p.version + 1 : undefined),
        terms: await permittedTerms(c, q),
        sessions: c.cfg.sessions.map((s) => s.name),
        graduated: q?.graduated,
        owner: q?.owner,
        head: q?.head,
        exams: q?.exams,
        separate: c.cfg.separate,
      }
    },
  ),
  historyPage: endpoint(
    z.strictObject({ id: key, before: z.number().int().positive() }),
    async (ctx, p) => {
      const c = reviewer(ctx)
      const row = await loadReview(c, p.id)
      permit(mayReadEdition(row.data.edition, await present(c, sourcesOf(row.data.edition))))
      return c.store.history('review', p.id, p.before)
    },
  ),
  updatePlan: endpoint(
    z.strictObject({ ...reviewInput, plan: planning, ...selected, change: explanation }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const row = await modify(c, p)
      const r = row.data
      unfinished(r)
      ensure(r.plan.cycle === p.plan.cycle, 'Create a linked review to change cycles.')
      validateScope(r.edition, p.selected, p.reason)
      const before = r.checks
      const q = await linkedProgramme(c, r)
      const plan = await packPlan(c, p.plan, r.plan)
      r.plan = plan
      r.selected = p.selected
      r.reason = p.reason
      r.owner = plan.owner
      r.profile = q && emptyProfile(q.data)
      r.programmeVersion = q?.version
      r.checks = structure(r, q?.data)
      for (const w of r.work.filter(isActive)) {
        const affected = r.checks.find((ch) => ch.id === w.check)
        const prior = before.find((ch) => ch.id === w.check)
        ensure(
          p.selected.includes(w.check) &&
            w.items.every((id) =>
              affected?.items.some((i) => i.id === id && prior?.items.includes(i)),
            ),
          'Resolve or withdraw the request that depends on this scope before changing it.',
        )
      }
      const refs = r.checks
        .filter((ch) => p.selected.includes(ch.id))
        .flatMap((ch) => ch.items.flatMap((i) => (i.basis ? [i.basis] : [])))
      await verifyCurrent(c, refs)
      r.corrections = [...(r.corrections || []), stamp(c.actor, p.change)]
      return commitReview(c, row, 'Updated scope and calendar', p.op)
    },
  ),
  exception: endpoint(
    z.strictObject({
      ...reviewInput,
      check: key,
      reason: explanation,
      source: ref.optional(),
      restore: z.boolean(),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const row = await modify(c, p)
      const r = row.data
      unfinished(r)
      const { check, rule } = checkFor(r, p.check)
      noWorkOn(r, p.check)
      if (p.restore) {
        ensure(check.exception, 'This exception has already been removed.')
        delete check.exception
      } else {
        ensure(
          p.source && rule.exception && rule.method !== 'exam',
          'Document a permitted applicability exception with its authority. Use review scope for internal exclusions.',
        )
        const s = await readSource(c, p.source)
        ensure(!s.document.issue, 'Use a readable authority for this decision.')
        await verifyCurrent(c, [s.proof])
        check.exception = { ...stamp(c.actor, p.reason), source: s.proof }
      }
      delete check.approved
      r.corrections = [...(r.corrections || []), stamp(c.actor, p.reason)]
      return commitReview(
        c,
        row,
        p.restore ? 'Restored applicability' : 'Recorded applicability exception',
        p.op,
      )
    },
  ),
  addExpected: endpoint(
    z.strictObject({
      ...reviewInput,
      check: key,
      title: line,
      period: z.string().trim().max(100),
      reason: explanation,
    }),
    async (ctx, p) => {
      const c = academicUser(ctx),
        row = await modify(c, p)
      const { check, rule } = checkFor(row.data, p.check)
      ensure(
        !check.exception && !['exam', 'calendar'].includes(rule.method),
        'Use the timetable or calendar sessions to adjust this evidence.',
      )
      const id = shortId([check.id, lookup(p.title), lookup(p.period)])
      ensure(!check.items.some((i) => i.id === id), 'This entry already exists.')
      check.items.push({
        id,
        kind: 'additional',
        title: p.title,
        period: p.period,
        options: [],
        target: p.reason,
      })
      delete check.approved
      return commitReview(c, row, 'Added supporting evidence requirement', p.op)
    },
  ),
}
export function revisionInputs(r: Review) {
  return r.checks.flatMap((c) => c.items.flatMap((i) => i.options.map((m) => revKey(m.proof))))
}
