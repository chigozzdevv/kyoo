import { z } from 'zod'
import { line } from '../shared/access'
import {
  draftMeta,
  newRule,
  type StandardChanges,
  selectedRules,
  statedCourses,
  verifyCourseScope,
} from '../shared/changes'
import { ensure, Problem } from '../shared/errors'
import { joinThousands, wholeExcerpt } from '../shared/excerpts'
import type { TextFile } from '../shared/source'
import type { Rule } from '../shared/standards'
import { shortId } from './expectations'
import { canAssist, directsModel, supportsNumbers } from './modelInput'

export const suggestion = z.strictObject({
  title: line,
  proof: line,
  definition: z.string().trim().min(8).max(1500),
  applies: line,
  exception: z.string().trim().max(700),
  location: z.number().int().positive(),
  clause: line,
  quote: z.string().trim().min(8).max(1000),
  checks: z.array(line).max(12),
})
export const suggested = z.strictObject({ rules: z.array(suggestion).min(1).max(16) })
export const normalizeQuote = (s: string) =>
  joinThousands(s).normalize('NFKC').replace(/\s+/g, ' ').trim()
export function sourceCites(file: TextFile, rule: Pick<Rule, 'location' | 'quote'>) {
  const text = file.parts[(rule.location || 0) - 1]
  const quote = normalizeQuote(rule.quote || '')
  return !!text && quote.length >= 8 && wholeExcerpt(normalizeQuote(text), quote)
}
export const methodFor = (s: string): Rule['method'] => {
  if (/\bacademic calendars?\b/i.test(s)) return 'calendar'
  if (/\bfinal[- ]year (?:exam|examination|question) papers?\b/i.test(s)) return 'exam'
  if (/\b(?:staff (?:roster|list)|list of staff)\b/i.test(s)) return 'staff'
  if (/\b(?:signed|signature)\b/i.test(s)) return 'signed'
  if (/\b(?:continuous improvement|intervention)\b/i.test(s)) return 'improvement'
  if (/\b(?:syllab\w+|curricul\w+)\b/i.test(s)) return 'curriculum'
  return 'document'
}
function methodAndScope(quote: string) {
  const method = methodFor(quote)
  const course = statedCourses(quote, method)
  return course ? { method, course } : { method }
}
export function verifiedSuggestions(file: TextFile, input: unknown) {
  const out = suggested.safeParse(input)
  if (
    !out.success ||
    out.data.rules.some((r) => {
      const claims = [r.title, r.definition, r.applies, r.exception, r.proof, ...r.checks].join(
        '\n',
      )
      return (
        !sourceCites(file, r) ||
        !canAssist(r.quote) ||
        !canAssist(claims) ||
        !canAssist(r.clause) ||
        !wholeExcerpt(
          normalizeQuote(file.parts[r.location - 1]).toLowerCase(),
          normalizeQuote(r.clause).toLowerCase(),
        ) ||
        !supportsNumbers(r.quote, claims)
      )
    })
  )
    return
  return out.data.rules.map((r, i) => ({
    ...newRule(shortId([i, r.quote])),
    ...r,
    ...methodAndScope(r.quote),
  }))
}
export function extractClauses(file: TextFile) {
  const rules: Rule[] = []
  const seen = new Set<string>()
  let heading = ''
  for (const [part, text] of file.parts.entries()) {
    const lines = text.split(/\n+/)
    for (const [index, raw] of lines.entries()) {
      const quote = raw.trim().slice(0, 1200)
      if (!quote || quote.length < 4) continue
      const header = quote.match(
        /^((?:criterion|item|note|section|standard|appendix|clause|table|schedule|article|requirement)?\s*(?:\(?\d+(?:\.\d+)*\)?[.:-]?|\([a-z]\)|[a-z]\.))\s+(.+)/i,
      )
      const condition =
        /\b(?:must|shall|requires?|should|provide|attach|submit|include|maintain|record|complete|verify|identify|produce|show|evidence of|supply|list of|include|at least)\b/i.test(
          quote,
        )
      const table = quote.includes('\t')
      if (
        !condition &&
        !table &&
        quote.length < 110 &&
        (header || /^([A-Z &/-]{5,}|#{1,5} .+|.{2,70}:)$/.test(quote))
      ) {
        heading = quote
        continue
      }
      if (quote.length < 8 || (!condition && !table && !header) || seen.has(normalizeQuote(quote)))
        continue
      if (directsModel(quote)) continue
      seen.add(normalizeQuote(quote))
      const location = part + 1
      const words = (header?.[2] || quote).replace(/[\t ]+/g, ' ')
      const title = (table ? quote.split('\t')[0] : words.split(/[.;]/)[0]).slice(0, 105)
      const citation =
        header?.[1].trim() ||
        heading ||
        'Part ' + location + ' · ' + (table ? 'table ' : '') + 'line ' + (index + 1)
      rules.push({
        ...newRule(shortId([quote])),
        title: title || 'Requirement ' + (rules.length + 1),
        proof: words.slice(0, 195),
        location,
        clause: citation,
        definition: words.length >= 5 ? words : quote,
        quote,
        applies: 'Confirm the applicable scope',
        exception: /\b(?:except|unless|alternative|exempt)\b/i.test(quote) ? quote : '',
        ...methodAndScope(quote),
      })
      if (rules.length >= 100) return rules
    }
  }
  return rules
}
export function verifyChanges(d: StandardChanges, file: TextFile, publish: boolean) {
  const selected = selectedRules(d)
  const ids = new Set(d.rules.map((r) => r.id))
  ensure(
    ids.size === d.rules.length &&
      selected.length === new Set(d.selected).size &&
      d.selected.length === selected.length &&
      d.verified.every((r) => ids.has(r)),
    'Review the selected clauses. Each check must have its own identifier.',
  )
  for (const r of d.rules) {
    ensure(
      r.source === 'original' && !r.impact && !r.policy,
      'Use the original university standard and an available verification method.',
    )
    if (!selected.includes(r)) continue
    if (publish || d.verified.includes(r.id))
      ensure(
        sourceCites(file, r),
        'Open “' + r.title + '” and cite an exact passage from the selected page or part.',
      )
    if (d.verified.includes(r.id) && d.meta.subject === 'Programme') {
      const conflict = verifyCourseScope(r)
      if (conflict) throw new Problem('Open “' + r.title + '”. ' + conflict)
    }
    if (!publish) continue
    ensure(
      d.verified.includes(r.id) && r.applies !== 'Confirm the applicable scope',
      'Inspect the source and confirm applicability for “' + r.title + '”.',
    )
    ensure(r.checks.length > 0, 'Add at least one review check for “' + r.title + '”.')
    ensure(
      d.meta.subject === 'Programme' ||
        (!r.disciplines?.length && !r.course && !['exam', 'teaching', 'core'].includes(r.method)),
      'Use a programme standard for course or discipline-specific rules.',
    )
    ensure(
      !r.course || !['exam', 'calendar'].includes(r.method),
      'The paper and calendar checks already define their own scope.',
    )
    ensure(r.method !== 'credits', 'Choose a local document check for credit rules.')
    if (r.method === 'exam')
      ensure(
        r.internal || /\b(three|3)\s+(?:academic\s+)?(?:years|sessions)\b/i.test(r.quote || ''),
        'The built-in exam method checks three sessions. Cite that requirement or use a course check with your own periods.',
      )
  }
  if (publish) {
    ensure(
      draftMeta.safeParse(d.meta).success,
      'Complete issuer, short name, jurisdiction, edition, publication date and delivery instructions.',
    )
    ensure(selected.length, 'Select at least one verified check.')
    ensure(
      !['Unknown', 'Confirm publication date'].includes(d.meta.published),
      'Record the publication date shown on the standard or a dated source reference.',
    )
  }
  return selected
}
