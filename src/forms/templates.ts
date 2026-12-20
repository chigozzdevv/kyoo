import type { Edition } from '../shared/standards'
import type { Packet } from '../shared/submission'
import { cac, eac } from './abet'
import { ssf } from './nuc'
import { activeFields, blankAnswer, type Template } from './schema'

export const templates = [ssf, cac, eac]
export const templateFor = (id?: string) => templates.find((t) => t.id === id)
export function mapped(edition: Edition) {
  const t = templateFor(edition.template)
  if (
    !t?.official ||
    edition.id !== t.id ||
    edition.status !== 'approved' ||
    edition.level !== 'Undergraduate' ||
    edition.rev !== 1
  )
    return
  if (t !== ssf && ((t === cac ? 'CAC' : 'EAC') !== edition.track || edition.cycle !== '2027–28'))
    return
  if (t === ssf && edition.edition !== 'August 2025') return
  return edition.sources.some((s) => s.sha === t.official?.sha && s.url === t.official?.url)
    ? t
    : undefined
}
export const answersOf = (p: Pick<Packet, 'entries'>) =>
  Object.fromEntries(
    Object.entries(p.entries).map(([k, v]) => [
      k,
      { ...blankAnswer(), value: v.choice ?? '', na: v.na },
    ]),
  )
export const outstanding = (t: Template | undefined, p: Packet) =>
  !t
    ? []
    : activeFields(t, answersOf(p))
        .filter((f) => !p.entries[f.id]?.approved)
        .map((f) => f.id)
