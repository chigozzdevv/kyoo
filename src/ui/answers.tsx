import { BookOpen, Check, CircleCheck, History, Pencil, Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { printable } from '../forms/calculate'
import {
  type Answer,
  blankAnswer,
  type Citation,
  places,
  type Question,
  questions,
  type Template,
} from '../forms/schema'
import { ensure } from '../shared/errors'
import { labelAt, revKey } from '../shared/source'
import { type Entry, type PacketInfo, submissionPath } from '../shared/submission'
import { AnswerTable } from './answerTable'
import { emptyCitation, Locate, Ranges } from './cite'
import { call, Feedback, Loading, useAction, useDesk, useLoad, useProtect } from './client'
import { FactChoices, ImportTable } from './factChoices'
import {
  editable,
  editPacket,
  type Flow,
  formRoute,
  readPacket,
  sources,
  timestamp,
} from './packet'
import { Btn, Input, Next, Note, options, Select, Tick } from './parts'
import { unit } from './planning'
import { Inspect, Memo } from './records'

type AnswerProps = Flow & { t: Template; f: Question; entry?: Entry }
export function answerText(f: Question, a?: Answer) {
  if (!a) return ''
  if (a.na) return 'N/A'
  if (f.kind === 'table') return a.rows.length ? unit(a.rows.length, 'row') : ''
  if (f.kind === 'attachment') return a.citations.length ? unit(a.citations.length, 'file') : ''
  if (f.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(a.value)) return a.value
  return printable(f, { [f.id]: a })
}
export function Readout({ p, entry, f }: { p: PacketInfo; entry: Entry; f: Question }) {
  const { answer: a } = entry
  const [index, show] = useState<Citation>()
  return (
    <>
      {f.kind === 'table' && !a.na ? (
        <AnswerTable f={f} rows={a.rows} />
      ) : (
        <p className="ky-wrap">{answerText(f, a) || 'Unresolved'}</p>
      )}
      {a.citations.map((c) => {
        const proof = entry.sources.find((d) => revKey(d) === c.source)
        const source = p.available.find((d) => revKey(d.proof) === c.source)
        return (
          <div className="fx-reason" key={a.citations.indexOf(c)}>
            <span className="qa-micro">
              {c.location} · {proof && labelAt(proof)}
              {c.first ? ' · rows ' + c.first + '–' + (c.last ?? a.rows.length) : ''}
            </span>
            <h3>{source?.record.title ?? 'Recorded source'}</h3>
            <p className="ky-wrap">{c.excerpt}</p>
            {proof && (
              <>
                <Btn className="qa-lean" onClick={() => show(index === c ? undefined : c)}>
                  <BookOpen />
                  {index === c ? 'Close source' : 'Open source'}
                </Btn>
                {index === c && (
                  <Inspect
                    source={proof}
                    history
                    initialPart={c.part}
                    close={() => show(undefined)}
                  />
                )}
              </>
            )}
          </div>
        )
      })}
      {entry.statements?.map((s) => (
        <div className="fx-reason" key={s.source + ' ' + s.claim}>
          <span className="qa-micro">Suggested wording · source {s.source}</span>
          <p>{s.claim}</p>
          <p>“{s.quote}”</p>
        </div>
      ))}
      {a.reason && (
        <div className="fx-reason">
          <span className="qa-micro">
            {entry.approved ? 'Reviewed ' + timestamp(entry.approved.at) : 'Review note'}
          </span>
          <p className="ky-wrap">{a.reason}</p>
        </div>
      )}
    </>
  )
}
function Revision({ p, f, revision }: { p: PacketInfo; f: Question; revision: number }) {
  const state = useLoad(
    () => call('formRevision', { ...readPacket(p), field: f.id, revision }),
    p.id + '/' + p.version + '/' + f.id + '/' + revision,
  )
  if (!state.data) return <Loading state={state} label="Rechecking original sources…" />
  return (
    <div className="fx-readout">
      <span className="qa-micro">
        {revision === 1 ? 'Original answer' : 'Revision ' + revision}
      </span>
      <Readout p={p} f={f} entry={state.data.data} />
    </div>
  )
}
function AnswerHistory({ p, f }: { p: PacketInfo; f: Question }) {
  const [before, set] = useState<number>()
  const [revision, open] = useState<number>()
  const state = useLoad(
    () => call('formHistory', { ...readPacket(p), field: f.id, before }),
    p.id + '/' + p.version + '/' + f.id + '/' + before,
  )
  if (!state.data) return <Loading state={state} label="Loading revisions…" />
  return (
    <div className="ky-stack">
      {state.data.map((s) => (
        <div key={s.version}>
          <Btn
            className="qa-lean"
            onClick={() => open(s.version === revision ? undefined : s.version)}
          >
            {s.version === 1 ? 'Original answer' : 'v' + s.version} · {s.action}
          </Btn>
          <span className="qa-micro">
            {s.by} · {timestamp(s.at)}
          </span>
          {revision === s.version && <Revision p={p} f={f} revision={revision} />}
        </div>
      ))}
      {state.data.length === 100 && (
        <Btn onClick={() => set(state.data?.at(-1)?.version)}>Earlier versions</Btn>
      )}
      {before && <Btn onClick={() => set(undefined)}>Latest revision</Btn>}
    </div>
  )
}
function Editor({ p, t, f, entry, reload, cancel }: AnswerProps & { cancel: () => void }) {
  const { auth, notify } = useDesk()
  const { run, error, pending } = useAction()
  const initial = entry?.answer ?? blankAnswer()
  const [a, update] = useState<Answer>(initial)
  const [allowed, consent] = useState(false)
  const changed = JSON.stringify(a) !== JSON.stringify(initial)
  const release = useProtect(changed || pending)
  const change = (patch: Partial<Answer>) => {
    update((old) => ({ ...old, ...patch }))
    consent(false)
  }
  const cite = (i: number, c: Citation) =>
    change({ citations: a.citations.length ? a.citations.map((v, j) => (i === j ? c : v)) : [c] })
  const citations = a.citations.length ? a.citations : [emptyCitation()]
  const pointers = [...(f.depends ?? []), ...(f.when ? [f.when[0]] : [])]
  const approve =
    auth.roles.includes('reviewer') &&
    (!p.separate || (!!entry && !changed && p.fields[f.id]?.by !== auth.actor.id))
  const save = async (approval: boolean, assist = false) => {
    ensure(
      a.citations.every((c) => c.source && c.part && c.location.trim()),
      'Choose a record, part and location for each citation or remove the unused citation.',
    )
    if (approval || assist)
      ensure(a.citations.length, 'Select an approved source and cite the relevant part.')
    if (assist) {
      ensure(allowed, 'Review the passages and confirm consent first.')
      await call('draftNarrative', { ...editPacket(p), field: f.id, answer: a, consent: true })
    } else await call('saveAnswer', { ...editPacket(p), field: f.id, answer: a, approve: approval })
    release()
    reload()
    notify(
      assist
        ? 'Draft saved. Check each claim against the quoted text.'
        : approval
          ? 'Answer approved.'
          : 'Draft saved for review.',
    )
  }
  return (
    <fieldset className="fx-edit ky-plain" disabled={pending}>
      {f.help && <Note>{f.help}</Note>}
      {pointers.map((k) => (
        <Btn key={k} className="qa-lean" to={formRoute(p, t, k)}>
          {p.fields[k]?.approved ? 'Source answer' : 'Approve first'} ·{' '}
          {questions(t).find((q) => q.id === k)?.title}
        </Btn>
      ))}
      {f.na && (
        <Tick checked={a.na} set={(na) => change({ na, rows: [], value: '', citations: [] })}>
          Not applicable
        </Tick>
      )}
      {!a.na && (
        <>
          {['date', 'count', 'text', 'number', 'money', 'year', 'session', 'percent'].includes(
            f.kind,
          ) && <FactChoices p={p} f={f} change={change} />}
          {f.kind === 'table' ? (
            <AnswerTable f={f} rows={a.rows} set={(rows) => change({ rows })} />
          ) : f.kind === 'narrative' ? (
            <Memo
              label={f.title}
              value={a.value}
              set={(value) => change({ value })}
              limit={100000}
            />
          ) : f.kind === 'choice' ? (
            <Select
              label={f.title}
              choices={options(f.choices ?? [])}
              placeholder="Choose"
              value={a.value}
              set={(value) => change({ value })}
            />
          ) : (
            f.kind !== 'attachment' && (
              <Input
                label={f.title}
                type={f.kind === 'date' ? 'date' : 'text'}
                value={a.value}
                maxLength={6000}
                set={(value) => change({ value })}
              />
            )
          )}
        </>
      )}
      {!sources(p).length && (
        <Note>Have an academic reviewer approve the relevant source first.</Note>
      )}
      {citations.map((c, i) => (
        <div className="ky-stack ky-citation" key={'cite-' + citations.indexOf(c)}>
          <div className="ky-space">
            <strong>Source {i + 1}</strong>
            {a.citations.length > 0 && (
              <Btn
                className="qa-lean"
                onClick={() => change({ citations: a.citations.filter((_, j) => i !== j) })}
              >
                Remove
              </Btn>
            )}
          </div>
          <Locate
            p={p}
            value={c}
            attachment={!a.na && f.kind === 'attachment'}
            set={(v) => cite(i, v)}
          >
            {!a.na && f.kind === 'table' && (
              <ImportTable
                key={c.source + '/' + c.part}
                f={f}
                p={p}
                cite={c}
                start={a.rows.length}
                append={(rows, v) =>
                  change({
                    rows: [...a.rows, ...rows],
                    citations: citations.map((s, j) => (j === i ? v : s)),
                  })
                }
              />
            )}
          </Locate>
          {f.kind === 'table' && !a.na && <Ranges value={c} set={(v) => cite(i, v)} />}
        </div>
      ))}
      <div className="ky-options">
        {a.citations.length > 0 && (
          <Btn
            className="qa-lean"
            onClick={() => change({ citations: [...a.citations, emptyCitation()] })}
          >
            <Plus />
            Add citation
          </Btn>
        )}
        <Btn className="qa-lean" to={submissionPath(p.id) + '/sources'}>
          Approved evidence
        </Btn>
      </div>
      {p.ai && !a.na && f.kind === 'narrative' && f.id !== 'disclosure' && !a.value && (
        <details className="ky-detail">
          <summary>Draft from these passages</summary>
          <Tick checked={allowed} set={consent}>
            I can send these passages without personal details to paid Forge AI and save the
            proposed wording for review.
          </Tick>
          <Btn disabled={!allowed} onClick={() => void run(() => save(false, true))}>
            <Sparkles />
            Draft response
          </Btn>
        </details>
      )}
      <Memo
        label={a.na ? 'Why does this not apply?' : 'Why does this source support the answer?'}
        value={a.reason}
        set={(reason) => change({ reason })}
      />
      {p.separate && !approve && (
        <Note>
          Save a sourced draft with a reason. A different academic reviewer must approve it.
        </Note>
      )}
      <Feedback error={error} pending={pending} />
      <div className="fx-buttons">
        <Btn
          className="qa-subtle"
          onClick={() => {
            release()
            cancel()
          }}
        >
          Cancel
        </Btn>
        <Btn onClick={() => void run(() => save(false))}>Save draft</Btn>
        {approve && (
          <Next icon={Check} onClick={() => void run(() => save(true))}>
            {f.kind === 'narrative' ? 'Approve text' : 'Approve answer'}
          </Next>
        )}
      </div>
    </fieldset>
  )
}
export function AnswerPanel(props: AnswerProps) {
  const { p, f, t, entry } = props
  const { auth } = useDesk()
  const can = editable(p) && auth.roles.some((r) => r === 'lead' || r === 'reviewer')
  const [edit, toggle] = useState(!entry && can)
  const [history, past] = useState(false)
  const locations = places(t, f.id)
  return (
    <>
      {p.deniedFields.includes(f.id) && (
        <Note>
          The former source is unavailable for this version. Link a permitted replacement and check
          the answer again.
        </Note>
      )}
      {locations.length > 1 && (
        <Note>Used in {locations.length} sections. A correction updates every occurrence.</Note>
      )}
      {edit && can ? (
        <Editor {...props} cancel={() => toggle(false)} />
      ) : (
        <div className="fx-readout">
          {entry ? (
            <>
              <span className={'fx-state ' + (entry.approved ? 'fx-accepted' : 'fx-warning')}>
                {entry.approved ? (
                  <>
                    <CircleCheck />
                    Approved
                  </>
                ) : entry.ai ? (
                  'Assisted draft to review'
                ) : (
                  'Needs review'
                )}
              </span>
              <Readout p={p} entry={entry} f={f} />
            </>
          ) : (
            <p>Needs review</p>
          )}
          {can && (
            <Btn className="qa-lean" onClick={() => toggle(true)}>
              <Pencil />
              {entry?.approved ? 'Correct answer' : entry ? 'Review answer' : 'Add answer'}
            </Btn>
          )}
        </div>
      )}
      {(entry || p.deniedFields.includes(f.id)) && (
        <Btn className="qa-lean" onClick={() => past(!history)}>
          <History />
          {history ? 'Close history' : 'Answer history'}
        </Btn>
      )}
      {history && <AnswerHistory p={p} f={f} />}
    </>
  )
}
