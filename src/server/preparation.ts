import { ensure } from '../shared/errors'
import { type Proof, type Ref, revKey } from '../shared/source'
import type { Prepared } from '../shared/submission'
import { digest, type Journal } from './journal'

type Scope = { id: string; version: number }

// A checkpoint contains only a server-verified Confluence reference and layout
// metadata. It cannot approve a document or replace the final live access check.
export function preparation(store: Journal, packet: Scope, settings: number) {
  const key = (stage: string) =>
    digest(['release-v1', store.actor, packet.id, packet.version, settings, stage])
  const output = key('render')
  const comparison = (file: Ref) => key('compare:' + revKey(file))
  return {
    async rendered() {
      return (await store.get<Prepared>('rendered-copy', output))?.data
    },
    async remember(doc: Prepared) {
      await store.append('rendered-copy', output, 0, 'Rendered private copy', output, doc)
    },
    async compared(file: Proof) {
      const id = comparison(file)
      await store.append('compared-copy', id, 0, 'Compared signed copy', id, file)
    },
    async requireComparison(file: Ref) {
      const saved = await store.get<Proof>('compared-copy', comparison(file))
      ensure(
        saved && revKey(saved.data) === revKey(file),
        'Compare the signed copy with the current approved form first.',
        'changed',
      )
      return saved.data
    },
  }
}
