import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  FileStack,
  Files,
  History,
  Inbox,
  Pause,
  Play,
  RefreshCw,
  Search,
  UploadCloud,
  Users,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { canPlan, today } from '../shared/access'
import {
  batchRows,
  description,
  inHistory,
  isGap,
  isItemGap,
  type PresentedCheck,
  type PreviewScan,
  plannedTarget,
  type ReviewCard,
  requestPath,
  reviewPath,
  reviewTarget,
  rulePath,
} from '../shared/review'
import { baseRef, fileLabel, type RecordInfo, revKey } from '../shared/source'
import { submissionPath } from '../shared/submission'
import {
  call,
  Feedback,
  Loading,
  message,
  type Output,
  useAction,
  useDesk,
  useLoad,
  useProtect,
} from './client'
import { ImpactAlert } from './impact'
import { PrepareControl } from './packet'
import {
  Back,
  Badge,
  BoxIcon,
  Btn,
  Card,
  Chevron,
  date,
  Footer,
  HomeTitle,
  NewReview,
  Next,
  Note,
  Pair,
  Section,
  Title,
  Work,
} from './parts'
import { Excluded, type ReviewView, unit } from './planning'
import { Upload, uuid } from './records'

export const who = (r: ReviewView, id?: string) =>
  r.members.find((u) => u.id === id)?.name || 'University member'
