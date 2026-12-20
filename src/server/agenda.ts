import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { present } from '../integrations/sources'
import { key, today } from '../shared/access'
import {
  addDays,
  blankFollow,
  caseMilestones,
  completeVisits,
  followPath,
  missingReports,
  needsReport,
  openFindings,
} from '../shared/follow'
import type { Review } from '../shared/review'
import { type Packet, submissionPath } from '../shared/submission'
import { mayReadEdition, sourcesOf } from './catalogue'
import { endpoint } from './context'
import { dependencies } from './docket'
import { linkedFiles } from './packets'
import { loadReview, reviewer } from './reviews'
export type CalendarRow = {
  id: string
  review: string
  to: string
  title: string
  sub: string
  action: string
  due?: string
  focus: boolean
  owner?: string
}
export function submissionEvents(id: string, r: Review, p: Packet, now: string) {
  const f = r.follow ?? blankFollow()
  const rows: CalendarRow[] = []
  const add = (
    key: string,
    to: string,
    sub: string,
    action: string,
    due?: string,
    owner = r.owner,
    nowNeeded = false,
  ) => {
    rows.push({
      id: id + '/' + key,
      review: id,
      to,
      title: r.name,
      sub,
      action: due && due < now ? 'Overdue' : action,
      due,
      owner,
      focus: !due || due <= now || nowNeeded,
    })
  }
  if (!p.receipt || !p.guide || !r.filed) {
    const sign = !!p.sign
    add(
      'submission',
      submissionPath(id) + '/submission',
      sign
        ? 'Ready for handoff'
        : p.approval
          ? 'Approved for sign-off'
          : 'Submission in preparation',
      sign ? 'Review handoff' : p.approval ? 'Sign off' : 'Review files',
      p.guide?.deadline,
      p.approval ? p.guide?.officer : r.owner,
      true,
    )
    return rows
  }
  const active = f.visits.find((x) => !x.finished)
  const done = completeVisits(f, p.guide.process)
  const report = f.visits.find((x) => needsReport(f, x))
  if (!active && !done)
    add(
      'plan',
      followPath(id, 'Inspection', f.visits.length ? 'schedule' : undefined),
      'Submission recorded',
      'Schedule visit',
    )
  if (missingReports(f))
    add(
      'report-source',
      followPath(id, 'Follow-up', report ? 'report/' + report.id : undefined),
      'Inspection report',
      'Record findings',
    )
  if (done && !missingReports(f) && !openFindings(f).length && !f.outcome)
    add('decision', followPath(id, 'Outcome'), 'Awaiting decision', 'View outcome')
  for (const event of caseMilestones(r)) {
    const item = f.findings.find((x) => x.id === event.id)
    const w = item?.work ? r.work.find((x) => x.id === item.work) : undefined
    const assign = !!item && (!w || w.phase === 'withdrawn')
    const review = !!item && !item.approval && w?.phase === 'closed'
    const ready = !!item?.approval
    const action = assign
      ? 'Assign action'
      : review
        ? 'Review response'
        : ready
          ? 'Record response'
          : event.label === 'Complete inspection'
            ? 'Continue visit'
            : 'Open'
    const reminder = event.reminders?.some((n) => addDays(event.date, -n) === now)
    const urgent = assign || review || ready || action === 'Continue visit' || reminder
    add(
      event.id,
      submissionPath(id) + '/' + event.path,
      event.label === 'Internal review' ? 'Next internal review' : event.label,
      action,
      event.date,
      ready || event.id === 'report' ? p.guide.officer : event.owner,
      urgent,
    )
  }
  const pending = f.outcome?.conditions.filter((x) => !x.met && !x.due)
  if (pending?.length)
    add(
      'obligations',
      followPath(
        id,
        'Outcome',
        pending.length === 1 && f.outcome
          ? 'condition/' + f.outcome.conditions.indexOf(pending[0])
          : undefined,
      ),
      pending.length === 1 ? 'Open condition' : pending.length + ' open conditions',
      'Review',
    )
  return rows
}
export const agendaMethods = {
  calendar: endpoint(z.strictObject({ after: key.optional() }), async (ctx, p) => {
    const c = reviewer(ctx)
    const list = await c.store.list<Packet>('submission', p.after, 20)
    const rows = await mapLimit(list, (q) => loadReview(c, q.id))
    const files = rows.map((r, i) => [
      ...sourcesOf(r.data.edition),
      ...linkedFiles(list[i].data),
      ...dependencies(r.data.follow ?? blankFollow()),
    ])
    const can = await present(c, files.flat())
    const now = today(c.cfg.zone)
    const entries: CalendarRow[] = []
    for (const [i, row] of rows.entries()) {
      if (!mayReadEdition(row.data.edition, can)) continue
      if (files[i].some((x) => !can(x).record)) {
        entries.push({
          id: row.id + '/access',
          review: row.id,
          to: submissionPath(row.id) + '/submission',
          title: row.data.name,
          sub: 'A submission source needs access',
          action: 'Check access',
          focus: true,
        })
        continue
      }
      for (const event of submissionEvents(row.id, row.data, list[i].data, now)) {
        if (
          event.owner === c.actor ||
          c.roles.includes('lead') ||
          c.roles.includes('reviewer') ||
          list[i].data.guide?.officer === c.actor
        )
          entries.push({ ...event, owner: undefined })
      }
    }
    return { entries, after: list.length === 20 ? list.at(-1)?.id : undefined }
  }),
}
