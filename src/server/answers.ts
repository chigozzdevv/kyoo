import { z } from 'zod'
import { abetChecks } from '../forms/abetChecks'
import { calculated, validateAnswer } from '../forms/calculate'
import { factCheck, suggestValues, verifyExcerpt } from '../forms/citations'
import { nucChecks } from '../forms/nucChecks'
import { readReturn } from '../forms/returns'
import {
  type Answer,
  answerInput,
  applies,
  type Citation,
  inputColumns,
  type Question,
} from '../forms/schema'
import { answersOf } from '../forms/templates'
import { mapLimit } from '../integrations/http'
import { present, rawSource, readSource, verifyCurrent } from '../integrations/sources'
import { key } from '../shared/access'
import { lookup } from '../shared/directory'
import { ensure, permit } from '../shared/errors'
import { distinct } from '../shared/review'
import { extension, type Proof, revKey } from '../shared/source'
import type { Entry, Sourcing } from '../shared/submission'
import { answerId, answerSet, commitAnswer, getField, matchSubject } from './answerStore'
import { assist } from './assist'
import { mayDecide } from './authority'
import { invalidate } from './binder'
import { type Active, active, endpoint } from './context'
import { stamp } from './decisions'
import { digest } from './journal'
import { canAssist, supportsClaim } from './modelInput'
import { claim, ensureUnchanged, packetInput, writable } from './packets'
import { blankSection, questionnaire } from './questionnaire'
import { reviewer } from './reviews'
import { table } from './timetable'

const read = { id: key, version: z.number().int().positive() }
const field = { ...read, field: key }
const source = z.string().min(1).max(400)
export const answerSource = (docs: Sourcing[], id: string) => {
  const found = docs.find(
    (d) => revKey(d.proof) === id && d.scope !== 'original' && d.scope !== 'authority',
  )
  ensure(found, 'Choose a currently approved source for this version.')
  return found
}
const selectedProofs = (docs: Sourcing[], a: Answer) =>
  distinct(a.citations.map((c) => c.source)).map((k) => answerSource(docs, k).proof)
