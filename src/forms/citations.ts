import { z } from 'zod'
import { normalized } from '../shared/directory'
import { ensure } from '../shared/errors'
import { NA, normalizeCell } from './calculate'
import type { Answer, Citation, Question } from './schema'

const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
function iso(year: string, month: string, day: string) {
  const m = /^\d+$/.test(month)
    ? Number(month)
    : months.indexOf(month.slice(0, 3).toLowerCase()) + 1
  const date = year + '-' + String(m).padStart(2, '0') + '-' + day.padStart(2, '0')
  return z.iso.date().safeParse(date).success ? date : ''
}
export function dateOptions(v: string) {
  const found = new Set<string>()
  for (const match of v.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g))
    found.add(iso(match[1], match[2], match[3]))
  for (const match of v.matchAll(
    /\b(\d{1,2})(?:st|nd|rd|th)?(?:\s+|[-/.])([a-z]{3,9}|\d{1,2})[,.]?(?:\s+|[-/])(\d{4})\b/gi,
  )) {
    found.add(iso(match[3], match[2], match[1]))
    if (/^\d+$/.test(match[2])) found.add(iso(match[3], match[1], match[2]))
  }
  for (const match of v.matchAll(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi))
    found.add(iso(match[3], match[1], match[2]))
  found.delete('')
  return [...found]
}
const white = (s: string) => s.normalize('NFC').replace(/\s+/gu, ' ').trim()
export function verifyExcerpt(s: string | undefined, quote: string) {
  ensure(
    s && white(quote).length >= 3 && white(s).includes(white(quote)),
    'Select a passage that appears on the cited page or sheet of this revision.',
  )
}
const tokens = (s: string) =>
  Array.from(s.matchAll(/(?:^|[^\d.])(\d+(?:\.\d+)?)(?!\d)/g), (m) => String(Number(m[1])))
export function covered(c: Citation, n: number) {
  return n >= (c.first ?? 1) && n <= (c.last ?? Number.MAX_SAFE_INTEGER)
}
export function traceTable(rows: string[][], a: Answer) {
  if (!rows.length) return
  const coveredRows = new Uint8Array(rows.length)
  for (const c of a.citations) {
    const first = c.first ?? 1,
      last = c.last ?? rows.length
    ensure(first <= last && last <= rows.length, 'Check the range of rows attached to each source.')
    coveredRows.fill(1, first - 1, last)
  }
  ensure(coveredRows.every(Boolean), 'Cite a source for row ' + (coveredRows.indexOf(0) + 1) + '.')
}
export function factCheck(f: Question, a: Answer, passages: string[], calculated: string[] = []) {
  ensure(
    a.citations.length && passages.length === a.citations.length,
    'Add an approved source and its location.',
  )
  if (a.na || f.kind === 'attachment') return
  const text = passages.join('\n')
  if (f.kind === 'date') {
    const dates = dateOptions(text)
    ensure(
      dates.includes(a.value),
      'The cited passage does not establish this date. Cite the source showing it.',
    )
    if (f.id === 'established') {
      const selected = passages.filter((s) => dateOptions(s).includes(a.value))
      ensure(
        selected.some(
          (s) =>
            !/\b(intake|first (?:class|cohort|students|admission))\b/i.test(s) ||
            /\b(establish\w*|founded|constituted|created)\b/i.test(s),
        ),
        'The first intake is a different event. Cite the record establishing the department.',
      )
    }
    if (dates.length > 1 || f.id === 'established')
      ensure(a.reason.length >= 8, 'Record why this source establishes the requested date.')
    return
  }
  if (f.kind === 'table') {
    traceTable(a.rows, a)
    const citations = a.citations.map((c, i) => ({
      c,
      words: ' ' + normalized(passages[i]) + ' ',
      dates: new Set(dateOptions(passages[i])),
      numbers: new Set(tokens(passages[i])),
    }))
    for (const [index, row] of a.rows.entries()) {
      const allowed = citations.filter((v) => covered(v.c, index + 1))
      for (const [j, v] of row.entries()) {
        const col = f.columns?.[j]
        if (!col || normalizeCell(v) === NA) continue
        let supported = true
        if (['year', 'count', 'number', 'money', 'percent'].includes(col.type))
          supported = allowed.some((s) => s.numbers.has(String(Number(v))))
        else if (col.type === 'date') supported = allowed.some((s) => s.dates.has(v))
        else if (col.type === 'session')
          supported = allowed.some((s) => s.words.includes(' ' + normalized(v) + ' '))
        ensure(
          supported,
          'Row ' +
            (index + 1) +
            ' · ' +
            col.title +
            ' is missing from its cited passages. Check the selected range.',
        )
      }
    }
    return
  }
  if (f.kind === 'choice') {
    ensure(
      normalized(text).includes(normalized(a.value)) || a.reason.length >= 8,
      'Explain how the source supports this choice.',
    )
    return
  }
  if (f.kind === 'text')
    ensure(
      normalized(text).includes(normalized(a.value)) && normalized(a.value).length,
      'Cite the exact value in the record. Use the full passage if it covers several lines.',
    )
  const supported = new Set(tokens([text, ...calculated].join('\n')))
  for (const n of tokens(a.value))
    ensure(
      supported.has(n),
      'A number in the answer is missing from the cited evidence or calculated rows. Check ' +
        n +
        '.',
    )
}
export type Suggestion = {
  value: string
  excerpt: string
  location: string
  part: number
  warning?: string
}
export function suggestValues(q: Question, parts: string[]): Suggestion[] {
  const result: Suggestion[] = []
  for (const [index, part] of parts.entries())
    for (const [i, raw] of part.split(/\r?\n/).entries()) {
      if (result.length >= 24) return result
      const line = raw.trim()
      if (!line || line.length > 6000) continue
      const pos = {
        part: index + 1,
        location: 'Part ' + (index + 1) + ' · line ' + (i + 1),
        excerpt: line,
      }
      if (q.kind === 'date') {
        for (const date of dateOptions(line)) {
          const other =
            q.id === 'established' && /\b(intake|admission|first (?:class|cohort))\b/i.test(line)
          result.push({
            ...pos,
            value: date,
            warning: other
              ? 'This may be a first intake date. It needs separate proof of establishment.'
              : undefined,
          })
        }
      } else {
        const match = line.match(/^(.{2,160}?)\s*[:=]\s*(.+)$/)
        if (match && normalized(match[1]) === normalized(q.title))
          result.push({ ...pos, value: match[2].trim() })
      }
    }
  return result
}
