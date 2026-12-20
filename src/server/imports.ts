import { z } from 'zod'
import { readAsset } from '../integrations/assets'
import { mapLimit } from '../integrations/http'
import { readSource, verifyCurrent } from '../integrations/sources'
import { key, numeric } from '../shared/access'
import { cleanProgramme, type DirectoryRow } from '../shared/directory'
import { changed, ensure } from '../shared/errors'
import { ref } from '../shared/source'
import { active, endpoint } from './context'
import { stamp } from './decisions'
import { contacts } from './directory'
import { applyRegister, directoryRows } from './register'

const prepare = z.strictObject({ source: ref })
const apply = prepare.extend({
  sha: z.string().length(64),
  op: z.uuid(),
  confirmed: z.literal(true),
  selected: z
    .array(z.strictObject({ id: key, version: z.number().int().nonnegative() }))
    .min(1)
    .max(20),
})
export const importMethods = {
  assetInfo: endpoint(z.strictObject({ id: numeric }), async (ctx, p) =>
    readAsset(active(ctx, 'lead', 'reviewer', 'officer'), p.id),
  ),
  previewDirectory: endpoint(prepare, async (ctx, p) => {
    const c = active(ctx, 'lead')
    const s = await readSource(c, p.source)
    const entries = directoryRows(s.document, contacts(c))
    const rows = await mapLimit(entries, async (e) => {
      const old = await c.store.get<DirectoryRow>('programme', e.id)
      const current = old ? cleanProgramme(old.data) : undefined
      const next = applyRegister(current, e.data)
      const delta = (Object.keys(e.data) as Array<keyof typeof e.data>).filter(
        (key) => JSON.stringify(next[key]) !== JSON.stringify(current?.[key]),
      )
      const { anchor: _a, ...data } = next
      const before = current ? Object.fromEntries(delta.map((k) => [k, current[k]])) : undefined
      return { id: e.id, location: e.location, data, delta, before, version: old?.version || 0 }
    })
    await verifyCurrent(c, [s.proof])
    return { sha: s.proof.sha, rows, people: contacts(c) }
  }),
  applyDirectory: endpoint(apply, async (ctx, p) => {
    const c = active(ctx, 'lead')
    ensure(
      new Set(p.selected.map((r) => r.id)).size === p.selected.length,
      'Select each programme once.',
    )
    const s = await readSource(c, p.source)
    ensure(p.sha === s.proof.sha, changed, 'changed')
    const entries = directoryRows(s.document, contacts(c))
    const changes = await mapLimit(p.selected, async (choice) => {
      const entry = entries.find((e) => e.id === choice.id)
      ensure(entry, changed, 'changed')
      const old = await c.store.get<DirectoryRow>('programme', entry.id)
      ensure(
        (old?.version || 0) === choice.version,
        'A selected programme changed. Preview the directory again.',
        'changed',
      )
      const profile = applyRegister(old ? cleanProgramme(old.data) : undefined, entry.data)
      const asset = profile.asset ? await readAsset(c, profile.asset) : undefined
      const data: DirectoryRow = {
        ...old?.data,
        ...profile,
        timetables: old?.data.timetables || [],
        directorySource: {
          proof: s.proof,
          location: entry.location,
          by: stamp(c.actor, 'Verified approved directory source and updated fields'),
        },
        assetStamp: asset?.stamp,
      }
      return {
        kind: 'programme',
        id: entry.id,
        expected: choice.version,
        action: 'Confirmed directory record',
        op: p.op,
        data,
      }
    })
    await verifyCurrent(c, [s.proof])
    const first = changes[0]
    if (changes.length === 1)
      await c.store.append(first.kind, first.id, first.expected, first.action, first.op, first.data)
    else await c.store.together(changes)
    return { count: changes.length }
  }),
}
