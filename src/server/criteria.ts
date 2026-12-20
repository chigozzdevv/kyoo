import type { Assessment, PresentedItem } from '../shared/review'
import type { Rule } from '../shared/standards'

type Signal = [string, RegExp]
type EvidenceTest = { relevant: RegExp; signals: Signal[] }
const rubric = /\b(?:rubric|marking scheme|grading|assessment (?:criteria|matrix))\b/i
const syllabus =
  /\b(?:course (?:outline|content|syllabus)|syllab(us|i)|curriculum map|module handbook)\b/i
const ai = /\b(?:AI|artificial intelligence|ML|machine learning|neural (?:networks?|models?))\b/i
const scopes: Record<string, EvidenceTest> = {
  'ai-design': {
    relevant: rubric,
    signals: [
      ['AI methods', ai],
      [
        'Project or complex problem',
        /\b(?:complex|capstone|final.project|final.year|integrative project)\b/i,
      ],
      ['Design', /\bdesign\w*\b/i],
      ['Implementation', /\b(?:implement\w*|build\w*|prototype)\b/i],
      [
        'Evaluation of the solution',
        /\b(?:evaluation of (?:the )?(?:solution|model|system|performance)|(?:model|solution|system|performance) evaluation|evaluat\w* (?:the |an? |their )?(?:ai |trained )?(?:model|solution|system|performance)|benchmark\w*|validation metrics|test (?:the )?model|performance metrics|accuracy against)\b/i,
      ],
    ],
  },
  'ai-ops': {
    relevant: syllabus,
    signals: [
      ['AI systems', ai],
      ['Architecture', /\barchitectur\w*\b/i],
      [
        'Infrastructure',
        /\b(?:infrastructure|compute clusters?|accelerators?|cloud compute|distributed training)\b/i,
      ],
      [
        'Operations',
        /\b(?:ml[ -]?ops|ai[ -]?ops|machine learning operations|ai operations|operational monitoring|model monitoring|production operations|production deployment)\b/i,
      ],
      [
        'Workflows',
        /\b(?:work[ -]?flows?|pipelines?|continuous (?:deployment|integration|delivery))\b/i,
      ],
    ],
  },
  'ai-safe': {
    relevant: /\b(?:ethics?|ethical|responsible AI|AI safety)\b/i,
    signals: [
      ['AI', ai],
      ['Security', /\b(?:security|secure|adversarial)\b/i],
      ['Ethics', /\bethic\w*\b/i],
      ['Responsibility', /\b(?:responsib\w*|accountab\w*|fairness|bias mitigation)\b/i],
    ],
  },
  'ai-practice': {
    relevant:
      /\b(?:application (?:area|domain)|applied AI|project brief|case study|field project)\b/i,
    signals: [
      ['AI', ai],
      [
        'Application area',
        /\b(?:(?:application (?:area|domain)|industry|sector)\s*[:–-]\s*[a-z]{4,}|healthcare|agricultur\w*|robotics|finance|transport\w*|biomedic\w*|manufacturing|energy)\b/i,
      ],
      [
        'Applied task',
        /\b(?:build|classify|predict|implement|detect|optimi[sz]e|evaluate|develop|design|apply|train|deploy|create|analyse|analyze|solve|forecast)\s+(?!(?:and|or)\b)[a-z0-9]/i,
      ],
    ],
  },
}
// Share only fixed criterion names. File names, quotations, source locations
// and the rest of an assessment stay in the academic review.
export function topicPrompt(rule: Rule, item: PresentedItem) {
  const test = rule.impact === 'cac-ai-2027' && scopes[rule.id]
  if (!test || item.status !== 'Needs checking' || item.denied) return
  const questions = item.options.filter((o) => !o.rejected && !o.stale && !o.retired)
  if (
    !questions.length ||
    !questions.every(
      (o) => o.result === 'question' && o.reason.startsWith('Check for missing coverage of '),
    )
  )
    return
  const gaps = test.signals
    .map(([label]) => label)
    .filter((label) => questions.every((o) => !o.points.some((p) => p.startsWith(label + ' · '))))
  return gaps.length
    ? 'Please provide evidence of the following topics. ' +
        gaps.join(' · ') +
        '. Identify the relevant section when submitting the file.'
    : undefined
}
export function considers(rule: Rule, text: string) {
  return rule.impact === 'cac-ai-2027' && scopes[rule.id]?.relevant.test(text)
}
function supported(text: string, re: RegExp) {
  return text
    .split(/[.;\n]/)
    .some(
      (s) =>
        re.test(s) &&
        !/\b(?:no|not|not yet|without|lacks?|omit\w*|missing|exclude\w*|pending|tbd)\b/i.test(s),
    )
}
function appliedEvidence(part: string) {
  let separator: string | undefined
  return part
    .split(/\n/)
    .filter((line) => {
      if (/\bcourse (?:title|name|code)\b/i.test(line) && /\bcredits?\b/i.test(line)) {
        separator = ['\t', ';', ','].find((s) => line.split(s).length >= 4)
      }
      if (separator && line.split(separator).length >= 4) return false
      return (
        !/^\s*(?:(?:degree )?program(?:me)?|department|campus|award)(?: name| code)?\s*[:=]/i.test(
          line,
        ) && !/\s[·|]\s[^.]*\bcampus\s*$/i.test(line)
      )
    })
    .join('\n')
}
export function interpretAI(rule: Rule, parts: string[], subject: boolean): Assessment | undefined {
  const test = scopes[rule.id]
  if (!test || rule.impact !== 'cac-ai-2027') return
  const text = parts.join('\n')
  // A list of courses can contain names of domains and techniques. It cannot
  // establish a student's applied task without an assignment or description.
  const evidence = rule.id === 'ai-practice' ? parts.map(appliedEvidence) : parts
  const index = evidence.findIndex((part) => test.relevant.test(part))
  const location = index < 0 ? 'Document' : 'Part ' + (index + 1)
  const points: string[] = [],
    missing: string[] = []
  if (index < 0) missing.push(rule.proof)
  for (const [name, re] of test.signals) {
    const n = evidence.findIndex((s) => supported(s, re))
    if (n < 0) missing.push(name)
    else points.push(name + ' · Part ' + (n + 1))
  }
  if (!subject || !ai.test(text))
    return {
      location,
      points,
      result: 'question',
      reason: 'Verify the exact programme and AI context before relying on this evidence.',
    }
  if (missing.length)
    return {
      location,
      points,
      result: 'question',
      reason:
        'Check for missing coverage of ' +
        missing.join(', ') +
        '. Cite the relevant portion or request updated evidence.',
    }
  return {
    location,
    points,
    result: 'match',
    reason:
      'The source identifies the programme and addresses each topic. Review the cited parts and confirm the depth of coverage.',
  }
}
export function improvement(parts: string[]): Assessment {
  const text = parts.join('\n')
  const points: string[] = []
  const missing: string[] = []
  const ratio = (label: RegExp, name: string) => {
    const hit = text.match(label)
    if (!hit) return
    const [a, b] = [Number(hit[1]), Number(hit[2])]
    if (a > b || b <= 0 || !Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return
    const percent = (a * 100) / b
    points.push(name + ' · ' + a + ' / ' + b + ' = ' + Number(percent.toFixed(3)) + '%')
    return percent
  }
  const before = ratio(
    /(?:baseline|initial|before|first measurement)[^0-9\n]{0,45}(\d+)\s*(?:\/|of|out of)\s*(\d+)/i,
    'Initial measurement',
  )
  const after = ratio(
    /(?:follow[- ]?up|subsequent|after|second measurement|reassessment)[^0-9\n]{0,45}(\d+)\s*(?:\/|of|out of)\s*(\d+)/i,
    'Subsequent measurement',
  )
  const target = text.match(/\btarget\s*(?::|of|is|=)?\s*(\d+(?:\.\d+)?)\s*%/i)
  if (target && Number(target[1]) <= 100) points.push('Local target · ' + target[1] + '%')
  if (!/\boutcome\s*(?:[A-Z0-9]+|:)/i.test(text)) missing.push('defined student outcome')
  if (before === undefined) missing.push('initial measurement')
  if (!/\b(?:action taken|intervention|implemented|introduced|revised|redesigned)\b/i.test(text))
    missing.push('implemented action')
  if (after === undefined) missing.push('follow-up measurement')
  if (before !== undefined && after !== undefined)
    points.push('Change · ' + Number((after - before).toFixed(3)) + ' percentage points')
  return {
    result: 'question',
    points,
    reason: missing.length
      ? 'Identify the ' + missing.join(', ') + '. Record any outstanding measurement explicitly.'
      : 'Confirm the outcome, comparable cohorts, dates, decision and action. A change alone cannot establish causation.',
    location: 'Assessment and action record',
  }
}
