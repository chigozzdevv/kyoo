import { describe, expect, it } from 'vitest'
import { cac, eac } from '../src/forms/abet'
import { abetChecks, comparePlan } from '../src/forms/abetChecks'
import { checkTable, groups } from '../src/forms/calculate'
import {
  assertTemplate,
  blankAnswer,
  dependentIds,
  questions,
  type Template,
} from '../src/forms/schema'
import { courseMap } from '../src/server/credits'
import { questionnaire } from '../src/server/questionnaire'
import { creditColumns } from '../src/shared/credits'
import { details } from '../src/shared/directory'

function field(t: Template, id: string) {
  const f = questions(t).find((f) => f.id === id)
  if (!f) throw Error(id)
  return f
}
describe('2027–28 baccalaureate reports', () => {
  it('keeps the two structures, supplemental materials and all five tables distinct', () => {
    for (const t of [cac, eac]) {
      assertTemplate(t)
      for (const table of ['Table 5-1', 'Table 6-1', 'Table 6-2', 'Table D-1', 'Table D-2'])
        expect(t.sheets.some((s) => s.clause === table)).toBe(true)
      for (const s of t.sheets) expect(s.paragraphs?.[0]).toBeGreaterThan(0)
      expect(questions(t).flatMap((f) => (f.kind === 'attachment' ? [f.id] : []))).toEqual([
        'policies',
        'sequenceChart',
        'catalogue',
        'brochures',
      ])
      expect(() => questionnaire(new Uint8Array([0]), t)).toThrow(/original/)
    }
    expect(field(eac, 'plan').columns?.some((c) => c.title === 'Maximum 1')).toBe(true)
    expect(field(cac, 'plan').columns?.some((c) => c.title === 'Average 1')).toBe(true)
    expect(field(cac, 'assignments').columns).toHaveLength(8)
    expect(field(eac, 'assignments').columns).toHaveLength(3)
    expect(cac.official?.sha).not.toBe(eac.official?.sha)
  })
  it('derives rates and change independently and distinguishes missing follow-up', () => {
    const f = field(cac, 'measures')
    const data = { outcomes: { ...blankAnswer(), rows: [['A']] } }
    const row = ['A', 'First', '34', '50', '75', 'Reviewed', 'Next', '41', '50']
    const result = checkTable(f, [row])
    abetChecks(f, result, data, false)
    expect(result[0].slice(-3)).toEqual(['68', '82', '14'])
    const later = checkTable(f, [[...row.slice(0, 7), 'N/A', 'N/A']])
    expect(later[0].slice(-2)).toEqual(['N/A', 'N/A'])
    const invalid = checkTable(f, [[...row.slice(0, 7), '51', '50']])
    expect(() => abetChecks(f, invalid, data, false)).toThrow(/follow-up/)
    expect(dependentIds(cac, 'outcomes')).toContain('improvement')
  })
  it('matches the entire course register even when the displayed subtotal already meets the minimum', () => {
    const programme = details.parse({
      code: 'P',
      name: 'Programme',
      aliases: [],
      level: 'Undergraduate',
      award: 'Degree',
      campus: 'Main',
      department: 'Unit',
      graduated: 'Yes',
    })
    const contents = [
      creditColumns.join(','),
      'P,Main,A,Algorithms,30,1,Catalogue,Computing,35,Full',
      'P,Main,B,Writing,5,1,Catalogue,General education,35,Full',
    ].join('\n')
    const map = courseMap({ parts: [contents] }, programme, { category: 'Computing', minimum: 30 })
    const f = field(cac, 'plan')
    const row = [
      'Main',
      'Term 1',
      'A',
      'Algorithms',
      'R',
      '0',
      '0',
      '30',
      '0',
      '0',
      'F',
      '2024',
      '20',
      '2025',
      '23',
      'N/A',
    ]
    const short = checkTable(f, [row])
    expect(() => comparePlan(short, map, false)).toThrow(/missing B/)
    const rows = checkTable(f, [
      row,
      [
        'Main',
        'Term 2',
        'B',
        'Writing',
        'R',
        '0',
        '0',
        '0',
        '5',
        '0',
        'N/A',
        '2024',
        '15',
        '2025',
        '17',
        'N/A',
      ],
    ])
    comparePlan(rows, map, false)
    abetChecks(f, rows, {}, false)
    expect(groups(f, rows)[0].totals.at(-1)).toBe('35')
    rows[1][7] = '5'
    expect(() => comparePlan(rows, map, false)).toThrow(/allocation/)
  })
  it('requires workload percentages, roster coverage and the complete outcome set', () => {
    const data = { qualifications: { ...blankAnswer(), rows: [['Name', 'Field', 'P', 'T', 'FT']] } }
    const f = field(cac, 'assignments')
    expect(() => abetChecks(f, [['Name', 'FT', 'A', '50', '40', '20']], data, false)).toThrow(
      /100%/,
    )
    expect(() => abetChecks(f, [], data, false)).toThrow(/each faculty/)
    expect(() =>
      abetChecks(field(eac, 'outcomes'), [['A', 'Professional', '1,2,3,4,5']], {}, true),
    ).toThrow(/outcome 6/)
  })
})
