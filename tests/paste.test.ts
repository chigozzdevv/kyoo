import { expect, it } from 'vitest'
import { table } from '../src/server/timetable'
import { checkSelection, pastedSource } from '../src/shared/paste'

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
