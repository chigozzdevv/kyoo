import { describe, expect, it } from 'vitest'
import { cac, eac } from '../src/forms/abet'
import { ssf } from '../src/forms/nuc'
import { mapped } from '../src/forms/templates'
import { requireOriginal, saveOriginal, visibleOriginal } from '../src/server/original'
import { baseRef, type Proof } from '../src/shared/source'
import { nuc } from '../src/standards/nuc'
import { database } from './db'

const source: Proof = {
  kind: 'file',
  id: 'att42',
  space: '20',
  page: '25',
  version: 1,
  size: 715024,
  sha: ssf.official?.sha ?? '',
}
const readable = async (proof: Proof) => ({
  record: { title: 'Official form.pdf', type: 'application/pdf', href: '', ref: baseRef(proof) },
})

describe('verified original templates', () => {
  it('requires the exact edition, file type and commission', () => {
    expect(mapped(nuc)).toBe(ssf)
    expect(mapped({ ...nuc, rev: 2 })).toBeUndefined()
    expect(
      mapped({
        ...nuc,
        sources: nuc.sources.map((s) => ({ ...s, url: 'https://example.org/changed' })),
      }),
    ).toBeUndefined()
    expect(() => requireOriginal(ssf, { ...source, kind: 'page' })).toThrow()
    expect(() => requireOriginal(ssf, { ...source, sha: 'incorrect' })).toThrow()
    expect(() => requireOriginal(undefined, source)).toThrow()
    expect(() => requireOriginal(cac, { ...source, sha: eac.official?.sha ?? '' })).toThrow()
    expect(requireOriginal(ssf, source)).toBe(source)
  })
  it('never reuses an inaccessible or superseded version, or crosses an installation boundary', async () => {
    const account = database()
    const store = account()
    await saveOriginal(store, ssf, source, 0, 'initial')
    expect(await visibleOriginal(account('other'), ssf, readable)).toEqual({
      version: 1,
      proof: source,
      title: 'Official form.pdf',
    })
    expect(await visibleOriginal(account('other', 'two'), ssf, readable)).toEqual({ version: 0 })
    expect(await visibleOriginal(store, cac, readable)).toEqual({ version: 0 })
    expect(await visibleOriginal(store, ssf, async () => ({ denied: true }))).toEqual({
      version: 1,
    })
    expect(
      await visibleOriginal(store, ssf, async (p) => ({ ...(await readable(p)), stale: true })),
    ).toEqual({ version: 1 })
  })
  it('preserves earlier originals and rejects competing updates', async () => {
    const db = database()
    const a = db(),
      b = db('reviewer')
    const pinned = await saveOriginal(a, ssf, source, 0, 'first')
    const other = { ...source, id: 'att49' }
    await saveOriginal(b, ssf, other, 1, 'second')
    await expect(saveOriginal(a, ssf, source, 1, 'competing')).rejects.toThrow(/changed/i)
    expect((await visibleOriginal(a, ssf, readable)).proof).toEqual(other)
    expect((await a.require('original', ssf.id, pinned.version)).data).toEqual(source)
  })
})
