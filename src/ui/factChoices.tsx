import { Check, CircleAlert } from 'lucide-react'
import { useState } from 'react'
import type { Suggestion } from '../forms/citations'
import type { Answer, Citation, Question } from '../forms/schema'
import { ensure } from '../shared/errors'
import type { PacketInfo } from '../shared/submission'
import { call, Feedback, useAction } from './client'
import { choices, readPacket } from './packet'
import { Btn, date, Next, Note, Select } from './parts'
import { unit } from './planning'

type Suggested = Suggestion & { source: string }
export function FactChoices({
  f,
  p,
  change,
}: {
  f: Question
  p: PacketInfo
  change: (a: Partial<Answer>) => void
}) {
  const [ids, add] = useState<string[]>([])
  const [list, options] = useState<Suggested[]>()
  const [picked, select] = useState<Suggested>()
  const { run, pending, error } = useAction()
  const available = choices(p)
  const name = (source: string) => available.find((d) => d.id === source)?.name
  const reset = (next: string[]) => {
    add(next)
    options(undefined)
    select(undefined)
  }
  const dates = f.kind === 'date'
  const department = f.id === 'established'
  const text = dates ? 'Compare dates' : 'Find recorded values'
  const compare = async () => {
    ensure(ids.length, 'Choose at least one approved record.')
    const found = await call('sourceSuggestions', { ...readPacket(p), field: f.id, sources: ids })
    const optionsFound = found.flatMap((item) =>
      item.options.map((x) => ({ ...x, source: item.source })),
    )
    options(optionsFound)
    select(undefined)
    const issue = found.find((x) => 'issue' in x && x.issue)
    if (issue && 'issue' in issue && issue.issue) ensure(false, issue.issue)
  }
  return (
    <details className="ky-detail" open={department || undefined}>
      <summary>{text}</summary>
      <div className="fx-question">
        {department && (
          <>
            <span className="fx-state fx-warning">
              <CircleAlert />
              One answer to check
            </span>
            <h2>When was the department established?</h2>
          </>
        )}
        {ids.map((id) => (
          <div className="ky-space" key={id}>
            <span className="qa-micro">{name(id)}</span>
            <Btn className="qa-lean" onClick={() => reset(ids.filter((v) => v !== id))}>
              Remove
            </Btn>
          </div>
        ))}
        {ids.length < 8 && ids.length < available.length && (
          <Select
            label="Source to compare"
            value=""
            choices={available.filter((d) => !ids.includes(d.id))}
            placeholder="Choose a source"
            set={(s) => {
              if (s) reset([...ids, s])
            }}
          />
        )}
        <Btn onClick={() => void run(compare)} disabled={pending || !ids.length}>
          {text}
        </Btn>
        <Feedback error={error} pending={pending} />
        {list && !list.length && (
          <Note>
            No supported value found. Check the original and enter the value with a source below.
          </Note>
        )}
        {list && list.length > 0 && (
          <>
            <fieldset aria-label={f.title}>
              {list.map((o) => (
                <label className="fx-option" key={o.source + '-' + o.location + '-' + o.value}>
                  <input
                    type="radio"
                    name={f.id}
                    checked={o === picked}
                    onChange={() => select(o)}
                  />
                  <span>
                    <strong>{dates ? date(o.value) : o.value}</strong>
                    <span className="fx-by">
                      {name(o.source)} · {o.location}
                    </span>
                    <span className="qa-micro ky-wrap">{o.excerpt}</span>
                    {o.warning && <span className="fx-state fx-warning">{o.warning}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="fx-buttons">
              <Next
                icon={Check}
                disabled={!picked}
                onClick={() => {
                  if (picked) {
                    const { value, source, location, part, excerpt } = picked
                    change({ value, citations: [{ source, location, part, excerpt }], reason: '' })
                    options(undefined)
                    select(undefined)
                  }
                }}
              >
                {dates ? 'Use selected date' : 'Use selected value'}
              </Next>
            </div>
          </>
        )}
      </div>
    </details>
  )
}
export function ImportTable({
  f,
  p,
  cite,
  append,
  start,
}: {
  f: Question
  p: PacketInfo
  cite: Citation
  append: (rows: string[][], c: Citation) => void
  start: number
}) {
  const { run, pending, error } = useAction()
  const [found, set] = useState<{ rows: string[][]; citation: Citation }>()
  return (
    <div className="ky-stack">
      <Btn
        className="qa-lean"
        disabled={!cite.source || !cite.part || pending}
        onClick={() =>
          void run(async () => {
            const [result] = await call('sourceSuggestions', {
              ...readPacket(p),
              field: f.id,
              sources: [cite.source],
              part: cite.part,
            })
            ensure(
              'rows' in result && result.rows && result.citation,
              'Choose a table with matching input columns.',
            )
            set({ rows: result.rows, citation: result.citation })
          })
        }
      >
        Read table from this part
      </Btn>
      {found && (
        <>
          <span className="qa-micro ky-wrap">
            {unit(found.rows.length, 'row')} found. First row · {found.rows[0].join(' · ')}
          </span>
          <Btn
            onClick={() =>
              void run(async () => {
                ensure(
                  start + found.rows.length <= (f.max ?? 5000),
                  'This exceeds the maximum row count. Check existing entries.',
                )
                append(found.rows, {
                  ...found.citation,
                  first: start + 1,
                  last: start + found.rows.length,
                })
                set(undefined)
              })
            }
          >
            Append {unit(found.rows.length, 'row')}
          </Btn>
        </>
      )}
      <Feedback error={error} pending={pending} />
    </div>
  )
}
