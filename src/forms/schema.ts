import { z } from 'zod'
import { ensure } from '../shared/errors'

export type Scalar =
  'text' | 'date' | 'year' | 'session' | 'count' | 'number' | 'money' | 'percent' | 'choice'
export type Kind = Scalar | 'narrative' | 'table' | 'attachment'
export type Formula = {
  op: 'sum' | 'percentage' | 'difference' | 'divide' | 'load' | 'copy' | 'multiply'
  from: number[]
  note: string
}
export type Column = {
  title: string
  type: Scalar
  na?: boolean
  choices?: string[]
  calculation?: Formula
}
export type Box = [number, number, number, number]
export type Grid = {
  x: number[]
  y: number[]
  serial?: 'printed' | 'new'
  skip?: number
  indices?: (number | number[])[]
}
export type Location = { box?: Box; grid?: Grid; ticks?: Box[]; continuation?: boolean }
export type Question = Location & {
  id: string
  title: string
  kind: Kind
  help?: string
  choices?: string[]
  na?: boolean
  when?: [string, string]
  depends?: string[]
  columns?: Column[]
  min?: number
  max?: number
  by?: number[]
  labels?: string[]
  totals?: number[]
  periods?: { count: number; column: number; each?: number }
  exact?: string
  source?: string[]
}
export type Sheet = {
  id: string
  page: number
  paragraphs?: [number, number]
  title: string
  clause: string
  fields: Question[]
  landscape?: boolean
  region?: Box
}
export type Template = {
  id: string
  revision: number
  title: string
  code: string
  issuer: string
  sheets: Sheet[]
  official?: { url: string; sha: string; type: 'pdf' | 'docx'; pages?: number }
}
export type Answers = Record<string, Answer>
const part = z.string().trim().max(6000)
const pointer = z.strictObject({
  source: z.string().min(1).max(400),
  part: z.number().int().min(1).max(5000),
  location: z.string().trim().min(1).max(300),
  excerpt: part,
  fromLine: z.number().int().min(1).max(100000).optional(),
  toLine: z.number().int().min(1).max(100000).optional(),
  first: z.number().int().min(1).max(5000).optional(),
  last: z.number().int().min(1).max(5000).optional(),
})
export const answerInput = z.strictObject({
  value: z.string().trim().max(100000),
  rows: z.array(z.array(part).max(48)).max(5000),
  na: z.boolean(),
  citations: z.array(pointer).max(250),
  reason: z.string().trim().max(3000),
  disclosure: z.string().trim().max(3000).optional(),
})
export type Answer = z.infer<typeof answerInput>
export type Citation = z.infer<typeof pointer>
export const blankAnswer = (): Answer => ({
  value: '',
  rows: [],
  na: false,
  citations: [],
  reason: '',
})
export type Props = Partial<Omit<Question, 'id' | 'title' | 'kind'>>
export const q = (id: string, title: string, kind: Kind = 'text', props: Props = {}): Question => ({
  id,
  title,
  kind,
  ...props,
})
export const narrative = (id: string, title: string, help: string, props: Props = {}) =>
  q(id, title, 'narrative', { help, ...props })
export const attachment = (id: string, title: string, props: Props = {}) =>
  q(id, title, 'attachment', props)
export const col = (title: string, type: Scalar = 'text', na = false): Column => ({
  title,
  type,
  na,
})
export const select = (title: string, choices: string[]): Column => ({
  title,
  type: 'choice',
  choices,
})
export const byFormula = (
  title: string,
  op: Formula['op'],
  from: number[],
  note: string,
): Column => ({ title, type: 'number', calculation: { op, from, note } })
export const table = (id: string, title: string, columns: (string | Column)[], props: Props = {}) =>
  q(id, title, 'table', {
    ...props,
    columns: columns.map((c) => (typeof c === 'string' ? col(c) : c)),
  })
