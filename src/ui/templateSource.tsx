import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Minimize2,
  ShieldCheck,
} from 'lucide-react'
import { useState } from 'react'
import { places, type Question, questions, type Sheet, type Template } from '../forms/schema'
import { templateFor } from '../forms/templates'
import { baseRef, type Proof, type RecordInfo } from '../shared/source'
import {
  call,
  external,
  Feedback,
  Loading,
  type Output,
  useAction,
  useDesk,
  useLoad,
} from './client'
import { Back, Btn, Card, Footer, Next, Note, Screen, Select, Title } from './parts'
import { Pdf } from './pdf'
import { unit } from './planning'
import { WordPage } from './preview'
import { Selected, uuid } from './records'

function OriginalWord({ t, s, version }: { t: Template; s: Sheet; version: number }) {
  const state = useLoad(
    () => call('templateSection', { id: t.id, sheet: s.id, version }),
    [t.id, version, s.id].join('/'),
  )
  if (!state.data) return <Loading state={state} label="Opening the original questionnaire…" />
  return <WordPage s={s} content={state.data} />
}

function OriginChooser({
  t,
  back,
  data,
  done,
  reload,
}: {
  t: Template
  back: string
  data: Output<'templateOrigin'>
  done: () => void
  reload: () => void
}) {
  const { auth, notify } = useDesk()
  const [item, pick] = useState<RecordInfo>()
  const [session, resetOperation] = useState(uuid)
  const { error, pending, run, warn } = useAction()
  if (!t.official) return null
  const { type, url } = t.official
  return (
    <Screen>
      {data.proof ? <Back onClick={done}>Template</Back> : <Back to={back}>Standard</Back>}
      <Title sub={t.code + ' · ' + t.title}>
        Connect the original {type === 'pdf' ? 'form' : 'questionnaire'}
      </Title>
      <Card
        title="Open published original"
        sub={t.issuer + ' · ' + type.toUpperCase()}
        onClick={() => void external(url)}
      />
      {data.version > 0 && !data.proof && (
        <Note>
          The linked original is unavailable or has changed. Check your access or verify a new copy.
        </Note>
      )}
      <Note icon={ShieldCheck}>
        Kyoo checks the complete file against the published edition. Reviewers with access can use
        it for new submissions. Existing submissions keep their own versions.
      </Note>
      {auth.roles.includes('reviewer') ? (
        <>
          <fieldset className="ky-plain" disabled={pending}>
            <Selected
              label="Original document"
              value={item}
              set={(record) => {
                pick(record)
                resetOperation(uuid())
                warn('')
              }}
              confluenceOnly
            />
          </fieldset>
          <Feedback error={error} pending={pending}>
            {error && (
              <Btn className="qa-lean" onClick={reload}>
                Refresh original
              </Btn>
            )}
          </Feedback>
          <Footer>
            <span className="qa-micro">Use the unchanged {type.toUpperCase()}.</span>
            <Next
              disabled={pending || !item}
              onClick={() =>
                void run(async () => {
                  if (!item) return
                  await call('linkTemplate', {
                    id: t.id,
                    version: data.version,
                    source: baseRef(item.ref),
                    op: session,
                  })
                  notify('Original verified.')
                  done()
                  reload()
                })
              }
            >
              Verify original
            </Next>
          </Footer>
        </>
      ) : (
        <Note>Ask an academic reviewer to connect an accessible copy of the original.</Note>
      )}
    </Screen>
  )
}

function Guidance({ t, f, s }: { t: Template; f: Question; s: Sheet }) {
  const used = places(t, f.id).filter((x) => x.id !== s.id)
  const when = f.when
  const condition = when && questions(t).find((q) => q.id === when[0])
  return (
    <div className="ky-mapping qa-col">
      {f.help && <p>{f.help}</p>}
      {when && condition && (
        <p>
          Applies when “{condition.title}” is “{when[1]}”.
        </p>
      )}
      {!!f.choices?.length && <p>{f.choices.join(' · ')}</p>}
      {f.periods && (
        <p>
          {unit(f.periods.count, 'period')}
          {f.periods.each ? ' · ' + unit(f.periods.each, 'row') + ' per period' : ''}
        </p>
      )}
      {!!f.columns?.length && (
        <ol>
          {f.columns.map((col, i) => (
            <li key={col.title + String(i)}>
              {col.title}
              {col.calculation ? ' · ' + col.calculation.note : ''}
            </li>
          ))}
        </ol>
      )}
      {!!f.totals?.length && (
        <p>Kyoo calculates a total across rows for {unit(f.totals.length, 'column')}.</p>
      )}
      {f.na && <p>Explain any “not applicable” decision.</p>}
      {!!used.length && <p>Also used in {used.map((x) => x.title).join(', ')}.</p>}
      <span className="qa-micro">A reviewer checks the source and version before approval.</span>
    </div>
  )
}

