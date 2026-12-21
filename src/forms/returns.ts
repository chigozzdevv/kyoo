import { ensure, Problem } from '../shared/errors'
import { validateAnswer } from './calculate'
import { factCheck, verifyExcerpt } from './citations'
import {
  type Answer,
  type Answers,
  answerInput,
  applies,
  blankAnswer,
  inputColumns,
  type Question,
  questions,
  type Template,
} from './schema'

export interface ReturnScope {
  institution: string
  name: string
  cycle: string
}
export interface ReturnItem {
  field: Question
  answer: Answer
}

function names(f: Question) {
  return f.kind === 'table' ? inputColumns(f).map((c) => c.title) : ['Answer']
}

function header(t: Template, s: ReturnScope) {
  return [t.id, String(t.revision), s.institution, s.name, s.cycle]
}

export function returnTemplate(t: Template, s: ReturnScope) {
  const rows = [header(t, s), ['Field', 'Question', 'Source note', 'Values']]
  for (const f of questions(t)) {
    if (f.kind === 'attachment') continue
    rows.push([f.id, f.title, '', ...names(f)], [f.id, '', '', ...names(f).map(() => '')])
  }
  const safe = (v: string) => {
    ensure(
      !/^\s*[=+@-]/u.test(v) && !/[\r\n]/.test(v),
      'Check the institution and programme names before exporting.',
    )
    return '"' + v.replaceAll('"', '""') + '"'
  }
  return rows.map((r) => r.map(safe).join(',')).join('\r\n') + '\r\n'
}

const clean = (row: string[]) => {
  const result = row.map((v) => v.trim())
  while (result.at(-1) === '') result.pop()
  return result
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i])

// Physical lines are the reference shown in the reader. Multiline cells would
// shift every later citation, so this format uses one record per line.
export async function readReturn(
  t: Template,
  s: ReturnScope,
  source: string,
  text: string,
  existing: Answers,
) {
  const raw = text
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .trim()
  ensure(
    raw.length <= 500000 && !/[\r\0]/.test(raw),
    'Choose a UTF-8 CSV with one record per line, up to 500,000 characters.',
  )
  const lines = raw.split('\n')
  ensure(lines.length <= 10000, 'Split the return into smaller files.')
  const { parse } = await import('csv-parse/browser/esm/sync')
  let data: string[][]
  try {
    data = parse(raw, {
      relax_column_count: true,
      trim: true,
      max_record_size: 20000,
      record_delimiter: '\n',
    }) as string[][]
  } catch {
    throw new Problem('Check the CSV quotes and separators. Keep each record on one line.')
  }
  ensure(data.length === lines.length, 'Keep each CSV record on one line.')
  ensure(
    data.length >= 3 &&
      same(clean(data[0]), header(t, s)) &&
      same(clean(data[1]), ['Field', 'Question', 'Source note', 'Values']),
    'Use the template for this institution, programme, cycle and form edition.',
  )
  const fields = questions(t)
  const blocks = new Map<
    string,
    { f: Question; start: number; first: number; end: number; rows: string[][]; reason: string }
  >()
  let block: ReturnType<typeof blocks.get>
  for (let i = 2; i < data.length; i++) {
    const [id, title, why, ...cells] = clean(data[i])
    if (!id && !title && !why && !cells.length) continue
    const at = 'Line ' + (i + 1) + ' · '
    if (title) {
      const f = fields.find((q) => q.id === id)
      ensure(
        f && f.kind !== 'attachment' && f.title === title && !why && same(cells, names(f)),
        at + 'Keep the field and column headings from the template.',
      )
      ensure(!blocks.has(id), at + 'Keep each field in one group.')
      block = { f, start: i, first: i, end: i, rows: [], reason: '' }
      blocks.set(id, block)
      continue
    }
    ensure(block && id === block.f.id, at + 'Place the row under its matching question.')
    if (!cells.length && !why) continue
    ensure(
      cells.length && cells.every((v) => v !== ''),
      at + 'Complete this row or leave it empty.',
    )
    if (!block.rows.length) {
      ensure(why && why.length >= 4, at + 'Add the source note on the first row.')
      block.reason = why
      block.first = i
    } else ensure(!why || why === block.reason, at + 'Use one source note per question.')
    block.rows.push(cells)
    block.end = i + 1
  }
  const candidates: ReturnItem[] = []
  for (const { f, start, first, end, rows, reason } of blocks.values()) {
    if (!rows.length) continue
    const text = lines.slice(start, end).join('\n')
    const a = blankAnswer()
    a.reason = reason
    a.na = rows.length === 1 && same(rows[0], ['N/A'])
    if (!a.na) {
      if (f.kind === 'table') a.rows = rows
      else {
        ensure(rows.length === 1 && rows[0].length === 1, f.title + ' needs a single answer.')
        a.value = rows[0][0]
      }
    }
    const cite = {
      source,
      part: 1,
      location: 'CSV · lines ' + (start + 1) + '–' + end,
      excerpt: lines[first],
      fromLine: start + 1,
      toLine: end,
    }
    if (a.rows.length) Object.assign(cite, { first: 1, last: rows.length })
    a.citations = [cite]
    try {
      const checked = answerInput.safeParse(a)
      ensure(checked.success, 'Check the length of the note, cells and citation.')
      const answer = checked.data
      validateAnswer(f, answer)
      verifyExcerpt(text, answer.citations[0].excerpt)
      factCheck(f, answer, [text])
      candidates.push({ field: f, answer })
    } catch (e) {
      throw new Problem(
        f.title + ' · ' + (e instanceof Problem ? e.message : 'Check the source rows.'),
      )
    }
  }
  ensure(candidates.length, 'Fill in at least one answer and source note.')
  const context = {
    ...Object.fromEntries(candidates.map(({ field, answer }) => [field.id, answer])),
    ...existing,
  }
  for (const { field: f } of candidates)
    ensure(applies(f, context), f.title + ' does not apply. Check the earlier choice.')
  return inFormOrder(candidates)
}

export const needs = (f: Question) => [...(f.depends ?? []), ...(f.when ? [f.when[0]] : [])]
export function inFormOrder(input: ReturnItem[]) {
  const pending = new Map(input.map((i) => [i.field.id, i]))
  const result: ReturnItem[] = []
  while (pending.size) {
    const before = pending.size
    for (const [id, item] of pending) {
      if (needs(item.field).some((k) => pending.has(k))) continue
      result.push(item)
      pending.delete(id)
    }
    ensure(pending.size < before, 'Check the dependencies in the form mapping.')
  }
  return result
}
