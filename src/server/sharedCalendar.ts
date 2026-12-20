import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { checkHome } from '../integrations/setup'
import { current, present, rawSource, writeFile } from '../integrations/sources'
import { key } from '../shared/access'
import { changed, ensure, permit } from '../shared/errors'
import { accepted, isActive, type Review, type Work } from '../shared/review'
import { baseRef, ref, refKey, revKey } from '../shared/source'
import { mayReadEdition, sourcesOf } from './catalogue'
import { type Active, active, endpoint } from './context'
import { run } from './database'
import { assess } from './evidence'
import { currentRules, periodId, shortId } from './expectations'
import type { Revision } from './journal'
import { loadReview, modify, reviewer, reviewInput, reviews } from './reviews'
import { readUpload, upload } from './sources'
import { extract } from './text'
import { Transfer } from './transfer'

type SharedWork = { review: string; work: string; item: string }
const refId = (period: string) => shortId(['university-calendar', periodId(period)])
const calendars = (r: Review) =>
  currentRules(r).flatMap((ch) =>
    ch.exception
      ? []
      : ch.items.filter((i) => i.kind === 'calendar').map((item) => ({ check: ch.id, item })),
  )
async function existingWork(c: Active, period: string) {
  const assignment = await c.store.get<SharedWork>('calendar-request', refId(period))
  if (!assignment) return { version: 0 }
  const r = await loadReview(c, assignment.data.review)
  const w = r.data.work.find((w) => w.id === assignment.data.work)
  return { version: assignment.version, active: !!w && isActive(w), link: assignment.data, r }
}

export async function reserveCalendars(
  c: Active,
  row: Revision<Review>,
  w: Work,
  action: string,
  op: string,
) {
  const selected = calendars(row.data).filter((v) => w.items.includes(v.item.id))
  if (!selected.length) return
  ensure(selected.length < 24, 'Group up to 23 calendar sessions at a time.')
  const locks = await mapLimit(selected, async ({ item }) => {
    const { version, active } = await existingWork(c, item.period)
    ensure(
      !active,
      'An open request already covers ' +
        item.period +
        '. Open shared calendars on the checklist and use that request.',
      'changed',
    )
    return {
      kind: 'calendar-request',
      id: refId(item.period),
      expected: version,
      action: 'Linked university calendar request',
      op,
      data: { review: row.id, work: w.id, item: item.id },
    }
  })
  await c.store.together([
    { kind: 'review', id: row.id, expected: row.version, action, op, data: row.data },
    ...locks,
  ])
  return { id: row.id, version: row.version + 1 }
}
export const sharedCalendarMethods = {
  sharedCalendars: endpoint(z.strictObject({ id: key, after: key.optional() }), async (ctx, p) => {
    const c = reviewer(ctx)
    const saved = await loadReview(c, p.id)
    const chosen = calendars(saved.data)
    const periods = new Set(chosen.map((v) => periodId(v.item.period)))
    permit(mayReadEdition(saved.data.edition, await present(c, sourcesOf(saved.data.edition))))
    if (!chosen.length) return { links: [], uses: [], more: undefined }
    const [batch, links] = await Promise.all([
      reviews(c, p.after, 40),
      mapLimit(chosen, async ({ item }) => {
        const state = await existingWork(c, item.period)
        if (!state.active || !state.r || !state.link) return
        const accessible = mayReadEdition(
          state.r.data.edition,
          await present(c, sourcesOf(state.r.data.edition)),
        )
        return {
          period: item.period,
          item: item.id,
          ...(accessible ? { review: state.link.review, work: state.link.work } : {}),
        }
      }),
    ])
    const all = batch.filter((r) =>
      calendars(r.data).some((v) => periods.has(periodId(v.item.period))),
    )
    const can = await present(
      c,
      all.flatMap((r) => [
        ...sourcesOf(r.data.edition),
        ...calendars(r.data).flatMap((v) => accepted(v.item).map((t) => t.proof)),
      ]),
      true,
    )
    const uses = all
      .filter((r) => mayReadEdition(r.data.edition, can))
      .flatMap((r) =>
        calendars(r.data).flatMap((v) => {
          const own = chosen.find((a) => periodId(a.item.period) === periodId(v.item.period))
          if (!own) return []
          return accepted(v.item).flatMap((m) => {
            const view = can(m.proof)
            if (!view.record) return []
            return [
              {
                review: r.id,
                name: r.data.name,
                cycle: r.data.plan.cycle,
                check: v.check,
                item: v.item.id,
                period: own.item.period,
                here: own.item.id,
                record: view.record,
                proof: m.proof,
                stale: view.stale,
                archived: !!(r.data.filed || r.data.replacedBy),
                filed: !!r.data.filed,
                canRevise:
                  r.id === p.id &&
                  !r.data.filed &&
                  !r.data.replacedBy &&
                  !view.stale &&
                  c.roles.includes('lead') &&
                  m.proof.page === c.cfg.home &&
                  view.record.author === c.actor &&
                  m.proof.kind === 'file',
              },
            ]
          })
        }),
      )
    return {
      links: links.filter((x) => x !== undefined),
      uses,
      more: batch.length === 40 ? batch.at(-1)?.id : undefined,
    }
  }),
  reviseCalendar: endpoint(
    z.strictObject({ ...reviewInput, source: ref, file: upload, confirmed: z.literal(true) }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const row = await modify(c, p)
      const link = calendars(row.data).find((v) =>
        accepted(v.item).some((m) => revKey(m.proof) === revKey(p.source)),
      )
      ensure(link, 'Choose an accepted calendar from this review.')
      const rule = row.data.edition.rules.find((r) => r.id === link.check)
      const prior = accepted(link.item).find((m) => revKey(m.proof) === revKey(p.source))?.proof
      const page = await checkHome(c.cfg, c.actor)
      const now = await current(c, p.source)
      permit(
        rule && prior && prior.kind === 'file' && prior.page === page.id && now.author === c.actor,
      )
      ensure(
        revKey(now.ref) === revKey(prior) && refKey(prior) === refKey(p.source),
        changed,
        'changed',
      )
      const original = await rawSource(c, prior, true)
      ensure(original.proof.sha === prior.sha, changed, 'changed')
      ensure(p.file.sha !== prior.sha, 'This is the same calendar. Choose a revised file.')
      ensure(
        p.file.name.split('.').pop()?.toLowerCase() === now.title.split('.').pop()?.toLowerCase(),
        'Choose a revision of the same file type or link it as a separate record.',
      )
      const bytes = await readUpload(c, p.file)
      const evaluation = assess(rule, link.item, { document: await extract(p.file.name, bytes) })
      ensure(
        evaluation.result === 'match',
        'Choose an approved calendar with a clear session and teaching periods. ' +
          evaluation.reason,
      )
      const allowed = c.cfg.members
        .filter((m) => m.roles.some((r) => ['lead', 'reviewer', 'officer'].includes(r)))
        .map((m) => m.id)
      await modify(c, p)
      const saved = await writeFile(
        c,
        page.id,
        allowed,
        p.file.name,
        bytes,
        'calendar-' + shortId([baseRef(prior)]),
        prior,
      )
      const previous = await rawSource(c, prior, true)
      ensure(
        previous.proof.sha === prior.sha,
        'Confluence could not confirm the earlier revision. Check version history before proceeding.',
      )
      if (!p.file.data) await new Transfer(run, c.store).discard(p.file.op)
      return saved
    },
  ),
}