export const touch = (r: ReviewView) => ({ id: r.status.id, version: r.status.version, op: uuid() })
export const writable = (r: ReviewView) => !r.header.filed && !r.header.replacedBy
export function useReviewList() {
  const { tick } = useDesk()
  const state = useLoad(() => call('reviewList', {}), String(tick))
  const { run, pending, error } = useAction()
  type Page = Output<'reviewList'>
  const [loaded, add] = useState<{ base: Page; pages: Page[] }>()
  const extra = loaded && loaded.base === state.data ? loaded.pages : []
  const all = [...(state.data?.list ?? []), ...extra.flatMap((x) => x.list)].sort(
    (a, b) => Number(a.eligible) - Number(b.eligible) || a.name.localeCompare(b.name),
  )
  const next = extra.length ? extra.at(-1)?.more : state.data?.more
  const more = next ? (
    <Btn
      className="qa-lean"
      disabled={pending}
      onClick={() =>
        void run(async () => {
          const base = state.data
          if (!base) return
          const d = await call('reviewList', { after: next })
          add({ base, pages: [...extra, d] })
        })
      }
    >
      More reviews
    </Btn>
  ) : null
  return {
    state,
    all,
    hasMore: Boolean(next),
    links: (
      <>
        {more}
        <Feedback error={error} pending={pending} />
      </>
    ),
  }
}
function hint(b: ReviewCard) {
  if (b.newer) return 'Earlier version'
  if (b.submitted) return 'Submitted'
  if (b.changed || b.needsAttention) return 'Review changes'
  if (b.partial) return 'Partial review'
  if (b.eligible) return 'Ready to save'
  return b.gaps ? unit(b.gaps, 'gap') : unit(b.selected, 'requirement')
}
export function Library() {
  const { auth } = useDesk()
  const { state, links, all, hasMore } = useReviewList()
  if (!state.data) return <Loading state={state} />
  const current = all.filter((b) => !inHistory(b))
  const past = all.filter(inHistory).sort((a, b) => b.at - a.at)
  const rows = (reviews: ReviewCard[]) =>
    reviews.map((b) => (
      <Btn key={b.id} className="qa-workrow qa-index-row" to={reviewPath(b.id)}>
        <Pair row title={b.name} sub={description(b) + ' · ' + hint(b)} />
        <span className="qa-index-meter">
          <span className="qa-index-meta">
            {b.count} of {b.selected} approved
          </span>
          <span className="qa-track" aria-hidden="true">
            <span style={{ width: (b.selected ? (100 * b.count) / b.selected : 0) + '%' }} />
          </span>
        </span>
        <Chevron />
      </Btn>
    ))
  return (
    <main className="qa-overview qa-arrive">
      <HomeTitle action={canPlan(auth.roles) ? <NewReview /> : null}>Checklists</HomeTitle>
      <div className="qa-directory">
        <div className="qa-directory-head">
          <span>Review</span>
          <span>Requirements</span>
        </div>
        {rows(current)}
        {past.length > 0 && (
          <details className="ky-detail ky-history" open={!current.length && !hasMore}>
            <summary>History ({past.length})</summary>
            {rows(past)}
          </details>
        )}
        {!all.length && !hasMore && <div className="qa-work-empty">No reviews yet.</div>}
        {links}
      </div>
    </main>
  )
}
export function ProgrammeReviews({ id }: { id: string }) {
  const { auth } = useDesk()
  const { state, all, links, hasMore } = useReviewList()
  const rows = all.filter((b) => b.programme === id)
  return (
    <section className="qa-agenda">
      <Section action={canPlan(auth.roles) && <NewReview to={'new/' + id} />}>Reviews</Section>
      {rows.map((b) => (
        <Work label={description(b)} key={b.id} sub={hint(b)} to={reviewPath(b.id)} />
      ))}
      {state.data && !rows.length && (
        <span className="qa-hint">
          {hasMore
            ? 'Check the remaining reviews for this programme.'
            : 'No reviews for this programme.'}
        </span>
      )}
      {!state.data && <LoadingList error={state.error} retry={state.retry} />}
      {links}
    </section>
  )
}
export type Attention = {
  id: string
  to: string
  title: string
  sub: string
  action: string
  due?: string
}
async function calendar() {
  const all: Output<'calendar'>['entries'] = []
  let after: string | undefined
  do {
    const page = await call('calendar', { after })
    all.push(...page.entries)
    after = page.after
  } while (after)
  return all
}
export function Overview({ tasks = [], banner }: { tasks?: Attention[]; banner?: ReactNode }) {
  const { auth, tick } = useDesk()
  const calendarRows = useLoad(calendar, String(tick))
  const { state, all, links, hasMore } = useReviewList()
  const day = today(auth.site?.zone || 'UTC')
  const focus: Attention[] = [...tasks.filter((t) => !t.due || t.due <= day)]
  const upcoming: Attention[] = tasks.filter((t) => t.due && t.due > day)
  const filed = new Set<string>()
  for (const item of calendarRows.data ?? []) {
    filed.add(item.review)
    if (item.focus)
      focus.push({ ...item, sub: item.sub + (item.due ? ' · ' + date(item.due) : '') })
    else upcoming.push(item)
  }
  for (const b of all) {
    if (b.newer || b.submitted) continue
    const to = reviewPath(b.id)
    const sub = b.changed
      ? unit(b.changed, 'requirement') + ' to recheck'
      : b.eligible
        ? 'All requirements approved'
        : b.gaps
          ? unit(b.gaps, 'gap')
          : b.waiting
            ? unit(b.waiting, 'requirement') + ' ready to review'
            : b.open
              ? unit(b.open, 'open request')
              : hint(b)
    if (
      !filed.has(b.id) &&
      !(b.partial && b.count === b.selected && !b.open && !b.changed && !b.needsAttention) &&
      !(b.open && !b.changed && !b.gaps && !b.waiting && !b.needsAttention) &&
      !focus.some((t) => t.id === b.id || t.to.startsWith('requests/' + b.id + '/'))
    )
      focus.push({
        id: b.id,
        to,
        title: b.name,
        sub: description(b) + ' · ' + sub,
        action: b.changed ? 'Recheck' : b.eligible ? 'Prepare' : b.gaps ? 'Check gaps' : 'Review',
      })
    for (const [label, due] of [
      ['Internal review', plannedTarget(b, calendarRows.data ?? [])],
      [b.confirmed ? 'Visit' : 'Provisional visit', b.visit],
    ]) {
      if (!due) continue
      const task = {
        id: b.id + label,
        to,
        title: b.name,
        sub: description(b) + ' · ' + label + ' · ' + date(due),
        action: due < day ? 'Overdue' : 'Open',
        due,
      }
      if (due > day) upcoming.push(task)
      else focus.push(task)
    }
  }
  const scheduled = (t: Attention) => (
    <Btn key={t.id} to={t.to} className="qa-workrow qa-due-row">
      {t.due && (
        <time className="qa-due" dateTime={t.due}>
          {date(t.due)}
        </time>
      )}
      <Pair title={t.title} sub={t.due ? t.sub.replace(' · ' + date(t.due), '') : t.sub} row />
      <Chevron />
    </Btn>
  )
  const entry = (t: Attention) => (
    <Work key={t.id} label={t.title} sub={t.sub} action={t.action} to={t.to} />
  )
  return (
    <main className="qa-overview qa-arrive">
      <HomeTitle action={canPlan(auth.roles) && <NewReview />}>Overview</HomeTitle>
      {banner}
      <ImpactAlert changesOnly />
      <section className="qa-agenda">
        <h2>Needs attention</h2>
        {calendarRows.error && (
          <LoadingList error={calendarRows.error} retry={calendarRows.retry} />
        )}
        {state.error && <LoadingList error={state.error} retry={state.retry} />}
        {focus.map(entry)}
        {((!state.data && !state.error) || (!calendarRows.data && !calendarRows.error)) && (
          <LoadingList retry={state.retry} />
        )}
        {state.data && calendarRows.data && !focus.length && !hasMore && (
          <div className="qa-work-empty">
            <CheckCircle2 />
            No reviews waiting for you.
          </div>
        )}
        {links}
      </section>
      {upcoming.length > 0 && (
        <section className="qa-agenda">
          <h2>Upcoming</h2>
          {upcoming.sort((a, b) => String(a.due).localeCompare(String(b.due))).map(scheduled)}
        </section>
      )}
      {state.data && calendarRows.data && !hasMore && !upcoming.length && !focus.length && (
        <Btn className="qa-lastlink" to="checklists">
          <span className="qa-work-link">
            View checklists <ArrowRight />
          </span>
        </Btn>
      )}
    </main>
  )
}
export function LoadingList({ error, retry }: { error?: string; retry: () => void }) {
  return !error ? (
    <span role="status" className="qa-micro">
      Checking your records…
    </span>
  ) : (
    <Feedback error={error}>
      <Btn className="qa-lean" onClick={retry}>
        Try again
      </Btn>
    </Feedback>
  )
}
export function ReviewPage({
  children,
  wide,
  back,
  buttons,
}: {
  children: ReactNode
  wide?: boolean
  back?: ReactNode
  buttons?: ReactNode
}) {
  return (
    <main className={'qa-main qa-arrive' + (wide ? ' qa-widegap' : '')}>
      {back && (
        <div className="qa-path">
          {back}
          <div className="qa-side-actions">{buttons}</div>
        </div>
      )}
      {children}
    </main>
  )
}
export function Progress({ r, reload }: { r: ReviewView; reload: () => void }) {
  const scan = r.scan
  const [local, change] = useState<{
    version: number
    scan?: PreviewScan
    counts?: Output<'searchNext'>['counts']
  }>({ version: r.status.version, scan })
  const [reason, fail] = useState('')
  const stop = useRef(false)
  const running = useRef(false)
  const [stopping, requestPause] = useState(false)
  const { run, pending, error } = useAction()
  const { auth } = useDesk()
  const editable = writable(r) && auth.roles.some((x) => x === 'lead' || x === 'reviewer')
  const [adding, add] = useState(false)
  const [writing, busy] = useState(false)
  const [records, queue] = useState<RecordInfo[]>([])
  const [unmatched, miss] = useState<string[]>([])
  const [finished, finish] = useState(false)
  const version = useRef(r.status.version)
  const lock = writing || pending
  useProtect(adding && (lock || !!records.length))
  const match = () =>
    void run(async () => {
      for (let i = 0; i < records.length; i += 4) {
        const group = records.slice(i, i + 4)
        const result = await call('matchUploads', {
          id: r.status.id,
          version: version.current,
          op: uuid(),
          files: group.map((f) => baseRef(f.ref)),
        })
        version.current = result.version
        queue((old) => old.filter((f) => !group.includes(f)))
        const skipped = group.filter((f) => result.unmatched.includes(revKey(f.ref)))
        if (skipped.length) miss((old) => [...old, ...skipped.map((f) => fileLabel(f.title))])
      }
      finish(true)
    })
  const latest = useRef(local)
  const live = useRef(true)
  const active = editable && local.scan?.mine && !local.scan?.paused && !local.scan?.completed
  // Exactly one in-flight page. After navigation the next screen resumes from the saved revision.
  useEffect(() => {
    live.current = true
    if (!active || running.current) return
    running.current = true
    async function next() {
      try {
        while (
          live.current &&
          latest.current.scan &&
          !latest.current.scan.completed &&
          !latest.current.scan.paused
        ) {
          const now = latest.current
          if (!now.scan) break
          const p = { id: r.status.id, version: now.version, scan: now.scan.id, op: uuid() }
          if (stop.current) {
            await call('controlSearch', { ...p, action: 'pause' })
            break
          }
          const v = await call('searchNext', p)
          latest.current = v
          if (live.current) change(v)
        }
        if (live.current) reload()
      } catch (e) {
        if (live.current) fail(message(e))
      } finally {
        running.current = false
      }
    }
    void next()
    return () => {
      live.current = false
    }
  }, [active, r.status.id, reload])
  const s = local.scan
  function act(action: 'resume' | 'start' | 'finish') {
    void run(async () => {
      const p = { id: r.status.id, version: local.version, op: uuid() }
      if (action === 'start') await call('startSearch', p)
      else if (s) await call('controlSearch', { ...p, scan: s.id, action })
      reload()
    })
  }
  if (!s && !editable) return null
  const limitation = Boolean(
    s?.remaining || s?.unchecked || s?.warnings || s?.failed || s?.coverage.some((l) => l.issue),
  )
  return (
    <div className="ky-stack">
      {active ? (
        <div className="ky-stack">
          <div className="ky-space">
            <span role="status" className="qa-em">
              Checking evidence · {s?.processed} records read
            </span>
            <Btn
              className="qa-lean"
              disabled={pending || stopping}
              onClick={() => {
                stop.current = true
                requestPause(true)
              }}
            >
              <Pause />
              {stopping ? 'Pausing…' : 'Pause'}
            </Btn>
          </div>
          {local.counts
            ?.filter((c) => c.matched > 0)
            .map((c) => (
              <span key={c.id} className="qa-hint">
                {r.checks.find((k) => k.id === c.id)?.rule.title} · {c.matched} of {c.total} matched
              </span>
            ))}
        </div>
      ) : s && !s.completed ? (
        <Note>
          {s.paused ? 'Search paused.' : 'Another reviewer started this search.'} Unchecked sources
          remain.
        </Note>
      ) : null}
      <div className="ky-space">
        <details className="ky-detail ky-grow">
          <summary>
            {s?.completed
              ? (limitation ? 'Search limitations' : 'Last checked') +
                ' · ' +
                new Date(s.completed).toLocaleString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : s?.mine
                ? 'Search progress'
                : 'Search coverage'}
          </summary>
          {s && !s.mine && (
            <p className="qa-hint">
              Run a search with your own source permissions to see the coverage.
            </p>
          )}
          {s?.mine && <p className="qa-hint">{unit(s.processed, 'distinct record')} checked</p>}
          {s?.coverage.map((x) => (
            <p className="qa-hint" key={[x.source, x.issue, x.failed].join('-')}>
              {x.source === 'Restricted uploads' ? 'Uploaded files' : x.source} · {x.count}{' '}
              {x.issue ? 'affected' : x.count === 1 ? 'result' : 'results'}
              {x.issue && ' · ' + x.issue}
            </p>
          ))}
          {s?.unchecked ? (
            <Note>
              {s.unchecked} sources or batches remain unchecked. Search again or verify directly.
            </Note>
          ) : null}
        </details>
        {editable && (!s || s.completed) && !adding && (
          <Btn className="qa-lean" disabled={pending} onClick={() => add(true)}>
            <UploadCloud />
            Add files
          </Btn>
        )}
        {editable &&
          !adding &&
          !active &&
          (s?.paused && s.mine ? (
            <div className="ky-options">
              <Btn className="qa-lean" disabled={pending} onClick={() => act('finish')}>
                Stop and keep results
              </Btn>
              <Btn disabled={pending} onClick={() => act('resume')}>
                <Play /> Resume search
              </Btn>
            </div>
          ) : (
            <Btn className="qa-lean" disabled={pending} onClick={() => act('start')}>
              <Search /> {s ? 'Search again' : 'Find evidence'}
            </Btn>
          ))}
      </div>
      {adding && (
        <section className="ky-stack qa-box">
          {!finished && !pending && (
            <Upload
              multiple
              label="Upload evidence"
              compact
              onBusy={busy}
              onSelect={(f) =>
                queue((old) =>
                  old.some((o) => revKey(o.ref) === revKey(f.ref)) ? old : [...old, f],
                )
              }
            />
          )}
          {records.length > 0 && (
            <details className="ky-detail">
              <summary>
                {unit(records.length, 'file')} {pending ? 'left to check' : 'selected'}
              </summary>
              {records.map((f) => (
                <div className="ky-space" key={revKey(f.ref)}>
                  <span>{fileLabel(f.title)}</span>
                  <Btn
                    disabled={lock}
                    className="qa-lean"
                    onClick={() => queue((old) => old.filter((o) => o !== f))}
                  >
                    Remove
                  </Btn>
                </div>
              ))}
            </details>
          )}
          {finished && !unmatched.length && <span role="status">Files matched</span>}
          {unmatched.length > 0 && (
            <Note>
              Saved in Confluence. Link these files from the relevant requirement.
              <ul>
                {unmatched.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </Note>
          )}
          <div className="ky-actions">
            <Btn
              disabled={lock}
              className="qa-subtle"
              onClick={() => {
                add(false)
                miss([])
                finish(false)
                queue([])
                if (version.current !== r.status.version) reload()
              }}
            >
              {finished && version.current !== r.status.version ? 'View matches' : 'Close'}
            </Btn>
            {records.length > 0 && (
              <Next disabled={lock} onClick={match}>
                {pending ? 'Matching…' : 'Match ' + unit(records.length, 'file')}
              </Next>
            )}
          </div>
        </section>
      )}
      <Feedback error={reason || error}>
        {(reason || error) && (
          <Btn className="qa-lean" onClick={reload}>
            <RefreshCw /> Refresh saved progress
          </Btn>
        )}
      </Feedback>
    </div>
  )
}
export function Status({
  value,
  tone = 'dim',
}: {
  value: string
  tone?: 'dim' | 'ok' | 'pend' | 'issue' | 'info'
}) {
  const Icon =
    tone === 'ok' ? CheckCircle2 : tone === 'issue' ? FileStack : tone === 'pend' ? History : Files
  return (
    <span className={'qa-status qa-' + tone}>
      <Icon />
      <span>{value}</span>
    </span>
  )
}
function group(c: PresentedCheck) {
  if (['Approved', 'Exempt'].includes(c.status)) return 'Approved'
  if (
    c.status === 'Received' ||
    (c.status === 'Needs checking' && c.items.some(isItemGap)) ||
    (isGap(c.status) && c.status !== 'Returned') ||
    c.status === 'Not checked'
  )
    return 'Needs attention'
  if (['Requested', 'Returned'].includes(c.status)) return 'Waiting for departments'
  return 'Ready to review'
}
export function Summary({
  r,
  reload,
  archived = false,
}: {
  r: ReviewView
  reload: () => void
  archived?: boolean
}) {
  const { auth } = useDesk()
  const { status: s, header: h } = r
  const base = reviewPath(s.id)
  const n = r.checks.reduce((v, c) => v + c.items.length, 0)
  const good = r.checks.reduce((v, c) => v + c.matched, 0)
  const heading =
    s.count || r.work.length
      ? s.count + ' of ' + unit(s.selected, 'requirement') + ' approved'
      : good + ' of ' + unit(n, 'file') + ' matched'
  const planned = canPlan(auth.roles) && writable(r) && !archived
  const short = auth.roles.includes('reviewer')
    ? r.checks.find((c) => batchRows(c).length > 1)
    : undefined
  const progress = short ? batchRows(short).length : 0
  const completed = s.count === s.selected && s.count > 0
  const route = archived ? base + '/versions/' + s.version : base
  const active = r.scan && !r.scan.completed && !r.scan.paused
  return (
    <ReviewPage
      wide
      back={
        <Back to={archived ? base + '/versions' : 'checklists'}>
          {archived ? 'Versions' : 'Checklists'}
        </Back>
      }
      buttons={
        <>
          {!archived && r.work.length > 0 && (
            <Btn className="qa-subtle" to={'requests/review/' + s.id}>
              <Inbox />
              Requests {s.open ? '(' + s.open + ')' : ''}
            </Btn>
          )}
          {planned && !active && (
            <Btn className="qa-subtle" to={base + '/scope'}>
              <CalendarDays /> Scope
            </Btn>
          )}
          {!archived && (
            <Btn className="qa-subtle" to={base + '/versions'}>
              <History /> Versions
            </Btn>
          )}
        </>
      }
    >
      <Title
        action={s.partial ? <Badge tone="warn">Partial review</Badge> : null}
        sub={description(s) + ' · ' + (active ? 'Checking evidence' : heading)}
      >
        {s.name}
      </Title>
      {archived ? (
        <Note>
          Saved revision {s.version}. Current access and source changes are checked each time you
          open it.
        </Note>
      ) : (
        <Progress key={s.version} r={r} reload={reload} />
      )}
      {s.newer && (
        <Btn className="qa-lean" to={reviewPath(s.newer)}>
          Open linked revision <ArrowRight />
        </Btn>
      )}
      {s.needsAttention && (
        <Note>Verify the current notice and standards source before preparing a submission.</Note>
      )}
      {['Needs attention', 'Waiting for departments', 'Ready to review', 'Approved'].map(
        (label) => {
          const rows = r.checks.filter((c) => group(c) === label)
          if (!rows.length) return null
          return (
            <section className="qa-stage qa-requirements" aria-label={label} key={label}>
              <h2>{label}</h2>
              {rows.map((c) => {
                const task = r.work.find(
                  (w) => w.check === c.id && ['creating', 'open', 'closing'].includes(w.phase),
                )
                const info =
                  label === 'Approved' && c.items.length === 1 && !c.exception
                    ? undefined
                    : task
                      ? who(r, task.assigned) + ' · Due ' + date(task.due)
                      : c.rule.method === 'exam'
                        ? c.count
                          ? c.count + ' of ' + unit(c.items.length, 'paper') + ' accepted'
                          : c.matched + ' of ' + unit(c.items.length, 'paper') + ' matched'
                        : c.count
                          ? c.count + ' of ' + unit(c.items.length, 'file') + ' accepted'
                          : c.rule.method === 'calendar'
                            ? c.items[0]?.missing || unit(c.items.length, 'session')
                            : c.rule.title === c.rule.proof
                              ? undefined
                              : c.rule.proof
                const to =
                  c.status === 'Baseline needed' &&
                  c.items[0]?.missing &&
                  planned &&
                  c.rule.method === 'calendar'
                    ? base + '/scope'
                    : task && !archived && ['Received', 'Requested', 'Returned'].includes(c.status)
                      ? requestPath(s.id, task.id)
                      : !archived &&
                          !active &&
                          !task &&
                          writable(r) &&
                          auth.roles.includes('reviewer')
                        ? reviewTarget(route, c)
                        : route + '/' + c.id
                const Icon =
                  c.rule.method === 'staff'
                    ? Users
                    : c.rule.method === 'calendar'
                      ? CalendarDays
                      : c.rule.method === 'exam'
                        ? Files
                        : c.rule.method === 'curriculum'
                          ? BookMarked
                          : BookOpen
                const gaps = c.items.filter(isItemGap).length
                return (
                  <Card
                    key={c.id}
                    title={c.rule.title}
                    sub={active && !task && c.status === 'Not checked' ? undefined : info}
                    icon={
                      <BoxIcon
                        icon={Icon}
                        tone={
                          label === 'Needs attention'
                            ? 'warn'
                            : label === 'Approved'
                              ? 'ok'
                              : 'grey'
                        }
                      />
                    }
                    to={to}
                    right={
                      label === 'Needs attention' || c.status === 'Returned' ? (
                        <Status
                          value={
                            active && c.status === 'Not checked'
                              ? 'Checking'
                              : gaps > 1
                                ? unit(gaps, 'issue')
                                : c.status
                          }
                          tone={active || c.pending ? 'pend' : 'issue'}
                        />
                      ) : null
                    }
                  />
                )
              })}
            </section>
          )
        },
      )}
      <Excluded ed={h.edition} chosen={h.selected} reason={h.reason} />
      {!archived && s.submitted && <Next to={'submissions/' + s.id}>View submission</Next>}
      {!archived &&
        writable(r) &&
        !active &&
        (completed ? (
          <Footer extra>
            <Btn className="qa-subtle" to={base + '/versions'}>
              Approved files
            </Btn>
            <PrepareControl s={s} />
          </Footer>
        ) : (
          progress > 1 &&
          !s.gaps &&
          !s.open &&
          short && (
            <Footer extra>
              <span />
              <Next to={rulePath(s.id, short.id) + '/batch'}>
                Review {unit(progress, 'match', 'matches')}
              </Next>
            </Footer>
          )
        ))}
    </ReviewPage>
  )
}
export function HistoryPage({ r }: { r: ReviewView }) {
  const { auth } = useDesk()
  const [rows, set] = useState(r.history)
  const { error, pending, run } = useAction()
  const base = reviewPath(r.status.id)
  return (
    <ReviewPage back={<Back to={base}>{r.status.name}</Back>}>
      <Title
        sub={description(r.status)}
        action={
          writable(r) && canPlan(auth.roles) ? (
            <Btn to={base + '/revise'}>Linked revision</Btn>
          ) : null
        }
      >
        Versions
      </Title>
      {r.status.newer && <Card title="Current review" to={reviewPath(r.status.newer)} />}
      {r.checks.some((c) => c.rule.method === 'calendar') && (
        <Card
          title="Shared academic calendars"
          sub="Source versions and affected reviews"
          to={base + '/calendars'}
        />
      )}
      {r.header.fromDecision && (
        <Card
          title="Previous decision"
          sub="Open the filed review and its follow-up"
          to={submissionPath(r.header.fromDecision.id) + '/outcome'}
        />
      )}
      {r.header.prior && (
        <Card
          title="Earlier review"
          sub={r.header.prior.reason}
          to={reviewPath(r.header.prior.id)}
        />
      )}
      {rows.map((s) => (
        <Card
          title={s.action}
          key={s.version}
          sub={
            'v' + s.version + ' · ' + who(r, s.by) + ' · ' + new Date(s.at).toLocaleString('en-GB')
          }
          to={base + '/versions/' + s.version}
        />
      ))}
      {rows.length % 100 === 0 && (
        <Btn
          disabled={pending}
          onClick={() =>
            void run(async () => {
              const list = await call('historyPage', {
                id: r.status.id,
                before: rows.at(-1)?.version ?? 1,
              })
              set([...rows, ...list])
            })
          }
        >
          Earlier versions
        </Btn>
      )}
      <Feedback error={error} pending={pending} />
    </ReviewPage>
  )
}
