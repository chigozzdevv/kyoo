import { strToU8, zipSync } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { adfText, extract, storageText } from '../src/server/text'
import { offerings } from '../src/server/timetable'
import { expire, Transfer, temporary } from '../src/server/transfer'
import { details, scheduleColumns } from '../src/shared/directory'
import { CHUNK, fileLabel, refKey } from '../src/shared/source'
import { database, sqliteQuery } from './db'

const subject = details.parse({
  name: 'Illustration',
  code: 'ILL',
  aliases: ['Illustration BA'],
  department: 'Arts',
  campus: 'A',
  award: 'BA',
  level: 'Undergraduate',
  graduated: 'Yes',
})
const cfg = {
  sessions: [
    { name: '2024/25', terms: [{ name: 'First', start: '2024-10-01', end: '2025-03-21' }] },
  ],
}
const headings = scheduleColumns.join(',')
const row = 'ILL,ILL401,Life drawing,400,2024/25,First,Yes,,2025-02-10,ILL-401'
const parse = (...rows: string[]) =>
  offerings({ parts: [[headings, ...rows].join('\n')] }, subject, cfg)
describe('Source provenance and schedule ingestion', () => {
  it('hides only the Confluence upload suffix on display labels', () => {
    expect(fileLabel('Senate · Minutes · a41bce890512.pdf')).toBe('Senate · Minutes.pdf')
    for (const name of [
      'December · a41bce890512',
      'v2 · read me.pdf',
      'Part 1 · c125.csv',
      'Report · abcd12345678.signed.docx',
    ])
      expect(fileLabel(name)).toBe(name)
  })
  it('handles text PDFs and rejects blank, inaccessible or unreadable content', async () => {
    const doc = await PDFDocument.create()
    doc.addPage().drawText('Course code: ILL401')
    const contents = await extract('assessment.pdf', await doc.save())
    expect(contents.parts).toEqual(['Course code: ILL401'])
    for (const ext of ['gif', 'pdf', 'png', 'docx', 'xlsx'])
      expect((await extract('a.' + ext, strToU8('ILL401'))).issue).toBeTruthy()
    const blank = await PDFDocument.create()
    blank.addPage()
    expect((await extract('blank.pdf', await blank.save())).issue).toMatch(/readable/)
  })
  it('preserves citations and blank cells in real Confluence rows and skips metadata', () => {
    const body =
      '<table>' +
      [headings, row]
        .map(
          (r) =>
            '<tr>' +
            r
              .split(',')
              .map((v) => '<td><p>' + v + '</p></td>')
              .join('') +
            '</tr>',
        )
        .join('') +
      '</table>'
    const cells = storageText(body)
    const data = offerings({ parts: [cells] }, subject, cfg)
    expect(data.rows[0]).toEqual({
      ...parse(row).rows[0],
      core: undefined,
      date: '2025-02-10',
      location: 'Row 2',
    })
    expect(storageText('<ac:parameter>Ignored</ac:parameter><p>C&amp;C</p>')).toBe('C&C')
    expect(adfText({ type: 'paragraph', content: [{ type: 'text', text: 'Evidence' }] })).toBe(
      'Evidence\n',
    )
    expect(() => storageText('<!DOCTYPE bad><a/>')).toThrow()
  })
  it('reads named Confluence characters once and preserves literal source text', () => {
    expect(storageText('<p>BF &middot; Accounts&nbsp;&amp; Payments &ndash; 2026</p>')).toBe(
      'BF · Accounts & Payments – 2026',
    )
    expect(storageText('<p>R&D &lt;title&gt; &amp;copy; &unknown; &#xB7;</p>')).toBe(
      'R&D <title> &copy; &unknown; ·',
    )
    expect(storageText('<p><![CDATA[A &middot; B & C]]></p><p>&ldquo;Paper&rdquo;</p>')).toBe(
      'A &middot; B & C\n“Paper”',
    )
    expect(() => storageText('<p><![CDATA[unclosed</p>')).toThrow()
  })
  it('uses shared strings and cell coordinates and omits deleted document runs', async () => {
    const sheet =
      '<worksheet><sheetData><row><c t="s" r="A1"><v>0</v></c><c t="inlineStr" r="C1"><is><t>Course</t></is></c></row></sheetData></worksheet>'
    const xlsx = zipSync({
      'xl/sharedStrings.xml': strToU8('<sst><si><t>Code</t></si></sst>'),
      'xl/worksheets/sheet1.xml': strToU8(sheet),
    })
    expect((await extract('schedule.xlsx', xlsx)).parts).toEqual(['Code\t\tCourse'])
    const word = zipSync({
      'word/document.xml': strToU8('<w:p><w:del><w:t>Old</w:t></w:del><w:t>Final</w:t></w:p>'),
    })
    expect((await extract('roster.docx', word)).parts).toEqual(['Final'])
  })
  it('identifies each row, excludes unrelated units and refuses ambiguous dates and duplicates', () => {
    const valid = parse(row, row.replace('ILL,', 'Other,'))
    expect(valid.rows).toHaveLength(1)
    expect(valid.skipped).toBe(1)
    expect(valid.rows[0]).toMatchObject({
      name: 'Life drawing',
      final: true,
      date: '2025-02-10',
      aliases: ['ILL-401'],
    })
    expect(() => parse(row, row.replace('ILL401', 'ILL 401'))).toThrow(/repeats/)
    expect(() => parse(row.replace('2025-02-10', '2025-05-10'))).toThrow(/outside/)
    expect(() => parse(row.replace('2025-02-10', '2025-02-30'))).toThrow(/YYYY/)
    expect(() => parse(row.replace('Yes', ''))).toThrow(/Yes or No/)
    expect(() => parse(row.replace('First', 'Winter'))).toThrow(/semester/)
    expect(() => parse(row.replace('ILL,', 'Accounts,'))).toThrow(/No rows/)
  })
  it('lets the owner retry an upload at the part limit and releases expired capacity before the sweep', async () => {
    const query = sqliteQuery(temporary)
    const db = database()
    const a = new Transfer(query, db('one'))
    const b = new Transfer(query, db('two'))
    const otherSite = new Transfer(query, db('one', 'another'))
    for (let i = 0; i < 180; i++) await a.save('job' + i, 0, 'QUJD', 100)
    await expect(a.save('job0', 0, 'QUJD', 101)).resolves.toEqual({ seq: 0 })
    await expect(a.save('other', 0, 'QUJD', 101)).rejects.toThrow(/retry in 60 minutes/)
    for (const t of [b, otherSite]) await t.save('job1', 0, 'QUJD', 101)
    await a.finish('job1')
    await expect(a.join('job1', 3, 110)).rejects.toThrow(/expired/)
    for (const t of [b, otherSite]) expect((await t.join('job1', 3, 110)).toString()).toBe('ABC')
    await a.save('other', 0, 'QUJD', 101)
    await expect(a.save('job0', 0, 'QUJD', 3600100)).rejects.toThrow(/expired/)
    await a.save('fresh', 0, 'QUJD', 3600100)
    await expire(query, 'one', 3600100)
    expect((await a.join('fresh', 3, 3600101)).toString()).toBe('ABC')
  })
  it('reassembles bounded, expiring, account-specific upload parts without accepting gaps or overwrites', async () => {
    const query = sqliteQuery(temporary)
    const db = database()
    const tx = new Transfer(query, db('person'))
    const bytes = Buffer.alloc(CHUNK + 9, 35)
    const b64 = bytes.subarray(0, CHUNK).toString('base64')
    await tx.save('upload', 0, b64, 100)
    await tx.save('upload', 0, b64, 100)
    await expect(tx.save('upload', 0, 'QUJD', 100)).rejects.toThrow(/part/)
    await expect(tx.join('upload', bytes.length, 101)).rejects.toThrow()
    await tx.save('upload', 1, bytes.subarray(CHUNK).toString('base64'), 110)
    await expect(
      new Transfer(query, db('other')).join('upload', bytes.length, 111),
    ).rejects.toThrow()
    await expect(
      new Transfer(query, db('person', 'two')).join('upload', bytes.length, 111),
    ).rejects.toThrow()
    expect((await tx.join('upload', bytes.length, 111)).equals(bytes)).toBe(true)
    await expire(query, 'one', 3600200)
    await expect(tx.join('upload', bytes.length, 111)).rejects.toThrow()
  })
})

