import {
  type Area,
  type CreditMap,
  creditAreas,
  creditColumns,
  type Track,
} from '../shared/credits'
import { lookup, normalized, type Programme } from '../shared/directory'
import { ensure, Problem } from '../shared/errors'
import type { Assessment } from '../shared/review'
import type { TextFile } from '../shared/source'
import type { Rule } from '../shared/standards'
import { table } from './timetable'

const rounded = (n: number) => Math.round(n * 1e8) / 1e8
function positive(text: string, location: string, field: string) {
  const n = Number(text)
  ensure(
    /^\d{1,4}(?:\.\d{1,8})?$/.test(text) && n > 0 && n <= 1000,
    location + ' needs valid ' + field + '.',
  )
  return n
}
function eligible(area: Area, target: string) {
  if (area === target) return true
  if (target === 'Mathematics and basic science')
    return area === 'Mathematics' || area === 'Basic science'
  return (
    target === 'Computing' &&
    ['AI and computing', 'Cybersecurity', 'Computer science'].includes(area)
  )
}
function allocate(text: string, credits: number, target: string, at: string) {
  const allocations = text.split('|').map((p) => p.trim())
  const seen = new Set<string>()
  let total = 0,
    counted = 0
  for (const a of allocations) {
    const [name, value, ...other] = a.split('=').map((x) => x.trim())
    const category = creditAreas.find((x) => normalized(x) === normalized(name))
    ensure(
      category && !other.length,
      at + ' needs a recognised category. Use the credit map headings.',
    )
    ensure(!seen.has(category), at + ' repeats a course category.')
    seen.add(category)
    const units =
      allocations.length === 1 && value === undefined
        ? credits
        : positive(value, at, 'allocated credits')
    total += units
    if (eligible(category, target)) counted += units
  }
  ensure(
    rounded(total) === credits,
    at +
      ' allocates ' +
      rounded(total) +
      ' credits against ' +
      credits +
      '. Allocate each credit once.',
  )
  return rounded(counted)
}
export function courseMap(
  doc: TextFile,
  p: Programme,
  policy: NonNullable<Rule['policy']>,
): CreditMap {
  const tracks = new Map<string, Track>()
  const accepted = [p.name, p.code, ...p.aliases].map(lookup)
  const seen = new Set<string>()
  let headers = false
  for (const [sheet, part] of doc.parts.entries()) {
    const lines = table(part)
    const start = lines.findIndex((r) => r.some((v) => lookup(v) === 'coursecode'))
    if (start < 0) continue
    const header = lines[start].map(lookup)
    for (const col of creditColumns)
      ensure(
        header.filter((h) => h === lookup(col)).length === 1,
        'Use one “' + col + '” column in the credit map.',
      )
    headers = true
    for (let i = start + 1; i < lines.length; i++) {
      const row = lines[i]
      if (row.every((v) => !v.trim())) continue
      const get = (key: (typeof creditColumns)[number]) =>
        (row[header.indexOf(lookup(key))] || '').trim()
      const location =
        (doc.parts.length > 1 ? 'Sheet ' + (sheet + 1) + ' · ' : '') + 'Row ' + (i + 1)
      ensure(get('Programme'), location + ' needs the programme code.')
      if (!accepted.includes(lookup(get('Programme')))) continue
      const track = get('Track'),
        code = get('Course code'),
        name = get('Course title'),
        basis = get('Conversion basis')
      ensure(
        [track, code, name, basis].every((x) => lookup(x) && x.length <= 230),
        location + ' needs a track, course, code and conversion authority.',
      )
      const id = lookup(track),
        key = id + '/' + lookup(code)
      ensure(
        !seen.has(key),
        location + ' repeats ' + code + ' in ' + track + '. Count every course once per path.',
      )
      seen.add(key)
      ensure(seen.size <= 2500, 'Split the course map into fewer than 2,500 course rows.')
      const credits = positive(get('Credits'), location, 'course credits'),
        required = positive(get('Degree credits'), location, 'degree credits')
      const factor = positive(get('Semester factor'), location, 'semester factor')
      const category = get('Category')
      const counted = allocate(category, credits, policy.category, location)
      const t: Track = tracks.get(id) || {
        name: track,
        required,
        total: 0,
        complete: true,
        courses: [],
        eligible: 0,
      }
      ensure(
        t.required === required,
        location + ' conflicts with the required graduation total for ' + track + '.',
      )
      t.complete = t.complete && /^(?:full|complete)$/i.test(get('Scope'))
      t.total = rounded(t.total + credits)
      const hours = rounded(credits * factor),
        amount = rounded(counted * factor)
      t.eligible = rounded(t.eligible + amount)
      t.courses.push({
        name,
        code,
        location,
        basis,
        credits,
        factor,
        category,
        hours,
        counted: amount,
      })
      tracks.set(id, t)
    }
  }
  ensure(
    headers,
    'Use the credit map headings and the full curriculum. A summary or excerpt cannot establish coverage.',
  )
  ensure(tracks.size, 'No course rows match the programme. Check the programme and aliases.')
  for (const t of tracks.values()) t.complete = t.complete && t.required === t.total
  return { ...policy, tracks: [...tracks.values()] }
}
export function evaluateCredits(
  doc: TextFile,
  p: Programme,
  policy: NonNullable<Rule['policy']>,
): Assessment {
  try {
    const { tracks } = courseMap(doc, p, policy)
    const points = tracks.map(
      (t) =>
        t.name +
        ' · ' +
        t.courses.length +
        ' courses · ' +
        t.total +
        ' of ' +
        t.required +
        ' degree credits · ' +
        t.eligible +
        ' of ' +
        policy.minimum +
        ' required semester hours in ' +
        policy.category.toLowerCase(),
    )
    const location = tracks[0].courses[0].location + ' onwards'
    if (tracks.some((t) => !t.complete))
      return {
        result: 'wrong',
        reason:
          'This is a preview or the credits do not reconcile to the full graduation total. Supply the complete curriculum for every track.',
        points,
        location,
      }
    const low = tracks.filter((t) => t.eligible < policy.minimum)
    if (low.length)
      return {
        result: 'wrong',
        reason:
          'Below the requirement. ' +
          low
            .map(
              (t) =>
                t.name +
                ' needs ' +
                rounded(policy.minimum - t.eligible) +
                ' more equivalent semester hours.',
            )
            .join(' '),
        points,
        location,
      }
    return {
      result: 'match',
      reason:
        'Every supplied track meets the numerical minimum. Verify the conversion, categories and completeness against the approved degree plan.',
      points,
      location,
    }
  } catch (e) {
    return {
      result: 'wrong',
      reason: e instanceof Problem ? e.message : 'Verify the course map format.',
      points: [],
      location: 'Curriculum table',
    }
  }
}
