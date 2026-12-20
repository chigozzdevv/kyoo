import { expect, it } from 'vitest'
import { table } from '../src/server/timetable'
import { checkSelection, paperCopyName, pastedSource } from '../src/shared/paste'

it('suggests a reusable text filename only when the course and session are known', () => {
  const name = paperCopyName('BF411', '2025/2026 · First')
  expect(name).toBe('BF411 2025-2026 First.txt')
  expect(pastedSource(name, 'Course code: BF415').name).toBe(name)
  expect(paperCopyName(undefined, '2025/2026')).toBe('')
  expect(paperCopyName('CS101', '')).toBe('')
  expect(paperCopyName('A'.repeat(142), 'First')).toBe('')
})
it('keeps Unicode, blank fields and line breaks in a pasted record', async () => {
  const v = 'code,name,unit\r\n101,"Lab, practical",\r\n202,Économie,Finance\n'
  const copy = pastedSource(' register.CSV ', v)
  expect(copy.name).toBe('register.CSV')
  expect(copy.type).toBe('text/csv')
  expect(await copy.text()).toBe(v)
  expect(table(await copy.text())[1]).toEqual(['101', 'Lab, practical', ''])
  expect(await pastedSource('proof.txt', '  copied\n').text()).toBe('  copied\n')
})
it('prevents text masquerading as signed originals and ambiguous multi-file pastes', () => {
  for (const name of ['../a.txt', 'paper.pdf', 'form.docx', 'f.xml', '.txt'])
    expect(() => pastedSource(name, 'a')).toThrow()
  for (const data of ['\0bytes', '  \n']) expect(() => pastedSource('a.txt', data)).toThrow()
  const two = [pastedSource('a.txt', 'A'), pastedSource('b.csv', 'B')]
  expect(() => checkSelection(two, false, '.csv,.txt')).toThrow(/one file/)
  expect(() => checkSelection(two, true, '.pdf')).toThrow(/choose/)
  expect(() => checkSelection(two, true, '.txt,.csv')).not.toThrow()
})
