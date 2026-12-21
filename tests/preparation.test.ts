import { expect, it } from 'vitest'
import { fingerprint } from '../src/server/pdf'
import { preparation } from '../src/server/preparation'
import { expire, Transfer, temporary } from '../src/server/transfer'
import type { Proof } from '../src/shared/source'
import { CHUNK } from '../src/shared/source'
import type { Prepared } from '../src/shared/submission'
import { database, sqliteQuery } from './db'

it('keeps multi-part output private, verifies its digest and expires abandoned transfers', async () => {
  const store = database()()
  const query = sqliteQuery(temporary)
  const tx = new Transfer(query, store)
  const stage = preparation(store, packet, 8)
  const bytes = Buffer.alloc(5 * CHUNK + 37, 21)
  const output = { bytes, hash: fingerprint(bytes), pages: 107, locations: { officer: [59] } }
  await stage.stage(tx, output)
  expect(await stage.available()).toBe(true)
  const saved = await stage.read(tx)
  expect(saved.out.bytes.equals(bytes)).toBe(true)
  expect(saved.id).toMatch(/^render:/)
  expect(await stage.rendered()).toBeUndefined()
  expect(await preparation(store, { ...packet, version: 259 }, 8).available()).toBe(false)
  await stage.stage(tx, output)
  expect((await stage.read(tx)).id).toBe(saved.id)
  const mismatch = preparation(store, packet, 10)
  await mismatch.stage(tx, { ...output, hash: 'not the digest' })
  await expect(mismatch.read(tx)).rejects.toThrow(/changed/)
  await expire(query, store.tenant, Date.now() + 3601000)
  await expect(stage.read(tx)).rejects.toThrow(/expired/)
})

const packet = { id: 'programme', version: 258 }
const proof: Proof = {
  kind: 'file',
  space: '11',
  page: '22',
  id: 'att31',
  version: 1,
  size: 341012,
  sha: 'a'.repeat(64),
}
const rendered: Prepared = {
  proof,
  pages: 107,
  locations: { officer: [59] },
  name: 'review.pdf',
  kind: 'form',
  at: 10,
}
const signed = { ...proof, id: 'att32', sha: 'b'.repeat(64) }

it('recovers a private output after interruption without advancing the submission', async () => {
  const journal = database()
  const store = journal('reviewer')
  const stage = preparation(store, packet, 6)
  expect(await stage.rendered()).toBeUndefined()
  await stage.remember(rendered)
  expect(await preparation(journal('reviewer'), packet, 6).rendered()).toEqual(rendered)
  await expect(stage.remember({ ...rendered, pages: 1 })).rejects.toThrow()
  expect(await store.get('submission', packet.id)).toBeUndefined()
  await expect(stage.requireComparison(signed)).rejects.toThrow(/Compare/)
})

it('binds each step to the actor, tenant, settings and exact packet revision', async () => {
  const journal = database()
  const store = journal('officer')
  const stage = preparation(store, packet, 6)
  await stage.remember(rendered)
  await stage.compared(signed)
  await stage.compared(signed)
  expect(await stage.requireComparison(signed)).toEqual(signed)
  for (const other of [
    proof,
    { ...signed, version: 2 },
    { ...signed, page: '23' },
    { ...signed, space: '12' },
  ])
    await expect(stage.requireComparison(other)).rejects.toThrow(/Compare/)
  for (const next of [
    preparation(journal('reviewer'), packet, 6),
    preparation(journal('officer', 'other'), packet, 6),
    preparation(store, packet, 7),
    preparation(store, { ...packet, version: 259 }, 6),
    preparation(store, { ...packet, id: 'other' }, 6),
  ]) {
    expect(await next.rendered()).toBeUndefined()
    await expect(next.requireComparison(signed)).rejects.toThrow(/Compare/)
  }
})
