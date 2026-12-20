import { expect, it } from 'vitest'
import { courseMap, evaluateCredits } from '../src/server/credits'
import { improvement, topicPrompt } from '../src/server/criteria'
import { assess, upsertCandidate } from '../src/server/evidence'
import { expected } from '../src/server/expectations'
import { creditColumns } from '../src/shared/credits'
import type { Programme } from '../src/shared/directory'
import type { Candidate } from '../src/shared/review'
import { revKey } from '../src/shared/source'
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

it('distinguishes an applied project from course titles, then refreshes only undecided matches on rescan', () => {
  const rule = abetEditions[0].rules.find((v) => v.id === 'ai-practice')
  if (!rule) throw new Error('Expected the applied AI rule')
  const item = expected(rule, rule.title)
  const map = sheet(p.code)
    .replace('Course 1,', 'Applied AI,')
    .replace('Course 2,', 'Finance,')
    .replace('Course 3,', 'Classification,')
    .replace('Course 4,', 'Build predictive models,')
  const read = (...parts: string[]) => assess(rule, item, { document: { parts } }, p)
  expect(read(map).result).toBe('question')
  expect(
    read('Programme: ABC Robotics\nApplied AI project brief. Students will build a model.').reason,
  ).toContain('Application area')
  expect(
    read(
      'Programme: ABC\nApplied AI project brief. Domain: agriculture. Students do not build a model.',
    ).reason,
  ).toContain('Applied task')
  const brief =
    'Programme: ABC\nApplied AI project brief. Application domain: agriculture. Students must classify crop damage.'
  expect(read(map, brief).result).toBe('match')
  const old: Candidate = {
    ...read(brief),
    proof: {
      kind: 'file',
      id: 'att5',
      page: '4',
      space: '3',
      version: 1,
      sha: 'a'.repeat(64),
      size: 200,
    },
    trace: { via: 'Teamwork Graph' },
    when: 1,
  }
  const next: Candidate = { ...old, ...read(map), trace: { via: 'Confluence' }, when: 2 }
  item.options = [structuredClone(old)]
  expect(upsertCandidate(item, next)).toMatchObject({
    result: 'question',
    trace: { via: 'Teamwork Graph' },
  })
  item.options = [structuredClone(old)]
  item.accepted = {
    actor: 'reviewer',
    at: 1,
    reason: 'Verified',
    matches: [revKey(old.proof)],
    checks: [],
  }
  expect(upsertCandidate(item, next)).toMatchObject({ result: 'match', when: 1 })
  delete item.accepted
  item.options = [{ ...old, submittedBy: 'staff', request: 'request' }]
  expect(upsertCandidate(item, next)).toMatchObject({ result: 'match', submittedBy: 'staff' })
})

it('names a verified missing topic without relaying an original file or a search result to the recipient', () => {
  const rule = abetEditions[0].rules.find((v) => v.id === 'ai-ops')
  if (!rule) throw Error('Expected the AI operations rule')
  const item = expected(rule, rule.title)
  const text =
    'Programme: ABC\nAI systems syllabus. Architecture and infrastructure, training workflows.'
  const a = assess(rule, item, { document: { parts: [text] } }, p)
  const ref = { kind: 'file' as const, id: 'att10', page: '15', space: '9', version: 1 }
  const record = { ref, title: 'Confidential.pdf', type: 'application/pdf', href: '/restricted' }
  const choice = {
    ...a,
    when: 1000,
    trace: { via: 'Direct' as const },
    proof: { ...ref, sha: 'b'.repeat(64), size: 80 },
    record,
  }
  const view = { ...item, options: [choice], status: 'Needs checking' as const, denied: 0 }
  const hint = topicPrompt(rule, view)
  expect(hint).toContain('Operations')
  expect(hint).not.toMatch(/Confidential|Architecture|att10|restricted|Part 1/)
  expect(topicPrompt(rule, { ...view, denied: 1 })).toBeUndefined()
  expect(topicPrompt(rule, { ...view, options: [{ ...choice, stale: true }] })).toBeUndefined()
  expect(
    topicPrompt(rule, {
      ...view,
      options: [{ ...choice, reason: 'Check for missing coverage of Secret.pdf' }],
    }),
  ).not.toContain('Secret')
})
