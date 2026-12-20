import { dateOptions } from '../forms/citations'
import { lookup, normalized, type Offering, type Programme } from '../shared/directory'
import { ensure } from '../shared/errors'
import {
  type Assessment,
  accepted,
  type Candidate,
  type Check,
  distinct,
  type Expected,
  isActive,
  type PresentedItem,
  type Review,
  type Trace,
} from '../shared/review'
import { fileLabel, type Ref, revKey, type SourceData } from '../shared/source'
import type { Rule } from '../shared/standards'
import { calendarTitle, checkCalendar } from './calendarChecks'
import { evaluateCredits } from './credits'
import { considers, improvement, interpretAI } from './criteria'
import { currentRules, periodId } from './expectations'

const session = /\b((?:19|20)\d\d)\s*[/–—-]\s*((?:19|20)?\d\d)\b(?!\s*[/–—-]\s*\d)/g
export const sessionMarks = (t: string) =>
  distinct(
    [...t.matchAll(session)]
      .filter((x) => String(Number(x[1]) + 1).endsWith(x[2]))
      .map((m) => periodId(m[0])),
  )
const sameSession = (text: string, s: string) =>
  sessionMarks(text).includes(periodId(s)) || words(text, s)
const term = (s: string) =>
  normalized(s)
    .replace(/\bsemester\b|\bterm\b/g, '')
    .trim()
const ordinals = [
  ['first', '1', 'one', '1st', 'i'],
  ['second', '2', 'two', '2nd', 'ii'],
  ['third', '3', 'three', '3rd', 'iii'],
]
const termId = (s: string) => ordinals.find((g) => g.includes(term(s)))?.[0] || term(s)
const words = (text: string, s: string) =>
  Boolean(lookup(s)) && (' ' + normalized(text) + ' ').includes(' ' + normalized(s) + ' ')
const hasCode = (text: string, c: string) => {
  const code = lookup(c)
  if (!code) return false
  return (
    normalized(text)
      .replace(/(\p{L}) (?=\d)/gu, '$1')
      .split(' ')
      .includes(code) || words(text, c)
  )
}
// Compare only after the source bytes have independently passed the timetable checks.
// An unrelated date or record number is not a course identifier.
export function paperName(o: Offering, title: string) {
  const codes = [o.code, ...o.aliases].filter(Boolean)
  const sessions = sessionMarks(title)
  const prefix = lookup(o.code).match(/^\p{L}+(?=\d)/u)?.[0]
  const named = codes.some((code) => hasCode(title, code))
  const conflicting =
    prefix &&
    [...normalized(title).matchAll(/\b(\p{L}+) *(\d{3,4}[a-z]?)\b/gu)].some(
      ([, dept, number]) => dept === prefix && !codeFits(o, dept + number),
    )
  if (conflicting || (sessions.length === 1 && !sameSession(title, o.session))) return -1
  return Number(named) * 2 + Number(sameSession(title, o.session))
}
const result = (
  result: Assessment['result'],
  reason: string,
  points: string[] = [],
  location = 'Document',
): Assessment => ({ result, reason, points, location })
export type Content = Pick<SourceData, 'document'>
const issue = (s: Content) =>
  result(
    'unreadable',
    s.document.issue || 'The record has no readable text. Request an accessible copy.',
  )
