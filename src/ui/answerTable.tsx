import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  calculated,
  checkTable,
  checkValue,
  formattedCell,
  groups,
  labelColumn,
} from '../forms/calculate'
import { inputColumns, type Question } from '../forms/schema'
import { ensure, Problem } from '../shared/errors'
import { Feedback, useAction } from './client'
import { Btn, Field, Note, options, Select } from './parts'
import { unit } from './planning'
import { download } from './records'

export function displayRows(f: Question, rows: string[][]) {
  const inputs = inputColumns(f)
  return rows.map((row) => {
    if (
      row.length !== inputs.length ||
      inputs.some((c, i) => checkValue(c.type, row[i], c.choices, c.na))
    )
      return row
    try {
      return calculated(f, [row])[0]
    } catch {
      return row
    }
  })
}
export function AnswerTable({
  f,
  rows,
  set,
}: {
  f: Question
  rows: string[][]
  set?: (v: string[][]) => void
}) {
  const [page, move] = useState(0)
  const [paste, hold] = useState('')
  const { run, error, pending } = useAction()
  const columns = f.columns ?? []
  const inputs = inputColumns(f)
  const max = f.max ?? 5000
  const size = set ? 4 : 16
  const start = Math.min(page, Math.floor(Math.max(rows.length - 1, 0) / size) * size)
  const visible = rows.slice(start, start + size)
  const preview = displayRows(f, visible)
  const formulas = columns.filter((c) => c.calculation)
  let totals: string[][] = []
  let issue = ''
  if (rows.length)
    try {
      totals = groups(f, checkTable(f, rows))
        .map((g) => g.totals.map((v, i) => (!i && g.name ? g.name + ' · ' + v : v)))
        .filter((x) => x.length)
    } catch (e) {
      issue = e instanceof Problem ? e.message : 'Review the table values.'
    }
  function append(batch: string[][]) {
    if (set) {
      set([...rows, ...batch])
      move(Math.floor(rows.length / size) * size)
    }
  }
  const add = () => {
    const labels = f.labels?.length ? f.labels : ['']
    append(labels.map((label) => inputs.map((_, i) => (i === labelColumn(f) ? label : ''))))
  }
  const change = (i: number, j: number, v: string) =>
    set?.(rows.map((r, k) => (i === k ? r.map((s, c) => (c === j ? v : s)) : r)))
  const format = () =>
    download(
      f.id + '-columns.csv',
      inputs.map((c) => '"' + c.title.replaceAll('"', '""') + '"').join(',') + '\r\n',
      'text/csv',
    )
  return (
    <div className="ky-stack ky-table-entry">
      {set && (
        <>
          <span className="qa-micro">
            {f.periods ? f.periods.count + ' academic years · ' : ''}
            {f.min === f.max && f.max ? unit(f.max, 'row') : 'At least ' + unit(f.min ?? 1, 'row')}.{' '}
            {inputs.some((c) => c.na) ? 'Use N/A only where allowed. ' : ''}Enter zero where the
            source records zero.
          </span>
          <details className="ky-detail">
            <summary>Input columns and paste options</summary>
            <span className="qa-hint ky-wrap">{inputs.map((c) => c.title).join(' · ')}</span>
            <Btn className="qa-lean" onClick={format}>
              Download column headers
            </Btn>
            <Field label="Paste tab-separated rows or CSV">
              <textarea
                rows={3}
                value={paste}
                onChange={(e) => hold(e.target.value)}
                maxLength={250000}
              />
            </Field>
            <Btn
              disabled={pending || !paste.trim()}
              onClick={() =>
                void run(async () => {
                  const { parse } = await import('csv-parse/browser/esm/sync')
                  let data: string[][]
                  try {
                    data = parse(paste, {
                      bom: true,
                      skip_empty_lines: true,
                      delimiter: paste.includes('\t') ? '\t' : ',',
                      trim: true,
                    }) as string[][]
                  } catch {
                    throw new Problem('Check the separators, quotes and column count in each row.')
                  }
                  if (
                    data.length &&
                    inputs.every((c, i) => data[0][i]?.toLowerCase() === c.title.toLowerCase())
                  )
                    data.shift()
                  ensure(
                    data.length && data.every((r) => r.length === inputs.length),
                    'Paste ' +
                      inputs.length +
                      ' input columns per row, excluding the calculations.',
                  )
                  ensure(rows.length + data.length <= max, 'Include no more than ' + max + ' rows.')
                  append(data)
                  hold('')
                })
              }
            >
              Append pasted rows
            </Btn>
            <Feedback error={error} pending={pending} />
          </details>
        </>
      )}
      <div className="ky-scroll">
        <table className="ky-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              {columns.map((c) => (
                <th key={c.title} scope="col">
                  {c.title}
                  {c.calculation && <span title={c.calculation.note}> (calculated)</span>}
                </th>
              ))}
              {set && <th scope="col">Remove</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, k) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: each controlled cell is addressed by its printed row and column
              <tr key={'row-' + (start + k)}>
                <th scope="row">{start + k + 1}</th>
                {columns.map((c, j) => {
                  const name = c.title + ' · row ' + (start + k + 1)
                  const value = row[j] ?? ''
                  const err = set && !c.calculation && checkValue(c.type, value, c.choices, c.na)
                  return (
                    <td key={name}>
                      {set && !c.calculation ? (
                        c.choices ? (
                          <Select
                            bare
                            label={name}
                            value={value}
                            choices={options([...c.choices, ...(c.na ? ['N/A'] : [])])}
                            set={(v) => change(start + k, j, v)}
                            placeholder="Choose"
                          />
                        ) : (
                          <input
                            type={c.type === 'date' && !c.na ? 'date' : 'text'}
                            aria-label={name}
                            value={value}
                            maxLength={6000}
                            title={err || name}
                            aria-invalid={!!err && !!value}
                            onChange={(e) => change(start + k, j, e.target.value)}
                          />
                        )
                      ) : (
                        formattedCell(preview[k]?.[j] ?? '', c)
                      )}
                    </td>
                  )
                })}
                {set && (
                  <td>
                    <Btn
                      className="qa-lean"
                      aria-label={'Remove row ' + (start + k + 1)}
                      onClick={() => set(rows.filter((_, i) => i !== start + k))}
                    >
                      <Trash2 />
                    </Btn>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {totals.length > 0 && (
            <tfoot>
              {totals.map((r) => (
                <tr key={'total-' + r[0]}>
                  {r.map((v, j) => (
                    <th key={columns[j].title}>{formattedCell(v, columns[j])}</th>
                  ))}
                  {set && <td />}
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
      <div className="ky-space">
        {set && (
          <Btn disabled={rows.length + (f.labels?.length || 1) > max} onClick={add}>
            <Plus />
            {f.labels ? 'Add categories' : 'Add row'}
          </Btn>
        )}
        {rows.length > size ? (
          <div className="ky-options">
            <Btn className="qa-lean" disabled={!start} onClick={() => move(start - size)}>
              Previous
            </Btn>
            <span className="qa-micro">
              {start + 1}–{start + visible.length} of {rows.length}
            </span>
            <Btn
              className="qa-lean"
              disabled={start + size >= rows.length}
              onClick={() => move(start + size)}
            >
              Next
            </Btn>
          </div>
        ) : (
          <span className="qa-micro">{unit(rows.length, 'row')}</span>
        )}
      </div>
      {issue && <Note>{issue}</Note>}
      {formulas.map((c) => (
        <span className="qa-micro" key={c.title}>
          {c.title} · {c.calculation?.note}
        </span>
      ))}
    </div>
  )
}
