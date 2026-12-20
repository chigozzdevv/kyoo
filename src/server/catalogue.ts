import { current, present } from '../integrations/sources'
import { ensure } from '../shared/errors'
import { refKey, sameRevision } from '../shared/source'
import type { Edition } from '../shared/standards'
import { abetEditions } from '../standards/abet'
import { institutionalEditions } from '../standards/institutional'
import { nuc } from '../standards/nuc'
import type { Active } from './context'
import type { Access } from './coverage'

export const builtins: Edition[] = [nuc, ...abetEditions, ...institutionalEditions]
export const sourcesOf = (e: Edition) => e.sources.flatMap((s) => (s.proof ? [s.proof] : []))
export const mayReadEdition = (ed: Edition, can: Access) =>
  sourcesOf(ed).every((s) => can(s).record)
// A failed collection lookup can hide the private edition even though the
// actor still has direct access. Retry each required anchor with live ACLs.
export async function requireEdition(c: Active, ed: Edition, can: Access): Promise<Access> {
  if (mayReadEdition(ed, can)) return can
  const restored = new Map<string, Awaited<ReturnType<typeof current>>>()
  for (const ref of sourcesOf(ed)) {
    if (!can(ref).record) {
      const record = await current(c, ref)
      ensure(
        refKey(record.ref) === refKey(ref),
        'Check permission on the original standard.',
        'access',
      )
      restored.set(refKey(ref), record)
    }
  }
  return (ref) => {
    const record = restored.get(refKey(ref))
    return record ? { record, stale: !sameRevision(record.ref, ref) } : can(ref)
  }
}
export async function catalogue(c: Active) {
  const docs = await c.store.list<Edition>('edition', '', 200)
  const access = await present(
    c,
    docs.flatMap((d) => sourcesOf(d.data)),
  )
  return [...builtins, ...docs.filter((d) => mayReadEdition(d.data, access)).map((d) => d.data)]
}
export async function editionFor(c: Active, id: string, revision: number) {
  const edition =
    builtins.find((x) => x.id === id && x.rev === revision) ??
    (await c.store.get<Edition>('edition', id, revision))?.data
  ensure(
    edition && edition.rev === revision && edition.status === 'approved',
    'Choose an approved edition and rule revision.',
  )
  const can = await present(c, sourcesOf(edition))
  ensure(mayReadEdition(edition, can), 'Request access to the source standard.', 'access')
  return edition
}
