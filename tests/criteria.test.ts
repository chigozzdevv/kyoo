import { expect, it } from 'vitest'
import { courseMap, evaluateCredits } from '../src/server/credits'
import { improvement } from '../src/server/criteria'
import { assess } from '../src/server/evidence'
import { expected } from '../src/server/expectations'
import { creditColumns } from '../src/shared/credits'
import type { Programme } from '../src/shared/directory'
import { abetEditions, changeGroup } from '../src/standards/abet'

const programme = (code: string): Programme => ({
  code,
  name: 'Machine Learning ' + code,
  department: 'Computing',
  award: 'BSc',
  campus: 'North',
  level: 'Undergraduate',
  aliases: [],
  graduated: 'Yes',
})
const sheet = (code: string, scope = 'Full', math = 'Mathematics') =>
  [
    creditColumns.join(','),
    ...Array.from({ length: 40 }, (_, i) =>
      [
        code,
        'Day',
        'C' + (i + 1),
        'Course ' + (i + 1),
        6,
        0.5,
        'Approved two units per hour',
        i < 14 ? 'AI and computing' : i < 17 ? math : 'General education',
        240,
        scope,
      ].join(','),
    ),
  ].join('\n')
const ai = { category: 'AI and computing', minimum: 42 },
  p = programme('ABC')
it('reconciles original and semester credits across the entire degree, not the preview', () => {
  const map = sheet(p.code)
  const check = (file: string) => evaluateCredits({ parts: [file] }, p, ai)
  const [track] = courseMap({ parts: [map] }, p, ai).tracks
  expect(track).toMatchObject({ required: 240, total: 240, eligible: 42, complete: true })
  expect(track.courses[0]).toMatchObject({ hours: 3, counted: 3, location: 'Row 2' })
  expect(check(map).result).toBe('match')
  expect(check(sheet(p.code, 'Preview')).result).toBe('wrong')
  expect(check(map.split('\n').slice(0, 18).join('\n')).result).toBe('wrong')
  expect(check(map.replace('C12,', 'C11,')).reason).toMatch(/repeats/)
  expect(
    check(map.replace('AI and computing', 'AI and computing=6 | Mathematics=2')).reason,
  ).toMatch(/allocates/)
  expect(
    check(map.replace('AI and computing', 'AI and computing=4 | Mathematics=2')).reason,
  ).toMatch(/needs 1 more/)
  expect(
    check(map.replace('AI and computing', 'AI and computing=3 | AI and computing=3')).reason,
  ).toMatch(/repeat/)
  expect(
    evaluateCredits(
      { parts: [map, map.replaceAll('Day', 'Evening').replace('AI and computing', 'Other')] },
      p,
      ai,
    ).reason,
  ).toMatch(/Evening needs 3/)
})
it('checks 18 programme-clause pairs from the source text and identifies only two gaps', () => {
  const rules = abetEditions[0].rules.filter((r) => r.impact === changeGroup)
  const gaps: string[] = []
  for (const code of ['ALP', 'BET', 'GAM']) {
    const p = programme(code)
    const documents: Record<string, string> = {
      'ai-ops':
        'AI Systems syllabus. Architecture and infrastructure. Training workflows. ' +
        (code === 'BET'
          ? 'No production operations.'
          : 'Model monitoring and production operations.'),
      'ai-design':
        'Capstone AI project rubric. Design and implementation. ' +
        (code === 'ALP' ? 'No model evaluation.' : 'Model evaluation.'),
      'ai-safe': 'Responsible AI, ethics and security. Bias mitigation.',
      'ai-practice':
        'Applied AI project brief. Students must build an agricultural forecasting model.',
      'ai-hours': sheet(code),
      'ai-math': sheet(code),
    }
    for (const rule of rules) {
      const text = (rule.policy ? '' : 'Programme: ' + code + '\n') + documents[rule.id]
      if (
        assess(rule, expected(rule, rule.title), { document: { parts: [text] } }, p).result !==
        'match'
      )
        gaps.push(code + ' ' + rule.id)
    }
  }
  expect(gaps).toEqual(['ALP ai-design', 'BET ai-ops'])
  const rule = rules[0]
  expect(
    assess(
      rule,
      expected(rule, rule.title),
      {
        document: {
          parts: [
            'Programme: DIFFERENT\nAI capstone project rubric. Design and implementation. Model evaluation.',
          ],
        },
      },
      p,
    ).result,
  ).toBe('wrong')
})
it('separates measurements and an action from any claim about causation', () => {
  const r = improvement([
    'Outcome 4. Baseline 34 of 50. Target 75%. Intervention implemented. Follow-up 41 of 50.',
  ])
  expect(r.points).toContain('Change · 14 percentage points')
  expect(r.points).toContain('Local target · 75%')
  expect(r.reason).toMatch(/causation/)
  expect(improvement(['Baseline 50 of 30. Follow-up 1 of 0.']).reason).toMatch(
    /initial measurement.*follow-up/,
  )
})
