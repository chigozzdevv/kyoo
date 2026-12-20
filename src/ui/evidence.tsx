import {
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleAlert,
  CircleHelp,
  Layers,
  Plus,
  RefreshCw,
  Send,
  Table2,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { canPlan, today } from '../shared/access'
import { creditAreas, creditColumns, creditGuidance } from '../shared/credits'
import { ensure } from '../shared/errors'
import {
  batchRows,
  distinct,
  hasReviewFinding,
  isAccepted,
  isGap,
  type PresentedCandidate,
  type PresentedCheck,
  type PresentedItem,
  pickDecision,
  requestPath,
  reviewPath,
} from '../shared/review'
import { baseRef, fileLabel, labelAt, type RecordInfo, type Ref, revKey } from '../shared/source'
import { CalendarUses } from './calendars'
import { call, Feedback, Loading, useAction, useDesk, useLoad, useProtect } from './client'
import { HistoryPage, ReviewPage, Status, Summary, touch, who, writable } from './dashboard'
import { paper } from './illustration'
import {
  Back,
  Badge,
  BoxIcon,
  Btn,
  Card,
  Chevron,
  Footer,
  Input,
  Next,
  Note,
  Pair,
  Select,
  Tick,
  Title,
  Who,
} from './parts'
import { ChangePlan, flip, type ReviewView, RuleSheet, unit } from './planning'
import { download, Inspect, Lookup, Memo, Selected } from './records'

import { Revise } from './revision'
export type Context = {
  r: ReviewView
  c: PresentedCheck
  readOnly: boolean
  root: string
  base: string
  reload: () => void
}
export function Grid({
  columns,
  rows,
  custom = false,
}: {
  columns: string[]
  rows: ReactNode[][]
  custom?: boolean
}) {
  const style = custom
    ? {
        gridTemplateColumns: '0.8fr repeat(' + (columns.length - 1) + ',minmax(115px,1fr))',
        minWidth: Math.max(310, (columns.length - 1) * 115 + 95),
      }
    : undefined
  return (
    // biome-ignore lint/a11y/useSemanticElements: the supplied responsive layout uses an ARIA table with grid rows.
    <div className="qa-table" role="table">
      {[columns, ...rows].map((row, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: presentation-only grid with no component state
        // biome-ignore lint/a11y/useSemanticElements: ARIA table row matches the original responsive table layout.
        // biome-ignore lint/a11y/useFocusableInteractive: only the buttons inside the read-only cells are interactive.
        <div className="qa-tableline" role="row" key={i} style={style}>
          {row.map((cell, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: columns have fixed positions
            <span key={j} role={i ? 'cell' : 'columnheader'}>
              {cell}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}
export function ItemStatus({ item: i }: { item: PresentedItem }) {
  return (
    <Status
      value={i.status === 'For review' ? 'Matched' : i.status}
      tone={
        isAccepted(i.status)
          ? 'ok'
          : isGap(i.status)
            ? 'issue'
            : i.status === 'Requested'
              ? 'dim'
              : 'pend'
      }
    />
  )
}
export const firstOption = (i: PresentedItem) =>
  i.options.find(
    (o) => i.accepted?.matches.includes(revKey(o.proof)) || i.ready === revKey(o.proof),
  ) ||
  i.options.find((o) => !o.rejected && !o.retired && !o.stale) ||
  i.options[0]
function evidenceLabel(i: PresentedItem) {
  const source = firstOption(i)
  return source && fileLabel(source.record.title) + ' · ' + labelAt(source.proof)
}
export const gapDescription = (i: PresentedItem) => {
  const candidate = firstOption(i)
  if (i.status === 'Changed' || i.status === 'Access needed' || i.kind === 'baseline')
    return i.recheck || i.target || i.status
  if (candidate?.duplicateOf) return 'Duplicate'
  if (candidate?.result === 'wrong')
    return candidate.reason.includes('paper is from')
      ? 'Wrong session'
      : candidate.reason.includes('course')
        ? 'Wrong course'
        : 'Wrong file'
  if (candidate?.result === 'unreadable') return 'Unreadable'
  return i.status
}
export const termTitle = (s: string) =>
  s.replace(
    /^(.*) · (.+)$/,
    (_m, session, sem) => sem + (/semester|term/i.test(sem) ? '' : ' semester') + ' · ' + session,
  )
export const itemLabel = (i: PresentedItem) =>
  [i.course?.code, i.kind === 'calendar' ? i.period : i.title].filter(Boolean).join(' · ')
export const needsSource = (i: PresentedItem) =>
  !i.work &&
  !i.missing &&
  (!i.accepted || i.status === 'Changed' || i.status === 'Access needed') &&
  [
    'Not found',
    'Wrong file',
    'Unreadable',
    'Needs checking',
    'Access needed',
    'Changed',
    'Baseline needed',
  ].includes(i.status)
export function FileRows({
  items,
  base,
  issues = false,
}: {
  items: PresentedItem[]
  base: string
  issues?: boolean
}) {
  return (
    <div className={'qa-table' + (issues ? ' qa-ruleline' : '')}>
      {!issues && (
        <div className="qa-listhead">
          <span>{items.some((i) => i.course) ? 'Course' : 'Document'}</span>
          <span>Evidence check</span>
        </div>
      )}
      {items.map((i) => (
        <Btn key={i.id} className="qa-courserow" to={base + '/item/' + i.id}>
          <span className="qa-course">
            {paper}
            <Pair
              title={i.kind === 'calendar' ? i.period : i.title}
              sub={[
                i.kind === 'calendar'
                  ? evidenceLabel(i)
                  : i.course?.code || i.period || (i.options[0] ? labelAt(i.options[0].proof) : ''),
                issues && gapDescription(i) !== i.status ? gapDescription(i) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          </span>
          <ItemStatus item={i} />
          <Chevron />
        </Btn>
      ))}
    </div>
  )
}
function TermStatus({ items }: { items: PresentedItem[] }) {
  const missing = items.filter((i) => isGap(i.status)).length
  const sent = items.filter((i) => i.status === 'Received').length
  const outstanding = items.filter((i) => i.status === 'Requested').length
  const n = items.filter((i) => isAccepted(i.status)).length
  const matched = items.filter((i) => i.ready).length
  if (sent) return <Status value={sent + ' to review'} tone="pend" />
  if (missing) return <Status value={unit(missing, 'issue')} tone="issue" />
  if (outstanding) return <Status value={outstanding + ' pending'} />
  return n === items.length ? (
    <Status value={n + ' accepted'} tone="ok" />
  ) : matched ? (
    <Status value={unit(matched, 'match', 'matches')} tone="pend" />
  ) : (
    <Status value="Check" />
  )
}
function ExamMatrix({ c, base }: Context) {
  const exams = c.items.filter((i) => i.course)
  const sessions = distinct(exams.map((i) => i.course?.session || ''))
  const terms = distinct(exams.map((i) => i.course?.semester || ''))
  const rest = c.items.filter((i) => !i.course)
  const periods = distinct(exams.map((i) => i.period))
  const gaps = exams.filter((i) => isGap(i.status) || i.status === 'Received')
  return (
    <>
      {exams.length > 0 && (
        <section className="qa-matrix">
          <div className="qa-matrix-label">
            <h2>
              {c.count
                ? c.count + ' of ' + unit(exams.length, 'paper') + ' accepted'
                : exams.filter((i) => i.ready).length +
                  ' of ' +
                  unit(exams.length, 'paper') +
                  ' matched'}
            </h2>
          </div>
          <Grid
            columns={[
              'Session',
              ...terms.map((s) => s + (/semester|term/i.test(s) ? '' : ' semester')),
            ]}
            custom={terms.length !== 2}
            rows={sessions.map((s) => [
              s,
              ...terms.map((t) => {
                const items = exams.filter(
                  (i) => i.course?.session === s && i.course.semester === t,
                )
                return items.length ? (
                  <Btn
                    key={t}
                    className="qa-termcell"
                    aria-label={termTitle(items[0].period) + ', ' + unit(items.length, 'paper')}
                    to={base + '/term/' + periods.indexOf(items[0].period)}
                  >
                    <TermStatus items={items} />
                    <Chevron />
                  </Btn>
                ) : (
                  <span key={t} className="qa-micro">
                    No exam scheduled
                  </span>
                )
              }),
            ])}
          />
        </section>
      )}
      {rest.map((i) => (
        <Card
          key={i.id}
          title={itemLabel(i)}
          sub={i.recheck || i.target}
          to={base + '/item/' + i.id}
          right={<ItemStatus item={i} />}
        />
      ))}
      {distinct(gaps.map((i) => i.period)).map((t) => (
        <section className="qa-block qa-findings" key={t}>
          <h2>{termTitle(t)}</h2>
          <FileRows items={gaps.filter((i) => i.period === t)} base={base} issues />
        </section>
      ))}
    </>
  )
}
function RequirementActions({ r, c, readOnly, base, reload }: Context) {
  const { auth, notify, go } = useDesk()
  const { error, pending, run } = useAction()
  const reviewing = auth.roles.includes('reviewer')
  const request = r.work.find(
    (w) => w.check === c.id && ['creating', 'open', 'closing'].includes(w.phase),
  )
  const gaps = c.items.filter(needsSource)
  const matches = batchRows(c)
  const n = c.items.length
  const type = c.rule.method === 'exam' ? 'paper' : 'file'
  const role = c.rule.method === 'exam' ? r.exams : r.head
  const member = r.members.find((m) => m.id === role)
  if (readOnly) return null
  if (c.approved || c.exception)
    return (
      <Footer extra>
        <Status
          value={c.exception ? 'Exception recorded' : 'Approved by ' + who(r, c.approved?.actor)}
          tone="ok"
        />
        <Next to={reviewPath(r.status.id)}>Checklist</Next>
      </Footer>
    )
  return (
    <>
      {request && (
        <Footer extra>
          <Pair
            title={who(r, request.assigned)}
            sub={unit(request.items.length, 'item') + ' · Due ' + request.due}
          />
          <Next to={requestPath(r.status.id, request.id)}>
            {request.responses ? 'Review files' : 'View request'}
          </Next>
        </Footer>
      )}
      {gaps.length > 0 && canPlan(auth.roles) && !c.reason && (
        <Footer extra>
          {member ? (
            <Who
              actor={member}
              job={c.rule.method === 'exam' ? 'Exams officer' : 'Head of department'}
            />
          ) : (
            <span />
          )}
          <Next icon={Send} to={base + '/ask'}>
            {gaps.some((i) => i.kind === 'baseline')
              ? 'Request timetable'
              : type === 'paper'
                ? 'Request ' + unit(gaps.length, 'paper')
                : c.rule.method === 'staff'
                  ? 'Request signed list'
                  : 'Request evidence'}
          </Next>
        </Footer>
      )}
      {matches.length > 0 &&
        reviewing &&
        (gaps.length || request ? (
          <Btn className="qa-lean" to={base + '/batch'}>
            Review {unit(matches.length, 'match', 'matches')}
          </Btn>
        ) : (
          <Footer extra>
            <span className="qa-hint">{unit(matches.length, type)} ready to check</span>
            <Next to={base + '/batch'}>Review {unit(matches.length, 'match', 'matches')}</Next>
          </Footer>
        ))}
      {n > 0 && n === c.count && !c.reason && !request && reviewing && (
        <Footer extra>
          <span className="qa-hint">{unit(n, type)} accepted</span>
          <Next
            icon={Check}
            disabled={pending}
            onClick={() =>
              void run(async () => {
                await call('approveRequirement', { ...touch(r), check: c.id })
                go(reviewPath(r.status.id))
                notify('Requirement approved.')
              })
            }
          >
            Approve requirement
          </Next>
        </Footer>
      )}
      <Feedback error={error} pending={pending}>
        <Btn className="qa-lean" onClick={reload}>
          Recheck current versions
        </Btn>
      </Feedback>
    </>
  )
}
function ConfigureCheck({ r, c, reload }: Context) {
  const { auth } = useDesk()
  const [reason, explain] = useState(''),
    [source, select] = useState<RecordInfo>(),
    [title, name] = useState(''),
    [period, time] = useState('')
  const { run, pending, error } = useAction()
  if (!auth.roles.some((s) => ['lead', 'reviewer'].includes(s)) || c.rule.method === 'exam')
    return null
  return (
    <>
      {c.rule.method !== 'calendar' && !c.exception && (
        <details className="ky-detail">
          <summary>Add required record</summary>
          <div className="ky-stack">
            <Input label="Record name" value={title} set={name} />
            <Input label="Applicable period or unit" value={period} set={time} />
            <Memo label="Why this record is required" value={reason} set={explain} />
            <Btn
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  await call('addExpected', { ...touch(r), check: c.id, title, period, reason })
                  reload()
                })
              }
            >
              <Plus /> Add record
            </Btn>
          </div>
        </details>
      )}
      {c.rule.exception && auth.roles.includes('reviewer') && (
        <details className="ky-detail">
          <summary>
            {c.exception ? 'Restore requirement' : 'Record an applicability exception'}
          </summary>
          <div className="ky-stack">
            <Note>{c.rule.exception}</Note>
            {!c.exception && (
              <Selected label="Authority for exception" value={source} set={select} />
            )}
            <Memo label="Reason for decision" value={reason} set={explain} />
            <Btn
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  await call('exception', {
                    ...touch(r),
                    check: c.id,
                    restore: !!c.exception,
                    reason,
                    source: source ? baseRef(source.ref) : undefined,
                  })
                  reload()
                })
              }
            >
              {c.exception ? 'Restore' : 'Record exception'}
            </Btn>
          </div>
        </details>
      )}
      <Feedback error={error} pending={pending} />
    </>
  )
}
function Requirement(props: Context) {
  const { r, c, root, base, readOnly } = props
  return (
    <ReviewPage back={<Back to={root}>{r.status.name}</Back>}>
      <Title
        action={
          <Btn className="qa-subtle" to={base + '/source'}>
            <BookOpen /> Source
          </Btn>
        }
      >
        {c.rule.title}
      </Title>
      {c.rule.policy && <CreditInstructions />}
      {c.reason && <Note tone="qa-issue">{c.reason}</Note>}
      {c.exception ? (
        <>
          <Note>{c.exception.reason}</Note>
          <Inspect source={c.exception.source} history />
        </>
      ) : c.rule.method === 'exam' ? (
        <ExamMatrix {...props} />
      ) : (
        <>
          {c.rule.method === 'calendar' && (
            <Note icon={Layers}>
              The university calendars are shared across programmes. Each session needs a distinct
              approved calendar.{' '}
              <Btn className="qa-lean" to={root + '/calendars'}>
                Shared calendars
              </Btn>
            </Note>
          )}
          <FileRows items={c.items} base={base} />
        </>
      )}
      {!readOnly && c.reason && <Btn to={root + '/scope'}>Review scope</Btn>}
      <RequirementActions {...props} />
      {!readOnly && <ConfigureCheck {...props} />}
    </ReviewPage>
  )
}
function Semester(props: Context & { period: string }) {
  const { c, base, period } = props
  const items = c.items
    .filter((i) => i.period === period)
    .sort((a, b) => Number(isGap(b.status)) - Number(isGap(a.status)))
  const [show, inspect] = useState(false)
  const papers = batchRows(props.c, period)
  const sources = distinct(items.flatMap((i) => (i.basis ? [revKey(i.basis)] : [])))
  const n = items.filter((i) => isGap(i.status)).length
  const index = distinct(c.items.filter((i) => i.course).map((i) => i.period)).indexOf(period)
  return (
    <ReviewPage>
      <div className="qa-topline">
        <Back to={base}>All semesters</Back>
        {sources.length > 0 && (
          <Btn className="qa-subtle" onClick={() => inspect(!show)}>
            <Table2 />
            View timetable
          </Btn>
        )}
      </div>
      <Title
        sub={
          c.rule.title +
          ' · ' +
          unit(items.filter((i) => isAccepted(i.status)).length, 'paper') +
          ' accepted' +
          (n ? ' · ' + unit(n, 'issue') : '')
        }
      >
        {termTitle(period)}
      </Title>
      {show &&
        sources.map((s) => {
          const item = items.find((i) => i.basis && revKey(i.basis) === s)
          return (
            item?.basis && (
              <Inspect key={s} source={item.basis} history close={() => inspect(false)} />
            )
          )
        })}
      <FileRows items={items} base={base} />
      {n || items.some((i) => i.work) ? (
        <RequirementActions {...props} />
      ) : (
        !props.readOnly &&
        papers.length > 0 && (
          <Footer extra>
            <span />
            <Next to={base + '/batch/' + index}>Review {unit(papers.length, 'paper')}</Next>
          </Footer>
        )
      )}
    </ReviewPage>
  )
}
function CreditInstructions() {
  return (
    <details className="ky-detail">
      <summary>Credit map and conversion instructions</summary>
      <div className="ky-stack">
        <p className="qa-hint">{creditGuidance}</p>
        <Pair title="Categories" sub={creditAreas.join(' · ')} />
        <Btn
          className="qa-lean"
          onClick={() =>
            download('curriculum-map.csv', creditColumns.join(',') + '\r\n', 'text/csv')
          }
        >
          Download blank CSV
        </Btn>
      </div>
    </details>
  )
}
function CourseDetails({
  r,
  m,
  check,
  item,
}: {
  r: ReviewView
  m: PresentedCandidate
  check: string
  item: string
}) {
  const [open, set] = useState(false)
  const state = useLoad(
    () =>
      open
        ? call('creditDetails', {
            id: r.status.id,
            version: r.status.version,
            check,
            item,
            source: baseRef(m.proof),
          })
        : Promise.resolve(undefined),
    String(open) + '-' + r.status.version,
  )
  return (
    <section className="ky-stack">
      <Btn className="qa-lean" onClick={() => set(!open)}>
        <Table2 />
        {open ? 'Close course map' : 'Reproduce credit total'}
      </Btn>
      {open &&
        (state.data ? (
          state.data.tracks.map((t) => (
            <div key={t.name} className="ky-stack">
              <Pair
                title={t.name + ' · ' + t.eligible + ' equivalent semester hours'}
                sub={
                  t.total +
                  ' of ' +
                  t.required +
                  ' degree credits · ' +
                  (t.complete ? 'Full map' : 'Incomplete')
                }
              />
              <div className="ky-scroll">
                <table className="ky-table">
                  <thead>
                    <tr>
                      {['Course', 'Source', 'Category', 'Calculation', 'Counted', 'Basis'].map(
                        (k) => (
                          <th key={k}>{k}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {t.courses.map((o) => (
                      <tr key={o.location}>
                        <td>
                          {o.code} · {o.name}
                        </td>
                        <td>{o.location}</td>
                        <td>{o.category}</td>
                        <td>
                          {o.credits} × {o.factor} = {o.hours}
                        </td>
                        <td>{o.counted}</td>
                        <td>{o.basis}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        ) : (
          <Loading state={state} />
        ))}
    </section>
  )
}
export function Facts({ children }: { children: [string, ReactNode][] }) {
  return (
    <dl className="qa-facts">
      {children.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Comparison({
  i,
  candidate: m,
  expected,
}: {
  i: Pick<PresentedItem, 'course' | 'title' | 'period' | 'target'>
  candidate: PresentedCandidate
  expected: string
}) {
  const [inspect, set] = useState<Ref>()
  const point = (name: string) =>
    m.points.find((p) => p.startsWith(name + ' · '))?.slice(name.length + 3)
  const o = i.course
  const values = o
    ? [
        ['Course', o.code, point('Course code')],
        ['Title', o.name, point('Title')],
        ['Session', o.session, point('Session')],
        ['Semester', o.semester, point('Semester')],
        ...(o.date ? [['Exam date', o.date, point('Exam date')]] : []),
      ]
    : [
        ['Evidence', i.target || expected, m.points.join(' · ') || m.location],
        ...(i.period ? [['Period', i.period, point('Academic session')]] : []),
      ]
  const bad = m.result === 'wrong' || m.result === 'unreadable'
  return (
    <div className="qa-stack qa-comparison">
      <Btn
        className="qa-replacement"
        onClick={() => set(inspect ? undefined : m.proof)}
        aria-expanded={!!inspect}
      >
        {paper}
        <Pair
          title={fileLabel(m.record.title)}
          sub={[
            m.trace.via === 'Restricted uploads' ? 'Uploaded files' : m.trace.via,
            labelAt(m.proof),
            m.location,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <span className="qa-work-link">{inspect ? 'Close preview' : 'View file'}</span>
        <Chevron />
      </Btn>
      <Grid
        columns={['Check', o ? 'Timetable' : 'Required', 'In the file']}
        rows={values.map(([n, b, a]) => [
          n,
          b,
          <span key={n} className={bad && b !== a ? 'qa-issue qa-em' : ''}>
            {a || 'Verify in source'}
          </span>,
        ])}
      />
      {hasReviewFinding(m) && (
        <Note
          tone={bad ? 'qa-issue' : m.result === 'match' ? 'qa-ok' : 'qa-dim'}
          icon={bad ? CircleAlert : m.result === 'match' ? CheckCircle2 : CircleHelp}
        >
          {m.reason}
        </Note>
      )}
      {m.stale && (
        <Note tone="qa-issue">
          The source has changed. The decision applies to {labelAt(m.proof)} only.
        </Note>
      )}
      {(m.duplicateOf || m.trace.from) && (
        <div className="ky-options">
          {m.duplicateOf && (
            <Btn className="qa-lean" onClick={() => set(m.duplicateOf)}>
              <Layers />
              Compare duplicate
            </Btn>
          )}
          {m.trace.from && (
            <Btn className="qa-lean" onClick={() => set(m.trace.from)}>
              Source path
            </Btn>
          )}
        </div>
      )}
      {inspect && (
        <Inspect key={revKey(inspect)} source={inspect} history close={() => set(undefined)} />
      )}
    </div>
  )
}
export function Manual({
  checks,
  chosen,
  set,
  reason,
  note,
}: {
  checks: string[]
  chosen: string[]
  set: (v: string[]) => void
  reason: string
  note: (s: string) => void
}) {
  return (
    <div className="ky-stack">
      {checks.length > 0 && (
        <div>
          {checks.map((label) => (
            <Tick
              key={label}
              checked={chosen.includes(label)}
              set={(yes) => set(flip(chosen, label, yes))}
            >
              {label}
            </Tick>
          ))}
        </div>
      )}
      <Memo label="What did you verify, and where?" value={reason} set={note} />
    </div>
  )
}
function RecordView(props: Context & { i: PresentedItem }) {
  const { c, r, readOnly, base, i, reload } = props
  const { auth, go, notify } = useDesk()
  const [record, select] = useState<string>()
  const [removal, explainRemoval] = useState('')
  const [show, toggle] = useState<'source' | 'schedule' | 'manual' | 'remove' | 'latest'>()
  const [reason, note] = useState(''),
    [chosen, set] = useState<string[]>([])
  const { run, pending, error } = useAction()
  const release = useProtect(!!(pending || chosen.length || reason.trim() || removal.trim()))
  const reviewer = auth.roles.includes('reviewer')
  const m = i.options.find((x) => revKey(x.proof) === record) ?? firstOption(i)
  const request = i.work || m?.request
  const writable = !readOnly && !i.work && !i.missing && !c.exception
  const eligible =
    show !== 'remove' &&
    writable &&
    m &&
    reviewer &&
    !m.retired &&
    !m.rejected &&
    !m.stale &&
    !m.duplicateOf &&
    ['match', 'question'].includes(m.result) &&
    !['Accepted', 'Changed'].includes(i.status) &&
    i.kind !== 'baseline'
  const manual = !!(
    m?.result === 'question' ||
    c.rule.checks.length ||
    i.status === 'Needs checking'
  )
  const term = distinct(c.items.filter((n) => n.course).map((n) => n.period)).indexOf(i.period)
  const back = term < 0 ? base : base + '/term/' + term
  const selectSource = (source: Ref) =>
    void run(async () => {
      await call('linkEvidence', { ...touch(r), check: c.id, item: i.id, source: baseRef(source) })
      toggle(undefined)
      select(revKey(source))
      reload()
    })
  return (
    <ReviewPage>
      <div className="qa-topline">
        <Back to={back}>{i.course ? termTitle(i.period) : c.rule.title}</Back>
        <ItemStatus item={i} />
      </div>
      <Title sub={[i.course?.code, i.period, i.basisLocation].filter(Boolean).join(' · ')}>
        {i.title}
      </Title>
      {i.recheck && <Note tone="qa-issue">{i.recheck}</Note>}
      {i.kind === 'baseline' && (
        <div className="ky-options">
          {r.status.programme && (
            <Btn to={'programmes/' + r.status.programme}>Programme profile</Btn>
          )}
          {canPlan(auth.roles) && <Btn to={props.root + '/scope'}>Update review scope</Btn>}
        </div>
      )}
      {i.options.length > 1 && (
        <Select
          label="Evidence versions"
          value={m ? revKey(m.proof) : ''}
          set={(v) => {
            select(v)
            toggle(undefined)
            explainRemoval('')
            set([])
            note('')
          }}
          choices={i.options.map((a) => ({
            id: revKey(a.proof),
            name:
              fileLabel(a.record.title) +
              ' · ' +
              labelAt(a.proof) +
              (a.retired
                ? ' · Set aside'
                : a.rejected
                  ? ' · Returned'
                  : a.request
                    ? ' · Replacement'
                    : ''),
          }))}
        />
      )}
      {m ? (
        <>
          <Comparison key={revKey(m.proof)} i={i} candidate={m} expected={c.rule.proof} />
          {c.rule.policy && (
            <>
              <CreditInstructions />
              <CourseDetails key={revKey(m.proof)} r={r} item={i.id} check={c.id} m={m} />
            </>
          )}
          {m.rejected && <Note>Returned · {m.rejected.reason}</Note>}
          {m.retired && <Note>Set aside · {m.retired.reason}</Note>}
          {m.stale && writable && (
            <Btn onClick={() => toggle('latest')}>
              <RefreshCw /> Check the latest version
            </Btn>
          )}
          {show === 'latest' && (
            <Inspect
              source={m.record.ref}
              select={(s) => selectSource(s.ref)}
              close={() => toggle(undefined)}
            />
          )}
          {i.accepted?.matches.includes(revKey(m.proof)) && (
            <Note tone={m.stale ? 'qa-dim' : 'qa-ok'}>
              {m.stale ? 'Previous approval for ' + labelAt(m.proof) + ' by ' : 'Accepted by '}
              {who(r, i.accepted.actor)} · {i.accepted.reason}
            </Note>
          )}
        </>
      ) : (
        !i.missing && (
          <Note>
            {i.denied
              ? 'Restore access to the source or link a permitted replacement.'
              : 'No matching record found yet. Check the permitted sources or request evidence.'}
          </Note>
        )
      )}
      {show === 'schedule' && i.basis && (
        <Inspect source={i.basis} history close={() => toggle(undefined)} />
      )}
      {show === 'source' && <Lookup onSelect={(s) => selectSource(s.ref)} />}
      {writable && auth.roles.some((role) => ['lead', 'reviewer'].includes(role)) && (
        <div className="ky-options">
          <Btn
            className="qa-lean"
            disabled={pending}
            onClick={() => toggle(show === 'source' ? undefined : 'source')}
          >
            <Plus />
            {show === 'source'
              ? 'Cancel'
              : i.accepted
                ? 'Replace and reopen evidence'
                : 'Link a record'}
          </Btn>
          {eligible &&
            !request &&
            canPlan(auth.roles) &&
            c.items.length === 1 &&
            needsSource(i) && (
              <Btn className="qa-lean" to={base + '/ask'}>
                <Send /> Request file
              </Btn>
            )}
          {reviewer && m && !m.retired && !m.rejected && (
            <Btn
              className="qa-lean"
              disabled={pending}
              onClick={() => {
                explainRemoval('')
                toggle(show === 'remove' ? undefined : 'remove')
              }}
            >
              {show === 'remove' ? 'Cancel' : 'Set aside'}
            </Btn>
          )}
        </div>
      )}
      {show === 'remove' && m && (
        <>
          <Memo
            label="Reason for setting this version aside"
            value={removal}
            set={explainRemoval}
          />
          <Btn
            disabled={pending}
            onClick={() =>
              void run(async () => {
                await call('rejectSource', {
                  ...touch(r),
                  check: c.id,
                  item: i.id,
                  source: baseRef(m.proof),
                  reason: removal,
                })
                reload()
              })
            }
          >
            Confirm and reopen item
          </Btn>
        </>
      )}
      {eligible && manual && (
        <Manual checks={c.rule.checks} chosen={chosen} set={set} reason={reason} note={note} />
      )}
      <Feedback error={error} pending={pending} />
      <Footer>
        <div className="ky-options">
          {i.basis && (
            <Btn className="qa-lean" onClick={() => toggle('schedule')}>
              <Table2 />
              View timetable
            </Btn>
          )}
          <Btn className="qa-lean" to={base + '/source'}>
            Source rule
          </Btn>
        </div>
        {show === 'remove' ? null : request && !readOnly ? (
          <Next to={requestPath(r.status.id, request)}>
            {i.status === 'Received' ? 'Review file' : 'View request'}
          </Next>
        ) : eligible && m ? (
          <Next
            icon={Check}
            disabled={pending}
            onClick={() =>
              void run(async () => {
                if (manual)
                  ensure(
                    reason.trim().length >= 8 && chosen.length === c.rule.checks.length,
                    'Confirm all checks and cite your findings.',
                  )
                await call('decideEvidence', {
                  ...touch(r),
                  check: c.id,
                  picks: [{ id: i.id, matches: [revKey(m.proof)], checks: chosen, reason }],
                })
                release()
                go(back)
                notify('Evidence version accepted.')
              })
            }
          >
            Accept file
          </Next>
        ) : writable && canPlan(auth.roles) && needsSource(i) ? (
          <Next to={base + '/ask'} icon={Send}>
            Request{' '}
            {unit(c.items.filter(needsSource).length, c.rule.method === 'exam' ? 'paper' : 'file')}
          </Next>
        ) : (
          <Btn to={back}>Done</Btn>
        )}
      </Footer>
    </ReviewPage>
  )
}
function Batch({ r, c, base, readOnly, period }: Context & { period?: string }) {
  const { go, notify, auth } = useDesk()
  const { run, pending, error } = useAction()
  const rows = batchRows(c, period)
  const [findings, change] = useState<Record<string, { checks: string[]; reason: string }>>({})
  const manual = c.rule.checks.length > 0
  const choice = (i: PresentedItem) => ({ ...pickDecision(i), ...findings[i.id] })
  const edit = (id: string, delta: Partial<{ checks: string[]; reason: string }>) =>
    change((prev) => ({ ...prev, [id]: { ...(prev[id] ?? { checks: [], reason: '' }), ...delta } }))
  const [ids, pick] = useState(rows.map((i) => i.id))
  const [show, open] = useState<Ref>()
  const papers = c.rule.method === 'exam'
  const available = rows.filter((i) => ids.includes(i.id))
  const subsets = distinct(rows.map((i) => i.period))
  const grouped = papers && subsets.length > 1
  const [expanded, expand] = useState<string>()
  const last = useRef<HTMLButtonElement>()
  const preview = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (show) preview.current?.querySelector('button')?.focus()
    else last.current?.focus({ preventScroll: true })
  }, [show])
  const unresolved = manual
    ? available.filter((i) => {
        const d = choice(i)
        return d.reason.trim().length < 8 || !c.rule.checks.every((x) => d.checks.includes(x))
      })
    : []
  return (
    <ReviewPage>
      {!show && <Back to={base}>{papers ? 'All semesters' : c.rule.title}</Back>}
      <Title
        sub={[
          r.status.name,
          unit(subsets.length, papers ? 'semester' : 'session'),
          unit(rows.length, papers ? 'paper' : 'file'),
        ].join(' · ')}
      >
        {papers ? 'Review exam papers' : 'Review matches'}
      </Title>
      {show && (
        <div className="ky-stack" ref={preview}>
          <Back onClick={() => open(undefined)}>
            {papers ? 'Back to papers' : 'Back to matches'}
          </Back>
          <Inspect key={revKey(show)} source={show} history compact />
        </div>
      )}
      {rows.length > 0 ? (
        <div className="qa-table qa-ruleline qa-batches" hidden={!!show}>
          {subsets.map((t) => {
            const series = rows.filter((i) => i.period === t)
            const selected = series.filter((i) => ids.includes(i.id)).length
            const included = !grouped || expanded === t
            return (
              <section key={t}>
                {(papers || series.length > 1) && (
                  <Card
                    title={termTitle(t)}
                    icon={<BoxIcon icon={CalendarDays} />}
                    sub={grouped ? series.map((i) => i.course?.code).join(' · ') : undefined}
                    right={
                      selected === series.length ? (
                        <TermStatus items={series} />
                      ) : (
                        <Status value={selected + ' of ' + series.length + ' selected'} />
                      )
                    }
                    {...(grouped
                      ? {
                          'aria-expanded': included,
                          disabled: pending,
                          onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
                            const button = event.currentTarget
                            expand(included ? undefined : t)
                            if (!included)
                              requestAnimationFrame(() => {
                                const list = button.closest<HTMLElement>('.qa-batches')
                                if (list)
                                  list.scrollTop +=
                                    button.getBoundingClientRect().top -
                                    list.getBoundingClientRect().top
                              })
                          },
                        }
                      : {})}
                  />
                )}
                {included &&
                  series.map((i) => {
                    const m = firstOption(i)
                    return (
                      m && (
                        <div key={i.id} className="ky-batch">
                          <Tick
                            disabled={pending}
                            checked={ids.includes(i.id)}
                            set={(yes) => pick(flip(ids, i.id, yes))}
                          >
                            {i.course?.code || (i.kind === 'calendar' ? i.period : i.title)}
                          </Tick>
                          <Btn
                            className="qa-lean"
                            disabled={pending}
                            onClick={(event) => {
                              last.current = event.currentTarget
                              open(m.proof)
                            }}
                          >
                            {fileLabel(m.record.title)} · {labelAt(m.proof)}
                          </Btn>
                          {manual && ids.includes(i.id) && (
                            <fieldset disabled={pending} className="ky-batch-confirm">
                              <legend className="qa-micro">
                                {i.course?.code || i.period} · Confirm this version
                              </legend>
                              <Manual
                                checks={c.rule.checks}
                                chosen={choice(i).checks}
                                set={(checks) => edit(i.id, { checks })}
                                reason={choice(i).reason}
                                note={(reason) => edit(i.id, { reason })}
                              />
                            </fieldset>
                          )}
                        </div>
                      )
                    )
                  })}
              </section>
            )
          })}
        </div>
      ) : (
        <Note>There are no current matches available for batch approval.</Note>
      )}
      {!show && (
        <>
          {!!unresolved.length && (
            <Note>
              Confirm every check and cite your findings for each selected version.{' '}
              {unit(unresolved.length, 'record')} remaining.
            </Note>
          )}
          <Feedback error={error} pending={pending} />
          <Footer>
            <span className="qa-hint">
              {c.count
                ? c.count + ' already accepted'
                : available.length + ' of ' + rows.length + ' selected'}
            </span>
            {auth.roles.includes('reviewer') && !readOnly && available.length > 0 ? (
              <Next
                icon={Check}
                disabled={pending || !!unresolved.length}
                onClick={() =>
                  void run(async () => {
                    await call('decideEvidence', {
                      ...touch(r),
                      check: c.id,
                      picks: available.map(choice),
                    })
                    go(base)
                    notify(unit(available.length, papers ? 'paper' : 'file') + ' accepted.')
                  })
                }
              >
                Accept {unit(available.length, papers ? 'paper' : 'file')}
              </Next>
            ) : (
              <Btn to={base}>Done</Btn>
            )}
          </Footer>
        </>
      )}
    </ReviewPage>
  )
}
export function Checklist() {
  const { path, go, auth, tick } = useDesk()
  const [, id, screen] = path
  const past = screen === 'versions' && path[3] ? Number(path[3]) : undefined
  const state = useLoad(() => call('review', { id, version: past }), path.join('/') + '|' + tick)
  if (!state.data) return <Loading state={state} label="Checking source access…" />
  const r = state.data,
    base = reviewPath(id)
  if (screen === 'revise' && canPlan(auth.roles) && writable(r)) return <Revise r={r} />
  if (screen === 'calendars') return <CalendarUses r={r} reload={state.retry} />
  if (screen === 'versions' && !past) return <HistoryPage r={r} />
  if (screen === 'scope' && canPlan(auth.roles) && writable(r)) return <ChangePlan r={r} />
  const [rule, view, target] = path.slice(past ? 4 : 2)
  const c = r.checks.find((q) => q.id === rule)
  if (!c) return <Summary r={r} reload={state.retry} archived={!!past} />
  const root = past ? base + '/versions/' + past : base
  const props: Context = {
    r,
    c,
    readOnly: !!past || !writable(r) || (!!r.scan && !r.scan.completed && !r.scan.paused),
    root,
    base: root + '/' + c.id,
    reload: state.retry,
  }
  const periods = distinct(c.items.filter((i) => i.course).map((i) => i.period))
  if (view === 'ask' && !props.readOnly && canPlan(auth.roles)) return <Ask {...props} />
  if (view === 'source')
    return (
      <ReviewPage>
        <RuleSheet
          ed={r.header.edition}
          rule={c.rule}
          done={() => go(props.base)}
          back={c.rule.title}
        />
      </ReviewPage>
    )
  if (view === 'term' && periods[Number(target)])
    return <Semester {...props} period={periods[Number(target)]} />
  if (view === 'batch') return <Batch {...props} period={periods[Number(target)]} />
  const item = c.items.find((i) => i.id === target)
  if (view === 'item' && item) return <RecordView {...props} i={item} />
  return <Requirement {...props} />
}

export const askTitle = (c: PresentedCheck) =>
  c.items.some((i) => i.kind === 'baseline')
    ? c.rule.course
      ? 'Request course schedule'
      : 'Request exam timetable'
    : c.rule.method === 'exam'
      ? 'Request exam papers'
      : c.rule.method === 'staff'
        ? 'Request a signed staff list'
        : 'Request evidence'
export function recommended(r: ReviewView, c: PresentedCheck) {
  const history = r.work
    .filter((w) => w.check === c.id && w.phase !== 'withdrawn')
    .map((w) => w.assigned)
  const people = r.members.filter((m) => m.roles.includes('contributor'))
  const prior =
    c.rule.method === 'exam'
      ? [r.exams, r.head, ...history, r.owner]
      : [r.head, ...history, r.exams, r.owner]
  return prior.find((id) => id && people.some((m) => m.id === id))
}
function Ask({ r, c, base, reload }: Context) {
  const { auth, go, notify } = useDesk()
  const gaps = c.items.filter(needsSource)
  const target = gaps.some((g) => g.kind === 'baseline')
    ? gaps.filter((i) => i.kind === 'baseline')
    : gaps
  const contacts = r.members
    .filter((m) => m.roles.includes('contributor'))
    .map((m) => ({
      id: m.id,
      name:
        m.name +
        (m.id === r.exams
          ? ' · Exams officer'
          : m.id === r.head
            ? ' · HOD'
            : m.id === auth.actor.id
              ? ' · You'
              : ''),
    }))
  const [assigned, assign] = useState(recommended(r, c) || '')
  const [items, choose] = useState(target.map((i) => i.id))
  const [split, change] = useState(false)
  const [due, schedule] = useState('')
  const [note, edit] = useState('')
  const { run, error, pending } = useAction()
  const periods = distinct(target.map((i) => i.period).filter(Boolean))
  const who = contacts.find((m) => m.id === assigned)
  return (
    <ReviewPage>
      <div className="qa-topline">
        <Back to={base}>{c.rule.title}</Back>
        <Badge tone="info">
          <Send /> Jira request
        </Badge>
      </div>
      <Title
        sub={
          r.status.name + ' · ' + (periods.length === 1 ? termTitle(periods[0]) : r.status.cycle)
        }
      >
        {askTitle(c)}
      </Title>
      <div className="qa-table qa-ruleline">
        {target.map((i) => (
          <div className="qa-reviewline" key={i.id}>
            {split && (
              <label className="qa-choice">
                <input
                  type="checkbox"
                  aria-label={'Request ' + itemLabel(i)}
                  checked={items.includes(i.id)}
                  onChange={(e) => choose(flip(items, i.id, e.target.checked))}
                />
              </label>
            )}
            <Card
              title={itemLabel(i)}
              sub={[periods.length > 1 ? termTitle(i.period) : '', gapDescription(i)]
                .filter(Boolean)
                .join(' · ')}
              icon={<span className="qa-alert">{paper}</span>}
            />
          </div>
        ))}
      </div>
      {target.length > 1 && (
        <Btn
          className="qa-lean"
          onClick={() => {
            if (split) choose(target.map((i) => i.id))
            change(!split)
          }}
        >
          {split ? 'Request all together' : 'Choose individual records'}
        </Btn>
      )}
      {target.length === 0 ? (
        <Note>
          Check the current request or review the linked files before requesting more evidence.
        </Note>
      ) : (
        <>
          <div className="qa-formrow">
            <Select
              label="Send to"
              choices={contacts}
              placeholder="Choose a contributor"
              value={assigned}
              set={assign}
            />
            <Input
              label="Due date"
              type="date"
              required
              min={today(auth.site?.zone || 'UTC')}
              value={due}
              set={schedule}
            />
          </div>
          {!contacts.length && (
            <Note>Ask the administrator to add a contributor in University settings.</Note>
          )}
          {assigned === auth.actor.id && r.separate && (
            <Note>A different reviewer must approve files you submit.</Note>
          )}
          <details className="ky-detail">
            <summary>Add a note</summary>
            <Memo label="Message to the contributor" value={note} set={edit} limit={1700} />
          </details>
        </>
      )}
      <Feedback pending={pending} error={error}>
        <Btn className="qa-lean" onClick={reload}>
          Check current request
        </Btn>
      </Feedback>
      <Footer>
        <Btn to={base} className="qa-subtle">
          Cancel
        </Btn>
        <Next
          icon={Send}
          disabled={pending || !items.length || !contacts.length}
          onClick={() =>
            void run(async () => {
              ensure(who, 'Choose the person responsible for these records.')
              ensure(
                due && due >= today(auth.site?.zone || 'UTC'),
                'Choose today or a future due date.',
              )
              const result = await call('sendRequest', {
                ...touch(r),
                request: { items, check: c.id, assigned, due, note },
              })
              go(requestPath(r.status.id, result.work))
              notify(
                result.issue
                  ? 'Request saved. ' + result.issue
                  : 'Request sent to ' + who.name + '.',
              )
            })
          }
        >
          Send request
        </Next>
      </Footer>
    </ReviewPage>
  )
}
