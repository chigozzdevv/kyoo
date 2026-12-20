import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import type { Settings } from '../shared/access'
import { lookup, normalized, type Offering, offeringKey, type Programme } from '../shared/directory'
import { ensure, Problem } from '../shared/errors'
import type { TextFile } from '../shared/source'
export function table(text: string) {
  try {
    const first =
      text.split('\n').find((l) => l.includes('\t') || l.includes(',') || l.includes(';')) || ''
    const sep = first.includes('\t')
      ? '\t'
      : first.includes(';') && !first.includes(',')
        ? ';'
        : ','
    return parse(text, {
      bom: true,
      delimiter: sep,
      trim: true,
      skip_empty_lines: true,
      relax_column_count: true,
      max_record_size: 100000,
    }) as string[][]
  } catch {
    throw new Problem('Use a readable table with a header row. Check the delimiter and quotes.')
  }
}
function flag(value: string, at: string) {
  if (/^(?:yes|y|true|1|final|core)$/i.test(value)) return true
  if (/^(?:no|n|false|0|elective|other)$/i.test(value)) return false
  throw new Problem(at + ' — use Yes or No.')
}
const fields = {
  programme: ['programme', 'program', 'programme code', 'program code'],
  code: ['course code', 'code', 'course id'],
  name: ['course title', 'subject', 'title', 'course name', 'course'],
  session: ['session', 'academic session', 'academic year', 'year'],
  semester: ['semester', 'term', 'teaching period'],
  level: ['level', 'course level', 'year level'],
  final: ['final year', 'final', 'final year exam'],
  core: ['core', 'core course'],
  date: ['exam date', 'date', 'examination date'],
  aliases: ['aliases', 'alias'],
}
export function offerings(source: TextFile, p: Programme, cfg: Pick<Settings, 'sessions'>) {
  ensure(!source.issue, source.issue || 'Request an accessible timetable.')
  const accepted = [p.name, p.code, ...p.aliases].map(lookup)
  const rows: Offering[] = []
  const keys = new Set<string>()
  let skipped = 0
  for (const [n, part] of source.parts.entries()) {
    const lines = table(part)
    const first = lines.findIndex((r) => r.some((t) => fields.code.includes(normalized(t))))
    if (first < 0) continue
    const header = lines[first].map(normalized)
    const col = (k: keyof typeof fields) => header.findIndex((h) => fields[k].includes(h))
    for (const required of [
      'programme',
      'code',
      'name',
      'session',
      'semester',
      'level',
      'final',
    ] as const) {
      ensure(
        col(required) >= 0,
        'The timetable needs a ' + fields[required][0] + ' column. Check the import headings.',
      )
    }
    for (let i = first + 1; i < lines.length; i++) {
      const line = lines[i]
      if (line.every((t) => !t.trim())) continue
      const value = (k: keyof typeof fields) => (line[col(k)] || '').trim()
      const location =
        (source.parts.length > 1 ? 'Sheet ' + (n + 1) + ' · ' : '') + 'Row ' + (i + 1)
      ensure(value('programme'), location + ' needs a programme name or code.')
      if (!accepted.includes(lookup(value('programme')))) {
        skipped++
        continue
      }
      const code = value('code'),
        name = value('name'),
        level = value('level'),
        session = value('session'),
        semester = value('semester')
      ensure(
        [code, name, level, session, semester].every((s) => lookup(s) && s.length <= 200),
        location + ' is missing a course, level, session or semester.',
      )
      const final = flag(value('final'), location + ' · Final year')
      const core = value('core') ? flag(value('core'), location + ' · Core') : undefined
      const date = value('date') || undefined
      ensure(
        !date || z.iso.date().safeParse(date).success,
        location + ' needs an exam date in YYYY-MM-DD format.',
      )
      const sessionMatch = cfg.sessions.find((s) => lookup(s.name) === lookup(session))
      const term = sessionMatch?.terms.find((t) => lookup(t.name) === lookup(semester))
      if (sessionMatch?.terms.length)
        ensure(
          term,
          location + ' has a semester outside the configured session. Check university settings.',
        )
      if (term && date)
        ensure(
          date >= term.start && date <= term.end,
          location + ' has a date outside its semester. Check the timetable and academic calendar.',
        )
      const aliases = value('aliases')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
      ensure(
        aliases.length <= 20 && aliases.every((v) => v.length <= 100),
        location + ' contains too many or very long course aliases.',
      )
      const row: Offering = {
        code,
        name,
        level,
        session: sessionMatch?.name ?? session,
        semester: term?.name ?? semester,
        final,
        core,
        date,
        aliases,
        location,
      }
      const key = offeringKey(row)
      ensure(
        !keys.has(key),
        location +
          ' repeats ' +
          code +
          ' in the same session and semester. Resolve the duplicate before continuing.',
      )
      keys.add(key)
      rows.push(row)
    }
  }
  ensure(
    rows.length,
    skipped
      ? 'No rows match this programme. Check the programme code or add a verified alias.'
      : 'Use a CSV, spreadsheet or Confluence table with one row per course examination.',
  )
  ensure(rows.length <= 2500, 'Split the timetable into smaller periods.')
  return { rows, skipped }
}
