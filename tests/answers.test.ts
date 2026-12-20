import { describe, expect, it } from 'vitest'
import { dateOptions, factCheck, suggestValues, verifyExcerpt } from '../src/forms/citations'
import { ssf } from '../src/forms/nuc'
import { blankAnswer } from '../src/forms/schema'
import { mapped } from '../src/forms/templates'
import { answerSet, commitAnswer, getField } from '../src/server/answerStore'
import { freeze, invalidate, unlink } from '../src/server/binder'
import type { Review } from '../src/shared/review'
import { type Proof, revKey } from '../src/shared/source'
import type { Packet } from '../src/shared/submission'
import { abetEditions } from '../src/standards/abet'
import { nuc } from '../src/standards/nuc'
import { database } from './db'

const by = { at: 100, actor: 'reviewer', reason: 'Approved on record' }
const doc: Proof = {
  kind: 'file',
  id: 'att13',
  space: '1',
  page: '10',
  version: 2,
  sha: 'a'.repeat(64),
  size: 28,
}
const cite = {
  source: revKey(doc),
  location: 'Section 2',
  part: 1,
  excerpt: 'Date of establishment 10 October 2012',
}
const fact = {
  ...blankAnswer(),
  value: '2012-10-10',
  citations: [cite],
  reason: 'Date of the senate resolution',
}
const empty = (): Packet => ({
  number: 1,
  at: 5,
  review: 3,
  institution: 'University',
  sources: [],
  entries: {},
})
describe('answer provenance', () => {
  it('binds exact templates to a verified edition and level', () => {
    expect(mapped(nuc)).toEqual(ssf)
    expect(mapped({ ...nuc, rev: 2 })).toBeUndefined()
    expect(mapped(abetEditions[2])).toBeUndefined()
    expect(mapped({ ...abetEditions[0], track: 'EAC' })).toBeUndefined()
    expect(mapped({ ...abetEditions[1], level: 'Master’s' })).toBeUndefined()
  })
  it('rejects an unsupported date and a first-intake date without establishment evidence', () => {
    const f = getField(ssf, 'established')
    expect(dateOptions('10 Oct. 2012 and October 12, 2013')).toEqual(['2012-10-10', '2013-10-12'])
    expect(dateOptions('2026-02-29')).toEqual([])
    const first = 'First intake 12 October 2013'
    const options = suggestValues(f, [cite.excerpt, first])
    expect(options[1].warning).toContain('intake')
    expect(() => factCheck(f, { ...fact, value: options[1].value }, [first])).toThrow(/intake/)
    expect(() => factCheck(f, fact, [first])).toThrow(/date/)
    expect(() => factCheck(f, { ...fact, reason: '' }, [cite.excerpt])).toThrow()
    factCheck(f, fact, [cite.excerpt])
    expect(() => verifyExcerpt(first, cite.excerpt)).toThrow(/passage/)
  })
  it('requires every reported count in the cited range and rejects unbound rows', () => {
    const f = getField(ssf, 'fullTime')
    const a = {
      ...blankAnswer(),
      rows: [
        ['2024/25', '1', '2', '3', '4', '0', 'N/A'],
        ['2025/26', '1', '2', '3', '4', '0', 'N/A'],
      ],
      citations: [{ ...cite, first: 1, last: 1 }],
    }
    expect(() => factCheck(f, a, ['2024/25 1 2 3 4 0'])).toThrow(/row 2/)
    a.citations[0].last = 2
    expect(() => factCheck(f, a, ['2024/25 1 2 3 4 0'])).toThrow(/Row 2/)
    factCheck(f, a, ['Returns 2024/25 1 2 3 4 0 and 2025/26 1 2 3 4 0'])
  })
  it('keeps financial precision, grouping and signs when checking totals and quoted numbers', () => {
    const f = {
      id: 'cost',
      title: 'Cost',
      kind: 'table' as const,
      columns: [{ title: 'Amount', type: 'money' as const }],
    }
    const verify = (value: string, passage: string) =>
      factCheck(f, { ...fact, value: '', rows: [[value]] }, [passage])
    verify('1000', 'Budget 1,000.00')
    verify('1250.9', 'Amount 1,250.90')
    verify('1000', 'Amount 1\u202f000')
    verify('999999999999999.01', 'Amount 999,999,999,999,999.01')
    for (const [value, passage] of [
      ['1', '1,000'],
      ['0', '1,000'],
      ['5', '-5'],
      ['5', '−5'],
      ['25', '2024/25'],
      ['5', '0.5'],
      ['45', '4,5'],
      ['999999999999999.01', '999999999999999.02'],
    ])
      expect(() => verify(value, passage), passage).toThrow(/Amount/)
    const narrative = { ...f, kind: 'narrative' as const }
    expect(() =>
      factCheck(narrative, { ...fact, value: 'There were 5.' }, ['The change was -5.']),
    ).toThrow(/number/)
    factCheck(
      narrative,
      { ...fact, value: 'The cost was 1500.25.' },
      ['See approved calculations.'],
      ['1,500.25'],
    )
  })
  it('matches whole source words within one citation and separates establishment from intake', () => {
    const text = { id: 'title', title: 'Name', kind: 'text' as const }
    expect(() => factCheck(text, { ...fact, value: 'Art' }, ['Artificial Intelligence'])).toThrow(
      /exact/,
    )
    factCheck(text, { ...fact, value: 'Art' }, ['School of Art.'])
    expect(() =>
      factCheck(text, { ...fact, citations: [cite, cite], value: 'Art History' }, [
        'Art',
        'History',
      ]),
    ).toThrow(/exact/)
    expect(() =>
      factCheck({ ...text, kind: 'choice' }, { ...fact, value: 'No', reason: '' }, ['Nocturnal']),
    ).toThrow(/Explain/)
    expect(dateOptions('1 Mayhem 2024 or 1 Marching 2024')).toEqual([])
    expect(dateOptions('3 Sept. 2024')).toEqual(['2024-09-03'])
    const f = getField(ssf, 'established')
    const source = 'Department established on 10 October 2012. First intake 12 October 2013.'
    expect(() => factCheck(f, { ...fact, value: '2013-10-12' }, [source])).toThrow(/intake/)
    expect(() =>
      factCheck(f, { ...fact, value: '2013-10-12' }, ['First intake\n12 October 2013']),
    ).toThrow(/intake/)
    expect(() =>
      factCheck(f, { ...fact, citations: [cite, cite] }, ['Established on 10', 'October 2012']),
    ).toThrow(/date/)
    factCheck(f, fact, [source])
  })
  it('rejects truncated quotes but accepts a later, complete occurrence', () => {
    for (const [source, clipped] of [
      ['The total was 500.', 'The total was 5'],
      ['The rate was 5.75%.', 'The rate was 5'],
      ['The rate was 5.75%.', 'The rate was 5.75'],
      ['Total 1,000.', 'Total 1'],
      ['Total 1,000.', 'Total 1,'],
      ['Total 1\u202f000.', 'Total 1'],
      ['Missing 2027-03-01', 'Missing 2027'],
      ['Loss −500 credits', '500 credits'],
      ['Not accredited', 'credited'],
      ['Artificial Intelligence', 'Art'],
    ])
      expect(() => verifyExcerpt(source, clipped), source).toThrow(/complete/)
    verifyExcerpt('The total was 500. The total was 5.', 'The total was 5')
    verifyExcerpt('Annual return \n 50.4%', 'Annual return 50.4%')
  })
  it('atomically keeps concurrent corrections and frozen answer history separate', async () => {
    const db = database()
    const a = db(),
      b = db('other')
    const row = await a.append('submission', 'one', 0, 'Frozen', 'one', empty())
    const other = structuredClone(row)
    const f = getField(ssf, 'established')
    await commitAnswer(a, row, ssf, f, 'two', fact, [doc], by)
    await expect(commitAnswer(b, other, ssf, f, 'alt', fact, [doc], by)).rejects.toThrow(/changed/)
    const first = await a.require<Packet>('submission', 'one')
    const updated = { ...fact, value: '2012-11-10' }
    await commitAnswer(b, structuredClone(first), ssf, f, 'three', updated, [doc])
    const final = await b.require<Packet>('submission', 'one')
    expect((await answerSet(a, first)).entries.established.approved).toEqual(by)
    expect((await answerSet(b, final)).answers.established.value).toBe(updated.value)
    expect(final.data.entries.established.approved).toBeUndefined()
    await expect(answerSet(db('other', 'elsewhere'), final)).rejects.toThrow(/missing/)
  })
  it('reopens only dependent answers and holds approved, unsent copies', () => {
    const p = empty()
    const pointer = {
      version: 1,
      links: [revKey(doc)],
      by: by.actor,
      at: 1,
      approved: by,
      na: false,
      bytes: 100,
    }
    p.entries = {
      programme: { ...pointer },
      fullTime: { ...pointer, links: [] },
      established: { ...pointer, links: [] },
    }
    p.approval = by
    p.sign = { ...by, mode: 'Signed', proof: doc, compared: 4 }
    unlink(p, ssf, new Set([revKey(doc)]))
    expect(p.entries.programme.approved).toBeUndefined()
    expect(p.entries.fullTime.approved).toBeUndefined()
    expect(p.entries.established.approved).toEqual(by)
    expect(p.sign).toBeUndefined()
    expect(p.approval).toBeUndefined()
    p.receipt = {
      proof: doc,
      by: 'Officer',
      at: 4,
      date: '2025-01-01',
      reference: 'S',
      alreadySent: false,
      confirmed: true,
      observed: 'Accepted',
      files: [],
    }
    expect(() => invalidate(p, ssf, ['established'])).toThrow(/filed/)
    expect(p.entries.established.approved).toEqual(by)
  })
  it('blocks partial scope before a freeze', () => {
    const r: Review = {
      name: 'Department',
      campus: 'Campus',
      owner: 'lead',
      opened: 1,
      plan: {
        owner: 'lead',
        cycle: '2026',
        periodReason: '',
        examSessions: [],
        calendarSessions: [],
        confirmed: false,
        milestones: [],
      },
      work: [],
      selected: ['exam'],
      edition: nuc,
      checks: [],
      reason: 'Readiness',
    }
    expect(() =>
      freeze({ id: 'x', version: 1, at: 1, action: 'Start', by: 'lead', data: r }, 'University'),
    ).toThrow(/full checklist/)
  })
})