export const inputColumns = (q: Question) => (q.columns || []).filter((c) => !c.calculation)
export const places = (t: Template, id: string) =>
  t.sheets.filter((s) => s.fields.some((q) => q.id === id))
export const questions = (t: Template) =>
  Array.from(new Map(t.sheets.flatMap((s) => s.fields).map((f) => [f.id, f])).values())
export const applies = (f: Question, data: Answers) =>
  !f.when || data[f.when[0]]?.value === f.when[1]
export const activeFields = (t: Template, data: Answers) =>
  questions(t).filter((f) => applies(f, data))
export const dependentIds = (t: Template, id: string) => {
  const ids = new Set([id])
  let count = 0
  while (count !== ids.size) {
    count = ids.size
    for (const f of questions(t))
      if ((f.when && ids.has(f.when[0])) || f.depends?.some((d) => ids.has(d))) ids.add(f.id)
  }
  return ids
}
export function assertTemplate(t: Template) {
  const fields = questions(t)
  const has = (id: string) => fields.some((f) => f.id === id)
  ensure(
    new Set(t.sheets.map((s) => s.id)).size === t.sheets.length,
    'Each form section needs a unique key.',
  )
  for (const s of t.sheets) {
    ensure(
      s.page > 0 && s.page <= (t.official?.pages ?? 5000) && s.fields.length,
      'Check the section location.',
    )
    for (const f of s.fields) {
      ensure(
        /^[a-z][\w-]+$/.test(f.id) && !Object.hasOwn(Object.prototype, f.id),
        'Invalid field key.',
      )
      const { grid, box, ticks, continuation, ...schema } = f
      const other = fields.find((data) => data.id === f.id)
      if (other && other !== f)
        for (const [k, v] of Object.entries(schema))
          ensure(
            JSON.stringify(other[k as keyof Question]) === JSON.stringify(v),
            'A repeated field has inconsistent definitions.',
          )
      if (f.when)
        ensure(
          fields.some((prior) => prior.id === f.when?.[0] && prior.choices?.includes(f.when[1])),
          'Missing controlling choice.',
        )
      if (f.depends) ensure(f.depends.every(has), 'Missing dependency.')
      const n = inputColumns(f).length
      if (f.kind === 'table') ensure(n > 0 && n <= 48, 'Check the table columns.')
      if (f.kind === 'choice') ensure(f.choices?.length, 'Missing choices.')
      if (f.labels)
        ensure(f.labels.length === new Set(f.labels).size, 'Duplicate table categories.')
      let calculated = false
      f.columns?.forEach((c, i) => {
        if (c.calculation) {
          calculated = true
          ensure(
            c.calculation.from.every((x) => x >= 0 && x < i),
            'Calculations must reference earlier columns.',
          )
        } else ensure(!calculated, 'Calculated columns come last.')
      })
      if (grid) {
        ensure(
          grid.x.length > 1 &&
            grid.y.length > 1 &&
            [grid.x, grid.y].every((a) => a.every((v, i) => !i || v > a[i - 1])),
          'Invalid table bounds.',
        )
        ensure(
          grid.x.length ===
            1 +
              (grid.serial ? 1 : 0) +
              (grid.indices?.length ?? (f.columns?.length ?? 0) - (grid.skip ?? 0)),
          'Wrong column count for ' + f.id,
        )
      }
      if (t.official?.type === 'pdf') {
        ensure(
          box || grid || ticks || continuation || f.kind === 'attachment',
          'Unplaced answer on PDF page ' + s.page,
        )
        for (const [x, y, w, h] of [...(box ? [box] : []), ...(ticks ?? [])])
          ensure(
            x >= 0 &&
              y >= 0 &&
              w > 0 &&
              h > 0 &&
              x + w <= (s.landscape ? 792 : 612) &&
              y + h <= (s.landscape ? 612 : 792),
            'Field outside page.',
          )
      }
    }
  }
}
