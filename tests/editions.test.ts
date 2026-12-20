import { describe, expect, it } from 'vitest'
import { applicable, type Scope, subjectsFor } from '../src/shared/applicable'
import { rule } from '../src/shared/standards'
import { abetEditions, changeGroup } from '../src/standards/abet'
import { institutionalEditions } from '../src/standards/institutional'
import { nuc } from '../src/standards/nuc'

const ai: Scope = { name: 'Artificial Intelligence and Robotics', level: 'Undergraduate' }
const mechanical: Scope = { name: 'Mechanical Engineering', level: 'Undergraduate' }
const business: Scope = { name: 'Accounting', level: 'Undergraduate' }
const [computing, engineering, previous] = abetEditions
describe('Published editions and scope', () => {
  it('has a defined and cited test for every rule, distinct identifiers and effective scope', () => {
    const all = [nuc, ...abetEditions, ...institutionalEditions]
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length)
    for (const ed of all) {
      expect(new Set(ed.rules.map((r) => r.id)).size).toBe(ed.rules.length)
      for (const r of ed.rules) {
        expect(rule.parse(r)).toEqual(r)
        expect(ed.sources.some((s) => s.id === r.source && s.url?.startsWith('https://'))).toBe(
          true,
        )
      }
    }
  })
  it('distinguishes the institutional cohorts and does not select a programme', () => {
    const [hlc, fifteen, fourteen] = institutionalEditions
    expect(
      institutionalEditions.every((e) => e.subject === 'Institution' && !applicable(e, ai)),
    ).toBe(true)
    expect(hlc.rules).toHaveLength(18)
    expect(fifteen.rules).toHaveLength(6)
    expect(fourteen.rules).toHaveLength(8)
    expect(fifteen.cohort).not.toEqual(fourteen.cohort)
  })
  it('keeps computing, engineering and NUC degree requirements distinct', () => {
    expect(applicable(engineering, mechanical)).toBe(true)
    expect(applicable(computing, mechanical)).toBe(false)
    expect(applicable(computing, business)).toBe(false)
    expect(applicable(computing, { ...ai, level: 'Master’s' })).toBe(false)
    expect(subjectsFor(nuc, business).rules).toHaveLength(24)
    expect(subjectsFor(nuc, ai).rules.find((r) => r.id === 'siwes')?.location).toBe(23)
    expect(subjectsFor(engineering, mechanical).rules.map((r) => r.id)).toContain('mechanical')
    expect(subjectsFor(computing, ai).rules.filter((r) => r.impact === changeGroup)).toHaveLength(6)
    expect(subjectsFor(previous, ai).rules.some((r) => r.impact === changeGroup)).toBe(false)
    expect(
      subjectsFor(computing, { ...ai, name: 'Machine Learning and Computer Science' })
        .rules.filter((r) => r.policy)
        .map((r) => r.policy?.minimum),
    ).toEqual([30, 40, 15, 42, 9])
    expect(
      subjectsFor(computing, {
        ...ai,
        name: 'Intelligent Systems',
        disciplines: ['AI and machine learning'],
      }).rules,
    ).toEqual(subjectsFor(computing, ai).rules)
  })
})
