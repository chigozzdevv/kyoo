import type { CreditMap } from '../shared/credits'
import { lookup, normalized } from '../shared/directory'
import { ensure } from '../shared/errors'
import { NA, sum } from './calculate'
import type { Answers, Question } from './schema'

const numbers = (s: string) => s.match(/\b[1-9]\d*\b/g) ?? []
export const planGroups = (rows: string[][]) =>
  Array.from(new Set(rows.map((r) => lookup(r[0]))), (key) =>
    rows.filter((r) => lookup(r[0]) === key),
  )
export function abetChecks(f: Question, rows: string[][], data: Answers, eng: boolean) {
  const id = f.id
  const entries = (key: string) => data[key]?.rows ?? []
  const values = (key: string, column = 0) => new Set(entries(key).map((r) => lookup(r[column])))
  if (id === 'outcomes') {
    const refs = new Set(rows.flatMap((r) => numbers(r[2])))
    for (let i = 1; i <= (eng ? 7 : 5); i++) {
      ensure(refs.has(String(i)), 'Map ABET outcome ' + i + ' explicitly.')
    }
  }
  if (id === 'evaluation' || id === 'measures') {
    const outcomes = values('outcomes')
    for (const r of rows)
      ensure(outcomes.has(lookup(r[0])), 'Outcome ' + r[0] + ' is missing from Criterion 3.')
    if (id === 'evaluation')
      for (const outcome of outcomes)
        ensure(
          rows.some((r) => lookup(r[0]) === outcome),
          'Include an assessment for outcome ' + outcome + '.',
        )
  }
  if (id === 'measures')
    for (const r of rows) {
      ensure(
        Number(r[3]) > 0 && Number(r[2]) <= Number(r[3]),
        'Check the initial measurement for ' + r[0] + '.',
      )
      ensure(
        (r[7] === NA && r[8] === NA) ||
          (Number(r[8]) > 0 &&
            Number(r[7]) <= Number(r[8]) &&
            normalized(r[1]) !== normalized(r[6])),
        'Check the two distinct periods and follow-up counts for ' + r[0] + '.',
      )
    }
  if (id === 'plan') {
    for (const section of planGroups(rows)) {
      const name = section[0][0]
      const total = (j: number) => Number(sum(section.map((r) => r[j])))
      ensure(
        eng ? total(5) >= 30 && total(6) >= 45 : total(7) >= 30,
        'Review the subject-hour minimums for ' + name + '.',
      )
      for (const row of section) {
        const j = eng ? 8 : 10
        ensure(lookup(row[2]) && Number(row.at(-1)) > 0, 'Check credits for ' + row[2] + '.')
        if (!eng)
          ensure(
            (row[j] !== NA) === Number(row[7]) > 0,
            'Identify fundamental or advanced computing credit for ' + row[2] + '.',
          )
        ensure(
          (row[j + 3] === NA) === (row[j + 4] === NA) &&
            normalized(row[j + 1]) !== normalized(row[j + 3]),
          'Identify two distinct offerings or explain the missing term for ' + row[2] + '.',
        )
        if (eng)
          ensure(
            Number.isInteger(Number(row[j + 2])) &&
              (row[j + 4] === NA || Number.isInteger(Number(row[j + 4]))),
            'Use whole numbers for maximum section enrolments.',
          )
      }
    }
  }
  if (id === 'syllabi') {
    const supplied = new Set(rows.map((r) => lookup(r[0])))
    const codes = values('plan', 2)
    for (const r of rows)
      ensure(codes.has(lookup(r[0])), 'Course ' + r[0] + ' is missing from Table 5-1.')
    for (const course of entries('plan')) {
      if (Number(sum(course.slice(5, eng ? 7 : 8))) > 0)
        ensure(supplied.has(lookup(course[2])), 'Include the syllabus for ' + course[2] + '.')
    }
  }
  if (id === 'qualifications') {
    for (const r of rows)
      if (['NTT', 'OA'].includes(r[3]) || r[2] === 'O')
        ensure(r.at(-1) !== NA, 'Describe the appointment or rank for ' + r[0] + '.')
  }
  if (['competence', 'assignments', 'vitae'].includes(id)) {
    const roster = entries('qualifications')
    const names = new Map(roster.map((r) => [lookup(r[0]), r[4]]))
    ensure(
      rows.length === names.size && new Set(rows.map((r) => lookup(r[0]))).size === rows.length,
      'Include each faculty member in Table 6-1 once.',
    )
    for (const r of rows) {
      const load = names.get(lookup(r[0]))
      ensure(load, 'Check ' + r[0] + ' against the faculty list.')
      if (id === 'assignments') {
        ensure(load === r[1], 'Check the appointment status for ' + r[0] + '.')
        if (!eng)
          ensure(
            sum(r.slice(3, 6)) === '100',
            'Teaching, research and other activity must add to 100% for ' + r[0] + '.',
          )
      }
    }
  }
  if (id === 'enrolment') {
    const years = [...new Set(rows.map((r) => Number(r[0].match(/\d{4}/)?.[0])))].sort(
      (a, b) => a - b,
    )
    ensure(years[4] - years[0] === 4, 'Include five consecutive fall terms.')
    ensure(
      rows.every((r) => r[12] !== NA),
      'Enter a head count, including zero, for at least one undergraduate level.',
    )
  }
  if (id === 'personnel')
    for (const r of rows)
      if (r[0] === 'Other' && Number(r[3]))
        ensure(r[4] !== NA, 'Specify the other personnel category.')
  if (id === 'contact')
    ensure(
      /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rows[0].at(-1) ?? ''),
      'Enter the contact’s email address.',
    )
}

const paired = (a: string, b: string) => lookup(a) + '/' + lookup(b)
export function comparePlan(rows: string[][], map: CreditMap, eng: boolean) {
  ensure(
    map.tracks.length && map.tracks.every((t) => t.complete && t.eligible >= map.minimum),
    'Resolve the complete credit map and each path’s subject-hour requirements.',
  )
  const required = new Map(
    map.tracks.flatMap((t) => t.courses.map((c) => [paired(t.name, c.code), c] as const)),
  )
  for (const r of rows) {
    const id = paired(r[0], r[2])
    const original = required.get(id)
    ensure(
      original && normalized(original.name) === normalized(r[3]),
      'Check the path and title for ' + r[2] + ' against the approved course map.',
    )
    ensure(
      Math.abs(original.hours - Number(r.at(-1))) < 1e-7,
      'Credit allocation differs from the approved map for ' + r[2] + '.',
    )
    const areas = eng
      ? ['Mathematics and basic science', 'Engineering', 'Other']
      : ['Mathematics', 'Basic science', 'Computing', 'General education', 'Other']
    const index = areas.indexOf(map.category)
    if (index >= 0)
      ensure(
        Math.abs(original.counted - Number(r[index + 5])) < 1e-7,
        'Check the ' + map.category.toLowerCase() + ' allocation for ' + r[2] + '.',
      )
    required.delete(id)
  }
  ensure(
    !required.size,
    'Table 5-1 is missing ' +
      required.values().next().value?.code +
      ' from the approved course map.',
  )
}
