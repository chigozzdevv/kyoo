import type { Template } from '../forms/schema'
import { ensure } from '../shared/errors'
import type { Proof, Viewable } from '../shared/source'
import type { Journal } from './journal'

export function requireOriginal(t: Template | undefined, proof: Proof) {
  ensure(
    t?.official && proof.kind === 'file' && t.official.sha === proof.sha,
    'Choose the original, unchanged questionnaire or form for this edition.',
  )
  return proof
}

export async function saveOriginal(
  store: Journal,
  template: Template,
  proof: Proof,
  version: number,
  op: string,
) {
  return store.append(
    'original',
    template.id,
    version,
    'Verified original template',
    op,
    requireOriginal(template, proof),
  )
}

export async function visibleOriginal(
  store: Journal,
  template: Template,
  inspect: (proof: Proof) => Promise<Viewable>,
) {
  const saved = await store.get<Proof>('original', template.id)
  const version = saved?.version ?? 0
  if (saved?.data.kind !== 'file' || saved.data.sha !== template.official?.sha) return { version }
  const { record, stale } = await inspect(saved.data)
  if (!record || stale) return { version }
  return { version, proof: saved.data, title: record.title }
}
