import { z } from 'zod'
import { readAsset } from '../integrations/assets'
import { createProgrammePage } from '../integrations/setup'
import {
  approvedPage,
  pageRecord,
  present,
  readSource,
  verifyCurrent,
} from '../integrations/sources'
import { key, line } from '../shared/access'
import {
  cleanProgramme,
  type DirectoryRow,
  details,
  lookup,
  offeringKey,
  type Subject,
  type Timetable,
} from '../shared/directory'
import { ensure, permit } from '../shared/errors'
import { ref, revKey } from '../shared/source'
import { type Active, active, empty, endpoint, mutation } from './context'
import { digest } from './journal'
import { offerings } from './timetable'

export async function directory(c: Active) {
  const subjects: Subject[] = []
  let after = ''
  while (true) {
    const records = await c.store.list<DirectoryRow>('programme', after, 75)
    for (const r of records) {
      subjects.push({ id: r.id, version: r.version, data: cleanProgramme(r.data) })
    }
    if (records.length < 75) break
    after = records[records.length - 1].id
  }
  return subjects.sort((a, b) => a.data.name.localeCompare(b.data.name))
}
export function stripProgramme(data: DirectoryRow) {
  const { anchor: _a, ...clean } = cleanProgramme(data)
  return clean
}
export async function programme(c: Active, id: string, version?: number) {
  return c.store.require<DirectoryRow>('programme', id, version)
}
export function contacts(c: Active) {
  return c.cfg.members.filter((m) =>
    m.roles.some((r) => ['lead', 'reviewer', 'officer', 'contributor'].includes(r)),
  )
}
export const programmes = {
  createRegister: endpoint(z.strictObject({ ...mutation, id: key }), async (ctx, p) => {
    const c = active(ctx, 'lead')
    const row = await programme(c, p.id)
    ensure(
      !row.data.anchor && row.version === p.version,
      'Refresh the programme before linking another page.',
      'changed',
    )
    const target = await createProgrammePage(
      c.store,
      c.cfg,
      p.id + '-' + p.version,
      row.data.code,
      row.data.name,
    )
    await c.store.append('programme', p.id, p.version, 'Linked programme register', p.op, {
      ...row.data,
      anchor: target.id,
    })
    return pageRecord(target)
  }),

  directory: endpoint(empty, async (ctx) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer')
    const subjects = (await directory(c)).map((s) => {
      const { anchor: _a, ...data } = s.data
      return { ...s, data }
    })
    return { subjects, members: contacts(c), sessions: c.cfg.sessions, assets: !!c.cfg.assets }
  }),
  programme: endpoint(z.strictObject({ id: key }), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer')
    const row = await programme(c, p.id)
    const references = await present(c, [
      ...row.data.timetables.map((t) => t.proof),
      ...(row.data.directorySource ? [row.data.directorySource.proof] : []),
    ])
    const asset = row.data.asset
      ? await readAsset(c, row.data.asset).catch(() => undefined)
      : undefined
    const authority = row.data.directorySource
    const source = authority && references(authority.proof)
    const anchor = row.data.anchor
      ? await approvedPage(c, row.data.anchor)
          .then(pageRecord)
          .catch(() => undefined)
      : undefined
    const timetables = row.data.timetables.map((t, index) => {
      const state = references(t.proof)
      if (!state.record) return { index }
      return {
        index,
        proof: t.proof,
        record: state.record,
        stale: state.stale,
        rows: t.rows,
        approval: t.approval,
      }
    })
    return {
      id: p.id,
      version: row.version,
      data: stripProgramme(row.data),
      assets: !!c.cfg.assets,
      asset: asset && { ...asset, changed: row.data.assetStamp !== asset.stamp },
      register:
        source?.record && authority
          ? { ...authority, record: source.record, stale: source.stale }
          : undefined,
      anchor,
      hasAnchor: Boolean(row.data.anchor),
      timetables,
      members: contacts(c),
      history: await c.store.history('programme', row.id),
    }
  }),
  saveProgramme: endpoint(
    z.strictObject({
      ...mutation,
      id: key.optional(),
      data: details,
      clearAnchor: z.boolean().optional(),
      assetStamp: z.string().length(64).optional(),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'lead')
      const d = p.data
      ensure(
        lookup(d.name) && lookup(d.code) && lookup(d.campus),
        'Enter a programme code, name and campus.',
      )
      const id = p.id || digest([lookup(d.code), lookup(d.campus)]).slice(0, 32)
      const old = await c.store.get<DirectoryRow>('programme', id)
      ensure(
        (old?.version ?? 0) === p.version,
        p.version
          ? 'This programme changed. Refresh its profile.'
          : 'A programme already exists with this code and campus. Open it from Programmes.',
        'changed',
      )
      if (old)
        ensure(
          lookup(old.data.code) === lookup(d.code) && lookup(old.data.campus) === lookup(d.campus),
          'Programme codes and campuses identify a record. Use aliases for name changes.',
        )
      else permit(!p.id)
      for (const account of [d.head, d.exams, d.owner])
        if (account)
          ensure(
            contacts(c).some((m) => m.id === account),
            'Select an active university contact.',
          )
      if (d.anchor) await approvedPage(c, d.anchor)
      const asset = d.asset ? await readAsset(c, d.asset) : undefined
      if (asset)
        ensure(
          asset.stamp === p.assetStamp,
          'Inspect the current Assets record before saving.',
          'changed',
        )
      const data: DirectoryRow = {
        ...old?.data,
        ...d,
        anchor: p.clearAnchor ? undefined : d.anchor || old?.data.anchor,
        timetables: old?.data.timetables ?? [],
      }
      if (!d.asset) delete data.asset
      data.assetStamp = asset?.stamp
      if (!d.owner) delete data.owner
      if (!d.head) delete data.head
      if (!d.exams) delete data.exams
      await c.store.append(
        'programme',
        id,
        p.version,
        old ? 'Updated programme' : 'Registered programme',
        p.op,
        data,
      )
      return id
    },
  ),
  reviewSchedule: endpoint(z.strictObject({ id: key, source: ref }), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer')
    const row = await programme(c, p.id)
    const s = await readSource(c, p.source)
    const parsed = offerings(s.document, row.data, c.cfg)
    const replacing = row.data.timetables.filter(
      (t) => t.proof.id === s.ref.id && t.proof.kind === s.ref.kind,
    ).length
    return { ...parsed, proof: s.proof, version: row.version, replacing }
  }),
  acceptSchedule: endpoint(
    z.strictObject({
      ...mutation,
      id: key,
      source: ref,
      sha: z.string().length(64),
      reason: line,
      confirmed: z.literal(true),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const row = await programme(c, p.id)
      ensure(
        row.version === p.version,
        'The programme changed. Check its current timetable.',
        'changed',
      )
      const s = await readSource(c, p.source)
      ensure(s.proof.sha === p.sha, 'Verify the changed timetable.', 'changed')
      const rows = offerings(s.document, row.data, c.cfg).rows
      const item: Timetable = {
        proof: s.proof,
        rows,
        approval: { actor: c.actor, at: Date.now(), reason: p.reason },
        sourceTitle: s.title,
      }
      const existing = row.data.timetables.filter(
        (t) => !(t.proof.id === s.ref.id && t.proof.kind === s.ref.kind),
      )
      const used = new Set(existing.flatMap((t) => t.rows.map(offeringKey)))
      ensure(
        !rows.some((r) => used.has(offeringKey(r))),
        'Another timetable covers these exams. Update the original Confluence file or retire the overlapping schedule first.',
      )
      await verifyCurrent(c, [item.proof])
      await c.store.append('programme', p.id, p.version, 'Approved timetable', p.op, {
        ...row.data,
        timetables: [...existing, item],
      })
      return { count: rows.length }
    },
  ),
  retireSchedule: endpoint(
    z.strictObject({ ...mutation, id: key, source: ref, reason: line }),
    async (ctx, p) => {
      const c = active(ctx, 'reviewer')
      const row = await programme(c, p.id)
      const timetables = row.data.timetables.filter((t) => revKey(t.proof) !== revKey(p.source))
      ensure(timetables.length < row.data.timetables.length, 'This schedule was already replaced.')
      await approvedPage(c, p.source.page)
      await c.store.append('programme', p.id, p.version, 'Retired timetable', p.op, {
        ...row.data,
        timetables,
        retirement: { reason: p.reason, source: p.source },
      })
      return true
    },
  ),
}
