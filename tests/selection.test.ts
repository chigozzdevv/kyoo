import { expect, it } from 'vitest'
import { Paper } from '../src/server/pdf'
import { checkSelection, isReceiptFile } from '../src/shared/selection'
import { MAX_BYTES } from '../src/shared/source'

it('allows existing receipt attachments without allowing pages, issues or unrelated file types', () => {
  for (const suffix of ['PDF', 'txt', 'eml', 'jpg', 'jpeg', 'png']) {
    expect(isReceiptFile('file', 'Receipt.' + suffix)).toBe(true)
  }
  expect(isReceiptFile('page', 'Receipt.pdf')).toBe(false)
  expect(isReceiptFile('jira', 'Receipt.pdf')).toBe(false)
  expect(isReceiptFile('file', 'Receipt.pdf.zip')).toBe(false)
})

it('allows a PDF with no OS type association and a corrected upload with the same name', async () => {
  for (const question of ['Question 1', 'Question 1 and Question 2']) {
    const paper = await Paper.open('Exam', 1)
    const page = paper.add()
    paper.print(page, question, 45, 55, 12)
    const { bytes } = await paper.finish([])
    const copy = new File([Uint8Array.from(bytes)], 'Exam.PDF')
    expect(copy.type).toBe('')
    expect(() => checkSelection([copy], false, '.pdf')).not.toThrow()
  }
})

it('validates the whole batch before starting any transfer', () => {
  const table = new File(['course,session'], 'timetable.CSV')
  const files = [table, new File(['Hello'], 'notes.txt')]
  expect(() => checkSelection(files, false, '.csv,.txt')).toThrow(/one file/)
  expect(() => checkSelection(files, true, '.csv')).toThrow(/notes.txt/)
  expect(() => checkSelection(files, true, '.txt,.csv')).not.toThrow()
})

it('rejects unsupported, empty and oversize files even when the chooser allows all types', () => {
  for (const name of ['file', 'no.exe', '.pdf', 'a'.repeat(143) + '.pdf']) {
    expect(() => checkSelection([new File(['Content'], name)], false, '.pdf')).toThrow()
  }
  for (const size of [0, MAX_BYTES + 1]) {
    expect(() =>
      checkSelection([new File([new Uint8Array(size)], 'test.pdf')], false, '.pdf'),
    ).toThrow(/12 MB/)
  }
})