function parseLabels(t: string) {
  const labels: Record<string, string> = {}
  const hits = [
    ...t.matchAll(
      /(?:^|[\s;|])((?:academic )?session|academic year|programme(?: name)?|program(?: name)?|department|course(?: code| title| name| number)?|title|semester|level|term|(?:examination |exam )?date|time(?: allowed)?|duration|instructions|school|faculty|paper code|year of study|candidate number|unit code)\s*[:：=]\s*/gi,
    ),
  ]
  const multiple = new Set<string>()
  const inlineTerms = new Set<string>()
  for (const [index, h] of hits.entries()) {
    const name = normalized(h[1])
    let value = t
      .slice((h.index ?? 0) + h[0].length, hits[index + 1]?.index)
      .split(/[\n\t|;]/, 1)[0]
      .trim()
      .slice(0, 240)
    // Some papers put the code, semester and session on the same line.
    // Only peel off a complete term and session. Never drop a second code.
    if (/^(course code|course number|paper code|unit code)$/.test(name)) {
      const compact = value.match(
        /^(.+?)\s*[/·]\s*((?:first|second|third|1st|2nd|3rd)\s+(?:semester|term))\s*[/·]\s*((?:19|20)\d\d\s*[/–—-]\s*(?:19|20)?\d\d)$/i,
      )
      if (compact && sessionMarks(compact[3]).length === 1) {
        value = compact[1].trim()
        inlineTerms.add(termId(compact[2]))
      }
    }
    if (labels[name] && lookup(value) !== lookup(labels[name])) multiple.add(name)
    if (value && !labels[name]) labels[name] = value
  }
  if (inlineTerms.size) {
    for (const label of [labels.semester, labels.term]) if (label) inlineTerms.add(termId(label))
    if (inlineTerms.size > 1) multiple.add('semester')
    if (!labels.semester && !labels.term) labels.semester = [...inlineTerms][0]
  }
  return { labels, multiple }
}
export function paperDetails(s: Content) {
  const top = s.document.parts.find((t) => t.trim()) || ''
  const header = top.slice(0, 2100)
  const { labels: q, multiple } = parseLabels(header)
  const periods = sessionMarks(header)
  const semester =
    q.semester ||
    q.term ||
    header.match(/\b((?:1st|first|2nd|second|3rd|third))\s+(?:semester|term)\b/i)?.[1] ||
    header.match(/\b(?:semester|term)\s+([123]|one|two|three|first|second|third)\b/i)?.[1]
  const possibleDates = dateOptions(q['examination date'] || q['exam date'] || q.date || '')
  const date = possibleDates.length === 1 ? possibleDates[0] : undefined
  if (possibleDates.length > 1) multiple.add('examination date')
  const title = q['course title'] || q['course name'] || q.title
  const code = q['course code'] || q['course number'] || q['paper code'] || q['unit code']
  const programme = q.programme || q.program || q['programme name'] || q['program name']
  const sessionName =
    q['academic session'] ||
    q.session ||
    q['academic year'] ||
    (periods.length === 1 ? periods[0] : undefined)
  const level = q.level || q['year of study']
  const hasExam =
    /\b(exam(?:ination)?s?|question papers?|examination papers?|exam papers?)\b/i.test(header)
  const assessment =
    /\b(?:questions?|answer|attempt|instructions?|marks|section [abc]|time allowed)\b/i.test(
      header,
    ) || /(?:^|\s)1[.)]\s+[A-Z]/m.test(header)
  const schedule =
    /\b(?:timetable|time table|exam schedule|examination schedule|marking scheme|attendance|sample answers)\b/i.test(
      header,
    )
  return {
    header,
    code,
    programme,
    title,
    session: sessionName,
    semester,
    date,
    level,
    multiple,
    periods,
    hasExam,
    assessment,
    schedule,
    location: 'Page ' + (Math.max(0, s.document.parts.indexOf(top)) + 1) + ' · header',
  }
}
type Paper = ReturnType<typeof paperDetails>
function nameFits(actual: string, names: string[]) {
  return names.some(
    (v) => lookup(v) === lookup(actual) || normalized(actual).startsWith(normalized(v) + ' '),
  )
}
function codeFits(o: Offering, code: string) {
  return [o.code, ...o.aliases].some((c) => lookup(c) === lookup(code))
}
function examTitle(o: Offering) {
  return o.code + ' · ' + o.name + ' · ' + o.session + ' · ' + o.semester
}
export function evaluatePaper(
  s: Content,
  o: Offering,
  p: Programme,
  details = paperDetails(s),
): Assessment {
  if (s.document.issue || !details.header.trim()) return issue(s)
  const { header, code, title, programme, semester, level, date, location } = details
  const facts = [
    code && 'Course code · ' + code,
    title && 'Title · ' + title,
    programme && 'Programme · ' + programme,
    details.session && 'Session · ' + details.session,
    semester && 'Semester · ' + semester,
    date && 'Exam date · ' + date,
    level && 'Level · ' + level,
  ].filter((x): x is string => !!x)
  const wrong = (reason: string) => result('wrong', reason, facts, location)
  const unclear = (reason: string) => result('question', reason, facts, location)
  if (details.schedule)
    return wrong(
      'This appears to be a schedule or answer guide. Choose the question paper for ' +
        examTitle(o) +
        '.',
    )
  if (details.multiple.size || details.periods.length > 1)
    return unclear(
      'The document lists conflicting headers or sessions. Check the original paper and identify the applicable page.',
    )
  if (code && !codeFits(o, code))
    return wrong(
      'The paper is for ' +
        (title ? title + ' (' + code + ')' : code) +
        '. Expected ' +
        o.name +
        ' (' +
        o.code +
        ').',
    )
  if (title && !nameFits(title, [o.name, ...o.aliases]))
    return wrong('The course title is ' + title + '. Expected ' + o.name + '.')
  if (details.session && !sameSession(details.session, o.session))
    return wrong(
      'This paper is from ' +
        details.session +
        '. Provide the ' +
        o.session +
        ' paper for ' +
        o.name +
        '.',
    )
  if (semester && termId(semester) !== termId(o.semester))
    return wrong(
      'The paper is for ' + semester + '. Expected ' + o.semester + ' · ' + o.session + '.',
    )
  if (programme && !nameFits(programme, [p.name, p.code, ...p.aliases]))
    return wrong('The programme on this paper differs from ' + p.name + '.')
  if (level && lookup(level) !== lookup(o.level) && !words(level, o.level))
    return wrong('The paper shows ' + level + '. The timetable specifies ' + o.level + '.')
  if (date && o.date && date !== o.date)
    return wrong(
      'The paper date ' +
        date +
        ' differs from the approved exam date ' +
        o.date +
        '. Check for a rescheduled exam.',
    )
  if (
    /(?:^|\n)\s*(?:(?:status|version)\s*[:-]\s*)?(?:draft|provisional|mock|specimen|practice|sample|not\s+(?:for\s+use|approved))\b(?:\s*(?:copy|version|final.year|exam(?:ination)?|question|paper|only)\b|[ .:-]*(?:\n|$))/im.test(
      header,
    ) ||
    /\b(?:draft|sample|practice|specimen|mock)\s+(?:exam(?:ination)?|question paper)\b/i.test(
      header,
    )
  )
    return unclear(
      'The paper may be provisional or for practice. Verify the final issued paper before accepting it.',
    )
  const missing: string[] = []
  if (!code && ![o.code, ...o.aliases].some((a) => hasCode(header, a))) missing.push('course code')
  if (!title && !words(header, o.name)) missing.push('course title')
  if (!programme && ![p.name, ...p.aliases].some((n) => words(header, n))) missing.push('programme')
  if (!details.session && !sameSession(header, o.session)) missing.push('academic session')
  if (!semester) missing.push('semester')
  if (o.date && !date) missing.push('examination date')
  if (!details.assessment || !details.hasExam) missing.push('question paper contents')
  if (missing.length)
    return unclear(
      'Verify the ' + missing.join(', ') + ' in the original and cite the exact location.',
    )
  return result(
    'match',
    'The course, programme and exam period agree with the approved timetable.',
    facts,
    location,
  )
}
export function relatedPaper(s: SourceData, items: Expected[], q: Paper) {
  const papers = items.filter((i) => i.course)
  // A filename can identify an intended slot, never establish coverage. The header and body have to pass independently.
  const named = papers.filter((i) => {
    const o = i.course as Offering
    return hasCode(s.title, o.code) && sameSession(s.title, o.session)
  })
  const intended = named.filter((i) => {
    const o = i.course as Offering
    return [o.semester, term(o.semester), termId(o.semester)].some((t) => words(s.title, t))
  })
  if (intended.length === 1) return intended[0]
  // An unambiguous annual slot lets us report a misfiled paper even when the
  // filename omits the semester. The document still has to pass evaluatePaper.
  if (named.length === 1 && sessionMarks(s.title).length === 1) return named[0]
  const described = papers.filter((i) => {
    const o = i.course as Offering
    const likelyCode = q.code
      ? codeFits(o, q.code)
      : hasCode(q.header, o.code) || words(q.header, o.name)
    return (
      likelyCode &&
      (!q.session || sameSession(q.session, o.session)) &&
      (!q.semester || termId(q.semester) === termId(o.semester))
    )
  })
  return described.length === 1 ? described[0] : undefined
}
const titleTokens = (s: string) =>
  normalized(s)
    .split(' ')
    .filter(
      (t) =>
        t.length > 3 &&
        ![
          'this',
          'that',
          'with',
          'from',
          'have',
          'their',
          'applicable',
          'list',
          'each',
          'student',
          'course',
          'academic',
          'students',
          'programme',
          'review',
          'evidence',
          'university',
          'document',
          'records',
          'report',
          'proof',
        ].includes(t),
    )
    .slice(0, 14)
