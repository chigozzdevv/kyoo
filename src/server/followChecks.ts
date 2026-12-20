import { dateOptions, verifyExcerpt } from '../forms/citations'
import { ensure } from '../shared/errors'
import type { AuthorityInput, Delivery, Finding, Reference } from '../shared/follow'
import type { Work } from '../shared/review'
import { extension, type SourceData } from '../shared/source'
import type { Action } from './inspections'
export function referenceFor(input: AuthorityInput, doc: SourceData): Reference {
  const { source: _, ...detail } = input
  const canRead = doc.document.parts.some((s) => s.trim())
  const image =
    doc.proof.kind === 'file' && ['png', 'jpg', 'jpeg', 'pdf'].includes(extension(doc.title))
  if (input.transcribed) {
    ensure(image && !canRead, 'For searchable documents, cite the exact source passage.')
  } else {
    ensure(canRead, 'Use a readable record or verify a transcription against the original image.')
    verifyExcerpt(doc.document.parts[input.part - 1], input.excerpt)
  }
  return { ...detail, proof: doc.proof }
}
export function verifyFindings(doc: SourceData, action: Action<'report'>) {
  for (const issue of action.report.issues) {
    if (!action.report.source.transcribed)
      verifyExcerpt(doc.document.parts[issue.part - 1], issue.excerpt)
    else verifyExcerpt(action.report.source.excerpt, issue.excerpt)
  }
}
export function checkLetter(doc: SourceData, input: Action<'outcome'>['letter']) {
  const passages = input.source.transcribed ? input.source.excerpt : doc.document.parts.join('\n')
  if (input.decision.length >= 3) verifyExcerpt(input.source.excerpt, input.decision)
  else
    ensure(
      input.source.excerpt.split(/[^\p{L}\p{N}]+/u).includes(input.decision),
      'Use the exact decision code in the cited passage.',
    )
  ensure(
    dateOptions(passages).includes(input.date),
    'The decision date must appear in the letter or its verified transcription.',
  )
  for (const item of [...input.conditions, ...(input.report ? [input.report] : [])]) {
    verifyExcerpt(passages, item.text)
    if (item.due)
      ensure(
        dateOptions(passages).includes(item.due),
        'Check the condition or report deadline against the letter.',
      )
  }
}

export function correctiveFor(item: Finding, work: Work[]) {
  const w = work.find((x) => x.id === item.work)
  ensure(
    w && w.extra?.purpose === 'finding' && w.extra.target === item.id,
    'Open the corrective request linked to this finding.',
  )
  return w
}
export function dueWithin(due: string, deadline: string, day: string) {
  ensure(due >= day, 'Choose today or a future due date.')
  ensure(
    due <= (deadline < day ? day : deadline),
    'Set the internal due date no later than the response deadline. For a missed deadline, request the correction today.',
  )
}

export function checkReuse(
  delivery: Action<'respond'>['delivery'],
  sha: string,
  replies: Delivery[],
  response: boolean,
) {
  const same = replies.find((r) => r.proof.sha === sha)
  if (!same) return
  ensure(
    response && delivery.grouped,
    'Supply a separate receipt or verify that this delivery covered more than one response.',
  )
  ensure(
    same.reference === delivery.receipt.reference && same.date === delivery.receipt.date,
    'This receipt is already linked to a different date or reference.',
  )
}