function OriginalViewer({
  t,
  back,
  proof,
  version,
  change,
}: {
  t: Template
  back: string
  proof: Proof
  version: number
  change: () => void
}) {
  const { auth } = useDesk()
  const [at, page] = useState(0),
    [focus, pick] = useState(''),
    [full, entire] = useState(false),
    [wide, expand] = useState(false)
  const s = t.sheets[at]
  const nuc = t.official?.type === 'pdf'
  function move(next: number) {
    if (next < 0 || next >= t.sheets.length) return
    page(next)
    pick('')
    entire(false)
  }
  return (
    <div className={'fx-reader qa-arrive' + (wide ? ' fx-wide' : '')}>
      <header className="fx-head">
        <Btn className="fx-arrow" aria-label="Back to standard" to={back}>
          <ArrowLeft />
        </Btn>
        <div className="fx-heading">
          <h1>{t.title}</h1>
          <span className="qa-micro">
            {t.code} · Verified original · {unit(t.sheets.length, 'section')} ·{' '}
            {unit(questions(t).length, 'field')}
          </span>
        </div>
        <Btn to={back}>Done</Btn>
      </header>
      <div className="fx-layout">
        <section className="fx-stage" aria-label="Document preview">
          <div className="fx-toolbar">
            <div className="fx-pager">
              <Btn
                className="fx-arrow"
                aria-label="Previous section"
                disabled={!at}
                onClick={() => move(at - 1)}
              >
                <ChevronLeft />
              </Btn>
              <Select
                bare
                label="Document section"
                choices={t.sheets.map((x) => ({ id: x.id, name: x.title }))}
                value={s.id}
                set={(v) => move(t.sheets.findIndex((x) => x.id === v))}
              />
              <Btn
                className="fx-arrow"
                aria-label="Next section"
                disabled={at + 1 === t.sheets.length}
                onClick={() => move(at + 1)}
              >
                <ChevronRight />
              </Btn>
            </div>
            <div className="fx-tools">
              {s.region && nuc && (
                <Btn className="qa-lean" onClick={() => entire(!full)}>
                  {full ? 'Section' : 'Full page'}
                </Btn>
              )}
              <Btn
                className="fx-arrow"
                aria-label={wide ? 'Show fields' : 'Expand page'}
                aria-pressed={wide}
                onClick={() => expand(!wide)}
              >
                {wide ? <Minimize2 /> : <Maximize2 />}
              </Btn>
            </div>
          </div>
          <div className="fx-paperwell">
            {nuc ? (
              <Pdf
                proof={proof}
                page={s.page}
                region={full ? undefined : s.region}
                caption={'Original · ' + s.title}
              />
            ) : (
              <OriginalWord t={t} s={s} version={version} />
            )}
          </div>
          <div className="fx-caption">
            <span className="qa-micro">
              {s.clause}
              {nuc ? ' · p. ' + s.page : ''} · v{proof.version}
            </span>
            <Btn className="qa-lean" onClick={() => void external(t.official?.url ?? '')}>
              Open source <ArrowUpRight />
            </Btn>
          </div>
        </section>
        <aside hidden={wide} className="fx-rail" aria-label="Template fields">
          <div className="fx-rail-title">
            <h2>{s.title}</h2>
          </div>
          <div className="fx-records">
            {s.fields.map((f) => {
              const open = focus === f.id
              return (
                <section key={f.id} className={'fx-record' + (open ? ' fx-open' : '')}>
                  <Btn
                    className="fx-field"
                    aria-expanded={open}
                    onClick={() => pick(open ? '' : f.id)}
                  >
                    <span className="qa-name">
                      <span className="fx-field-name">{f.title}</span>
                      <span className="fx-field-value">
                        {f.kind === 'table'
                          ? unit(f.columns?.length ?? 0, 'column')
                          : f.kind[0].toUpperCase() + f.kind.slice(1)}
                        {f.when ? ' · Conditional' : ''}
                      </span>
                    </span>
                    {open ? <ChevronUp /> : <ChevronDown />}
                  </Btn>
                  {open && <Guidance t={t} f={f} s={s} />}
                </section>
              )
            })}
            {s.id === 'n59' && <Note>The authorised officer signs outside Kyoo.</Note>}
            {!s.fields.length && <Note>This section contains instructions only.</Note>}
          </div>
        </aside>
      </div>
      <footer className="fx-bottom">
        <span className="qa-micro">Read-only · Prepare answers from a completed checklist.</span>
        {auth.roles.includes('reviewer') && (
          <Btn className="qa-lean" onClick={change}>
            Change original
          </Btn>
        )}
      </footer>
    </div>
  )
}

export default function TemplateSource({ id }: { id: string }) {
  const t = templateFor(id)
  const back = 'standards/' + id
  const state = useLoad(() => call('templateOrigin', { id }), id)
  const [edit, choose] = useState(false)
  const data = state.data
  if (!t || !data)
    return (
      <Screen>
        <Back to={back}>Standard</Back>
        <Loading state={state} />
      </Screen>
    )
  if (!data.proof || edit)
    return (
      <OriginChooser
        t={t}
        back={back}
        data={data}
        done={() => choose(false)}
        reload={state.retry}
      />
    )
  return (
    <OriginalViewer
      t={t}
      proof={data.proof}
      version={data.version}
      back={back}
      change={() => choose(true)}
    />
  )
}
