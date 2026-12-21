import { createHash, randomUUID } from 'node:crypto'
import { ensure } from '../shared/errors'
import { CHUNK, type Proof, type Ref, revKey } from '../shared/source'
import type { Prepared } from '../shared/submission'
import { compareBatch, type PageProgress } from './fileChecks'
import { digest, type Journal } from './journal'
import type { Output } from './pdf'
import type { Transfer } from './transfer'

type Scope = { id: string; version: number }
type Layout = Omit<Output, 'bytes'> & { size: number; transfer: string }

// A checkpoint contains only a server-verified Confluence reference and layout
// metadata. It cannot approve a document or replace the final live access check.
export function preparation(store: Journal, packet: Scope, settings: number) {
  const key = (stage: string) =>
    digest(['release-v1', store.actor, packet.id, packet.version, settings, stage])
  const output = key('render')
  const comparison = (file: Ref) => key('compare:' + revKey(file))
  const layout = () => store.get<Layout>('pdf-layout', output)
  const recent = (at: number) => Date.now() - at < 50 * 60 * 1000
  return {
    async available() {
      const data = await layout()
      return !!data && recent(data.at)
    },
    async stage(transfer: Transfer, out: Output) {
      const prior = await layout()
      if (prior && recent(prior.at)) return
      // The public upload API accepts UUIDs only. Its temporary parts can
      // never be addressed as a server-generated PDF, or vice versa.
      const id = 'render:' + randomUUID()
      const { bytes, ...info } = out
      for (let offset = 0; offset < bytes.length; offset += CHUNK * 4) {
        const writes = []
        for (let i = offset; i < Math.min(bytes.length, offset + CHUNK * 4); i += CHUNK)
          writes.push(transfer.save(id, i / CHUNK, bytes.subarray(i, i + CHUNK).toString('base64')))
        await Promise.all(writes)
      }
      await store.append<Layout>(
        'pdf-layout',
        output,
        prior?.version ?? 0,
        'Validated PDF layout',
        id,
        {
          ...info,
          size: bytes.length,
          transfer: id,
        },
      )
    },
    async read(transfer: Transfer) {
      const existing = await layout()
      ensure(existing && recent(existing.at), 'This PDF expired. Prepare it again.', 'retry')
      const { size, transfer: id, ...info } = existing.data
      const bytes = await transfer.join(id, size)
      ensure(
        createHash('sha256').update(bytes).digest('hex') === info.hash,
        'Prepare this PDF again. Its contents changed.',
      )
      return { id, out: { bytes, ...info } }
    },
    async rendered() {
      return (await store.get<Prepared>('rendered-copy', output))?.data
    },
    async remember(doc: Prepared) {
      await store.append('rendered-copy', output, 0, 'Rendered private copy', output, doc)
    },
    // Neither the starting page nor the result of a comparison comes from the client.
    async compareNext(
      original: Proof,
      signed: Proof,
      total: number,
      approved: Uint8Array,
      returned: Uint8Array,
    ) {
      const id = key(
        'pages:' + digest([revKey(original), original.sha, revKey(signed), signed.sha, total]),
      )
      const prior = await store.get<PageProgress>('pdf-comparison', id)
      const cursor = prior?.data ?? { checked: 0, original: 0, returned: 0 }
      if (cursor.checked === total) return total
      const next = await compareBatch(approved, returned, total, cursor)
      await store.append(
        'pdf-comparison',
        id,
        prior?.version ?? 0,
        'Compared form pages',
        digest([id, next.checked]),
        next,
      )
      return next.checked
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
