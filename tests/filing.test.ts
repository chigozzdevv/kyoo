import { describe, expect, it } from 'vitest'
import { cac } from '../src/forms/abet'
import { ssf } from '../src/forms/nuc'
import { compareSigned, outward } from '../src/server/fileChecks'
import { confirmReceipt, deliveryFiles, receiptFields } from '../src/server/filing'
import { checkGuide, criterionLabel, filingLabel, requiredFiles } from '../src/shared/delivery'
import type { Review } from '../src/shared/review'
import { type Proof, revKey } from '../src/shared/source'
import type { Handoff, Packet } from '../src/shared/submission'
import { abetEditions } from '../src/standards/abet'

it('suggests only unambiguous receipt details and keeps message IDs separate', () => {
  const line = 'Received 2025-01-17 Reference TEST-151.'
  expect(receiptFields(line + ' ' + line)).toEqual({ reference: 'TEST-151', date: '2025-01-17' })
  expect(receiptFields(line + ' 2025-01-18 Reference TEST-156')).toEqual({
    reference: undefined,
    date: undefined,
  })
  expect(receiptFields('Reference number: 2025-01-17').reference).toBeUndefined()
  expect(receiptFields('03/04/2026').date).toBeUndefined()
  expect(receiptFields('Message-ID: <ref@archive.invalid>\r\n', true).reference).toBe(
    'ref@archive.invalid',
  )
})
it('keeps version labels distinct without repeating an edition or clause', () => {
  expect(filingLabel('Board', '2026', '2026 · Semester review')).toBe(
    'Board · 2026 · Semester review',
  )
  expect(filingLabel('Teaching · History', 'Teaching · History')).toBe('Teaching · History')
  expect(criterionLabel('1. Academic calendars', 'Academic calendars')).toBe(
    '1. Academic calendars',
  )
  expect(criterionLabel('2.1. Programme overview', 'Programme')).toBe(
    '2.1. Programme overview · Programme',
  )
  expect(filingLabel('Board', '2025', '2026')).toBe('Board · 2025 · 2026')
})
const file = (n: number): Proof => ({
  kind: 'file',
  page: '2',
  id: 'att' + n,
  version: 1,
  space: '1',
  sha: String(n).repeat(64),
  size: 100,
})
const guide: Handoff = {
  channel: 'Portal',
  process: 'Visit',
  officer: 'Dean',
  role: 'Dean',
  deadline: '2027-07-01',
  destination: 'https://amsapp.abet.org/',
  copies: 0,
  printed: false,
  primary: '',
  transcripts: true,
  confirmed: true,
  instructions: {
    source: revKey(file(9)),
    excerpt: 'Delivery instructions',
    part: 1,
    location: 'Paragraph 4',
  },
  extras: [],
}
const review: Review = {
  name: 'Department',
  campus: 'Campus',
  owner: 'lead',
  opened: 1,
  plan: {
    owner: 'lead',
    cycle: '2027–28',
    periodReason: '',
    examSessions: [],
    calendarSessions: [],
    confirmed: false,
    milestones: [],
  },
  work: [],
  selected: ['exam'],
  edition: abetEditions[0],
  checks: [],
  reason: '',
}
const approval = { actor: 'Reviewer', reason: 'Verified approved files', at: 1 }