export async function verifiedPassages(
  c: Active,
  proofs: Proof[],
  citations: Citation[],
  attachment = false,
) {
  ensure(citations.length, 'Link an approved source before approval.')
  ensure(proofs.length <= 20, 'Group the evidence into at most 20 source files for one answer.')
  const values = await mapLimit(
    proofs,
    async (p) => {
      if (attachment) {
        ensure(p.kind === 'file', 'Use an actual document for this attachment.')
        await rawSource(c, p)
        return [revKey(p), [] as string[]] as const
      }
      const s = await readSource(c, p)
      ensure(!s.document.issue, s.document.issue || 'Select an accessible document.')
      return [revKey(p), s.document.parts] as const
    },
    3,
  )
  const lookup = new Map(values)
  let bytes = 0
  return citations.map((cite) => {
    const parts = lookup.get(cite.source)
    permit(parts)
    if (attachment) return ''
    let text = parts[cite.part - 1]
    if (cite.fromLine !== undefined || cite.toLine !== undefined) {
      const lines = text?.split(/\r?\n/)
      ensure(
        lines &&
          cite.fromLine &&
          cite.toLine &&
          cite.fromLine <= cite.toLine &&
          cite.toLine <= lines.length,
        'Choose an existing range of lines.',
      )
      text = lines.slice(cite.fromLine - 1, cite.toLine).join('\n')
    }
    verifyExcerpt(text, cite.excerpt)
    const passage = cite.fromLine ? text : cite.excerpt
    bytes += passage.length
    ensure(bytes <= 2000000, 'Cite a shorter range or split the evidence by section.')
    return passage
  })
}
function parseTable(f: Question, raw: string) {
  const rows = table(raw)
  const headers = inputColumns(f).map((c) => lookup(c.title))
  const start = rows.findIndex((r) =>
    headers.every((h) => r.filter((v) => lookup(v) === h).length === 1),
  )
  ensure(
    start >= 0,
    'Use the input column names shown under this table. Calculated columns are added automatically.',
  )
  const positions = headers.map((h) => rows[start].map(lookup).indexOf(h))
  const result = rows
    .slice(start + 1)
    .filter((r) => r.some((v) => v.trim()))
    .map((r) => positions.map((i) => r[i]?.trim() ?? ''))
  ensure(
    result.length && result.length <= 5000 && JSON.stringify(result).length <= 250000,
    'Choose a table that fits the current import. Use a smaller extract for long text.',
  )
  return result
}
export const answerMethods = {
  previewReturn: endpoint(z.strictObject({ ...read, source }), async (ctx, p) => {
    const c = active(ctx, 'lead', 'reviewer')
    const { packet, info, saved, docs, t } = await claim(c, p)
    writable(info)
    ensure(t?.code === 'NUC/SSF/UG', 'Use a mapped NUC undergraduate form.')
    const d = answerSource(docs, p.source)
    ensure(
      d.scope === 'extra' && d.proof.kind === 'file' && d.proof.size <= 2_000_000,
      'Choose an approved supporting CSV up to 2 MB.',
    )
    const file = await readSource(c, d.proof)
    ensure(
      file.proof.sha === d.proof.sha &&
        extension(file.title) === 'csv' &&
        !file.document.issue &&
        file.document.parts.length === 1,
      'Use the approved, readable CSV version.',
    )
    const candidates = await readReturn(
      t,
      { institution: info.institution, name: saved.data.name, cycle: saved.data.plan.cycle },
      p.source,
      file.document.parts[0],
      answersOf(info),
    )
    const items = candidates.filter(({ field: f }) => {
      const prior = info.entries[f.id]
      if (!prior) return true
      // Only compare drafts wholly sourced from this return and visible to this actor.
      return (
        !prior.approved &&
        c.roles.includes('reviewer') &&
        (!c.cfg.separate || prior.by !== c.actor) &&
        prior.links.length === 1 &&
        prior.links[0] === p.source
      )
    })
    const { entries } = await answerSet(
      c.store,
      packet,
      items.map((i) => i.field.id),
    )
    const rows = items.flatMap(({ field: f, answer }) => {
      const prior = entries[f.id]
      if (prior && (prior.ai || digest(prior.answer) !== digest(answer))) return []
      matchSubject(f, answer, info, saved.data)
      return [{ id: f.id, answer, review: !!prior }]
    })
    await verifyCurrent(c, [d.proof])
    await ensureUnchanged(c, packet)
    return { rows, skipped: candidates.length - rows.length }
  }),
  blankQuestionnaire: endpoint(z.strictObject({ ...read, sheet: key }), async (ctx, p) => {
    const c = reviewer(ctx)
    const { t, info } = await claim(c, p, true)
    const section = t?.sheets.find((s) => s.id === p.sheet)
    ensure(info.blank && t && section, 'Connect the verified template first.')
    const original = await rawSource(c, info.blank, true)
    return blankSection(questionnaire(original.bytesData, t), section)
  }),
  formSheet: endpoint(z.strictObject({ ...read, sheet: key }), async (ctx, p) => {
    const c = reviewer(ctx)
    const { packet, t } = await claim(c, p, true)
    const sheet = t?.sheets.find((s) => s.id === p.sheet)
    ensure(sheet, 'Select a mapped section.')
    const { entries } = await answerSet(c.store, packet, [
      ...sheet.fields.map((f) => f.id),
      ...(sheet.fields.some((f) => f.grid?.indices?.includes(-1)) ? ['programme'] : []),
    ])
    const can = await present(
      c,
      Object.values(entries).flatMap((e) => e.sources),
    )
    for (const [id, e] of Object.entries(entries))
      if (e.sources.some((proof) => !can(proof).record)) delete entries[id]
    return entries
  }),
  formHistory: endpoint(
    z.strictObject({ ...field, before: z.number().int().positive().optional() }),
    async (ctx, p) => {
      const c = reviewer(ctx)
      const { t } = await claim(c, p, true)
      const f = getField(t, p.field)
      const changes = await c.store.history('answer', answerId(p.id, f.id), p.before)
      return changes.map((item) => ({
        ...item,
        by: c.cfg.members.find((m) => m.id === item.by)?.name ?? 'Former member',
      }))
    },
  ),
  formRevision: endpoint(
    z.strictObject({ ...field, revision: z.number().int().positive() }),
    async (ctx, p) => {
      const c = reviewer(ctx)
      const { t } = await claim(c, p, true)
      const f = getField(t, p.field)
      const row = await c.store.require<Entry>('answer', answerId(p.id, f.id), p.revision)
      const can = await present(c, row.data.sources)
      permit(row.data.sources.every((r) => can(r).record))
      return row
    },
  ),
  sourceSuggestions: endpoint(
    z.strictObject({
      ...field,
      sources: z.array(source).min(1).max(8),
      part: z.number().int().positive().optional(),
    }),
    async (ctx, p) => {
      const c = active(ctx, 'lead', 'reviewer')
      const { t, docs } = await claim(c, p)
      const f = getField(t, p.field)
      const rows = await mapLimit(distinct(p.sources), async (source) => {
        const d = answerSource(docs, source)
        const item = await readSource(c, d.proof)
        const parts = item.document.parts
        if (f.kind === 'table') {
          const part = p.part ?? 1
          const input = parts[part - 1] ?? ''
          const rows = parseTable(f, input)
          const citation: Citation = {
            source,
            part,
            location: 'Part ' + part + ' · imported table',
            excerpt: input.slice(0, 180),
            fromLine: 1,
            toLine: input.split(/\r?\n/).length,
            first: 1,
            last: rows.length,
          }
          return { source, rows, citation, options: [] }
        }
        return { source, options: suggestValues(f, parts), issue: item.document.issue }
      })
      await verifyCurrent(
        c,
        p.sources.map((id) => answerSource(docs, id).proof),
      )
      return rows
    },
  ),
  saveAnswer: endpoint(
    z.strictObject({ ...packetInput, field: key, answer: answerInput, approve: z.boolean() }),
    async (ctx, p) => {
      const c = active(ctx, 'lead', 'reviewer')
      const { t, packet, docs, info, saved } = await claim(c, p)
      ensure(t, 'There is no verified form for this edition.')
      writable(info)
      const f = getField(t, p.field)
      const a = p.answer
      ensure(applies(f, answersOf(info)), 'This field is inactive. Check the earlier selection.')
      const proofs = selectedProofs(docs, a)
      const prior = info.entries[f.id]
      let related: Proof[] = []
      if (p.approve) {
        mayDecide(c, c.cfg.separate, prior?.by)
        if (c.cfg.separate) {
          ensure(
            prior,
            'Another reviewer must save this sourced answer before independent approval.',
          )
          const previous = await c.store.require<Entry>(
            'answer',
            answerId(p.id, f.id),
            prior.version,
          )
          ensure(
            digest(previous.data.answer) === digest(a),
            'Save the correction and obtain independent approval.',
          )
        }
        ensure(a.reason.length >= 4, 'Record the basis for approval.')
        const rows = validateAnswer(f, a)
        const dependencies = [...(f.depends ?? []), ...(f.when ? [f.when[0]] : [])]
        for (const id of dependencies)
          ensure(
            info.entries[id]?.approved,
            'Approve ' + getField(t, id).title + ' before this answer.',
          )
        const { entries, answers } = await answerSet(c.store, packet, dependencies)
        related = Object.values(entries).flatMap((e) => e.sources)
        await verifyCurrent(c, related)
        matchSubject(f, a, info, saved.data)
        if (t.code === 'NUC/SSF/UG') {
          if (!a.na) nucChecks(f, rows, answers)
        } else {
          if (!a.na) abetChecks(f, rows, answers, t.code === 'E002')
          if (f.id === 'usedAI' && info.assisted?.length)
            ensure(a.value === 'Yes', 'Acknowledge assisted drafting in this report.')
          if (f.id === 'discipline' && saved.data.edition.rules.some((r) => r.disciplines?.length))
            ensure(!a.na, 'Address each applicable programme criterion.')
        }
        const passages = await verifiedPassages(
          c,
          proofs,
          a.citations,
          f.kind === 'attachment' && !a.na,
        )
        const totals = Object.entries(answers).flatMap(([id, item]) =>
          calculated(getField(t, id), item.rows).flat(),
        )
        factCheck(f, a, passages, totals)
      }
      proofs.push(...related.filter((d) => !proofs.some((proof) => revKey(proof) === revKey(d))))
      await verifyCurrent(c, proofs)
      await ensureUnchanged(c, packet)
      return commitAnswer(
        c.store,
        packet,
        t,
        f,
        p.op,
        a,
        proofs,
        p.approve ? stamp(c.actor, a.reason) : undefined,
      )
    },
  ),
  draftNarrative: endpoint(
    z.strictObject({ ...packetInput, field: key, answer: answerInput, consent: z.literal(true) }),
    async (ctx, p) => {
      const c = active(ctx, 'lead', 'reviewer')
      const { t, packet, docs, info } = await claim(c, p)
      writable(info)
      const f = getField(t, p.field)
      ensure(
        t && f.kind === 'narrative' && applies(f, answersOf(info)) && f.id !== 'disclosure',
        'Select an applicable narrative answer.',
      )
      ensure(
        !p.answer.na && !p.answer.rows.length && !p.answer.value,
        'Start with a blank response. Save any existing wording first.',
      )
      const proofs = selectedProofs(docs, p.answer)
      const text = await verifiedPassages(c, proofs, p.answer.citations)
      ensure(
        text.length <= 8 && text.every((v) => v.length < 3000 && canAssist(v)),
        'Choose up to eight short passages without personal details, links or embedded instructions.',
      )
      const input = text.map((quote, i) => ({ id: i + 1, quote }))
      const check = z.strictObject({
        sentences: z
          .array(
            z.strictObject({
              source: z.number().int().positive(),
              claim: z.string().trim().min(5).max(800),
              quote: z.string().trim().min(4).max(800),
            }),
          )
          .min(1)
          .max(12),
      })
      const proposed = await assist(
        c,
        p.op,
        'answer-2',
        proofs,
        'Summarise only documented observations for the field ' +
          f.title +
          '. Each claim must be supported by a verbatim quote from exactly one numbered source. Preserve amounts, dates, uncertainty, and attribution. Do not infer causality. Return {"sentences":[{"source":1,"claim":"...","quote":"..."}]} or an empty list if unsupported.',
        input,
        (value) => {
          const d = check.safeParse(value)
          if (!d.success) return
          for (const s of d.data.sentences) {
            if (!supportsClaim(text[s.source - 1], s.quote, s.claim)) return
          }
          return d.data.sentences
        },
      )
      ensure(
        proposed,
        'No supported draft was returned. Enter the sourced wording manually or try again later.',
      )
      info.assisted = distinct([...(info.assisted ?? []), f.id])
      invalidate(info, t, ['usedAI'])
      await verifyCurrent(c, proofs)
      const generated = { ...p.answer, value: proposed.map((s) => s.claim).join(' ') }
      factCheck(f, generated, text)
      await ensureUnchanged(c, packet)
      return commitAnswer(c.store, packet, t, f, p.op, generated, proofs, undefined, proposed)
    },
  ),
}
