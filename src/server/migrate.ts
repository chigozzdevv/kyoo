import { z } from 'zod'
import { present, verifyCurrent } from '../integrations/sources'
import { key, line } from '../shared/access'
import { applicable, subjectsFor } from '../shared/applicable'
import type { DirectoryRow } from '../shared/directory'
import { ensure } from '../shared/errors'
import { explanation, type Review } from '../shared/review'
import { catalogue, mayReadEdition, sourcesOf } from './catalogue'
import { type Active, active, endpoint } from './context'
import { acceptedProofs, references } from './coverage'
import { reviewKey } from './expectations'
import { linkedProgramme, loadReview, modify, reviewer, reviewInput } from './reviews'
import { migrate, successor } from './revision'
import { startSearch } from './searchPlan'

async function targets(c: Active, r: Review, p?: DirectoryRow) {
  const all = await catalogue(c)
  return all.filter((e) => successor(r.edition, e) && (!p || applicable(e, p)))
}
export const migrationMethods = {
  migrationChoices: endpoint(z.strictObject({ id: key }), async (ctx, input) => {
    const c = reviewer(ctx)
    const r = (await loadReview(c, input.id)).data
    ensure(
      mayReadEdition(r.edition, await present(c, sourcesOf(r.edition))),
      'Restore access to the source standard.',
    )
    const q = await linkedProgramme(c, r)
    const options = await targets(c, r, q?.data)
    return options.map((e) => subjectsFor(e, q?.data))
  }),
  migrateReview: endpoint(
    z.strictObject({
      ...reviewInput,
      edition: key,
      revision: z.number().int().positive(),
      cycle: line,
      reason: explanation,
      verified: z.literal(true),
    }),
    async (ctx, input) => {
      const c = active(ctx, 'lead')
      const row = await modify(c, input)
      const r = row.data
      const q = await linkedProgramme(c, r)
      const options = await targets(c, r, q?.data)
      const e = options.find((ed) => ed.id === input.edition && ed.rev === input.revision)
      ensure(
        e && (!e.cycle || e.cycle === input.cycle),
        'Confirm the applicable edition and cycle.',
      )
      ensure(
        !q || q.data.campus === r.campus,
        'Resolve the campus difference on the programme profile.',
      )
      const id = reviewKey(e, r.programme, r.campus, input.cycle)
      ensure(
        id !== row.id && !(await c.store.get('review', id)),
        'The target review already exists. Open it from Checklists instead of merging decisions.',
      )
      const can = await present(c, references(r), true)
      const next = migrate(
        r,
        { id: row.id, version: row.version, reason: input.reason },
        e,
        input.cycle,
        c.actor,
        can,
        q?.data,
      )
      next.programmeVersion = q?.version
      next.scan = startSearch(c, next, q?.data)
      await verifyCurrent(c, acceptedProofs(next))
      await c.store.together([
        {
          kind: 'review',
          id: row.id,
          expected: row.version,
          action: 'Linked newer review',
          op: input.op,
          data: { ...r, replacedBy: id },
        },
        {
          kind: 'review',
          id,
          expected: 0,
          action: 'Revised against approved edition',
          op: input.op,
          data: next,
        },
      ])
      return { id }
    },
  ),
}
