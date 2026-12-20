import {
  type DirectoryRow,
  lookup,
  normalized,
  type Offering,
  offeringKey,
  periodLabel,
} from '../shared/directory'
import { ensure } from '../shared/errors'
import {
  type Check,
  distinct,
  type Expected,
  examAlternative,
  type Planning,
  type Review,
} from '../shared/review'
import { type Proof, revKey } from '../shared/source'
import type { Edition, Rule } from '../shared/standards'
import { digest } from './journal'

export const shortId = (parts: unknown) => digest(parts).slice(0, 32)
export const periodId = (s: string) => {
  const q = normalized(s).match(/^((?:19|20)\d\d) (\d\d|\d\d\d\d)$/)
  if (q && String(Number(q[1]) + 1).endsWith(q[2])) return q[1] + '/' + (Number(q[1]) + 1)
  return lookup(s)
}
export function knownSessions(p?: DirectoryRow) {
  const periods = new Map<string, string>()
  for (const t of p?.timetables ?? [])
    for (const r of t.rows) periods.set(periodId(r.session), r.session)
  return [...periods.values()].sort((a, b) =>
    periodId(a).localeCompare(periodId(b), 'en', { numeric: true }),
  )
}
export function validatePeriods(list: string[], label: string) {
  ensure(
    list.every((s) => lookup(s)) && distinct(list.map(periodId)).length === list.length,
    'Use distinct academic sessions for ' + label + '.',
  )
}
export function validateScope(ed: Edition, selected: string[], reason: string) {
  ensure(selected.length, 'Keep at least one requirement in this review.')
  ensure(
    new Set(selected).size === selected.length &&
      selected.every((k) => ed.rules.some((r) => r.id === k)),
    'The set of requirements changed. Review scope again.',
  )
  if (selected.length !== ed.rules.length)
    ensure(reason.trim().length >= 4, 'Give the reason for the partial review.')
}
export function checkPlan(plan: Planning) {
  validatePeriods(plan.examSessions, 'examination papers')
  validatePeriods(plan.calendarSessions, 'calendars')
  ensure(
    !plan.confirmed || (plan.notice && plan.visit),
    'Attach an official notice and enter the confirmed visit date.',
  )
  ensure(
    plan.milestones.every((m) => m.name && m.due),
    'Enter both a date and an activity for every milestone.',
  )
}
export function reviewKey(
  edition: Edition,
  programme: string | undefined,
  campus: string,
  cycle: string,
) {
  return shortId([
    programme || 'institution',
    lookup(campus),
    edition.id,
    edition.rev,
    lookup(cycle),
  ])
}
export function expected(
  rule: Rule,
  title: string,
  period = '',
  kind: Expected['kind'] = 'record',
  code = title,
): Expected {
  return {
    id: shortId([rule.id, kind, periodId(period), lookup(code)]),
    title,
    period,
    kind,
    options: [],
  }
}
export function expectedPapers(rule: Rule, p: DirectoryRow | undefined, plan: Planning) {
  const baseline = (reason: string, period = '', missing?: string): Expected => ({
    ...expected(rule, 'Approved exam timetable', period, 'baseline'),
    target: reason,
    missing,
  })
  if (!p)
    return [
      baseline(
        'Identify the programme and its approved schedule.',
        '',
        'Select a programme before reviewing examination papers.',
      ),
    ]
  if (p.graduated === 'Unknown')
    return [
      baseline(
        'Confirm whether the programme has graduated students.',
        '',
        'Set graduation status on the programme profile.',
      ),
    ]
  const alternate = p.graduated === 'No'
  const selected = plan.examSessions
  if (alternate && (!selected.length || plan.periodReason.trim().length < 4))
    return [baseline(examAlternative, '', examAlternative)]
  if (!alternate && selected.length > 3)
    return [
      baseline(
        'Select the three applicable sessions.',
        '',
        'Specify the last three applicable academic sessions.',
      ),
    ]
  const out: Expected[] = []
  const seen = new Set<string>()
  for (const session of selected) {
    const scheduled: { offering: Offering; proof: Proof }[] = []
    for (const t of p.timetables)
      for (const offering of t.rows) {
        if (periodId(session) === periodId(offering.session) && (alternate || offering.final))
          scheduled.push({ offering, proof: t.proof })
      }
    if (!scheduled.length) {
      out.push(
        baseline(
          'Obtain the approved ' +
            (alternate ? 'annual or semester' : 'final-year') +
            ' examination schedule for ' +
            session +
            '.',
          session,
        ),
      )
      continue
    }
    for (const { offering: o, proof } of scheduled) {
      const identity = [lookup(o.code), periodId(o.session), lookup(o.semester)].join('.')
      ensure(
        !seen.has(identity),
        'Duplicate or conflicting timetable rows for ' +
          o.code +
          ' · ' +
          periodLabel(o) +
          '. Resolve the schedule overlap.',
      )
      seen.add(identity)
      out.push({
        ...expected(rule, o.name, periodLabel(o), 'exam', offeringKey(o)),
        course: o,
        basis: proof,
        basisLocation: o.location,
      })
    }
  }
  if (!alternate && selected.length < 3)
    out.push(
      baseline('Confirm all three examination sessions and add the missing approved schedules.'),
    )
  return out.sort(
    (a, b) =>
      a.period.localeCompare(b.period, 'en', { numeric: true }) ||
      (a.course?.code ?? '').localeCompare(b.course?.code ?? '', 'en', { numeric: true }),
  )
}
export function derive(rule: Rule, plan: Planning, p?: DirectoryRow): Expected[] {
  if (rule.method === 'exam') return expectedPapers(rule, p, plan)
  if (rule.method === 'calendar') {
    if (
      !plan.calendarSessions.length ||
      (rule.id === 'calendar' && rule.source === 'list' && plan.calendarSessions.length !== 5)
    ) {
      const missing =
        rule.id === 'calendar' && rule.source === 'list'
          ? 'Select five distinct sessions for the academic calendars.'
          : 'Specify the academic sessions for these calendars.'
      return [
        {
          ...expected(rule, 'Applicable calendar sessions', '', 'baseline'),
          target: missing,
          missing,
        },
      ]
    }
    return plan.calendarSessions.map((s) => expected(rule, 'Academic calendar', s, 'calendar'))
  }
  if (rule.course) {
    const result: Expected[] = []
    const seen = new Set<string>()
    for (const t of p?.timetables ?? [])
      for (const o of t.rows) {
        if (
          plan.examSessions.length &&
          !plan.examSessions.map(periodId).includes(periodId(o.session))
        )
          continue
        if ((rule.course === 'core' && !o.core) || (rule.course === 'final' && !o.final)) continue
        const id = lookup(o.code) + '.' + periodId(o.session) + '.' + lookup(o.semester)
        ensure(
          !seen.has(id),
          'Resolve the timetable overlap for ' + o.code + ' · ' + periodLabel(o) + '.',
        )
        seen.add(id)
        result.push({
          ...expected(rule, o.code + ' · ' + o.name, periodLabel(o), 'record', id),
          basis: t.proof,
          basisLocation: o.location,
          courseCode: o.code,
        })
      }
    if (!result.length)
      return [
        {
          ...expected(rule, 'Approved course schedule', '', 'baseline'),
          target: 'Confirm the relevant course offerings in an approved programme timetable.',
        },
      ]
    return result
  }
  return [expected(rule, rule.title, '', 'record')]
}
export function structure(r: Review, p?: DirectoryRow, keep = true) {
  const old = r.checks
  const rebuilt: Check[] = []
  checkPlan(r.plan)
  for (const rule of r.edition.rules) {
    const check = old.find((c) => c.id === rule.id)
    const related = keep ? check : undefined
    let changed = !related
    const items = derive(rule, r.plan, p).map((next) => {
      const was = related?.items.find((i) => i.id === next.id)
      const comparable = (item: Expected) =>
        digest([
          item.course,
          item.basis && revKey(item.basis),
          item.basis?.sha,
          item.target,
          item.missing,
          item.title,
          item.period,
        ])
      if (was && comparable(was) === comparable(next)) return was
      if (
        was &&
        next.course &&
        was.course &&
        digest({ ...next.course, location: '' }) === digest({ ...was.course, location: '' }) &&
        was.basis &&
        next.basis &&
        was.basis.sha === next.basis.sha
      )
        return { ...was, basis: next.basis, basisLocation: next.basisLocation, course: next.course }
      changed = true
      // Changed facts must be tested again. Retain the prior result in history.
      return next
    })
    if (related) items.push(...related.items.filter((i) => i.kind === 'additional'))
    if (related && items.length !== related.items.length) changed = true
    rebuilt.push({
      id: rule.id,
      items,
      ...(!changed && related ? { exception: related.exception, approved: related.approved } : {}),
    })
  }
  return rebuilt
}
export function checkFor(r: Review, key: string) {
  const check = r.checks.find((x) => x.id === key)
  const rule = r.edition.rules.find((x) => x.id === key)
  ensure(
    check && rule && r.selected.includes(key),
    'This requirement is outside the current review scope.',
  )
  return { check, rule }
}
export function itemFor(check: Check, id: string) {
  const it = check.items.find((x) => x.id === id)
  ensure(it, 'The requested item has changed. Check the current requirement.', 'changed')
  return it
}
export const currentRules = (r: Review) => r.checks.filter((c) => r.selected.includes(c.id))
export const emptyProfile = (p: DirectoryRow) => {
  const {
    name,
    award,
    code,
    aliases,
    campus,
    level,
    owner,
    exams,
    head,
    graduated,
    department,
    disciplines,
  } = p
  return {
    name,
    award,
    code,
    aliases,
    campus,
    level,
    owner,
    exams,
    head,
    graduated,
    department,
    disciplines,
  }
}