describe('external handoff boundaries', () => {
  it('blocks an incorrect destination, missing authority, or inclusion of transcripts', () => {
    checkGuide(guide, review, [], cac)
    expect(() => checkGuide({ ...guide, role: 'Officer' }, review, [], cac)).toThrow(/dean/)
    expect(() =>
      checkGuide({ ...guide, destination: 'https://abet.org.example.org/' }, review, [], cac),
    ).toThrow(/portal/)
    expect(() => checkGuide({ ...guide, transcripts: false }, review, [], cac)).toThrow(
      /transcript/,
    )
    expect(() => checkGuide({ ...guide, primary: 'index' }, review, [])).toThrow(/independently/)
  })
  it('limits the automatic file list to applicable submission records', () => {
    const docs = ['exam', 'timetable', 'curriculum', 'calendar', 'staff', 'ug-1'].map(
      (rule, i) => ({ scope: 'rule' as const, proof: file(i + 1), rules: [rule], labels: [] }),
    )
    const allowed = requiredFiles(ssf, { entries: {} }, docs)
    expect([...allowed.keys()]).toEqual([1, 2, 3, 4].map((n) => revKey(file(n))))
    expect(requiredFiles(cac, { entries: {} }, docs).size).toBe(0)
  })
  it('only serves the signed final form to the assigned officer', () => {
    const p: Packet = {
      institution: 'A',
      at: 1,
      review: 1,
      number: 1,
      sources: [],
      entries: {},
      guide: { ...guide, channel: 'Email', role: 'Officer', copies: 1 },
      approval,
      prepared: { kind: 'form', pages: 60, name: 'Form.pdf', proof: file(1), locations: {}, at: 1 },
      enclosures: [{ proof: file(1), name: 'Form.pdf', purpose: 'Form' }],
    }
    expect(() => deliveryFiles(p, 'Dean')).toThrow(/verify/)
    p.sign = { mode: 'Attested', compared: 60, ...approval, actor: 'Dean' }
    expect(() => deliveryFiles(p, 'Dean')).toThrow(/signed/)
    p.sign.mode = 'Signed'
    p.sign.proof = file(2)
    expect(() => deliveryFiles(p, 'Dean')).toThrow(/printed/)
    if (p.guide) p.guide.printed = true
    expect(deliveryFiles(p, 'Dean')[0].proof).toEqual(file(2))
    expect(() => deliveryFiles(p, 'Reviewer')).toThrow(/officer/)
  })
  it('rejects a missing page, altered response or unchanged certification', () => {
    const base = Array.from({ length: 60 }, (_, i) => ({
      size: '612x792',
      text: 'Page ' + i,
      signature: 'original',
    }))
    expect(() => compareSigned(base, base)).toThrow(/unchanged/)
    expect(() => compareSigned(base, base.slice(1))).toThrow(/every approved/)
    const different = structuredClone(base)
    different[58].signature = 'changed'
    different[37].text = 'Edited'
    expect(() => compareSigned(base, different)).toThrow(/Page 38/)
  })
  it('rejects internal links and draft state at the file boundary', async () => {
    await expect(
      outward('Minutes.txt', Buffer.from('/wiki/spaces/private'), 'NUC'),
    ).rejects.toThrow(/private/)
    await expect(outward('Transcript.pdf', Buffer.from('Record'), 'ABET')).rejects.toThrow(
      /transcripts/,
    )
    await expect(outward('Draft.txt', Buffer.from('Record'), 'NUC')).rejects.toThrow(/draft/)
  })
  it('requires a successful dated confirmation with a separate reference', () => {
    const receipt = { date: '2025-01-17', reference: 'TEST-151', observed: 'Delivery verified' }
    const text = 'Received on 17 January 2025. Reference TEST-151.'
    const check = (body: string, title = 'Confirmation.txt', proof = file(2)) =>
      confirmReceipt(receipt, proof, title, body, [file(1)], 'UTC', Date.UTC(2025, 1, 1))
    check(text)
    const withoutNote = { ...receipt, observed: '' }
    expect(() =>
      confirmReceipt(
        withoutNote,
        file(2),
        'Receipt.pdf',
        text,
        [file(1)],
        'UTC',
        Date.UTC(2025, 1, 1),
      ),
    ).not.toThrow()
    expect(() =>
      confirmReceipt(
        withoutNote,
        file(2),
        'Receipt.png',
        text,
        [file(1)],
        'UTC',
        Date.UTC(2025, 1, 1),
      ),
    ).toThrow(/readable/)
    for (const bad of [
      'Draft email',
      'Preview',
      'Upload failed',
      'Not submitted',
      'Unsent',
      'Simulated confirmation',
    ])
      expect(() => check(bad + ' ' + text)).toThrow()
    expect(() => check(text, 'File.txt', file(1))).toThrow(/separate/)
    expect(() => check(text.replace('151', '152'))).toThrow(/reference/)
    expect(() => check(text.replace('17', '16'))).toThrow(/date/)
    expect(() => check('Message-ID: TEST-151\nDate: 17 January 2025', 'Draft.eml')).toThrow()
  })
})
