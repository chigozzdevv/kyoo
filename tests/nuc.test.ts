import { describe, expect, it } from 'vitest'
import { checkTable, checkValue, groups, sum, validateAnswer } from '../src/forms/calculate'
import { ssf } from '../src/forms/nuc'
import { nucChecks, nucReconcile } from '../src/forms/nucChecks'
import {
  applies,
  assertTemplate,
  blankAnswer,
  dependentIds,
  places,
  questions,
} from '../src/forms/schema'

const field = (id: string) => {
  const f = questions(ssf).find((q) => q.id === id)
  if (!f) throw Error(id)
  return f
}
const answer = (rows: string[][] = []) => ({ ...blankAnswer(), rows })
describe('NUC/SSF/UG August 2025', () => {
  it('maps every response page, leaves the external signature clear and shares repeated answers', () => {
    assertTemplate(ssf)
    expect(ssf.sheets.map((s) => s.page)).toEqual(
      Array.from({ length: 60 }, (_, i) => i + 1).filter((n) => ![1, 3, 4, 31, 60].includes(n)),
    )
    expect(places(ssf, 'programme').map((s) => s.page)).toEqual([32, 35, 52])
    expect(places(ssf, 'university').map((s) => s.page)).toEqual([2, 5])
    expect(ssf.sheets.at(-1)?.fields.map((f) => f.id)).toEqual(['signatory', 'rank', 'completed'])
    expect(dependentIds(ssf, 'programme')).toContain('employers')
    expect(dependentIds(ssf, 'university')).not.toContain('established')
  })
  it('requires the applicable supporting file or explanation', () => {
    expect(applies(field('priorDecision'), {})).toBe(false)
    expect(applies(field('priorDecision'), { priorVisit: { ...answer(), value: 'Yes' } })).toBe(
      true,
    )
    expect(() => validateAnswer(field('priorDecision'), answer())).toThrow(/document/)
    expect(() =>
      validateAnswer(field('established'), { ...answer(), na: true, reason: 'Unknown date' }),
    ).toThrow()
    expect(checkValue('date', '2025-02-29')).toBeTruthy()
    expect(checkValue('date', '2024-02-29')).toBe('')
    expect(checkValue('text', '/wiki/spaces/ABC')).toBeTruthy()
  })
  it('keeps zero, absence and inapplicability distinct and computes every enrolment total', () => {
    const f = field('fullTime')
    const input = [2023, 2024, 2025].map((y) => [String(y), '11', '12', '0', '15', 'N/A', 'N/A'])
    const output = checkTable(f, input)
    expect(output.map((r) => r.at(-1))).toEqual(['38', '38', '38'])
    expect(groups(f, output)[0].totals).toEqual([
      'Total',
      '33',
      '36',
      '0',
      '45',
      'N/A',
      'N/A',
      '114',
    ])
    input[1][2] = ''
    expect(() => checkTable(f, input)).toThrow(/Row 2/)
    input[1] = input[0]
    expect(() => checkTable(f, input)).toThrow(/repeats/)
  })
  it('checks pass rates and denominators, including an empty class', () => {
    const f = field('graduateFt')
    const rows = checkTable(f, [
      ['2023', '6', '0', '0', '0', '2', '10'],
      ['2024', 'N/A', 'N/A', 'N/A', 'N/A', '0', '0'],
      ['2025', '0', '0', '0', '0', '4', '3'],
    ])
    expect(rows[0].slice(-2)).toEqual(['8', '80'])
    expect(rows[1].at(-1)).toBe('N/A')
    expect(() => nucChecks(f, rows, {})).toThrow(/Row 3/)
  })
  it('requires ten graduate ratings per year regardless of the numbering on the original', () => {
    const f = field('employers')
    const rows = Array.from({ length: 30 }, (_, i) => [
      String(2022 + Math.floor(i / 10)),
      String(i),
      'employer',
      'role',
      'assessment',
    ])
    expect(checkTable(f, rows)).toHaveLength(30)
    expect(() => checkTable(f, rows.slice(0, 29))).toThrow(/10 entries/)
    expect(() => checkTable(f, [...rows.slice(0, 29), rows[0]])).toThrow(/repeats/)
  })
  it('detects a missing course or staff profile and mismatched budget provisions', () => {
    const data = {
      courses: answer([
        ['A', 'Title'],
        ['B', 'Title B'],
      ]),
      teaching: answer([['First'], ['Second']]),
    }
    expect(() => nucChecks(field('workload'), [['One', 'Core', 'A', '1', 'Title']], data)).toThrow(
      /Include B/,
    )
    expect(() => nucChecks(field('teachingData'), [['First']], data)).toThrow(/one profile/)
    expect(() =>
      nucReconcile({
        allocation: answer([['2024', '20']]),
        librarySpend: answer([['2024', 'Books', '21', '2']]),
        programmeSpend: answer([['2024', 'Books', '15', '2']]),
      }),
    ).toThrow(/provisions/)
    expect(sum(['999999999999999.99', '0.02'])).toBe('1000000000000000.01')
  })
})
