import { expect, it } from 'vitest'
import { applyRegister, directoryRows } from '../src/server/register'
import type { Member } from '../src/shared/access'
import { directoryColumns } from '../src/shared/directory'

const head = directoryColumns.join(',')
const people: Member[] = [
  { id: 'employee-1', name: 'Registry lead', roles: ['lead'] },
  { id: 'employee-2', name: 'Exams coordinator', roles: ['contributor'] },
]
const row =
  'CS,Computer Science,North,Computing,BSc,Undergraduate,Yes,Computing|C S,Registry lead,employee-2,,Computing|Computer science'
const read = (text: string, members = people) =>
  directoryRows({ parts: [head + '\n' + text] }, members)
it('resolves aliases and distinct contacts to stable identities, separates campuses and keeps previous staff', () => {
  const [a, b] = read(row + '\n' + row.replace('North', 'South'))
  expect(a.id).not.toBe(b.id)
  expect(a.data).toMatchObject({
    code: 'CS',
    owner: 'employee-1',
    head: 'employee-2',
    aliases: ['Computing', 'C S'],
  })
  expect(read(row.replace('Computer Science', 'CS degree'))[0].id).toBe(a.id)
  const empty = read(row.split(',').slice(0, 6).join(','))[0]
  expect(applyRegister(a.data, empty.data)).toEqual(a.data)
  expect(() => read(row + '\n' + row)).toThrow(/repeats/)
  expect(() => read(row, [...people, { ...people[0], id: 'other' }])).toThrow(/unambiguous/)
  expect(() => read(row.replace('employee-2', 'not registered'))).toThrow(/unambiguous/)
})
