import { mapLimit } from '../integrations/http'
import { present } from '../integrations/sources'
import { applicable, subjectsFor } from '../shared/applicable'
import { ensure } from '../shared/errors'
import { isAccepted, type Review } from '../shared/review'
import { revKey } from '../shared/source'
import { abetEditions, changeGroup } from '../standards/abet'
import { empty, endpoint } from './context'
import { references, visibleCheck } from './coverage'
import { topicPrompt } from './criteria'
import { contacts, directory } from './directory'
import { reviewKey } from './expectations'
import { reviewer } from './reviews'

const ed = abetEditions.find((e) => e.rules.some((r) => r.impact === changeGroup))
export const impactMethods = {
  changeMonitor: endpoint(empty, async (ctx) => {
    const c = reviewer(ctx)
    ensure(ed, 'Check the current edition.')
    const rules = ed.rules.filter((r) => r.impact === changeGroup)
    const programmes = (await directory(c)).filter(
      (p) =>
        applicable(ed, p.data) &&
        subjectsFor(ed, p.data).rules.some((r) => r.impact === changeGroup),
    )
    const accounts = contacts(c).filter((m) => m.roles.includes('contributor'))
    const rows = await mapLimit(programmes, async (p) => {
      const id = reviewKey(ed, p.id, p.data.campus, ed.cycle)
      const row = await c.store.get<Review>('review', id)
      const scope = subjectsFor(ed, p.data)
      const recommend = [
        p.data.head,
        p.data.owner,
        ...(row?.data.work || []).filter((w) => w.phase !== 'withdrawn').map((w) => w.assigned),
      ].find((id) => accounts.some((m) => m.id === id))
      return {
        row,
        base: {
          id: p.id,
          version: p.version,
          campus: p.data.campus,
          name: p.data.name,
          owner: recommend,
          requirements: scope.rules.map((r) => r.id),
        },
      }
    })
    const access = await present(
      c,
      rows.flatMap((v) => (v.row ? references(v.row.data) : [])),
      true,
    )
    const subjects = rows.map(({ base, row }) => {
      const r = row?.data
      const running = r?.scan && !r.scan.completed
      const checks = rules.map((rule) => {
        const ch = r?.checks.find((ch) => ch.id === rule.id)
        const check =
          r && ch && r.selected.includes(ch.id) ? visibleCheck(r, ch, access) : undefined
        const i = check?.items[0]
        const m =
          i?.options.find(
            (o) =>
              !o.stale &&
              !o.retired &&
              !o.rejected &&
              (i.ready === revKey(o.proof) || i.accepted?.matches.includes(revKey(o.proof))),
          ) || i?.options.find((o) => !o.stale && !o.rejected && !o.retired)
        const enough = !!check && (isAccepted(check.status) || check.matched === check.items.length)
        const incomplete = !!(
          r?.scan?.failed.length ||
          r?.scan?.unchecked ||
          r?.scan?.coverage.some((c) => c.failed)
        )
        const canAsk = !!(
          row &&
          r &&
          !running &&
          !r.replacedBy &&
          !r.filed &&
          i &&
          !i.work &&
          !i.denied &&
          !enough &&
          ((i.status === 'Not found' && !incomplete) ||
            i.status === 'Wrong file' ||
            i.status === 'Unreadable' ||
            (i.status === 'Needs checking' &&
              i.options.every(
                (o) =>
                  o.rejected ||
                  o.retired ||
                  o.stale ||
                  o.reason.startsWith('Check for missing coverage of'),
              )))
        )
        const status = !r
          ? 'Not checked'
          : !check
            ? 'Outside review'
            : check.status === 'Approved'
              ? 'Approved'
              : enough
                ? 'Matched'
                : i?.work
                  ? i.status
                  : running
                    ? 'Checking'
                    : canAsk
                      ? 'Needs evidence'
                      : i?.status === 'Not found' && incomplete
                        ? 'Source unavailable'
                        : check.status
        return {
          key: rule.id,
          enough,
          canAsk,
          guidance: canAsk && i ? topicPrompt(rule, i) : undefined,
          status,
          item: i?.id,
          work: i?.work,
          source: m
            ? {
                title: m.record.title,
                proof: m.proof,
                reason: m.reason,
                location: m.location,
                points: m.points,
              }
            : undefined,
        }
      })
      return {
        ...base,
        review: row?.id,
        revision: row?.version,
        checks,
        scan: r?.scan
          ? {
              completed: !!r.scan.completed,
              mine: r.scan.by === c.actor,
              paused: !!r.scan.paused,
              id: r.scan.id,
            }
          : undefined,
      }
    })
    return { subjects, edition: { id: ed.id, rev: ed.rev, cycle: ed.cycle }, rules, accounts }
  }),
}
