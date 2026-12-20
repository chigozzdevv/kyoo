import { z } from 'zod'
import { key, line } from './access'
import { type Edition, type Rule, rule } from './standards'
export const draftMeta = z.strictObject({
  code: line.max(32),
  issuer: line,
  jurisdiction: line,
  commission: z.string().trim().max(150),
  level: z.enum(['Undergraduate', 'Master’s', 'Doctoral', 'Other', 'All']),
  subject: z.enum(['Programme', 'Institution']),
  cycle: z.string().trim().max(100),
  edition: line,
  published: line.max(40),
  effective: z.union([z.iso.date(), z.literal('')]),
  channel: line,
  notes: z.string().trim().max(2400),
})
export const standardChanges = z.strictObject({
  meta: draftMeta.extend({
    code: z.string().trim().max(32),
    issuer: z.string().trim().max(200),
    jurisdiction: z.string().trim().max(200),
    edition: z.string().trim().max(200),
    published: z.string().trim().max(40),
    channel: z.string().trim().max(200),
  }),
  rules: z.array(rule).max(180),
  selected: z.array(key).max(180),
  verified: z.array(key).max(180),
})
export type StandardChanges = z.infer<typeof standardChanges>
export type DraftMeta = StandardChanges['meta']
export type Difference =
  'Added' | 'Removed' | 'Wording' | 'Limit' | 'Exception' | 'Applicability' | 'Test' | 'Template'
export type Change = { id: string; kinds: Difference[]; before?: Rule; after?: Rule }
const norm = (text?: string) =>
  text?.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim() || ''
const values = (v?: unknown[]) => JSON.stringify((v || []).map(String).map(norm).sort())
const numbers = (x: Rule) =>
  [x.definition, ...x.checks, x.proof]
    .join(' ')
    .match(/(?:[<>≤≥]=?\s*)?[-+]?\d+(?:[.,]\d+)?\s*%?/g)
    ?.map((s) => s.trim())
    .sort()
    .join(' ') || ''
export function compare(old: Rule[], next: Rule[]): Change[] {
  const result: Change[] = []
  for (const id of new Set([...next, ...old].map((x) => x.id))) {
    const a = old.find((x) => x.id === id),
      b = next.find((x) => x.id === id)
    const kinds: Difference[] = []
    if (!a) kinds.push('Added')
    else if (!b) kinds.push('Removed')
    else {
      if (a.policy?.minimum !== b.policy?.minimum || numbers(a) !== numbers(b)) kinds.push('Limit')
      if (norm(a.exception) !== norm(b.exception)) kinds.push('Exception')
      if (
        norm(a.applies) !== norm(b.applies) ||
        a.course !== b.course ||
        values(a.disciplines) !== values(b.disciplines)
      )
        kinds.push('Applicability')
      if (
        a.method !== b.method ||
        a.policy?.category !== b.policy?.category ||
        values(a.checks) !== values(b.checks) ||
        norm(a.proof) !== norm(b.proof) ||
        !!a.internal !== !!b.internal
      )
        kinds.push('Test')
      if (norm(a.mapping) !== norm(b.mapping) || a.delivery !== b.delivery) kinds.push('Template')
      if (
        norm(a.definition) !== norm(b.definition) ||
        norm(a.title) !== norm(b.title) ||
        norm(a.quote) !== norm(b.quote)
      )
        kinds.push('Wording')
    }
    if (kinds.length) result.push({ id, kinds, before: a, after: b })
  }
  return result
}
export function editionDelta(old: Edition | undefined, next: Edition) {
  const result: string[] = []
  if (old) {
    if (
      old.edition !== next.edition ||
      old.cycle !== next.cycle ||
      old.effective !== next.effective ||
      old.cohort !== next.cohort
    )
      result.push('Edition and effective dates')
    if (
      old.subject !== next.subject ||
      old.level !== next.level ||
      old.commission !== next.commission
    )
      result.push('Applicability')
    if (old.template !== next.template || old.channel !== next.channel)
      result.push('Submission instructions')
    if (
      old.issuer !== next.issuer ||
      old.jurisdiction !== next.jurisdiction ||
      old.code !== next.code
    )
      result.push('Issuing authority')
  }
  return result
}
export function selectedRules(d: StandardChanges) {
  return d.rules.filter((r) => d.selected.includes(r.id))
}
export const courseLabels = {
  all: 'All courses',
  final: 'Final year only',
  core: 'Core courses only',
} as const

// Only a direct statement in the quoted source can suggest an offering scope.
// A model's interpretation never decides how many records a reviewer must check.
export function statedCourses(quote: string, method: Rule['method']): Rule['course'] {
  if (method === 'calendar' || method === 'exam') return
  const text = quote.normalize('NFKC').replace(/\s+/g, ' ')
  if (
    /\b(?:not|never|no|without|except\w*|unless|sample\w*|alternative\w*|exempt\w*|selected|if|or)\b/i.test(
      text,
    )
  )
    return
  const explicit = [
    ...text.matchAll(/\b(?:each|every|per|all)\s+(?:(core|final[- ]year)\s+)?courses?\b/gi),
  ]
  if (
    explicit.length !== 1 ||
    /\band (?:the )?(?:electives?|(?:optional|core|final[- ]year) courses?)\b/i.test(text)
  )
    return
  const word = explicit[0][1]?.toLowerCase()
  return !word ? 'all' : word === 'core' ? 'core' : 'final'
}

export function verifyCourseScope(r: Rule) {
  const scope = statedCourses(r.quote || '', r.method)
  if (!scope || scope === r.course || r.exception.trim().length >= 8) return
  return (
    'The source indicates “' +
    courseLabels[scope] +
    '”. Select that course scope or describe the applicable exception.'
  )
}

export function newRule(id: string): Rule {
  return {
    source: 'original',
    id,
    title: '',
    proof: '',
    clause: '',
    applies: '',
    definition: '',
    quote: '',
    location: 1,
    checks: [],
    method: 'document',
    delivery: 'index',
    mapping: '',
    exception: '',
  }
}
