import { z } from 'zod'
import { account, line, numeric } from './access'
import type { AccountProof, Proof } from './source'
export const disciplines = [
  'Computing',
  'Computer science',
  'Cybersecurity',
  'AI and machine learning',
  'Engineering',
  'Mechanical engineering',
  'Other',
] as const
export type Discipline = (typeof disciplines)[number]
export const details = z.strictObject({
  code: line.max(60),
  name: line,
  aliases: z.array(line).max(30),
  campus: line,
  department: line,
  award: line,
  level: z.enum(['Undergraduate', 'Master’s', 'Doctoral', 'Other']),
  head: account.optional(),
  exams: account.optional(),
  owner: account.optional(),
  graduated: z.enum(['Yes', 'No', 'Unknown']),
  disciplines: z.array(z.enum(disciplines)).max(7).optional(),
  anchor: numeric.optional(),
  asset: numeric.optional(),
})
export type Programme = z.infer<typeof details>
export function programmeLocations(list: Pick<Programme, 'name' | 'campus' | 'code'>[]) {
  const keys = list.map((p) => JSON.stringify([p.name.trim(), p.campus.trim()]).toLowerCase())
  const counts = new Map<string, number>()
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1)
  return list.map((p, i) => (counts.get(keys[i]) === 1 ? p.campus : p.campus + ' · ' + p.code))
}
export type Offering = {
  code: string
  name: string
  level: string
  session: string
  semester: string
  date?: string
  core?: boolean
  final: boolean
  aliases: string[]
  location: string
}
export type Timetable = {
  proof: Proof
  rows: Offering[]
  approval: AccountProof
  sourceTitle: string
}
export type DirectoryRow = Programme & {
  timetables: Timetable[]
  register?: Proof
  directorySource?: { proof: Proof; location: string; by: AccountProof }
  assetStamp?: string
}
export const directoryColumns = [
  'Programme code',
  'Programme name',
  'Campus',
  'Department',
  'Award',
  'Level',
  'Has graduates',
  'Aliases',
  'Coordinator',
  'Head of department',
  'Exams officer',
  'Disciplines',
  'Assets object ID',
]
export type Subject = { id: string; version: number; data: Programme }
export const normalized = (v: string) =>
  v
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export const lookup = (v: string) => normalized(v).replaceAll(' ', '')
export const periodLabel = (row: Pick<Offering, 'semester' | 'session'>) =>
  row.session + ' · ' + row.semester
export const offeringKey = (o: Pick<Offering, 'code' | 'semester' | 'session'>) =>
  [lookup(o.code), lookup(o.session), lookup(o.semester)].join('.')
export const scheduleColumns = [
  'Programme',
  'Course code',
  'Course title',
  'Level',
  'Session',
  'Semester',
  'Final year',
  'Core',
  'Exam date',
  'Aliases',
]
export const cleanProgramme = (v: DirectoryRow): Programme => details.strip().parse(v)
