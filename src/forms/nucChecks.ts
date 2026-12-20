import { lookup } from '../shared/directory'
import { ensure } from '../shared/errors'
import { NA, sum } from './calculate'
import type { Answers, Question } from './schema'

const year = (x: string) => x.match(/\d{4}/)?.[0] ?? x
const attendance = (v: string) => (v === NA ? 0 : Number(v))
export function nucChecks(q: Question, rows: string[][], data: Answers) {
  const id = q.id
  for (const [index, r] of rows.entries()) {
    const at = 'Row ' + (index + 1) + ' — '
    switch (id) {
      case 'fullTime':
      case 'partTime':
        ensure(r[7] !== NA, at + 'include at least one applicable level.')
        break
      case 'graduateFt':
      case 'graduatePt':
        ensure(
          r[7] !== NA && Number(r[7]) <= Number(r[6]),
          at + 'award counts cannot exceed the cohort assessed.',
        )
        break
      case 'staffRent':
      case 'studentRent':
        ensure(
          Number(r[2]) <= Number(r[0]),
          at + 'the department count exceeds the on-campus total.',
        )
        break
      case 'courses':
        ensure(lookup(r[0]), at + 'check the course code.')
        break
      case 'teaching':
        ensure(r[3] !== 'Adjunct' || r[4] !== NA, at + 'identify the adjunct’s parent department.')
        break
      case 'turnover':
        ensure(Number(r[3]) === 0 || r[4] !== NA, at + 'include the reason for departures.')
        break
      case 'academicTraining':
      case 'technicalTraining':
      case 'adminTraining':
        ensure(!r.slice(2, 5).every((x) => x === NA), at + 'include the activity.')
        break
      case 'facilities':
        ensure(Number(r[4]) <= Number(r[1]), at + 'the shared count exceeds the number available.')
        if (Number(r[5]))
          ensure(
            r[6] !== NA && r[7] !== NA && Number(r[7]) >= Number(r[6]),
            at + 'check the expansion start and completion years.',
          )
        break
      case 'workload':
      case 'staffWorkload': {
        const staff = id === 'staffWorkload'
        const course = data.courses?.rows.find((c) => lookup(c[0]) === lookup(r[staff ? 3 : 2]))
        ensure(
          course && lookup(course[1]) === lookup(r[staff ? 6 : 4]),
          at + 'check the course code and title against Table 6a.',
        )
        if (staff)
          ensure(
            data.teaching?.rows.some((s) => lookup(s[0]) === lookup(r[1])),
            at + 'identify a teacher from Table 7b.',
          )
        break
      }
      case 'income':
      case 'capital':
      case 'expenses':
        if (r[1] === 'Other' && r.slice(2, -1).some((x) => attendance(x) > 0))
          ensure(r.at(-1) !== NA, at + 'specify the other amount.')
        break
    }
  }
  if (id === 'workload' || id === 'staffWorkload') {
    const codes = new Set(rows.map((r) => lookup(r[id === 'workload' ? 2 : 3])))
    const missing = data.courses?.rows.find((r) => !codes.has(lookup(r[0])))
    ensure(!missing, 'Include ' + missing?.[0] + ' from the course outline.')
  }
  if (id === 'teachingData') {
    const names = (rs: string[][]) =>
      rs
        .map((r) => lookup(r[0]))
        .sort()
        .join('/')
    ensure(
      names(rows) === names(data.teaching?.rows ?? []),
      'Provide one profile per teacher on the approved teaching staff list.',
    )
  }
  if (id === 'perStudent') {
    for (const r of rows) {
      const annual = data.expenses?.rows.filter((x) => year(x[0]) === year(r[0])) ?? []
      if (annual.length)
        ensure(
          sum(annual.map((x) => x[3])) === sum([r[1]]),
          'Annual spending for ' + r[0] + ' differs from Table 10a.',
        )
    }
  }
}
export function nucReconcile(data: Answers) {
  const fields = (id: string) => data[id]?.rows ?? []
  const sessions = (id: string) => [...new Set(fields(id).map((r) => year(r[0])))].sort().join('/')
  for (const ids of [
    ['allocation', 'librarySpend', 'programmeSpend'],
    ['income', 'expenses'],
    ['fullTime', 'partTime'],
    ['graduateFt', 'graduatePt'],
  ]) {
    const actual = ids.filter((id) => fields(id).length)
    if (actual.length)
      ensure(
        actual.every((x) => sessions(x) === sessions(actual[0])),
        'The years in the related returns do not agree. Check ' + ids.join(', ') + '.',
      )
  }
  for (const r of fields('allocation')) {
    const each = (id: string) => fields(id).filter((x) => year(x[0]) === year(r[0]))
    const all = each('librarySpend')
    ensure(
      sum(all.map((x) => x[2])) === sum([r[1]]),
      'Library provisions do not match the allocation for ' + r[0] + '.',
    )
    for (const i of [2, 3])
      ensure(
        Number(sum(each('programmeSpend').map((x) => x[i]))) <= Number(sum(all.map((x) => x[i]))),
        'The programme share exceeds the library total for ' + r[0] + '.',
      )
  }
  if (Number(fields('facilities')[8]?.[1]) > 0 || Number(fields('facilities')[8]?.[5]) > 0)
    ensure(data.otherFacilities?.value, 'Specify the other facilities in Table 8a.')
  ensure(
    fields('fullTime').length || fields('partTime').length,
    'Include at least one mode of enrolment.',
  )
}
