import type { Discipline, Programme } from './directory'
import type { Edition, Rule } from './standards'
export type Scope = Pick<Programme, 'disciplines' | 'level' | 'name'>
export function programmeAreas(p: Scope) {
  const set = new Set<Discipline>(p.disciplines || [])
  const s = p.name.toLowerCase()
  if (/\bcomputer science\b/.test(s)) set.add('Computer science')
  if (/\b(?:artificial intelligence|machine learning|ai|ml)\b/.test(s))
    set.add('AI and machine learning')
  if (
    /\b(?:cyber ?security|cyber operations|computer security|information assurance|information security|computer forensics)\b/.test(
      s,
    )
  )
    set.add('Cybersecurity')
  if (/\bmechanical\b/.test(s) && /\bengineering\b/.test(s)) set.add('Mechanical engineering')
  if (set.has('Mechanical engineering') || /\bengineering\b/.test(s)) set.add('Engineering')
  if (
    ['Computer science', 'AI and machine learning', 'Cybersecurity'].some((t) =>
      set.has(t as Discipline),
    ) ||
    /\bcomputing\b/.test(s)
  )
    set.add('Computing')
  return set
}
export function applicable(ed: Edition, p: Scope) {
  if (ed.subject !== 'Programme' || (ed.level && ed.level !== 'All' && ed.level !== p.level))
    return false
  const set = programmeAreas(p)
  return (
    (!ed.track || set.has(ed.track === 'CAC' ? 'Computing' : 'Engineering')) &&
    ed.rules.some((rule) => !rule.disciplines?.length || rule.disciplines.some((t) => set.has(t)))
  )
}
export function subjectsFor(ed: Edition, p?: Scope): Edition {
  if (!p) return ed
  const set = programmeAreas(p)
  const rules = ed.rules.filter(
    (rule) => !rule.disciplines?.length || rule.disciplines.some((t) => set.has(t)),
  )
  const used = new Set(rules.map((r) => r.source))
  return {
    ...ed,
    rules,
    sources: ed.sources.filter((s) => used.has(s.id) || !ed.rules.some((r) => r.source === s.id)),
  }
}
export function criterionChanged(a: Rule, b: Rule) {
  const clauses = (r: Rule) => [
    r.definition,
    r.applies,
    r.exception,
    r.checks,
    r.proof,
    r.method,
    r.internal,
    r.disciplines,
    r.course,
    r.policy,
  ]
  return JSON.stringify(clauses(a)) !== JSON.stringify(clauses(b))
}
