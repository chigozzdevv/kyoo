import type { CSSProperties, ReactNode } from 'react'
import { formattedCell } from '../forms/calculate'
import type { Box, Question, Sheet } from '../forms/schema'
import type { Entry, PacketInfo } from '../shared/submission'
import { answerText } from './answers'
import { AnswerTable, displayRows } from './answerTable'
import { call, Loading, type Output, useLoad } from './client'
import { readPacket } from './packet'
import { Btn } from './parts'
import { Download, Pdf } from './pdf'

type PreviewData = {
  p: PacketInfo
  s: Sheet
  questions: Question[]
  entries: Record<string, Entry>
  focus: string
  pick: (id: string) => void
  full: boolean
}
type Cell = { box: Box; f: Question; value: string; center: boolean; white?: boolean }
function marks(f: Question, entries: Record<string, Entry>, sheet: Sheet): Cell[] {
  const answer = entries[f.id]?.answer
  const value = answerText(f, answer)
  if (f.box) return [{ box: f.box, f, value, center: sheet.page === 2, white: !!value }]
  if (f.ticks)
    return f.ticks.map((box, i) => ({
      box,
      f,
      value: value === f.choices?.[i] ? '✓' : '',
      center: true,
    }))
  if (!f.grid) return []
  const { x, y, serial, indices, skip } = f.grid
  const rows = answer?.na ? [['N/A']] : displayRows(f, answer?.rows ?? [])
  const columns = f.columns ?? []
  const cells: Cell[] = []
  const positions = indices ?? columns.map((_, i) => i).slice(skip ?? 0)
  const data =
    f.id === 'workload'
      ? ['General studies', 'Core', 'Elective'].map((s) => rows.find((r) => r[1] === s))
      : rows
  for (let i = 0; i < y.length - 1; i++) {
    const row = data[i]
    if (i && !row) break
    function put(j: number, text: string) {
      cells.push({
        f,
        box: [x[j] + 0.5, y[i] + 0.5, x[j + 1] - x[j] - 1, y[i + 1] - y[i] - 1],
        value: text,
        center: true,
        white: f.id === 'workload' && !i,
      })
    }
    if (serial === 'new' && row) put(0, String(i + 1))
    for (const [j, index] of positions.entries()) {
      let cell = ''
      if (answer?.na && !j) cell = 'N/A'
      else if (row && !answer?.na) {
        if (f.id.endsWith('Ratings')) cell = 'ABCDE'[j] === row[1] ? '✓' : ''
        else if (f.id === 'teaching' && index === 3)
          cell = ['FT', 'PT', 'Adjunct'][j - 3] === row[index] ? '✓' : ''
        else if (Array.isArray(index)) cell = index.map((k) => row[k]).join(' · ')
        else if (index === -1) cell = entries.programme?.answer.value ?? ''
        else cell = formattedCell(row[index] ?? '', columns[index])
      }
      put(j + (serial ? 1 : 0), cell)
    }
  }
  return cells
}
export function UndergraduatePreview({
  p,
  s,
  entries,
  questions,
  focus,
  pick,
  full,
  blank,
}: PreviewData & { blank: boolean }) {
  const page: Box = s.landscape ? [0, 0, 792, 612] : [0, 0, 612, 792]
  const view = full ? undefined : s.region
  const [x, y, w, h] = view ?? page
  if (!p.blank) return null
  const out = blank ? undefined : p.prepared?.proof
  return (
    <Pdf
      proof={out ?? p.blank}
      page={s.page}
      caption={(blank ? 'Blank template' : 'Form') + ' · ' + s.title}
      region={view}
    >
      {!blank &&
        !out &&
        questions
          .flatMap((f) => marks(f, entries, s))
          .map((cell) => {
            const {
              f,
              box: [left, top, width, height],
              value,
              center,
            } = cell
            const active = focus === f.id
            const font = Math.min(s.page === 2 ? 14 : f.grid ? 10 : 12, Math.max(6, height * 0.74))
            const estimated = font * 0.55 * value.length
            const size = Math.max(
              7,
              Math.min(
                font,
                (font * (width - 1) * Math.max(1, Math.floor(height / (font * 1.12)))) /
                  Math.max(estimated, 1),
              ),
            )
            const style: CSSProperties = {
              left: ((left - x) * 100) / w + '%',
              top: ((top - y) * 100) / h + '%',
              width: (width * 100) / w + '%',
              height: (height * 100) / h + '%',
              fontSize: (size * 100) / w + 'cqw',
              textAlign: center ? 'center' : 'left',
              background: active ? '#dceff5' : cell.white ? '#fff' : undefined,
            }
            const fits =
              (estimated * size) / font <= width * Math.max(1, Math.floor(height / (size * 1.16)))
            return (
              <Btn
                key={f.id + '-' + left + '-' + top}
                tabIndex={-1}
                className="ky-written"
                onClick={() => pick(f.id)}
                title={f.title + (value ? ' · ' + value : '')}
                aria-label={f.title}
                style={style}
              >
                {fits ? value : '*'}
              </Btn>
            )
          })}
    </Pdf>
  )
}
export function Questionnaire({ p, s }: { p: PacketInfo; s: Sheet }) {
  const state = useLoad(
    () => call('blankQuestionnaire', { ...readPacket(p), sheet: s.id }),
    p.id + '/' + p.version + '/' + s.id,
  )
  if (!state.data) return <Loading state={state} label="Opening the original questionnaire…" />
  return (
    <WordPage s={s} content={state.data}>
      {p.blank && (
        <Download
          proof={p.blank}
          name={p.review.commission + '-questionnaire.docx'}
          label="Original questionnaire"
        />
      )}
    </WordPage>
  )
}

export function WordPage({
  s,
  content,
  children,
}: {
  s: Sheet
  content: Output<'blankQuestionnaire'>
  children?: ReactNode
}) {
  const { paragraphs, table, notes } = content
  return (
    <article className="fx-paper ky-word">
      {children}
      {paragraphs.map((text, i) => (
        <p key={s.id + '-p-' + String(i)}>{text}</p>
      ))}
      {!!table.length && (
        <div className="ky-scroll">
          <table>
            <tbody>
              {table.map((row) => (
                <tr key={table.indexOf(row)}>
                  {row.map((v, j) => (
                    <td key={s.id + '-c-' + String(j)}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {notes.map((v, i) => (
        <p key={'note' + String(i)}>
          <small>{v}</small>
        </p>
      ))}
    </article>
  )
}
export function SectionDraft({ s, entries, questions, focus, pick, full }: PreviewData) {
  return (
    <article className={'fx-paper ky-word' + (full ? ' ky-full' : '')}>
      <h2>
        {s.clause} · {s.title}
      </h2>
      {questions.map((f) => {
        const a = entries[f.id]?.answer
        return (
          <section key={f.id} className={focus === f.id ? 'ky-marked' : ''}>
            <Btn onClick={() => pick(f.id)} className="ky-pick-answer">
              <strong>{f.title}</strong>
              {f.kind !== 'table' && <span>{answerText(f, a) || '—'}</span>}
            </Btn>
            {f.kind === 'table' && a?.rows.length ? <AnswerTable f={f} rows={a.rows} /> : null}
          </section>
        )
      })}
    </article>
  )
}
