import { z } from 'zod'
import { mapped } from '../forms/templates'
import { current, present, readSource, verifyCurrent } from '../integrations/sources'
import { academic, key, today } from '../shared/access'
import { compare, editionDelta, type StandardChanges, standardChanges } from '../shared/changes'
import { changed, ensure, permit } from '../shared/errors'
import { type Proof, ref, refKey, revKey } from '../shared/source'
import type { Edition, Rule } from '../shared/standards'
import { assist } from './assist'
import { builtins, catalogue, editionFor, mayReadEdition, sourcesOf } from './catalogue'
import { type Active, active, empty, endpoint, mutation } from './context'
import { stamp } from './decisions'
import { shortId } from './expectations'
import { extractClauses, sourceCites, verifiedSuggestions, verifyChanges } from './interpret'
import { standardPassages } from './modelInput'
import { academicUser, manyCards, reviews } from './reviews'

type Draft = {
  origin: Proof
  name: string
  base: number
  contents: StandardChanges
  status: 'draft' | 'published' | 'discarded'
  analysed: 'Source' | 'AI' | 'Fallback' | 'Editor'
  retrieved: string
}
const helper =
  'Extract at most 12 normative checks as {"rules":[{"title":"","definition":"","proof":"","applies":"","exception":"","location":1,"clause":"","quote":"","checks":[""]}]}. Each location is the supplied integer part. Each quote must be an exact contiguous passage of 8 to 500 characters from that part. Fill clause with the nearest heading or a short exact phrase from the quote. Provide a definition of at least eight characters. Keep other strings nonempty and below 180 characters, except exception. Checks may be an empty array. Preserve number words and digits exactly as written in the quote. If scope is unclear use "Confirm the applicable scope". A blank exception means none is explicit. No invented tests or numbers.'
