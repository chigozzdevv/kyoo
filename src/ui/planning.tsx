import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Landmark,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Member } from '../shared/access'
import { applicable, subjectsFor } from '../shared/applicable'
import { ensure } from '../shared/errors'
import { distinct, examAlternative, reviewPath } from '../shared/review'
import { baseRef, type RecordInfo } from '../shared/source'
import { type Edition, publicTitle, type Rule } from '../shared/standards'
import { submissionPath } from '../shared/submission'
import {
  call,
  external,
  Feedback,
  type Input,
  Loading,
  type Output,
  useAction,
  useDesk,
  useLoad,
} from './client'
import { paper } from './illustration'
import {
  Back,
  Badge,
  Btn,
  Card,
  Chevron,
  date,
  Field,
  Footer,
  Next,
  Note,
  Pair,
  Screen,
  Section,
  Select,
  Input as Text,
  Tick,
  Title,
} from './parts'
import { Inspect, Memo, Selected, uuid } from './records'

export type ReviewView = Output<'review'>
export const unit = (n: number, s: string, m = s + 's') => n + ' ' + (n === 1 ? s : m)
export function ShellTitle({
  title,
  children,
  desc,
}: {
  title: string
  children?: ReactNode
  desc?: string
}) {
  return (
    <div className="qa-screen-title">
      <div className="qa-col">
        <h1>{title}</h1>
        {desc && <span className="qa-hint">{desc}</span>}
      </div>
      {children && <div className="qa-line qa-tight">{children}</div>}
    </div>
  )
}
export function RuleSheet({
  ed,
  rule,
  done,
  back,
}: {
  ed: Edition
  rule: Rule
  done: () => void
  back: string
}) {
  const [inspect, show] = useState(false)
  const doc = ed.sources.find((s) => s.id === rule.source)
  const url = doc?.url
  return (
    <div className="qa-stack qa-sourcepage">
      <div className="qa-path">
        <Back onClick={done}>{back}</Back>
        <Badge>
          <BookOpen />
          {ed.code}
        </Badge>
      </div>
      <Title sub={doc?.name}>{rule.title}</Title>
      <section className="qa-rulesheet qa-col">
        <div className="ky-space">
          <span className="qa-micro">
            {[doc?.edition, rule.location && 'Page ' + rule.location, rule.clause]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {(url || doc?.proof) && (
            <Btn
              className="qa-lean"
              onClick={() =>
                url
                  ? void external(
                      rule.location ? url.split('#')[0] + '#page=' + rule.location : url,
                    )
                  : show(!inspect)
              }
            >
              {url ? (
                <>
                  Open source <ArrowUpRight />
                </>
              ) : inspect ? (
                'Close source'
              ) : (
                'View source'
              )}
            </Btn>
          )}
        </div>
        {rule.internal && <Badge>University addition</Badge>}
        <p>{rule.definition}</p>
        {rule.quote && <q className="qa-hint">{rule.quote}</q>}
      </section>
      {inspect && doc?.proof && (
        <Inspect source={doc.proof} initialPart={rule.location} history close={() => show(false)} />
      )}
      <section className="qa-col">
        <h3>Evidence needed</h3>
        <span className="qa-hint">{rule.proof}</span>
      </section>
      <details className="ky-detail">
        <summary>How this applies</summary>
        <div className="qa-col">
          <span className="qa-hint">{rule.applies}</span>
          {rule.mapping && rule.mapping !== rule.clause && (
            <span className="qa-micro">{rule.mapping}</span>
          )}
          {rule.exception && <span className="qa-hint">{rule.exception}</span>}
          {rule.checks.length > 0 && (
            <ul className="ky-criteria">
              {rule.checks.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          )}
          {rule.id === 'exam' && ed.code === 'NUC' && (
            <Note>Checklist item 3 covers a separate sample of core courses.</Note>
          )}
        </div>
      </details>
      <Footer>
        <span className="qa-micro">{ed.issuer}</span>
        <Btn onClick={done}>Done</Btn>
      </Footer>
    </div>
  )
}
export function Docs({ ed, open }: { ed: Edition; open: (id: string) => void }) {
  return (
    <div className="qa-srcrows">
      {ed.sources.map((s) => (
        <Btn key={s.id} className="qa-workrow qa-docline" onClick={() => open(s.id)}>
          {paper}
          <Pair
            title={s.name}
            sub={
              s.edition + ' · ' + unit(ed.rules.filter((r) => r.source === s.id).length, 'check')
            }
          />
          <Chevron />
        </Btn>
      ))}
    </div>
  )
}
export function DocumentDetail({
  templatePath,
  ed,
  id,
  back,
  done,
}: {
  ed: Edition
  templatePath?: string
  id: string
  back: string
  done: () => void
}) {
  const [selected, pick] = useState<Rule>()
  const [inspect, show] = useState(false)
  const s = ed.sources.find((o) => o.id === id)
  if (!s) return <Btn onClick={done}>Back to {back}</Btn>
  if (selected)
    return <RuleSheet ed={ed} rule={selected} done={() => pick(undefined)} back="Source document" />
  return (
    <div className="qa-stack">
      <div className="qa-path">
        <Back onClick={done}>{back}</Back>
        <Badge>
          <BookOpen />
          {ed.code}
        </Badge>
      </div>
      <Title sub={ed.issuer + ' · ' + s.edition}>{s.name}</Title>
      <div className="qa-col">
        <span className="qa-hint">
          Published {s.published} · Retrieved {s.retrieved}
        </span>
        {s.url && (
          <Btn className="qa-lean" onClick={() => void external(s.url as string)}>
            Open source <ArrowUpRight />
          </Btn>
        )}
        {templatePath && (
          <Btn className="qa-lean" to={templatePath}>
            <BookOpen /> Review template
          </Btn>
        )}
        {s.proof && (
          <Btn className="qa-lean" onClick={() => show(!inspect)}>
            View saved version
          </Btn>
        )}
        {s.sha && (
          <details>
            <summary className="qa-micro">Source fingerprint</summary>
            <span className="qa-micro ky-wrap">{s.sha}</span>
          </details>
        )}
      </div>
      {inspect && s.proof && <Inspect source={s.proof} history close={() => show(false)} />}
      <section className="qa-stdgroup">
        <Section>Requirements</Section>
        {ed.rules
          .filter((r) => r.source === id)
          .map((r) => (
            <Card key={r.id} title={r.title} sub={r.clause} onClick={() => pick(r)} />
          ))}
      </section>
      <Footer>
        <span className="qa-micro">{ed.jurisdiction}</span>
        <Btn onClick={done}>Done</Btn>
      </Footer>
    </div>
  )
}
export const flip = (v: string[], id: string, yes: boolean) =>
  yes ? distinct([...v, id]) : v.filter((n) => n !== id)
export function Checks({
  ed,
  chosen,
  set,
  open,
}: {
  ed: Edition
  chosen: string[]
  set: (v: string[]) => void
  open: (r: Rule) => void
}) {
  return (
    <div className="qa-checkedit">
      {ed.rules.length > 1 && (
        <div className="ky-options">
          <Btn
            className="qa-lean"
            disabled={chosen.length === ed.rules.length}
            onClick={() => set(ed.rules.map((r) => r.id))}
          >
            Select all
          </Btn>
          <Btn className="qa-lean" disabled={!chosen.length} onClick={() => set([])}>
            Clear selection
          </Btn>
        </div>
      )}
      <div className="ky-choices">
        {ed.rules.map((r) => (
          <div key={r.id} className="qa-reviewline">
            <label className="qa-choice qa-flex">
              <input
                type="checkbox"
                aria-label={r.title}
                checked={chosen.includes(r.id)}
                onChange={(e) => set(flip(chosen, r.id, e.target.checked))}
              />
              <Pair title={r.title} sub={r.proof === r.title ? undefined : r.proof} />
            </label>
            <Btn
              className="qa-refbtn"
              aria-label={'Source for ' + r.title + ', ' + r.clause}
              onClick={() => open(r)}
            >
              {r.clause}
              <ChevronRight />
            </Btn>
          </div>
        ))}
      </div>
    </div>
  )
}
export function Excluded({
  ed,
  chosen,
  set,
  reason,
  change,
}: {
  ed: Edition
  chosen: string[]
  set?: (v: string[]) => void
  reason: string
  change?: (v: string) => void
}) {
  const left = ed.rules.filter((r) => !chosen.includes(r.id))
  if (!left.length) return null
  if (!set || !change)
    return (
      <details className="ky-detail">
        <summary>{unit(left.length, 'requirement')} outside this review</summary>
        <div className="qa-col">
          <span className="qa-hint">{reason}</span>
          <ul className="ky-criteria">
            {left.map((r) => (
              <li key={r.id}>{r.title}</li>
            ))}
          </ul>
        </div>
      </details>
    )
  return (
    <section className="qa-block qa-excluded">
      <details className="ky-detail">
        <summary>Partial review · {unit(left.length, 'requirement')} excluded</summary>
        <ul className="ky-criteria">
          {left.map((r) => (
            <li key={r.id}>{r.title}</li>
          ))}
        </ul>
      </details>
      {chosen.length ? (
        <Field label="Why are you running a partial review?">
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => change(e.target.value)}
            required
            maxLength={3000}
            placeholder="For example, an internal review of exam papers."
          />
        </Field>
      ) : (
        <Note tone="qa-issue">Select at least one requirement.</Note>
      )}
    </section>
  )
}

type Draft = Input<'startReview'>['plan']
const split = (s: string) =>
  s
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
export function Plan({
  ed,
  chosen,
  members,
  plan: initial,
  terms,
  sessions,
  graduated,
  notice,
  apply,
  existing = false,
}: {
  ed: Edition
  chosen: string[]
  members: Member[]
  plan: Draft
  terms: string[]
  sessions: string[]
  graduated?: string
  notice?: RecordInfo
  apply: (d: Draft) => void
  existing?: boolean
}) {
  const [periods, setPeriods] = useState(initial.examSessions.join(', '))
  const [years, setYears] = useState(initial.calendarSessions.join(', '))
  const [record, select] = useState(notice)
  const exam = ed.rules.some((r) => chosen.includes(r.id) && (r.method === 'exam' || r.course))
  const calendar = ed.rules.some((r) => chosen.includes(r.id) && r.method === 'calendar')
  const update = (p: Partial<Draft>) => apply({ ...initial, ...p })
  const targets = members.filter((m) => m.roles.includes('lead'))
  const unconfirmed = initial.confirmed && !initial.notice
  return (
    <details className="ky-detail" open={existing || undefined}>
      <summary>Review dates and scope</summary>
      <div className="ky-stack">
        <Select
          label="Academic Planning lead"
          choices={targets}
          value={initial.owner}
          placeholder="Choose the coordinator"
          set={(owner) => update({ owner })}
        />
        {exam && (
          <>
            <Text
              label="Exam sessions, separated by commas"
              placeholder="Enter the applicable academic sessions"
              value={periods}
              set={(s) => {
                setPeriods(s)
                update({ examSessions: split(s) })
              }}
              maxLength={1200}
            />
            {terms.length > 0 ? (
              <span className="qa-micro">Approved timetables · {terms.join(' · ')}</span>
            ) : (
              <Note>
                Request or add the approved exam timetable first. Kyoo will keep the requirement
                open.
              </Note>
            )}
            {graduated === 'No' && (
              <>
                <Note>{examAlternative}</Note>
                <Memo
                  label="Basis for the alternative periods"
                  value={initial.periodReason}
                  set={(periodReason) => update({ periodReason })}
                  limit={1400}
                />
              </>
            )}
          </>
        )}
        {calendar && (
          <>
            <Text
              label="Calendar sessions, separated by commas"
              value={years}
              set={(s) => {
                setYears(s)
                update({ calendarSessions: split(s) })
              }}
              maxLength={1200}
            />
            <span className="qa-micro">
              {sessions.length
                ? 'University sessions · ' + sessions.join(' · ')
                : 'Confirm the required sessions. No years are assumed.'}
            </span>
          </>
        )}
        <div className="ky-grid">
          <Text
            label="Internal review date"
            type="date"
            value={initial.target || ''}
            set={(target) => update({ target: target || undefined })}
          />
          <Text
            label="Visit date"
            type="date"
            value={initial.visit || ''}
            set={(visit) => update({ visit: visit || undefined })}
          />
        </div>
        <Tick checked={initial.confirmed} set={(confirmed) => update({ confirmed })}>
          The accreditor has confirmed this visit
        </Tick>
        {unconfirmed && <Note>A confirmed visit requires a date and the official notice.</Note>}
        <Selected
          label="Official notice"
          value={record}
          set={(s) => {
            select(s)
            update({ notice: s ? baseRef(s.ref) : undefined })
          }}
        />
        <Section
          action={
            <Btn
              className="qa-lean"
              onClick={() => update({ milestones: [...initial.milestones, { name: '', due: '' }] })}
            >
              <Plus /> Add milestone
            </Btn>
          }
        >
          Internal milestones
        </Section>
        {initial.milestones.map((m, i) => {
          const edit = (p: Partial<typeof m>) =>
            update({ milestones: initial.milestones.map((n, j) => (i === j ? { ...n, ...p } : n)) })
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: editable milestone rows are fully controlled
            <div key={i} className="ky-inline">
              <Text label="Milestone" value={m.name} set={(name) => edit({ name })} />
              <Text type="date" label="Due date" value={m.due} set={(due) => edit({ due })} />
              <Btn
                aria-label="Remove milestone"
                onClick={() => update({ milestones: initial.milestones.filter((_, j) => i !== j) })}
              >
                <X />
              </Btn>
            </div>
          )
        })}
      </div>
    </details>
  )
}
function Confirm({
  ed,
  data,
  programme,
  campus,
  cycle,
  exit,
  check,
}: {
  ed: Edition
  data: Output<'reviewChoices'>
  programme?: string
  campus: string
  cycle: string
  exit: () => void
  check: Output<'reviewExists'>
}) {
  const { go, auth } = useDesk()
  const [chosen, set] = useState(ed.rules.map((r) => r.id))
  const [verified, verify] = useState(false)
  const [reason, change] = useState('')
  const [show, open] = useState<Rule>()
  const start = useRef<HTMLDivElement>(null)
  useEffect(() => {
    start.current?.scrollIntoView({ block: 'start' })
  }, [])
  const subject = data.subjects.find((s) => s.id === programme)
  const owner =
    data.members.find((m) => m.id === subject?.owner && m.roles.includes('lead'))?.id ||
    auth.actor.id
  const [plan, apply] = useState<Draft>({
    owner,
    cycle,
    confirmed: false,
    milestones: [],
    examSessions: check.graduated === 'Yes' ? check.terms.slice(-3) : check.terms,
    calendarSessions: data.sessions.slice(-5),
    periodReason: '',
  })
  const { run, error, pending } = useAction()
  if (show)
    return (
      <Screen>
        <RuleSheet ed={ed} rule={show} done={() => open(undefined)} back="Requirements" />
      </Screen>
    )
  return (
    <Screen>
      <div className="qa-path ky-step-start" ref={start}>
        <Back onClick={exit}>New review</Back>
        <Badge>
          <BookOpen />
          {ed.code} · v{ed.rev}
        </Badge>
      </div>
      <Title sub={(subject?.name || auth.site?.name) + ' · ' + ed.code + ' · ' + cycle}>
        Confirm requirements
      </Title>
      <section className="qa-stdgroup">
        <Section action={<span className="qa-micro">{chosen.length} selected</span>}>
          Evidence to check
        </Section>
        <Checks ed={ed} chosen={chosen} set={set} open={open} />
      </section>
      <Excluded ed={ed} chosen={chosen} set={set} reason={reason} change={change} />
      {(ed.cohort || ed.track) && (
        <Tick checked={verified} set={verify}>
          {ed.cohort || ed.commission + ' · ' + ed.edition} I verified the applicable edition and
          scope.
        </Tick>
      )}
      <Plan
        ed={ed}
        chosen={chosen}
        terms={check.terms}
        graduated={check.graduated}
        members={data.members}
        sessions={data.sessions}
        plan={plan}
        apply={apply}
      />
      <Feedback error={error} pending={pending} />
      <Footer>
        <span className="qa-micro">
          {chosen.some((k) => ed.rules.find((r) => r.id === k)?.method === 'exam')
            ? plan.examSessions.join(' · ')
            : ''}
        </span>
        <Next
          icon={Search}
          disabled={!chosen.length || pending || (!!(ed.cohort || ed.track) && !verified)}
          onClick={() =>
            void run(async () => {
              ensure(
                chosen.length === ed.rules.length || reason.trim().length >= 4,
                'Give the reason for reviewing only these requirements.',
              )
              const result = await call('startReview', {
                op: uuid(),
                from: data.previous && { id: data.previous.id, version: data.previous.version },
                plan,
                selected: chosen,
                reason,
                edition: ed.id,
                revision: ed.rev,
                campus,
                programme,
                programmeVersion: check.programmeVersion,
                verified,
              })
              go(reviewPath(result.id), true)
            })
          }
        >
          Find evidence
        </Next>
      </Footer>
    </Screen>
  )
}
export function New() {
  const { path } = useDesk()
  const from = path[3] ? { id: path[3], version: Number(path[4]) } : undefined
  const state = useLoad(() => call('reviewChoices', { from }), path.join('/'))
  if (from && state.error)
    return (
      <Screen>
        <Title>Plan next review</Title>
        <Note>{state.error}</Note>
        <Btn to={submissionPath(from.id) + '/outcome'}>Return to outcome</Btn>
        <Btn onClick={state.retry}>Try again</Btn>
      </Screen>
    )
  return state.data ? <Choose key={path.join('/')} data={state.data} /> : <Loading state={state} />
}
function Choose({ data }: { data: Output<'reviewChoices'> }) {
  const { path, auth, go } = useDesk()
  const link = useAction()
  const prior = data.previous
  const preselected = path[1] && path[1] !== 'all' ? path[1] : undefined
  const available = data.editions
  const [which, change] = useState(path[2] || available[0]?.id)
  const raw = available.find((v) => v.id === which) || available[0]
  const [p, set] = useState(preselected)
  const [where, site] = useState(data.campus)
  const [when, year] = useState('')
  const [source, view] = useState<string>()
  const [confirm, next] = useState(false)
  const bodies = distinct(available.map((e) => e.code))
  const programmes = data.subjects.filter((s) => raw && applicable(raw, s))
  const institution = raw?.subject === 'Institution'
  const subject = !institution
    ? (programmes.find((s) => s.id === p) ??
      (!p && programmes.length === 1 ? programmes[0] : undefined))
    : undefined
  const ed = raw && subjectsFor(raw, subject)
  const programme = subject?.id
  const campus = subject?.campus || where
  const cycle = ed?.cycle || when.trim()
  const choices = available.filter((x) => x.code === ed?.code)
  const lookup = useLoad(
    () =>
      ed && cycle && campus && (programme || institution)
        ? call('reviewExists', { edition: ed.id, revision: ed.rev, programme, campus, cycle })
        : Promise.resolve(undefined),
    [ed?.id, ed?.rev, programme, campus, cycle].join('|'),
    ed?.cycle ? 0 : 350,
  )
  const cancel = prior
    ? submissionPath(prior.id) + '/outcome'
    : preselected
      ? 'programmes/' + preselected
      : 'overview'
  if (!ed)
    return (
      <Screen>
        <Title>New review</Title>
        <Note>Approve an applicable edition before starting.</Note>
        <Btn to={cancel}>Cancel</Btn>
        <Btn to="standards">Standards</Btn>
      </Screen>
    )
  if (confirm && lookup.data)
    return (
      <Confirm
        ed={ed}
        data={data}
        programme={programme}
        campus={campus}
        cycle={cycle}
        check={lookup.data}
        exit={() => next(false)}
      />
    )
  if (source)
    return (
      <Screen>
        <DocumentDetail ed={ed} id={source} done={() => view(undefined)} back="New review" />
      </Screen>
    )
  const choose = (id: string) => {
    change(id)
    year('')
    next(false)
    view(undefined)
  }
  const current = lookup.data?.existing
  return (
    <main className="qa-overview qa-standards qa-arrive qa-create">
      <ShellTitle title="New review">
        <Btn to={cancel}>Cancel</Btn>
      </ShellTitle>
      {prior && (
        <Note>
          Linked to the {prior.cycle} decision · Internal review {date(prior.due)}. Choose the next
          cycle. Approvals stay with the original submission.
        </Note>
      )}
      <div className="qa-bodyscope">
        <fieldset className="qa-bodyset">
          <legend>Accreditation body</legend>
          <div className="qa-bodies">
            {bodies.map((code) => (
              <label key={code} className={'qa-chose' + (code === ed.code ? ' qa-selected' : '')}>
                <input
                  type="radio"
                  aria-label={code}
                  name="accreditor"
                  checked={code === ed.code}
                  onChange={() =>
                    choose(
                      (
                        available.find(
                          (e) =>
                            e.code === code &&
                            (!p || data.subjects.some((s) => s.id === p && applicable(e, s))),
                        ) ??
                        available.find((e) => e.code === code) ??
                        ed
                      ).id,
                    )
                  }
                />
                <span>{code}</span>
                <span className="qa-sr">{available.find((e) => e.code === code)?.issuer}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="qa-casefields">
          {institution ? (
            <div className="qa-label">
              Institution
              <div className="qa-readonly">
                <Landmark />
                {auth.site?.name}
              </div>
            </div>
          ) : programmes.length > 1 || (programmes.length > 0 && !subject) ? (
            <Select
              label="Programme"
              placeholder="Choose a programme"
              value={programme || ''}
              choices={programmes.map((s) => ({ id: s.id, name: s.name + ' · ' + s.campus }))}
              set={set}
            />
          ) : (
            <div className="qa-label">
              Programme
              <div className="qa-readonly">
                {subject?.name || (
                  <Btn className="qa-lean" to="programmes/add">
                    Add a programme
                  </Btn>
                )}
              </div>
            </div>
          )}
          {ed.cycle ? (
            <div className="qa-label">
              Review cycle
              <div className="qa-readonly">
                <CalendarDays />
                {cycle}
              </div>
            </div>
          ) : (
            <Text
              label="Review cycle"
              value={when}
              set={year}
              placeholder="Enter the applicable cycle"
            />
          )}
          {choices.length > 1 && (
            <Select
              label="Commission and edition"
              value={ed.id}
              set={choose}
              choices={choices.map((v) => ({
                id: v.id,
                name: distinct([v.commission, v.level, v.edition, v.cycle].filter(Boolean)).join(
                  ' · ',
                ),
              }))}
            />
          )}
          {institution && <Text label="Institution or campus" value={where} set={site} />}
        </div>
      </div>
      {ed.cohort && <Note>{ed.cohort}</Note>}
      {!institution && !subject && (!!p || !programmes.length) && (
        <Note>
          Check the programme level and discipline or choose another commission.{' '}
          <Btn className="qa-lean" to={p ? 'programmes/' + p + '/edit' : 'programmes'}>
            Check programme
          </Btn>
        </Note>
      )}
      <section className="qa-stdgroup">
        <Section
          action={
            <Btn to={'standards/' + ed.id} className="qa-lean">
              <BookOpen /> View standard
            </Btn>
          }
        >
          Standard
        </Section>
        <div className="qa-stdtitle">
          <Pair
            title={ed.issuer}
            sub={
              (institution
                ? 'Institutional review'
                : ed.level === 'All'
                  ? 'All programme levels'
                  : ed.level + ' programme') +
              ' · ' +
              ed.edition
            }
          />
        </div>
        <details className="ky-detail">
          <summary>{unit(ed.sources.length, 'document')}</summary>
          <Docs ed={ed} open={view} />
        </details>
      </section>
      <Feedback error={link.error} pending={link.pending} />
      <Feedback error={lookup.error}>
        {lookup.error && (
          <Btn className="qa-lean" onClick={lookup.retry}>
            Try again
          </Btn>
        )}
      </Feedback>
      <Footer>
        <span className="qa-micro">
          {current
            ? 'A review already exists for this cycle.'
            : unit(ed.rules.length, 'check') + ' · Version ' + ed.rev}
        </span>
        {current ? (
          <div className="ky-options">
            <Next to={reviewPath(current)}>Open checklist</Next>
            {prior && lookup.data?.linkable && cycle !== prior.cycle && (
              <Btn
                disabled={link.pending}
                onClick={() => {
                  const version = lookup.data?.linkable
                  if (!version) return
                  void link.run(async () => {
                    const target = await call('linkReviewCycle', {
                      from: { id: prior.id, version: prior.version },
                      to: { id: current, version },
                      op: uuid(),
                    })
                    go(reviewPath(target.id), true)
                  })
                }}
              >
                Link existing review
              </Btn>
            )}
          </div>
        ) : (
          <Next disabled={!lookup.data || !cycle} onClick={() => next(true)}>
            Review requirements
          </Next>
        )}
      </Footer>
    </main>
  )
}
export function ChangePlan({ r }: { r: ReviewView }) {
  const { go, notify } = useDesk()
  const ed = r.header.edition
  const [chosen, set] = useState(r.header.selected),
    [reason, change] = useState(r.header.reason)
  const [plan, apply] = useState<Draft>({
    ...r.plan,
    notice: r.plan.notice ? baseRef(r.plan.notice) : undefined,
  })
  const [show, open] = useState<Rule>(),
    [record, why] = useState('')
  const { run, error, pending } = useAction()
  const back = reviewPath(r.status.id)
  if (show)
    return (
      <Screen>
        <RuleSheet ed={ed} rule={show} done={() => open(undefined)} back="Requirements" />
      </Screen>
    )
  return (
    <Screen>
      <Back to={back}>{r.status.name}</Back>
      <Title sub={publicTitle(ed)}>Review scope</Title>
      <section className="qa-stdgroup">
        <Section>Requirements</Section>
        <Checks ed={ed} chosen={chosen} set={set} open={open} />
      </section>
      <Excluded ed={ed} chosen={chosen} set={set} reason={reason} change={change} />
      <Plan
        ed={ed}
        chosen={chosen}
        terms={r.terms}
        graduated={r.graduated}
        members={r.members}
        sessions={r.sessions}
        plan={plan}
        notice={r.notice}
        apply={apply}
        existing
      />
      {r.hasNotice && !r.notice && (
        <Note>Restore access to the existing notice before changing the schedule.</Note>
      )}
      <Memo label="Reason for the change" value={record} set={why} />
      <Feedback error={error} pending={pending} />
      <Footer>
        <Btn to={back}>Cancel</Btn>
        <Next
          icon={Check}
          disabled={pending || !chosen.length || (r.hasNotice && !r.notice)}
          onClick={() =>
            void run(async () => {
              await call('updatePlan', {
                id: r.status.id,
                version: r.status.version,
                op: uuid(),
                selected: chosen,
                reason,
                plan,
                change: record,
              })
              go(back)
              notify('Review scope saved. Recheck any affected evidence.')
            })
          }
        >
          Update checklist
        </Next>
      </Footer>
    </Screen>
  )
}
