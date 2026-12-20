import type { Member } from '../shared/access'
import { details, disciplines, lookup, normalized, type Programme } from '../shared/directory'
import { ensure } from '../shared/errors'
import type { TextFile } from '../shared/source'
import { shortId } from './expectations'
import { table } from './timetable'

const headers = {
  code: ['Programme code', 'Program code', 'Code'],
  name: ['Programme name', 'Programme', 'Name', 'Program name'],
  campus: ['Campus', 'Site'],
  department: ['Department', 'Unit'],
  award: ['Award', 'Degree'],
  level: ['Level', 'Degree level'],
  graduated: ['Has graduates', 'Graduated'],
  aliases: ['Aliases', 'Alias'],
  head: ['Head of department', 'HOD', 'Head'],
  owner: ['Coordinator', 'Owner'],
  exams: ['Exams officer', 'Examinations officer'],
  disciplines: ['Disciplines', 'Discipline'],
  asset: ['Assets object ID', 'Assets ID'],
}
export function profileFromRow(
  values: Record<string, string>,
  members: Member[],
  location: string,
) {
  const get = (name: keyof typeof headers) => {
    const pair = Object.entries(values).find(([h]) => headers[name].map(lookup).includes(lookup(h)))
    return pair?.[1].trim() || ''
  }
  const contact = (name: 'head' | 'owner' | 'exams') => {
    const id = get(name)
    if (!id) return
    const matches = members.filter((m) => m.id === id || normalized(m.name) === normalized(id))
    ensure(
      matches.length === 1,
      location +
        ' · ' +
        headers[name][0] +
        ' needs an existing, unambiguous university contact. Use the Atlassian account ID if names are shared.',
    )
    return matches[0].id
  }
  const split = (s: string) =>
    s
      .split('|')
      .map((x) => x.trim())
      .filter(Boolean)
  const group = split(get('disciplines')).map((v) =>
    disciplines.find((x) => lookup(x) === lookup(v)),
  )
  const level = get('level').replaceAll("'", '’')
  const grad = get('graduated') || 'Unknown'
  const info = details.safeParse({
    name: get('name'),
    code: get('code'),
    campus: get('campus'),
    department: get('department'),
    award: get('award'),
    level: ['Undergraduate', 'Master’s', 'Doctoral', 'Other'].find(
      (x) => lookup(x) === lookup(level),
    ),
    graduated: ['Yes', 'No', 'Unknown'].find((x) => normalized(x) === normalized(grad)),
    aliases: split(get('aliases')),
    disciplines: group,
    head: contact('head'),
    owner: contact('owner'),
    exams: contact('exams'),
    asset: get('asset') || undefined,
  })
  if (!info.success)
    ensure(
      false,
      location +
        ' · Check ' +
        info.error.issues[0].path.join(' ') +
        '. Use the directory headings and accepted values.',
    )
  ensure(
    [info.data.code, info.data.name, info.data.campus].every(lookup),
    location + ' · Use a real programme code, name and campus.',
  )
  return info.data
}
export function directoryRows(source: TextFile, members: Member[]) {
  const subjects: { id: string; data: Programme; location: string }[] = []
  const seen = new Set<string>()
  ensure(!source.issue, source.issue || 'Choose a readable table.')
  for (const [index, part] of source.parts.entries()) {
    const lines = table(part)
    const start = lines.findIndex(
      (r) =>
        r.some((h) => headers.code.map(lookup).includes(lookup(h))) &&
        r.some((h) => headers.name.map(lookup).includes(lookup(h))),
    )
    if (start < 0) continue
    const header = lines[start]
    ensure(
      new Set(header.map(lookup)).size === header.length,
      'Use a distinct name for each directory column.',
    )
    for (let i = start + 1; i < lines.length; i++) {
      const row = lines[i]
      if (!row.some((v) => v.trim())) continue
      const location =
        (source.parts.length > 1 ? 'Sheet ' + (index + 1) + ' · ' : '') + 'Row ' + (i + 1)
      const data = profileFromRow(
        Object.fromEntries(header.map((h, j) => [h, row[j] || ''])),
        members,
        location,
      )
      const id = shortId([lookup(data.code), lookup(data.campus)])
      ensure(!seen.has(id), location + ' repeats a programme code on this campus.')
      seen.add(id)
      subjects.push({ id, data, location })
    }
  }
  ensure(subjects.length, 'Choose a CSV, XLSX or Confluence table with the directory headings.')
  ensure(subjects.length <= 500, 'Split the directory into files of up to 500 programmes.')
  return subjects
}
export function applyRegister(current: Programme | undefined, next: Programme) {
  if (!current) return next
  return {
    ...current,
    ...next,
    head: next.head || current.head,
    owner: next.owner || current.owner,
    exams: next.exams || current.exams,
    asset: next.asset || current.asset,
    aliases: next.aliases.length ? next.aliases : current.aliases,
    disciplines: next.disciplines?.length ? next.disciplines : current.disciplines,
    graduated: next.graduated === 'Unknown' ? current.graduated : next.graduated,
  }
}
