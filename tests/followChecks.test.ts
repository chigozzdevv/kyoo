import { expect, it } from 'vitest'
import {
  checkLetter,
  checkReuse,
  dueWithin,
  referenceFor,
  verifyFindings,
} from '../src/server/followChecks'
import type { Action } from '../src/server/inspections'
import type { Delivery } from '../src/shared/follow'
import { baseRef, type Proof, type SourceData } from '../src/shared/source'

const proof: Proof = {
  kind: 'file',
  id: 'att8',
  space: '1',
  page: '4',
  version: 2,
  size: 18,
  sha: '0'.repeat(64),
}
const statement =
  'Final decision on 2026-09-01. Interim status. Maintain the new register. Report on progress by 2026-12-01.'
const doc: SourceData = {
  title: 'Authority.pdf',
  href: '',
  type: 'application/pdf',
  proof,
  ref: baseRef(proof),
  document: { parts: [statement] },
}
const source = {
  source: baseRef(proof),
  part: 1,
  location: 'Section 1',
  excerpt: statement,
  checked: true as const,
  transcribed: false,
}
const letter: Action<'outcome'>['letter'] = {
  source,
  decision: 'Interim status',
  conditions: [{ text: 'Maintain the new register' }],
  report: { text: 'Report on progress', due: '2026-12-01' },
  date: '2026-09-01',
  next: '2027-01-01',
  owner: 'officer',
  reminders: [5],
}
it('requires an exact letter, decision wording, condition and report date', () => {
  expect(referenceFor(source, doc).proof).toEqual(proof)
  expect(() => referenceFor({ ...source, part: 2 }, doc)).toThrow(/passage/)
  expect(() => referenceFor({ ...source, transcribed: true }, doc)).toThrow(/searchable/)
  expect(() => checkLetter(doc, letter)).not.toThrow()
  expect(() => checkLetter(doc, { ...letter, decision: 'Full term' })).toThrow(/passage/)
  expect(() => checkLetter(doc, { ...letter, conditions: [{ text: 'Other obligation' }] })).toThrow(
    /passage/,
  )
  expect(() =>
    checkLetter(doc, { ...letter, report: { text: 'Report on progress', due: '2027-01-01' } }),
  ).toThrow(/deadline/)
  expect(() => checkLetter(doc, { ...letter, date: '2026-09-02' })).toThrow(/decision date/)
})
it('checks each page and keeps the internal action date within the external deadline', () => {
  const action: Action<'report'> = {
    action: 'report',
    report: {
      source,
      kind: 'Formal report',
      complete: true,
      received: '2026-09-03',
      issues: [
        {
          rule: 'lab',
          concern: 'New records',
          requested: 'Maintain the new register',
          part: 2,
          location: 'Section 1',
          deadline: '2026-10-03',
          excerpt: 'Maintain the new register',
        },
      ],
    },
  }
  expect(() => verifyFindings(doc, action)).toThrow(/passage/)
  action.report.issues[0].part = 1
  expect(() => verifyFindings(doc, action)).not.toThrow()
  expect(() => dueWithin('2026-10-04', '2026-10-03', '2026-09-15')).toThrow(/no later/)
  expect(() => dueWithin('2026-10-07', '2026-10-03', '2026-10-07')).not.toThrow()
})
it('requires an explicit combined response for a shared acknowledgement and rejects reuse for a new report', () => {
  const receipt = {
    date: '2026-09-01',
    reference: 'ACK-112',
    alreadySent: false,
    observed: 'Received',
    confirmed: true as const,
  }
  const replies: Delivery[] = [{ ...receipt, proof, by: 'officer', at: 1 }]
  const delivery = { proof: doc.ref, receipt, grouped: true }
  expect(() => checkReuse(delivery, proof.sha, replies, true)).not.toThrow()
  expect(() => checkReuse({ ...delivery, grouped: false }, proof.sha, replies, true)).toThrow(
    /separate/,
  )
  expect(() => checkReuse(delivery, proof.sha, replies, false)).toThrow(/separate/)
  expect(() =>
    checkReuse(
      { ...delivery, receipt: { ...receipt, reference: 'ACK-113' } },
      proof.sha,
      replies,
      true,
    ),
  ).toThrow(/different/)
})