const phrases: Partial<Record<Rule['method'], RegExp>> = {
  calendar: calendarTitle,
  staff:
    /\b(?:staff list|staff roster|academic staff|faculty roster|personnel register|list of staff)\b/i,
  curriculum: /\b(?:curriculum|syllabi|syllabus|course outline)\b/i,
  teaching: /\b(?:teaching|class|lecture|course)\s+(?:time-?table|schedule)\b/i,
  credits: /\b(?:credit hours|curriculum (?:table|map)|semester credits?|contact hours)\b/i,
  improvement:
    /\b(?:continuous improvement|intervention|improvement action|reassess(?:ed|ment))\b/i,
}
export function possiblyRelevant(rule: Rule, item: Expected, s: SourceData, p?: Programme) {
  const text = s.title + ' ' + s.document.parts.slice(0, 3).join(' ').slice(0, 11000)
  if (item.kind === 'calendar' && !sameSession(text, item.period)) return false
  if (item.courseCode && !hasCode(text, item.courseCode)) return false
  if (rule.policy)
    return (
      /\b(?:credit map|semester factor|category|semester credit hours)\b/i.test(text) &&
      (!p || [p.code, p.name, ...p.aliases].some((n) => words(text, n)))
    )
  if (rule.impact)
    return Boolean(
      considers(rule, text) && (!p || [p.code, p.name, ...p.aliases].some((n) => words(text, n))),
    )
  if (
    rule.method === 'breakdown' &&
    /\b(?:campus|cohort|location)\b/i.test(text) &&
    /\b(?:retention|completion|progression|results?)\b/i.test(text)
  )
    return true
  if (item.kind === 'baseline')
    return (
      !item.missing && /\b(?:exam|examination)(?:ination)? (?:time-?table|schedule)\b/i.test(text)
    )
  if (phrases[rule.method]?.test(text)) return true
  const hints = distinct(titleTokens(item.title))
  return hints.length > 0 && hints.filter((t) => words(text, t)).length >= Math.min(2, hints.length)
}
export function assess(
  rule: Rule,
  item: Expected,
  s: Content,
  p?: Programme,
  q?: Paper,
): Assessment {
  if (s.document.issue || !s.document.parts.some((x) => x.trim())) return issue(s)
  if (item.course && p) return evaluatePaper(s, item.course, p, q)
  const page = s.document.parts.findIndex(
    (x) =>
      (item.period && sameSession(x, item.period)) ||
      words(x, item.title) ||
      phrases[rule.method]?.test(x),
  )
  const location = 'Part ' + (Math.max(page, 0) + 1)
  const text = s.document.parts.join('\n')
  const points: string[] = []
  if (item.kind === 'calendar') {
    const sessions = sessionMarks(text)
    if (sessions.length && !sameSession(text, item.period))
      return result(
        'wrong',
        'This calendar covers ' + sessions.join(', ') + '. Choose ' + item.period + '.',
        [],
        location,
      )
    if (!sameSession(text, item.period))
      return result(
        'question',
        'The session is unclear. Identify the year and cite the approved calendar.',
        [],
        location,
      )
    return checkCalendar(rule, s.document.parts, item.period, location, sessions.length > 1)
  }
  if (item.kind === 'baseline')
    return result('question', item.target || 'Verify the approved baseline.', [], location)
  const named = p && [p.code, p.name, ...p.aliases].some((n) => words(text, n))
  if (p && rule.policy && item.kind !== 'additional')
    return evaluateCredits(s.document, p, rule.policy)
  if (p && !named && /(?:^|\n)\s*(?:programme|program)(?: name| code)?\s*[:=]\s*\S+/i.test(text))
    return result(
      'wrong',
      'The programme named in the record does not match this review. Check the award or add a verified alias.',
      [],
      location,
    )
  if (item.courseCode) {
    if (!hasCode(text, item.courseCode))
      return result(
        'wrong',
        'The required course code ' +
          item.courseCode +
          ' is missing. Check this record against the approved schedule.',
        [],
        location,
      )
    points.push('Course code · ' + item.courseCode)
    const [session, semester] = item.period.split(' · ')
    if (session && sessionMarks(text).length && !sameSession(text, session))
      return result('wrong', 'The session does not match ' + session + '.', points, location)
    if (session && sameSession(text, session)) points.push('Academic session · ' + session)
    if (semester && words(text, semester)) points.push('Semester · ' + semester)
  }
  const ai = interpretAI(rule, s.document.parts, Boolean(named))
  if (ai && item.kind !== 'additional') return ai
  if (rule.method === 'improvement') return improvement(s.document.parts)
  if (rule.method === 'breakdown') {
    if (!/\b(?:campus|location|unit|cohort|modality|population|disaggregated)\b/i.test(text))
      return result(
        'question',
        'Only aggregate evidence is visible. Supply the required location, population and period breakdowns before approval.',
        points,
        location,
      )
    points.push('A breakdown is mentioned. Verify the required units and cohorts.')
  }
  if (rule.method === 'staff' || rule.method === 'signed') {
    const missing: string[] = []
    for (const [label, re] of [
      ['Status', /status|permanent|full.time|part.time/i],
      ['Rank', /rank|designation/i],
      ['Qualifications', /qualific|degree/i],
      ['Specialisation', /speciali[zs]|discipline/i],
      ['Signature', /signed by|signature|signatory/i],
      ['Stamp', /stamp|seal/i],
    ] as const) {
      if (re.test(text)) points.push(label + ' mentioned')
      else if (rule.method === 'staff' || ['Signature', 'Stamp'].includes(label))
        missing.push(label.toLowerCase())
    }
    if (p && !words(text, p.department)) missing.push('department')
    if (!sessionMarks(text).length && !/\b(?:19|20)\d{2}\b/.test(text))
      missing.push('applicable period')
    return result(
      'question',
      (missing.length ? 'Check ' + missing.join(', ') + '. ' : '') +
        'Inspect the original. Verify the authorised signatory and stamp separately.',
      points,
      location,
    )
  }
  if (p && [p.code, p.name, ...p.aliases].some((n) => words(text, n)))
    points.push('Programme reference · ' + p.name)
  for (const t of rule.checks) if (words(text, t)) points.push(t + ' mentioned')
  return result(
    'question',
    rule.checks.length
      ? 'Confirm each required check and record the source locations.'
      : 'Verify the applicable period, scope and supporting passage before approval.',
    points,
    location,
  )
}

