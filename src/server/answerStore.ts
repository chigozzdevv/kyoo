import { gzipSync } from 'node:zlib'
import { type Answer, type Answers, type Question, questions, type Template } from '../forms/schema'
import { lookup, normalized } from '../shared/directory'
import { ensure } from '../shared/errors'
import type { Review } from '../shared/review'
import { type AccountProof, type Proof, revKey } from '../shared/source'
import type { Entry, Packet, Statement } from '../shared/submission'
import { invalidate } from './binder'
import { digest, type Journal, type Revision } from './journal'

export const answerId = (id: string, field: string) => digest([id, field])
export const entrySize = (entry: Entry) => gzipSync(JSON.stringify(entry)).toString('base64').length
export const getField = (t: Template | undefined, id: string) => {
  const f = t && questions(t).find((d) => d.id === id)
  ensure(f, 'Choose a mapped field in this edition.')
  return f
}
export async function answerSet(store: Journal, packet: Revision<Packet>, keys?: string[]) {
  const selected = Object.entries(packet.data.entries).filter(([k]) => !keys || keys.includes(k))
  const found = await store.revisions<Entry>(
    'answer',
    selected.map(([k, p]) => ({ id: answerId(packet.id, k), version: p.version, bytes: p.bytes })),
  )
  const entries: Record<string, Entry> = {}
  const answers: Answers = {}
  for (const [k, p] of selected) {
    const row = found.get(answerId(packet.id, k))
    ensure(row?.version === p.version, 'Check the recorded answer history before continuing.')
    entries[k] = { ...row.data, approved: p.approved }
    answers[k] = entries[k].answer
  }
  return { entries, answers }
}
export function matchSubject(f: Question, data: Answer, p: Packet, r: Review) {
  const same = (a: string, b?: string) => !!b && lookup(a) === lookup(b)
  const s = data.value
  if (f.id === 'university')
    ensure(
      same(s, p.institution),
      'The legal institution name differs from the workspace. Confirm the register before continuing.',
    )
  if (f.id === 'department')
    ensure(same(s, r.profile?.department), 'Confirm the department against the programme record.')
  if (f.id === 'location')
    ensure(
      normalized(s).includes(normalized(r.campus)),
      'Confirm the campus against the programme record.',
    )
  if (f.id === 'programme' || f.id === 'award') {
    const names = [r.name, ...(r.profile?.aliases ?? [])].map(lookup).filter(Boolean)
    const award = lookup(r.profile?.award ?? '')
    const official = lookup(s)
    ensure(
      names.includes(official) ||
        names.some((n) => award + n === official || n + award === official) ||
        (official === award && (f.id === 'award' || names.some((n) => official.includes(n)))),
      'Confirm the exact award and title against the approved programme register. Correct the register or add its official alias first.',
    )
  }
}
export async function commitAnswer(
  store: Journal,
  packet: Revision<Packet>,
  t: Template,
  f: Question,
  op: string,
  answer: Answer,
  sources: Proof[],
  approved?: AccountProof,
  statements?: Statement[],
) {
  const p = packet.data
  const prev = p.entries[f.id]
  const action = approved
    ? 'Approved answer'
    : statements
      ? 'Saved assisted draft'
      : 'Saved correction'
  invalidate(p, t, [f.id])
  const ai = p.assisted?.includes(f.id)
  const entry: Entry = { answer, sources, approved, ai, statements }
  const links = [...new Set(sources.map(revKey))]
  p.entries[f.id] = {
    version: (prev?.version ?? 0) + 1,
    links,
    attachments:
      f.kind === 'attachment' ? [...new Set(answer.citations.map((v) => v.source))] : undefined,
    by: store.actor,
    at: Date.now(),
    approved,
    ai,
    choice: f.kind === 'choice' ? answer.value : undefined,
    na: answer.na,
    bytes: entrySize(entry),
  }
  await store.together([
    {
      kind: 'answer',
      id: answerId(packet.id, f.id),
      expected: prev?.version ?? 0,
      action,
      op,
      data: entry,
    },
    {
      kind: 'submission',
      id: packet.id,
      expected: packet.version,
      action: action + ' · ' + f.id,
      op,
      data: p,
    },
  ])
  return { id: packet.id, version: packet.version + 1 }
}
