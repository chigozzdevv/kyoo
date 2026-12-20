import { z } from 'zod'
import { mapLimit } from '../integrations/http'
import { present } from '../integrations/sources'
import { key, today } from '../shared/access'
import { blankFollow, followPath } from '../shared/follow'
import { type Packet, submissionPath } from '../shared/submission'
import { mayReadEdition, sourcesOf } from './catalogue'
import { endpoint } from './context'
import { type CalendarRow, submissionEvents } from './deadlines'
import { dependencies } from './docket'
import { linkedFiles } from './packets'
import { recordsOfficer, retentionReview } from './retention'
import { loadReview, reviewer } from './reviews'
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
      if (recordsOfficer(c, list[i].data.guide?.officer)) {
        const policy = retentionReview(row.data, c.cfg.retention, now)
        if (policy?.ready)
          entries.push({
            id: row.id + '/retention',
            review: row.id,
            to: followPath(row.id, 'Outcome', 'monitor'),
            title: row.data.name,
            sub: 'Records retention review',
            action: 'Review records',
            due: policy.due,
            focus: true,
          })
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
