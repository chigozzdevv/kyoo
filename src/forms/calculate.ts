import { z } from 'zod'
import { normalized } from '../shared/directory'
import { ensure } from '../shared/errors'
import {
  type Answer,
  type Answers,
  type Column,
  type Formula,
  inputColumns,
  type Question,
  type Scalar,
} from './schema'

export const NA = 'N/A'
export function normalizeCell(v: string) {
  return /^(?:n\/a|not applicable)$/i.test(v.trim()) ? NA : v.trim()
}
export function checkValue(
  kind: Scalar | 'narrative',
  input: string,
  choices?: string[],
  allowNA = false,
) {
  const v = normalizeCell(input)
  if (!v) return 'Enter a value.'
  if (v === NA) return allowNA ? '' : 'Check whether this field applies.'
  if (/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(v.replace(/[\t\n\r]/g, '')))
    return 'Remove invisible control characters.'
  if (/(?:https?:\/\/[^\s]*\.atlassian\.net\b|\/wiki\/spaces\/|ari:cloud:|^javascript:)/i.test(v))
    return 'Keep internal links in the source panel.'
  if (kind === 'choice' && !choices?.includes(v)) return 'Choose a listed value.'
  if (kind === 'year' && !/^(1[5-9]|2[0-9])\d\d$/.test(v)) return 'Enter the four-digit year.'
  if (kind === 'date' && !z.iso.date().safeParse(v).success)
    return 'Use a valid date in YYYY-MM-DD format.'
  if (kind === 'session' && (!/\d{4}/.test(v) || v.length > 60))
    return 'Include a four-digit year in the session.'
  if (kind === 'count' && !/^(0|[1-9]\d{0,8})$/.test(v)) return 'Enter a whole number of 0 or more.'
  if (kind === 'money' && !/^(0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(v))
    return 'Enter a non-negative amount without commas, with at most two decimal places.'
  if ((kind === 'number' || kind === 'percent') && !/^(0|[1-9]\d{0,10})(?:\.\d{1,8})?$/.test(v))
    return 'Enter a non-negative number without commas.'
  if (kind === 'percent' && Number(v) > 100) return 'Enter a percentage between 0 and 100.'
  return ''
}

// Work in fixed point through the final rounding step, including financial totals.
const scale = 100000000n
function decimal(v: string) {
  ensure(/^-?\d+(?:\.\d{1,8})?$/.test(v), 'Use numeric values for this calculation.')
  const [whole, digits = ''] = v.replace('-', '').split('.')
  return (BigInt(whole) * scale + BigInt(digits.padEnd(8, '0'))) * (v.startsWith('-') ? -1n : 1n)
}
function display(value: bigint, precision = 8) {
  const unit = 10n ** BigInt(8 - precision)
  const absolute = value < 0n ? -value : value
  const v = ((absolute + unit / 2n) / unit) * unit
  return (
    (v && value < 0n ? '-' : '') +
    (v / scale).toString() +
    ('.' + (v % scale).toString().padStart(8, '0')).replace(/\.?0+$/, '').replace(/^\.$/, '')
  )
}
export function sum(values: string[]) {
  const applicable = values.filter((v) => v !== NA)
  return applicable.length ? display(applicable.reduce((n, v) => n + decimal(v), 0n)) : NA
}
function derive(f: Formula, row: string[]) {
  const values = f.from.map((i) => row[i])
  if (f.op === 'copy') return values[0]
  if (f.op === 'sum') return sum(values)
  if (values.includes(NA)) return NA
  const [a, b] = values.map(decimal)
  switch (f.op) {
    case 'load':
      return display(a + b / 3n, 2)
    case 'difference':
      return display(a - b)
    case 'multiply':
      return display((a * b) / scale)
    case 'percentage':
      if (!b) return NA
      return display((100n * a * scale) / b, 2)
    case 'divide':
      ensure(b > 0n, 'A denominator must be greater than zero.')
      return display((a * scale) / b, 2)
  }
}
export function calculated(f: Question, rows: string[][]) {
  return rows.map((r) => {
    const cells = r.map(normalizeCell)
    for (const c of f.columns ?? []) if (c.calculation) cells.push(derive(c.calculation, cells))
    return cells
  })
}
export function formattedCell(value: string, c?: Column) {
  return value && value !== NA && (c?.calculation?.op === 'percentage' || c?.type === 'percent')
    ? value + '%'
    : value
}
export function groups(f: Question, rows: string[][]) {
  const per = f.periods
  const values = per && f.labels ? Array.from(new Set(rows.map((r) => r[per.column]))) : ['']
  return values.map((name) => {
    const section = name && per ? rows.filter((r) => r[per.column] === name) : rows
    const totals = f.totals?.length
      ? f.columns?.map((_, i) =>
          f.totals?.includes(i) ? sum(section.map((r) => r[i])) : i === 0 ? 'Total' : '',
        )
      : []
    return { name, rows: section, totals: totals ?? [] }
  })
}
export const labelColumn = (f: Question) => (f.periods?.column === 0 ? 1 : 0)
export function checkTable(f: Question, rows: string[][]) {
  const inputs = inputColumns(f)
  const min = f.min ?? 1
  ensure(rows.length >= min, 'Add at least ' + min + (min === 1 ? ' row.' : ' rows.'))
  if (f.max) ensure(rows.length <= f.max, 'Include at most ' + f.max + ' rows.')
  const unique = new Set<string>()
  for (const [i, r] of rows.entries()) {
    const at = 'Row ' + (i + 1)
    ensure(
      r.length === inputs.length,
      at + ' needs ' + inputs.length + ' columns, in the order shown.',
    )
    for (const [j, c] of inputs.entries()) {
      const issue = checkValue(c.type, r[j], c.choices, c.na)
      ensure(!issue, at + ' · ' + c.title + ' — ' + issue)
    }
    if (f.by) {
      const id = f.by.map((j) => normalized(r[j])).join('/')
      ensure(!unique.has(id), at + ' repeats ' + f.by.map((j) => r[j]).join(' · ') + '.')
      unique.add(id)
    }
  }
  const full = calculated(f, rows)
  if (f.periods) {
    const { column, count, each } = f.periods
    const sessions = new Set(full.map((r) => r[column]))
    const years = new Set([...sessions].map((s) => s.match(/\d{4}/)?.[0]))
    ensure(
      sessions.size === count && years.size === count,
      'Include ' + count + ' distinct academic years.',
    )
    for (const year of sessions)
      ensure(
        full.filter((r) => r[column] === year).length >= (each ?? 1),
        'Include at least ' + (each ?? 1) + ' entries for ' + year + '.',
      )
  }
  if (f.labels) {
    const col = labelColumn(f)
    for (const g of groups(f, full)) {
      ensure(
        g.rows.length === f.labels.length &&
          f.labels.every((label, i) => label === g.rows[i]?.[col]),
        'Keep each printed category in order for ' + (g.name || f.title) + '.',
      )
    }
  }
  return full
}
export function validateAnswer(f: Question, a: Answer) {
  const { na, value, rows } = a
  if (na) {
    ensure(
      f.na && a.reason.length >= 4 && !value && !rows.length,
      'Explain why this item does not apply and leave the value empty.',
    )
    return []
  }
  if (f.kind === 'table') {
    ensure(!value, 'Enter this information in the table.')
    return checkTable(f, rows)
  }
  ensure(!rows.length, 'Use the answer field.')
  if (f.kind === 'attachment') {
    ensure(!value && a.citations.length > 0, 'Select the document to attach.')
    return []
  }
  const issue = checkValue(f.kind, value, f.choices)
  ensure(!issue, issue)
  if (f.exact) ensure(value === f.exact, 'Check the exact name against the programme record.')
  return []
}
export function printable(f: Question, answers: Answers) {
  const a = answers[f.id]
  if (!a) return ''
  if (a.na) return NA
  if (f.kind === 'attachment') return 'Attached'
  if (f.kind === 'date' && z.iso.date().safeParse(a.value).success)
    return new Date(a.value + 'T12:00:00Z').toLocaleDateString('en-GB', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  return a.value
}
