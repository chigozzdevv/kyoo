import { expect, it } from 'vitest'
import { Paper } from '../src/server/pdf'
import { extract } from '../src/server/text'

it('round-trips legible local text and refuses to certify a missing field or clip overflow', async () => {
  const paper = await Paper.open('Institution', 1)
  const page = paper.add()
  expect(paper.fit(page, [45, 30, 120, 20], 'Ọ̀ṣun · ₦350.72')).toBe(true)
  expect(paper.fit(page, [50, 65, 40, 12], 'Long answer '.repeat(6))).toBe(false)
  expect(() => paper.print(page, 'bad bounds', 600, 10, 10)).toThrow(/beyond/)
  await expect(paper.finish(['address'])).rejects.toThrow(/absent/)
  paper.mark('address', page)
  const out = await paper.finish(['address'])
  expect((await extract('output.pdf', out.bytes)).parts[0].normalize('NFC')).toContain('₦350.72')
  expect(out.locations.address).toEqual([1])
})

it('rejects an unofficial form before touching answers', async () => {
  const { undergraduate } = await import('../src/server/nucOutput')
  await expect(undergraduate(new Uint8Array([1, 2]), {}, 1)).rejects.toThrow(/verified August/)
})

it('preserves the order, Unicode and blank pages of a real multi-page PDF when exporting text', async () => {
  const { plainText } = await import('../src/shared/pdfText')
  const paper = await Paper.open('Exam', 1)
  paper.print(paper.add(), 'Question 1 · ₦125', 45, 55, 12)
  paper.add()
  paper.print(paper.add(), 'Question 2 · ₦170', 45, 55, 12)
  const out = await paper.finish([], [2])
  const pages = (await extract('paper.pdf', out.bytes)).parts
  expect(pages).toHaveLength(3)
  expect(
    plainText(pages)
      .split('\f')
      .map((page) => page.trim()),
  ).toEqual(['Question 1 · ₦125', '', 'Question 2 · ₦170'])
})