const revision = z.number().int().positive()
async function previous(c: Active, ed: Edition) {
  if (ed.private && ed.rev > 1) {
    const prior = await c.store.require<Edition>('edition', ed.id, ed.rev - 1)
    if (mayReadEdition(prior.data, await present(c, sourcesOf(prior.data)))) return prior.data
  } else if (ed.prior) return builtins.find((x) => x.id === ed.prior)
}
async function resolveDraft(c: Active, id: string, version?: number) {
  const row = await c.store.require<Draft>('standard-draft', id)
  ensure(
    row.data.status === 'draft' && (version === undefined || row.version === version),
    changed,
    'changed',
  )
  const record = await current(c, row.data.origin)
  return { row, record }
}
async function startDraft(c: Active, id: string, draft: Draft, op: string) {
  const prior = await c.store.get<Draft>('standard-draft', id)
  if (prior?.data.status === 'draft') {
    await current(c, prior.data.origin)
    return { id, version: prior.version, resumed: true }
  }
  const inserted = await c.store.append(
    'standard-draft',
    id,
    prior?.version || 0,
    'Started a private standard',
    op,
    draft,
  )
  return { id, version: inserted.version, resumed: false }
}
function pairRules(previous: Rule[], incoming: Rule[]) {
  const used = new Set<string>()
  return incoming.map((r) => {
    const find = (t: (x: Rule) => boolean) => {
      const subset = previous.filter((x) => !used.has(x.id) && t(x))
      return subset.length === 1 ? subset[0] : undefined
    }
    const prior =
      find((p) => p.quote === r.quote) ||
      find((p) => p.clause === r.clause) ||
      find((p) => p.title.toLowerCase() === r.title.toLowerCase())
    if (!prior) return r
    used.add(prior.id)
    return r.quote === prior.quote
      ? { ...prior, clause: r.clause, location: r.location }
      : { ...r, id: prior.id }
  })
}
export const standardMethods = {
  standardList: endpoint(empty, async (ctx) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer', 'editor')
    const manage = c.roles.some((r) => ['lead', 'reviewer'].includes(r))
    const [editions, drafts] = await Promise.all([
      academic(c.roles) ? catalogue(c) : Promise.resolve(builtins),
      manage ? c.store.list<Draft>('standard-draft', '', 200) : Promise.resolve([]),
    ])
    const open = drafts.filter((d) => d.data.status === 'draft')
    const access = await present(c, [
      ...open.map((d) => d.data.origin),
      ...editions.flatMap(sourcesOf),
    ])
    return {
      ai: manage && c.cfg.ai,
      editions: editions.map((e) => ({
        id: e.id,
        code: e.code,
        issuer: e.issuer,
        subject: e.subject,
        commission: e.commission,
        level: e.level,
        edition: e.edition,
        private: e.private,
        rev: e.rev,
        count: e.rules.length,
        prior: e.prior,
        stale: sourcesOf(e).some((p) => access(p).stale),
      })),
      drafts: open
        .filter((d) => access(d.data.origin).record)
        .map(({ id, data: d }) => ({
          id,
          rev: d.base + 1,
          name: d.name,
          code: d.contents.meta.code,
          count: d.contents.selected.length,
        })),
    }
  }),
  standardById: endpoint(z.strictObject({ id: key, rev: revision.optional() }), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer', 'officer', 'editor')
    const builtin = builtins.find((e) => e.id === p.id)
    permit(builtin || academic(c.roles))
    const head = builtin || (await c.store.require<Edition>('edition', p.id)).data
    const ed = await editionFor(c, p.id, p.rev || head.rev)
    const prior = await previous(c, ed)
    const can = await present(c, sourcesOf(ed))
    const activeReviews = academic(c.roles)
      ? (await reviews(c, '', 200)).filter(
          (r) => r.data.edition.id === ed.id && r.data.edition.rev === ed.rev,
        )
      : []
    const cards = await manyCards(c, activeReviews)
    const original = builtin && academic(c.roles) ? mapped(ed)?.official : undefined
    const history = ed.private ? await c.store.history('edition', ed.id) : []
    return {
      ed,
      prior,
      latest: head.rev,
      history,
      activeReviews: cards,
      templateSource:
        original && ed.sources.find((s) => s.sha === original.sha && s.url === original.url)?.id,
      stale: sourcesOf(ed).some((p) => can(p).stale),
    }
  }),
  importStandard: endpoint(
    z.strictObject({ prior: key.optional(), source: ref, ai: z.boolean(), op: z.uuid() }),
    async (ctx, p) => {
      const c = academicUser(ctx)
      ensure(
        p.source.kind !== 'jira' && c.cfg.spaces.includes(p.source.space),
        'Choose a document in a connected Confluence space.',
      )
      const s = await readSource(c, p.source)
      ensure(!s.document.issue, s.document.issue || 'Select a searchable source.')
      const id = p.prior || shortId(['private', refKey(p.source)])
      const old = (await c.store.get<Edition>('edition', id))?.data
      if (old) {
        permit(mayReadEdition(old, await present(c, sourcesOf(old))))
        ensure(p.prior, 'That standard already exists. Open its current version to update it.')
      } else ensure(!p.prior, 'Open a university standard before revising it.')
      // Check before reading passages into a paid call. startDraft checks again at commit.
      const existing = await c.store.get<Draft>('standard-draft', id)
      if (existing?.data.status === 'draft') {
        await current(c, existing.data.origin)
        return { id, version: existing.version, resumed: true }
      }
      const meta: StandardChanges['meta'] = old
        ? {
            code: old.code,
            issuer: old.issuer,
            jurisdiction: old.jurisdiction,
            subject: old.subject,
            cycle: old.cycle,
            commission: old.commission,
            edition: old.edition,
            level: old.level as StandardChanges['meta']['level'],
            published: old.sources[0].published,
            effective: old.effective || '',
            channel: old.channel,
            notes: old.notes || '',
          }
        : {
            code: '',
            issuer: '',
            jurisdiction: '',
            commission: '',
            subject: 'Programme',
            level: 'All',
            edition: '',
            published: '',
            effective: '',
            cycle: '',
            channel: 'University evidence index',
            notes: '',
          }
      const source = extractClauses(s.document)
      const batch = p.ai && c.cfg.ai ? standardPassages(s.document.parts) : undefined
      const model = batch
        ? await assist(c, p.op, 'rules-v2', [s.proof], helper, batch, (v) =>
            verifiedSuggestions({ parts: batch.map((x) => x.text) }, v),
          )
        : undefined
      const proposal = model || source
      const rules = old ? pairRules(old.rules, proposal) : proposal
      await verifyCurrent(c, [s.proof])
      return startDraft(
        c,
        id,
        {
          origin: s.proof,
          name: s.title,
          base: old?.rev || 0,
          status: 'draft',
          analysed: model ? 'AI' : p.ai ? 'Fallback' : 'Source',
          retrieved: today('UTC'),
          contents: { rules, selected: rules.map((r) => r.id), verified: [], meta },
        },
        p.op,
      )
    },
  ),
  editStandard: endpoint(
    z.strictObject({ id: key, rev: revision, op: z.uuid() }),
    async (ctx, p) => {
      const c = academicUser(ctx)
      const ed = await editionFor(c, p.id, p.rev)
      ensure(ed.private, 'Use a university standard to add local checks.')
      ensure((await c.store.require('edition', p.id)).version === p.rev, changed, 'changed')
      const origin = ed.sources[0].proof
      ensure(origin, 'A saved source is required.')
      await verifyCurrent(c, [origin])
      const rules = ed.rules,
        keys = rules.map((r) => r.id)
      return startDraft(
        c,
        p.id,
        {
          origin,
          name: ed.sources[0].name,
          base: ed.rev,
          status: 'draft',
          analysed: 'Editor',
          retrieved: ed.sources[0].retrieved,
          contents: {
            rules,
            selected: keys,
            verified: keys,
            meta: {
              code: ed.code,
              issuer: ed.issuer,
              jurisdiction: ed.jurisdiction,
              subject: ed.subject,
              cycle: ed.cycle,
              commission: ed.commission,
              edition: ed.edition,
              level: ed.level as StandardChanges['meta']['level'],
              published: ed.sources[0].published,
              effective: ed.effective || '',
              channel: ed.channel,
              notes: ed.notes || '',
            },
          },
        },
        p.op,
      )
    },
  ),
  draftStandard: endpoint(z.strictObject({ id: key }), async (ctx, p) => {
    const c = academicUser(ctx)
    const { row, record } = await resolveDraft(c, p.id)
    const prior = row.data.base ? await editionFor(c, p.id, row.data.base) : undefined
    return {
      id: p.id,
      version: row.version,
      draft: row.data,
      prior,
      stale: revKey(row.data.origin) !== revKey(record.ref),
    }
  }),
  discardStandard: endpoint(z.strictObject({ id: key, ...mutation }), async (ctx, p) => {
    const c = academicUser(ctx)
    const { row } = await resolveDraft(c, p.id, p.version)
    await c.store.append('standard-draft', p.id, p.version, 'Discarded draft', p.op, {
      ...row.data,
      status: 'discarded',
    })
    return true
  }),
  saveStandard: endpoint(
    z.strictObject({
      id: key,
      ...mutation,
      contents: standardChanges,
      publish: z.boolean(),
      authority: z.boolean(),
    }),
    async (ctx, p) => {
      const c = p.publish ? active(ctx, 'reviewer') : academicUser(ctx)
      const { row } = await resolveDraft(c, p.id, p.version)
      const d = row.data,
        changes = p.contents
      const s = await readSource(c, d.origin)
      ensure(
        !s.document.issue && s.proof.sha === d.origin.sha,
        'Select an accessible version of the standard and retry.',
      )
      const rules = verifyChanges(changes, s.document, p.publish)
      ensure(
        !builtins.some((ed) => ed.code.toLowerCase() === changes.meta.code.toLowerCase()),
        'Give this private standard a distinct short name. Keep the public accreditor as the issuer.',
      )
      const draft = { ...d, contents: changes }
      if (!p.publish) {
        await c.store.append('standard-draft', p.id, p.version, 'Updated draft checks', p.op, draft)
        return { id: p.id, version: p.version + 1, published: false }
      }
      ensure(
        p.authority,
        'Confirm the applicable authority, dates, exceptions and any internal additions.',
      )
      const before = d.base ? await editionFor(c, p.id, d.base) : undefined
      const { published, ...identity } = changes.meta
      const ed: Edition = {
        ...identity,
        private: true,
        id: p.id,
        rev: d.base + 1,
        series: p.id,
        status: 'approved',
        rules,
        reviewedAt: Date.now(),
        approver: stamp(
          c.actor,
          'Reviewed the authority, applicability, tests, citations and scope',
        ),
        sources: [
          {
            id: 'original',
            name: d.name,
            edition: identity.edition,
            proof: d.origin,
            published,
            retrieved: d.retrieved,
            sha: d.origin.sha,
          },
        ],
      }
      const diff = compare(before?.rules || [], rules)
      const meta = editionDelta(before, ed)
      ensure(
        !before ||
          diff.length ||
          meta.length ||
          before.sources[0].sha !== d.origin.sha ||
          before.sources[0].published !== published ||
          before.notes !== ed.notes,
        'The same checks and source are already approved.',
      )
      ed.changes = diff.length + ' changed checks' + (meta.length ? ' · ' + meta.join(' · ') : '')
      ensure(
        rules.every((r) => sourceCites(s.document, r)),
        changed,
      )
      await verifyCurrent(c, [d.origin])
      await c.store.together([
        {
          kind: 'edition',
          id: p.id,
          expected: d.base,
          action: 'Approved university standard',
          op: p.op,
          data: ed,
        },
        {
          kind: 'standard-draft',
          id: p.id,
          expected: p.version,
          action: 'Published standard',
          op: p.op,
          data: { ...draft, status: 'published' },
        },
      ])
      return { id: p.id, version: ed.rev, published: true }
    },
  ),
}
