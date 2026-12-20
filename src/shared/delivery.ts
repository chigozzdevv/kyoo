import type { Template } from '../forms/schema'
import { activeFields } from '../forms/schema'
import { answersOf } from '../forms/templates'
import { ensure } from './errors'
import type { Review } from './review'
import { revKey } from './source'
import type { Handoff, Packet, Sourcing } from './submission'

export function filingLabel(...parts: string[]) {
  const result: string[] = []
  for (const part of parts) {
    const labels = part
      .split(/\s*·\s*/)
      .map((x) => x.trim())
      .filter(Boolean)
    if (!labels.length) continue
    let overlap = Math.min(labels.length, result.length)
    while (
      overlap &&
      !labels.slice(0, overlap).every((x, i) => result[result.length - overlap + i] === x)
    )
      overlap--
    result.push(...labels.slice(overlap))
  }
  return result.join(' · ')
}
export function criterionLabel(clause: string, title: string) {
  const wording = clause.replace(/^\s*\d+(?:\.\d+)*[.)]\s+/u, '').trim()
  if (wording && wording.toLowerCase() === title.trim().toLowerCase()) return clause.trim()
  return filingLabel(clause, title)
}
type Selections = Pick<Packet, 'entries'>
export const indexOnly = (r: Review) =>
  Boolean(r.edition.private && /\bevidence index\b/i.test(r.edition.channel))
export function requiredFiles(t: Template | undefined, p: Selections, docs: Sourcing[]) {
  const reasons = new Map<string, string[]>()
  const add = (id: string, label: string) => {
    const list = reasons.get(id) ?? []
    if (!list.includes(label)) list.push(label)
    reasons.set(id, list)
  }
  if (!t) return reasons
  if (t.code === 'NUC/SSF/UG') {
    for (const d of docs)
      if (d.scope === 'rule') {
        for (const rule of d.rules) {
          const title = (
            {
              exam: 'Examination papers',
              timetable: 'Teaching timetable',
              curriculum: 'Curriculum and syllabus',
              calendar: 'Five years of calendars',
            } as Record<string, string>
          )[rule]
          if (title) add(revKey(d.proof), title)
        }
      }
  }
  for (const f of activeFields(t, answersOf(p))) {
    const entry = p.entries[f.id]
    if (f.kind !== 'attachment' || !entry?.approved || entry.na) continue
    for (const id of entry.attachments ?? entry.links) add(id, f.title)
  }
  return reasons
}
export function checkGuide(guide: Handoff, r: Review, docs: Sourcing[], t?: Template) {
  ensure(guide.confirmed, 'Confirm the current instructions, recipient, deadline and copy count.')
  ensure(!/[\r\n]/.test(guide.destination), 'Use a single destination.')
  if (guide.channel === 'Email')
    ensure(
      /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(guide.destination),
      'Enter the confirmed recipient email address.',
    )
  if (guide.channel === 'Portal') {
    ensure(
      URL.canParse(guide.destination),
      'Enter the full secure address of the submission portal.',
    )
    const url = new URL(guide.destination)
    ensure(
      url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash,
      'Use the secure portal address without personal or session details.',
    )
    if (r.edition.code === 'ABET')
      ensure(/(^|\.)abet\.org$/i.test(url.hostname), 'Use the official ABET portal.')
  }
  if (r.edition.code === 'ABET' && !r.edition.private) {
    ensure(
      guide.channel === 'Portal' && guide.copies === 0,
      'Use the ABET portal and exclude printed submissions.',
    )
    ensure(guide.role !== 'Officer', 'Select a dean or an authorised dean’s delegate.')
    ensure(guide.transcripts, 'Agree the separate transcript process with the team chair.')
  }
  if (r.edition.code === 'HLC' && !r.edition.private)
    ensure(guide.channel === 'Portal', 'Use the confirmed Canopy destination.')
  if (guide.channel === 'Print')
    ensure(guide.copies > 0, 'Specify the required number of printed copies.')
  if (!t)
    ensure(
      (guide.primary === 'index' && indexOnly(r)) ||
        docs.some(
          (d) =>
            d.scope === 'extra' && d.proof.kind === 'file' && revKey(d.proof) === guide.primary,
        ),
      'Link the independently completed official document before handoff.',
    )
  else ensure(!guide.primary, 'This edition uses its verified form.')
  const seen = new Set([guide.primary])
  for (const item of guide.extras) {
    ensure(!seen.has(item.source), 'Include each file only once.')
    seen.add(item.source)
    const d = docs.find((d) => revKey(d.proof) === item.source)
    ensure(
      d?.proof.kind === 'file' && (d.scope === 'extra' || d.scope === 'rule'),
      'Select an approved file intended for this channel.',
    )
    const rules = r.edition.rules.filter((f) => d.rules.includes(f.id))
    if (d.scope === 'rule' && r.edition.code === 'NUC')
      ensure(
        rules.some((f) => f.delivery === 'scan' || f.delivery === 'form'),
        'Keep inspection-only files in the visit copy.',
      )
    if (r.edition.code === 'ABET')
      ensure(!/\btranscript/i.test(item.purpose), 'Keep transcripts separate.')
  }
}
export const cleanDelivery = (name: string) =>
  !/(?:\.atlassian\.net\b|\/wiki\/spaces\/|\bari:cloud:|\b(?:localhost|127\.0\.0\.1)(?::|\/))/i.test(
    name,
  )
