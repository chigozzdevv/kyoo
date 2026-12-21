import { describe, expect, it } from 'vitest'
import { verifyExcerpt } from '../src/forms/citations'
import { ssf } from '../src/forms/nuc'
import { readReturn, returnTemplate } from '../src/forms/returns'
import { blankAnswer } from '../src/forms/schema'

const scope = { institution: 'Test University', name: 'Economics', cycle: 'Review' }
const sample = returnTemplate(ssf, scope)
const parse = (s: string) => readReturn(ssf, scope, 'file/site/page/record@2', s, {})
function put(s: string, id: string, ...values: string[]) {
  return s.replace(
    new RegExp('^"' + id + '","",.*$', 'm'),
    [id, '', 'Registry return', ...values].map((x) => '"' + x + '"').join(','),
  )
}
describe('Approved academic returns', () => {
  it('maps a repeated question once and preserves physical source lines', async () => {
    const doc = put(put(sample, 'university', 'Test University'), 'programme', 'B.Sc. Economics')
    const result = await parse(doc)
    expect(result.map((i) => i.field.id)).toEqual(['university', 'programme'])
    for (const { answer: a } of result) {
      const c = a.citations[0]
      const block = doc
        .split('\r\n')
        .slice((c.fromLine ?? 0) - 1, c.toLine)
        .join('\n')
      expect(c.source).toMatch(/@2$/)
      verifyExcerpt(block, c.excerpt)
      expect(c.excerpt).toContain(a.value)
    }
  })
  it('keeps full tables and orders prerequisites before dependent rows', async () => {
    const term = (y: number) =>
      '"fullTime","","Registry return","' + y + '","12","12","10","9","N/A","N/A"'
    const doc = put(sample, 'programme', 'Economics').replace(
      /^"fullTime","",.*$/m,
      [2023, 2024, 2025].map(term).join('\r\n'),
    )
    const rows = await parse(doc)
    expect(rows.map((i) => i.field.id)).toEqual(['programme', 'fullTime'])
    expect(rows[1].answer.rows).toHaveLength(3)
    expect(rows[1].answer.citations[0]).toMatchObject({ first: 1, last: 3 })
    await expect(parse(doc.replace(term(2025), term(2024)))).rejects.toThrow()
  })
  it('refuses cross-cycle data, hidden line breaks, repeated blocks and missing reasons', async () => {
    const doc = put(sample, 'university', 'Test University')
    await expect(parse(doc.replace('Review', 'Elsewhere'))).rejects.toThrow(/template/)
    await expect(parse(doc.replace('Registry return', 'Memo\nline two'))).rejects.toThrow(
      /one line/,
    )
    await expect(parse(doc + 'university,University name,,Answer')).rejects.toThrow(/group/)
    await expect(parse(doc.replace('Registry return', ''))).rejects.toThrow(/source note/)
    expect(() => returnTemplate(ssf, { ...scope, name: '=1' })).toThrow()
  })
  it('respects existing choices and distinguishes an explained absence from a missing answer', async () => {
    const doc = put(
      put(put(sample, 'proprietorHome', 'N/A'), 'byLaw', 'No'),
      'lawSteps',
      'University trust charter',
    )
    const result = await parse(doc)
    expect(result[0].answer.na).toBe(true)
    await expect(
      readReturn(ssf, scope, 'record', doc, { byLaw: { ...blankAnswer(), value: 'Yes' } }),
    ).rejects.toThrow(/does not apply/)
    await expect(parse(put(sample, 'university', 'N/A'))).rejects.toThrow()
  })
})
