import { useEffect, useRef, useState } from 'react'
import { needs, returnTemplate } from '../forms/returns'
import { questions, type Template } from '../forms/schema'
import { Problem } from '../shared/errors'
import { extension, revKey } from '../shared/source'
import { type PacketInfo, submissionPath } from '../shared/submission'
import { answerText, Readout } from './answers'
import {
  call,
  Feedback,
  message,
  type Output,
  useAction,
  useDesk,
  useLoad,
  useProtect,
} from './client'
import { editable, type Flow, formRoute, readPacket, sourceName, Trail } from './packet'
import { Btn, Footer, Next, Note, Select, Tick } from './parts'
import { download, uuid } from './records'

type Data = Output<'previewReturn'>
const choices = (p: PacketInfo) =>
  p.available.filter(
    (d) => d.scope === 'extra' && !d.changed && extension(d.record.title) === 'csv',
  )
export function FormReturn({ p, t, reload }: Flow & { t: Template }) {
  const { auth } = useDesk()
  const docs = choices(p)
  const [source, pick] = useState(docs.length === 1 ? revKey(docs[0].proof) : '')
  const { run, error } = useAction()
  const home = submissionPath(p.id) + '/sources'
  if (
    !editable(p) ||
    t.code !== 'NUC/SSF/UG' ||
    !auth.roles.some((r) => r === 'lead' || r === 'reviewer')
  )
    return <Btn to={home}>View evidence</Btn>
  return (
    <>
      <Trail
        p={p}
        from="Approved evidence"
        back={home}
        title="Form answers"
        action={
          <Btn
            className="qa-lean"
            onClick={() =>
              void run(async () => {
                download(
                  'self-study.csv',
                  returnTemplate(t, {
                    institution: p.institution,
                    name: p.review.name,
                    cycle: p.review.cycle,
                  }),
                  'text/csv',
                )
              })
            }
          >
            Download CSV template
          </Btn>
        }
      />
      <Feedback error={error} />
      {docs.length ? (
        <Select
          label="Approved CSV"
          value={source}
          set={pick}
          placeholder="Choose a record"
          choices={docs.map((d) => ({ id: revKey(d.proof), name: sourceName(d) }))}
        />
      ) : (
        <Note>
          Fill the template and add it as a supporting record. A reviewer must approve the record
          before you can use it.
        </Note>
      )}
      <details className="ky-detail">
        <summary>Filling the template</summary>
        <p>
          Keep the headings. Enter a source note and values on the row below each question. Repeat
          that row for each table entry. Leave unanswered rows empty. Where allowed, enter N/A with
          a reason. Add attachments in the form.
        </p>
      </details>
      {source ? (
        <Preview key={p.version + '/' + source} p={p} t={t} reload={reload} source={source} />
      ) : (
        <Btn to={home}>Manage evidence</Btn>
      )}
    </>
  )
}
function Preview({ p, t, source, reload }: Flow & { t: Template; source: string }) {
  const state = useLoad(
    () => call('previewReturn', { ...readPacket(p), source }),
    p.id + '/' + p.version + '/' + source,
  )
  const data = state.data
  if (!data)
    return (
      <>
        <Feedback error={state.error}>
          <Btn onClick={state.retry}>Try again</Btn>
        </Feedback>
        {!state.error && <span role="status">Checking the CSV…</span>}
      </>
    )
  if (!data.rows.length)
    return (
      <Note>
        All matching fields already have answers. <Btn to={formRoute(p, t)}>Open form</Btn>
      </Note>
    )
  return <Selection p={p} t={t} data={data} source={source} reload={reload} />
}
function Selection({
  p,
  t,
  data,
  source,
  reload,
}: Flow & { t: Template; source: string; data: Data }) {
  const { notify } = useDesk()
  const [review, switchMode] = useState(!data.rows.some((r) => !r.review))
  const [picked, pick] = useState<string[]>([])
  const [progress, update] = useState('')
  const { run, pending, error } = useAction()
  const stop = useRef(false)
  useEffect(
    () => () => {
      stop.current = true
    },
    [],
  )
  const unlock = useProtect(pending || (picked.length > 0 && !error))
  const doc = choices(p).find((d) => revKey(d.proof) === source)
  if (!doc) return <Note>Refresh the supporting records.</Note>
  const fields = questions(t)
  const rows = data.rows.filter((x) => x.review === review)
  const items = rows.flatMap((row) => {
    const f = fields.find((field) => field.id === row.id)
    return f ? [{ ...row, f }] : []
  })
  if (items.length !== rows.length) return <Note>Refresh the form to check its edition.</Note>
  const selected = items.filter((r) => picked.includes(r.id))
  const mixed = rows.length !== data.rows.length
  const missing = selected
    .flatMap(({ f }) => needs(f))
    .find((k) => !(review ? p.fields[k]?.approved : p.fields[k]) && !picked.includes(k))
  async function save() {
    let version = p.version
    let done = 0
    stop.current = false
    for (const { f, answer } of selected) {
      if (stop.current) break
      update(
        (review ? 'Approving ' : 'Saving ') +
          (done + 1) +
          ' of ' +
          selected.length +
          ' · ' +
          f.title,
      )
      try {
        const result = await call('saveAnswer', {
          id: p.id,
          version,
          op: uuid(),
          field: f.id,
          answer,
          approve: review,
        })
        version = result.version
        done++
      } catch (e) {
        update('')
        throw new Problem(
          f.title +
            ' · ' +
            message(e) +
            ' ' +
            done +
            ' confirmed. Refresh to check the remaining answers.',
        )
      }
    }
    unlock()
    notify((review ? 'Answers approved' : 'Drafts saved') + ' · ' + done)
    reload()
  }
  return (
    <div className="ky-stack">
      {mixed && (
        <Btn
          disabled={pending}
          onClick={() => {
            switchMode(!review)
            pick([])
          }}
        >
          {review ? 'View new answers' : 'Review saved drafts'}
        </Btn>
      )}
      <h2>
        {review ? 'Review drafts' : 'New answers'} · {rows.length}
      </h2>
      {!!data.skipped && (
        <span className="qa-micro">Existing answers left unchanged · {data.skipped}</span>
      )}
      {!review && (
        <Btn
          className="qa-lean"
          disabled={pending}
          onClick={() => pick(selected.length === items.length ? [] : items.map((r) => r.id))}
        >
          {selected.length === items.length ? 'Clear selection' : 'Select all new answers'}
        </Btn>
      )}
      {items.map(({ id, f, answer }) => (
        <details key={id} className="ky-detail">
          <summary>
            {picked.includes(id) ? '✓ ' : ''}
            {f.title} · {answerText(f, answer).slice(0, 72)}
          </summary>
          <Readout p={p} f={f} entry={{ answer, sources: [doc.proof] }} />
          <Tick
            checked={picked.includes(id)}
            disabled={pending}
            set={(on) => pick((old) => (on ? [...old, id] : old.filter((x) => x !== id)))}
          >
            {review ? 'I verified ' : 'Include '}
            {f.title}
          </Tick>
        </details>
      ))}
      {missing && (
        <Note>Select or complete {fields.find((f) => f.id === missing)?.title} first.</Note>
      )}
      {progress && <span role="status">{progress}</span>}
      <Feedback error={error}>
        <Btn
          onClick={() => {
            unlock()
            reload()
          }}
        >
          Refresh answers
        </Btn>
      </Feedback>
      <Footer>
        {pending ? (
          <Btn
            onClick={() => {
              stop.current = true
            }}
          >
            Stop after this answer
          </Btn>
        ) : (
          <Btn to={formRoute(p, t)}>Open form</Btn>
        )}
        {!error && (
          <Next disabled={!!missing || !selected.length || pending} onClick={() => void run(save)}>
            {review ? 'Approve selected' : 'Save drafts'} ({selected.length})
          </Next>
        )}
      </Footer>
    </div>
  )
}
