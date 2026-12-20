import {
  ArrowRight,
  BookOpenCheck,
  Check,
  CircleAlert,
  CircleCheck,
  Search,
  Send,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { academic, canPlan, today } from '../shared/access'
import { ensure } from '../shared/errors'
import { requestPath, reviewPath, rulePath } from '../shared/review'
import { labelAt } from '../shared/source'
import { call, Feedback, Loading, type Output, useAction, useDesk, useLoad } from './client'
import {
  Back,
  Btn,
  Chevron,
  Footer,
  Input,
  Next,
  Note,
  Pair,
  Screen,
  Section,
  Select,
  Tick,
} from './parts'
import { ShellTitle, unit } from './planning'
import { Inspect, Memo, uuid } from './records'

type Monitor = Output<'changeMonitor'>
type Subject = Monitor['subjects'][number]
type Notice = Subject['checks'][number]
const path = 'standards/changes'
const targets = (m: Monitor) =>
  m.subjects.flatMap((s) => s.checks.filter((v) => v.canAsk).map((v) => ({ s, v })))
const report = (m: Monitor) =>
  unit(m.rules.length, 'check') + ' across ' + unit(m.subjects.length, 'programme')
export function ImpactAlert({ changesOnly = false }: { changesOnly?: boolean }) {
  const { auth } = useDesk()
  return academic(auth.roles) ? <Banner changesOnly={changesOnly} /> : null
}
function Banner({ changesOnly }: { changesOnly: boolean }) {
  const state = useLoad(() => call('changeMonitor', {}), 'changes')
  if (state.error)
    return (
      <Btn className="qa-lean" onClick={state.retry}>
        Retry checking standards updates
      </Btn>
    )
  const m = state.data
  if (!m?.subjects.length) return null
  const ok = m.subjects.every((p) => p.checks.every((c) => c.enough))
  if (ok && changesOnly) return null
  const missing = targets(m).length
  return (
    <Btn className="qa-newalert" to={path}>
      {ok ? <CircleCheck /> : <BookOpenCheck />}
      <Pair
        row
        title={ok ? 'ABET evidence is up to date' : 'ABET updated its computing requirements'}
        sub={report(m) + (missing ? ' · ' + unit(missing, 'update') + ' needed' : '')}
      />
      <span className="qa-work-link">
        Review changes <ArrowRight />
      </span>
    </Btn>
  )
}
export function MonitorScreen() {
  const state = useLoad(() => call('changeMonitor', {}), 'monitor')
  if (!state.data)
    return (
      <Screen>
        <Back to="standards">Standards</Back>
        <Loading state={state} />
      </Screen>
    )
  return <Impact data={state.data} reload={state.retry} />
}
function Impact({ data: m, reload }: { data: Monitor; reload: () => void }) {
  const { auth, go } = useDesk()
  const [which, pick] = useState(''),
    [subject, show] = useState(''),
    [assign, choose] = useState(false)
  const [start, ready] = useState(false)
  const [progress, track] = useState('')
  const { run, pending, error } = useAction()
  const stopped = useRef(false)
  useEffect(() => {
    stopped.current = false
    return () => {
      stopped.current = true
    }
  }, [])
  const lead = canPlan(auth.roles)
  const available = m.subjects.filter((s) => !s.review || (s.scan?.mine && !s.scan.completed))
  const verb = m.subjects.some((s) => !s.review) ? 'Check existing evidence' : 'Continue search'
  const find = () =>
    void run(async () => {
      stopped.current = false
      for (const [i, s] of available.entries()) {
        if (stopped.current) return
        const label = i + 1 + ' of ' + available.length + ' · ' + s.name + ' · '
        track(label + 'Checking the current review…')
        const { id } = s.review
          ? { id: s.review }
          : await call('startReview', {
              op: uuid(),
              edition: m.edition.id,
              revision: m.edition.rev,
              programme: s.id,
              campus: s.campus,
              programmeVersion: s.version,
              plan: {
                cycle: m.edition.cycle,
                owner: auth.actor.id,
                confirmed: false,
                examSessions: [],
                calendarSessions: [],
                periodReason: '',
                milestones: [],
              },
              verified: true,
              selected: s.requirements,
              reason: '',
            })
        const r = await call('review', { id })
        const scan = r.scan
        if (!scan?.mine || scan.completed || r.status.submitted || r.status.newer) continue
        let version = r.status.version
        if (scan.paused)
          version = (
            await call('controlSearch', {
              id,
              version,
              scan: scan.id,
              op: uuid(),
              action: 'resume',
            })
          ).version
        while (!stopped.current) {
          const next = await call('searchNext', { id, version, scan: scan.id, op: uuid() })
          track(label + unit(next.scan?.processed || 0, 'record') + ' checked')
          version = next.version
          if (!next.scan || next.scan.completed || next.scan.paused) break
        }
      }
      reload()
    })
  const gap = targets(m).filter((x) => !which || x.v.key === which)
  const rule = m.rules.find((r) => r.id === which)
  const ask =
    lead && gap.length ? (
      <Next icon={Send} onClick={() => choose(true)}>
        Request {which ? 'evidence' : unit(gap.length, 'update')}
      </Next>
    ) : null
  const rows = m.subjects.flatMap((s) =>
    s.checks.filter((q) => q.key === which).map((v) => ({ s, v })),
  )
  const selected = rows.find((t) => t.s.id === subject)
  if (assign)
    return <RequestUpdates data={m} list={gap} done={reload} cancel={() => choose(false)} />
  if (rule && selected) {
    const { s, v } = selected
    const a = v.source
    const to =
      s.review && v.work
        ? requestPath(s.review, v.work)
        : s.review && v.item
          ? rulePath(s.review, v.key) + '/item/' + v.item
          : s.review
            ? reviewPath(s.review)
            : 'new/' + s.id + '/' + m.edition.id
    return (
      <Screen>
        <Back onClick={() => show('')}>{rule.title}</Back>
        <ShellTitle title={s.name} desc={rule.clause + ' · ' + v.status} />
        <Pair title={rule.proof} sub={rule.definition} />
        {a ? (
          <>
            <Pair title={a.title + ' · ' + labelAt(a.proof)} sub={a.location + ' · ' + a.reason} />
            {!!a.points.length && (
              <ul>
                {a.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <Inspect source={a.proof} history />
          </>
        ) : (
          <Note>
            {!s.review
              ? 'Check the programme’s evidence first.'
              : v.status === 'Outside review'
                ? 'Restore the requirement from the checklist to include it.'
                : 'Open the checklist to inspect the current source search and decisions.'}
          </Note>
        )}
        <Footer>
          <span className="qa-micro">{v.status}</span>
          {(s.review || lead) && (
            <Next to={to}>{v.work ? 'Open request' : !s.review ? 'New review' : 'Open check'}</Next>
          )}
        </Footer>
      </Screen>
    )
  }
  if (rule)
    return (
      <Screen>
        <Back onClick={() => pick('')}>Review changes</Back>
        <ShellTitle
          title={rule.title}
          desc={'ABET Computing · ' + m.edition.cycle + ' · ' + rule.clause}
        />
        <div className="qa-rulesheet">
          <p>{rule.definition}</p>
        </div>
        <section className="qa-stdgroup">
          <Section>Programme evidence</Section>
          {rows.map(({ s, v }) => (
            <Btn
              key={s.id}
              onClick={() => show(s.id)}
              className={'qa-workrow qa-filerow ' + (v.enough ? 'qa-goodline' : 'qa-opentry')}
            >
              {v.enough ? <CircleCheck /> : <CircleAlert />}
              <Pair title={s.name} sub={v.source?.title || rule.proof} />
              <span className="qa-filelabel">{v.status}</span>
              <Chevron />
            </Btn>
          ))}
        </section>
        <Footer>
          <span className="qa-micro">{rule.proof}</span>
          {ask}
        </Footer>
      </Screen>
    )
  const group = (ok: boolean, title: string) => {
    const list = m.rules
      .map((r) => ({
        r,
        unmet: m.subjects.filter((s) => !s.checks.some((v) => v.key === r.id && v.enough)),
      }))
      .filter((q) => !q.unmet.length === ok)
    if (!list.length) return null
    return (
      <section className="qa-stdgroup">
        <Section action={<span className="qa-micro">{list.length}</span>}>{title}</Section>
        {list.map(({ r, unmet }) => (
          <Btn
            key={r.id}
            onClick={() => pick(r.id)}
            className={'qa-workrow qa-filerow ' + (ok ? 'qa-goodline' : 'qa-opentry')}
          >
            {ok ? <CircleCheck /> : <CircleAlert />}
            <Pair
              title={r.title}
              sub={
                ok
                  ? 'All ' + unit(m.subjects.length, 'programme')
                  : unmet.map((s) => s.name).join(' · ')
              }
            />
            <span className="qa-filelabel">
              {ok
                ? 'Matched'
                : unmet.length === 1
                  ? unmet[0].checks.find((v) => v.key === r.id)?.status
                  : unit(unmet.length, 'programme')}
            </span>
            <Chevron />
          </Btn>
        ))}
      </section>
    )
  }
  return (
    <main className="qa-overview qa-standards qa-arrive qa-compactpage qa-impact">
      <div className="qa-path">
        <Back to="standards">Standards</Back>
        <Btn className="qa-lean" to={'standards/' + m.edition.id}>
          View standard <ArrowRight />
        </Btn>
      </div>
      <ShellTitle
        title="ABET computing requirements"
        desc={m.edition.cycle + ' · AI and machine learning programmes'}
      />
      <div className="qa-changeNote">
        <strong>Proposed in 2026–27. Required from 2027–28.</strong>
        <span className="qa-micro">Existing reviews keep their original edition.</span>
      </div>
      {m.subjects.length ? (
        <>
          {group(false, 'Needs attention')}
          {group(true, 'Existing evidence')}
        </>
      ) : (
        <Note>
          No matching programmes. Confirm disciplines on the{' '}
          <Btn className="qa-lean" to="programmes">
            programme profiles
          </Btn>
          .
        </Note>
      )}
      {available.length > 0 && lead && (
        <section className="ky-stack">
          {
            <Tick checked={start} set={ready}>
              I verified the commission and cycle for {available.map((s) => s.name).join(', ')}.
              Start or resume full readiness reviews for these programmes.
            </Tick>
          }
          {pending ? (
            <div className="ky-space">
              <span role="status" className="qa-micro">
                {progress}
              </span>
              <Btn
                onClick={() => {
                  stopped.current = true
                }}
              >
                Stop after this batch
              </Btn>
            </div>
          ) : (
            <Btn disabled={!start} onClick={find}>
              <Search /> {verb}
            </Btn>
          )}
        </section>
      )}
      <Feedback error={error}>
        <Btn className="qa-lean" onClick={reload}>
          Check progress
        </Btn>
      </Feedback>
      <Footer>
        <span className="qa-micro">{report(m)}</span>
        {!pending &&
          (ask || (
            <Next icon={Check} onClick={() => go('overview')}>
              Done
            </Next>
          ))}
      </Footer>
    </main>
  )
}
function RequestUpdates({
  data: m,
  list,
  cancel,
  done,
}: {
  data: Monitor
  list: { s: Subject; v: Notice }[]
  cancel: () => void
  done: () => void
}) {
  const { auth } = useDesk()
  const key = (s: Subject, v: Notice) => s.id + '-' + v.key
  const [owners, set] = useState<Record<string, string>>(() =>
    Object.fromEntries(list.map(({ s, v }) => [key(s, v), s.owner || ''])),
  )
  const [notes, write] = useState<Record<string, string>>({})
  const [due, date] = useState(''),
    [selected, choose] = useState(list.map(({ s, v }) => key(s, v)))
  const [sent, record] = useState<string[]>([])
  const { run, error, pending } = useAction()
  const needs = list.filter(({ s, v }) => selected.includes(key(s, v)))
  const min = today(auth.site?.zone || 'UTC')
  return (
    <Screen>
      <Back disabled={pending} onClick={sent.length ? done : cancel}>
        Review changes
      </Back>
      <ShellTitle
        title="Request updated evidence"
        desc={'ABET ' + m.edition.cycle + ' · ' + unit(needs.length, 'update')}
      />
      {list.map(({ s, v }) => {
        const id = key(s, v),
          rule = m.rules.find((r) => r.id === v.key)
        return (
          <section className="qa-adjust" key={id}>
            <Tick
              checked={selected.includes(id)}
              disabled={pending || !!sent.length}
              set={(x) => choose(x ? [...selected, id] : selected.filter((a) => a !== id))}
            >
              <Pair title={s.name} sub={rule?.proof + ' · ' + (v.guidance || rule?.definition)} />
            </Tick>
            <Select
              disabled={!selected.includes(id) || pending}
              value={owners[id]}
              set={(val) => set({ ...owners, [id]: val })}
              choices={m.accounts}
              label={'Assigned to ' + s.name}
              placeholder="Choose a contributor"
            />
            {selected.includes(id) && (
              <details className="ky-detail">
                <summary>Optional note for {s.name}</summary>
                <Memo
                  label="Note to contributor"
                  limit={1700}
                  value={notes[id] || ''}
                  set={(v) => write((old) => ({ ...old, [id]: v }))}
                />
              </details>
            )}
          </section>
        )
      })}
      <Input label="Due date" type="date" value={due} min={min} set={date} />
      <Note>
        Each request links to this cycle’s checklist. Earlier decisions remain unchanged. A partial
        send can be resumed after refreshing.
      </Note>
      {!m.accounts.length && <Note>Assign a contributor in university settings first.</Note>}
      {sent.length > 0 && (
        <Note>{unit(sent.length, 'request')} saved. Check Requests for Jira confirmation.</Note>
      )}
      <Feedback error={error} pending={pending} />
      <Footer>
        <Btn onClick={done} disabled={pending}>
          Refresh progress
        </Btn>
        {!error && (
          <Next
            icon={Send}
            disabled={
              !needs.length || pending || due < min || !needs.every(({ s, v }) => owners[key(s, v)])
            }
            onClick={() =>
              void run(async () => {
                const versions = new Map<string, number>()
                for (const { s, v } of needs) {
                  ensure(
                    s.review && s.revision && v.item && v.canAsk,
                    'Recheck this programme before sending.',
                  )
                  const result = await call('sendRequest', {
                    id: s.review,
                    version: versions.get(s.review) || s.revision,
                    op: uuid(),
                    request: {
                      items: [v.item],
                      check: v.key,
                      due,
                      assigned: owners[key(s, v)],
                      note: notes[key(s, v)] || '',
                    },
                  })
                  versions.set(s.review, result.version)
                  record((old) => [...old, key(s, v)])
                  ensure(!result.issue, result.issue || 'Check Requests for the Jira status.')
                }
                done()
              })
            }
          >
            Create {unit(needs.length, 'Jira request')}
          </Next>
        )}
      </Footer>
    </Screen>
  )
}