import { listingIds, newestRefs, verifyListing } from '../src/server/versions'

it('never takes a release file from a collection, even beside older candidates', () => {
  const files = Array.from({ length: 68 }, (_, i) => ({
    id: 'att' + (i + 1),
    kind: 'file' as const,
    space: '24',
    page: '81',
    version: 2,
  }))
  const required = new Set(files.slice(0, 62).map(refKey))
  expect(listingIds(files, required)).toEqual(new Set(files.slice(62).map((f) => f.id)))
  expect(listingIds(files.slice(0, 65), required).size).toBe(0)
  expect(listingIds(files, true).size).toBe(0)
  expect(listingIds(files, false).size).toBe(68)
})

it('chooses the newest revision before testing an eventually consistent attachment list', () => {
  const initial = { id: 'att74', kind: 'file' as const, space: '42', page: '62', version: 1 }
  const revised = { ...initial, version: 2 }
  const list = { title: 'Test', type: 'application/pdf', href: '/', ref: initial }
  const newest = [...newestRefs([revised, initial]).values()]
  expect(newest).toEqual([revised])
  expect(verifyListing(newest[0], list)).toBe(false)
  expect(verifyListing(newest[0], { ...list, ref: revised })).toBe(true)
  expect(verifyListing(initial, { ...list, ref: { ...initial, page: '63' } })).toBe(false)
  expect(verifyListing(initial, undefined)).toBe(false)
})
