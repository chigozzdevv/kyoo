import { fill, PDFDocument, rectangle } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { certification } from '../src/forms/nuc'
import { compareBatch, compareSigned, staticPdf } from '../src/server/fileChecks'
import { preparation } from '../src/server/preparation'
import { database } from './db'

async function pages() {
  const pdf = await PDFDocument.create()
  for (let n = 1; n <= 60; n++) pdf.addPage([612, 792]).drawText('Page ' + n)
  return pdf
}

// A plain test square checks the appearance stream. No signature or signer is generated.
async function square(page: number, top: number, flags = 4, empty = false) {
  const pdf = await pages()
  const contents = empty ? [] : [rectangle(0, 0, 10, 10), fill()]
  const graphic = pdf.context.register(pdf.context.formXObject(contents, { BBox: [0, 0, 10, 10] }))
  const stamp = pdf.context.obj({
    Type: 'Annot',
    Subtype: 'Stamp',
    Rect: [210, 792 - top - 10, 220, 792 - top],
    F: flags,
    AP: { N: graphic },
  })
  pdf.getPage(page - 1).node.addAnnot(pdf.context.register(stamp))
  return staticPdf(await pdf.save(), true)
}

describe('external certification', () => {
  it('resumes in order and isolates progress across users, changed files and packet revisions', async () => {
    const source = await pages()
    const bytes = await source.save()
    const proof = {
      id: 'att1',
      kind: 'file' as const,
      space: '12',
      page: '44',
      sha: 'a'.repeat(64),
      size: bytes.length,
      version: 1,
    }
    const other = { ...proof, id: 'att2', sha: 'b'.repeat(64) }
    const store = database(),
      packet = { id: 'test', version: 2 }
    const state = (who = 'officer', version = 2) =>
      preparation(store(who), { ...packet, version }, 5)
    const advance = (stage = state(), file = other) =>
      stage.compareNext(proof, file, 60, bytes, bytes)
    expect(await advance()).toBe(20)
    expect(await advance(state('elsewhere'))).toBe(20)
    expect(await advance(state('officer', 3))).toBe(20)
    expect(await advance(state(), { ...other, sha: 'c'.repeat(64) })).toBe(20)
    expect(await advance()).toBe(40)
    await expect(advance()).rejects.toThrow(/unchanged/)
    await expect(state().requireComparison(other)).rejects.toThrow(/Compare/)
    const progress = { checked: 40, original: 0, returned: 0 }
    await expect(compareBatch(bytes, bytes, 61, progress)).rejects.toThrow(/every approved page/)
    await expect(
      compareBatch(bytes, bytes, 60, { ...progress, original: 3000000 }),
    ).rejects.toThrow(/smaller files/)
    const edited = await PDFDocument.load(bytes)
    edited.getPage(48).drawText('Change', { x: 40, y: 150 })
    const amended = await edited.save()
    expect(Buffer.from(amended).equals(Buffer.from(bytes))).toBe(false)
    await expect(compareBatch(bytes, amended, 60, progress)).rejects.toThrow(/Page 49/)
  })
  it('keeps page drawings stable across loads and catches changes that leave text intact', async () => {
    const pdf = await pages()
    const bytes = await pdf.save()
    const base = await staticPdf(bytes, true)
    expect(await staticPdf(bytes, true)).toEqual(base)
    const changed = await PDFDocument.load(bytes)
    changed.getPage(37).drawRectangle({ x: 0, y: 0, width: 40, height: 40 })
    const result = await staticPdf(await changed.save(), true)
    expect(result[37].text).toEqual(base[37].text)
    expect(() => compareSigned(base, result)).toThrow(/Page 38/)
    changed.getPage(58).drawRectangle({ x: 0, y: 0, width: 50, height: 40 })
    const altered = await staticPdf(await changed.save(), true)
    expect(() => compareSigned(result, altered)).toThrow(/Page 59/)
  })
  it('only identifies visible, printable annotations inside the certification line for officer review', async () => {
    const page = certification.page
    await expect(square(5, 160)).rejects.toThrow(/page 5\./)
    await expect(square(page, 138)).rejects.toThrow(/between Rank and Date/)
    await expect(square(page, 179)).rejects.toThrow(/between Rank and Date/)
    await expect(square(page, 160, 4, true)).rejects.toThrow(/printable/)
    await expect(square(page, 160, 0)).rejects.toThrow(/printable/)
    await expect(square(page, 160, 6)).rejects.toThrow(/printable/)
    const visible = await square(page, 160)
    expect(visible.filter((p) => p.signature)).toEqual([visible[page - 1]])
  })
})