export function makeCandidate(
  s: SourceData,
  assessment: Assessment,
  trace: Trace,
  submittedBy?: string,
  request?: string,
): Candidate {
  return { ...assessment, proof: s.proof, trace, when: Date.now(), submittedBy, request }
}
export function upsertCandidate(item: Expected, next: Candidate) {
  const prior = item.options.find((c) => revKey(c.proof) === revKey(next.proof))
  if (prior && !next.submittedBy && !prior.rejected && !prior.retired) {
    if (!prior.submittedBy && !item.accepted?.matches.includes(revKey(prior.proof))) {
      ensure(
        prior.proof.sha === next.proof.sha,
        'This version has different contents. Check the original record before using it.',
        'changed',
      )
      const trace = next.trace.via === 'Teamwork Graph' ? next.trace : prior.trace
      Object.assign(prior, next, { trace })
    }
    return prior
  }
  if (prior) {
    next.submittedBy ??= prior.submittedBy
    next.request ??= prior.request
    item.options = item.options.filter((c) => c !== prior)
  }
  item.options.unshift(next)
  // Keep all accepted and submitted versions. Decline excess alternatives rather than drop a human decision.
  if (item.options.length > 80) {
    const removable = item.options.findLast(
      (c) =>
        !c.submittedBy &&
        !c.rejected &&
        !c.retired &&
        !item.accepted?.matches.includes(revKey(c.proof)) &&
        c !== next,
    )
    ensure(
      removable,
      'Archive old alternatives or create a linked review before adding more responses.',
    )
    item.options = item.options.filter((c) => c !== removable)
  }
  return next
}
export function identifyDuplicates(check: Check) {
  const index = new Map<string, { id: string; ref: Ref }>()
  for (const item of check.items) {
    if (!['exam', 'calendar'].includes(item.kind)) continue
    for (const c of [...accepted(item), ...item.options]) {
      if (
        c.rejected ||
        c.retired ||
        (c.result !== 'match' && !item.accepted?.matches.includes(revKey(c.proof)))
      )
        continue
      if (!index.has(c.proof.sha)) index.set(c.proof.sha, { id: item.id, ref: c.proof })
    }
  }
  for (const i of check.items)
    for (const c of i.options) {
      const canonical = index.get(c.proof.sha)
      c.duplicateOf = canonical && canonical.id !== i.id ? canonical.ref : undefined
    }
}
export function matchSource(r: Review, s: SourceData, trace: Trace) {
  const paper = paperDetails(s)
  for (const check of currentRules(r)) {
    if (check.exception) continue
    const rule = r.edition.rules.find((x) => x.id === check.id)
    if (!rule) continue
    const intended = rule.method === 'exam' ? relatedPaper(s, check.items, paper) : undefined
    const consider =
      rule.method === 'exam' && intended
        ? [intended]
        : check.items.filter((i) => !i.course && possiblyRelevant(rule, i, s, r.profile))
    for (const item of consider) {
      if (item.accepted?.matches.includes(revKey(s.proof))) continue
      if (
        item.options.some((c) => revKey(c.proof) === revKey(s.proof) && (c.rejected || c.retired))
      )
        continue
      const a = assess(rule, item, s, r.profile, paper)
      upsertCandidate(item, makeCandidate(s, a, trace))
    }
    if (consider.length) identifyDuplicates(check)
  }
}
// A reviewer can supply a batch from the checklist. Only suggest destinations.
// Never reopen a decision, bypass an assignment or use a label as proof.
export function matchUpload(r: Review, s: SourceData) {
  const paper = paperDetails(s)
  const name = normalized(fileLabel(s.title).replace(/\.[^.]+$/, ''))
  const open = currentRules(r).filter((ch) => !ch.exception && !ch.approved)
  const named = open.filter((ch) =>
    ch.items.some((item) => item.kind === 'record' && normalized(item.title) === name),
  )
  const linked: string[] = []
  for (const check of named.length ? named : open) {
    const rule = r.edition.rules.find((x) => x.id === check.id)
    if (!rule) continue
    const target = rule.method === 'exam' ? relatedPaper(s, check.items, paper) : undefined
    for (const item of check.items) {
      if (
        item.accepted ||
        item.missing ||
        item.kind === 'baseline' ||
        r.work.some((w) => isActive(w) && w.items.includes(item.id))
      )
        continue
      if (item.course ? target !== item : !possiblyRelevant(rule, item, s, r.profile)) continue
      const previous = item.options.find((m) => revKey(m.proof) === revKey(s.proof))
      if (previous?.rejected || previous?.retired || previous?.submittedBy) continue
      const result = assess(rule, item, s, r.profile, paper)
      upsertCandidate(item, makeCandidate(s, result, { via: 'Direct' }))
      linked.push(item.id)
    }
    identifyDuplicates(check)
  }
  return linked
}
export function availability(i: PresentedItem) {
  return i.options.filter(
    (c) => !c.rejected && !c.retired && !c.stale && c.result === 'match' && !c.duplicateOf,
  )
}
