import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  CircleDot,
  Clock3,
  Inbox,
  MessageSquare,
  RefreshCw,
  Send,
  Undo2,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { academic, canPlan, today } from '../shared/access'
import { ensure } from '../shared/errors'
import { distinct, requestPath, reviewPath, rulePath } from '../shared/review'
import { baseRef, labelAt, type RecordInfo, type Ref, revKey } from '../shared/source'
import { jobTone, needTitle, type Ticket } from '../shared/work'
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
import { type Attention, Overview, ReviewPage, who } from './dashboard'
import { askTitle, Grid, Manual, needsSource, recommended, termTitle } from './evidence'
import { paper } from './illustration'
import { Updates } from './notifications'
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
  Next,
  Note,
  Pair,
  Select,
  Title,
  Who,
  Work,
} from './parts'
import { unit } from './planning'
import { Inspect, Lookup, Memo, Upload, uuid } from './records'

type Dossier = Output<'requestDetail'>
type Entry = Dossier['items'][number]
type Props = { data: Dossier; reload: () => void }
const route = (t: Ticket) => requestPath(t.review, t.id)
const link = (t: Ticket) => ({ id: t.review, work: t.id })
const write = (t: Ticket) => ({ ...link(t), version: t.version, op: uuid() })
const closed = (t: Ticket) => ['closed', 'withdrawn'].includes(t.phase)
const toReview = (t: Ticket) =>
  t.purpose
    ? 'submissions/' +
      t.review +
      (t.purpose === 'finding' ? '/follow-up/' + t.target : '/submission')
    : rulePath(t.review, t.check)
const openItems = (t: Ticket) => t.total - t.pending - t.accepted
const due = (t: Ticket) => 'Due ' + date(t.due)
const detail = (t: Ticket) => [t.requestKey, t.assigned].filter(Boolean).join(' · ')
const title = (d: Dossier) => {
  if (d.items.every((i) => i.need.kind === 'exam'))
    return (
      (d.items.some((i) => /duplicate|does not match/.test(i.need.reason))
        ? 'Replace '
        : 'Provide ') + unit(d.info.total, 'exam paper')
    )
  if (d.items.every((i) => i.need.kind === 'baseline'))
    return 'Provide the ' + d.items[0].need.title.toLowerCase()
  return d.info.check === 'staff'
    ? 'Provide a signed staff list'
    : 'Provide evidence for ' + d.info.rule
}
const period = (d: Dossier) => {
  const all = distinct(d.items.map((i) => i.need.period).filter(Boolean))
  return all.length === 1 ? termTitle(all[0]) : d.info.cycle
}
const status = (t: Ticket) =>
  t.issue || t.phase !== 'open'
    ? t.status
    : t.pending
      ? unit(t.pending, 'file') + ' received'
      : t.status === 'Changes requested'
        ? t.status
        : unit(openItems(t), 'file') + ' pending'
const caption = (i: Entry) =>
  i.need.code ? needTitle(i.need) : [i.need.title, i.need.period].filter(Boolean).join(' · ')
function JiraLink({ t }: { t: Ticket }) {
  const { origin } = useDesk()
  return t.requestKey ? (
    <Btn className="qa-lean" onClick={() => void external(origin + '/browse/' + t.requestKey)}>
      Jira · {t.requestKey} <ArrowUpRight />
    </Btn>
  ) : null
}
export function useTasks(active: boolean, open = false) {
  const { tick, path } = useDesk()
  const [pages, add] = useState(1)
  const state = useLoad(
    async () => {
      const list: Ticket[] = []
      let after: string | undefined,
        unchecked = false
      if (active)
        for (let i = 0; i < pages; i++) {
          const page: Output<'tickets'> = await call('tickets', { after, onlyOpen: open })
          list.push(...page.list)
          unchecked ||= page.unchecked
          after = page.more
          if (!after) break
        }
      return {
        list: list.sort(
          (a, b) => Number(!!b.pending) - Number(!!a.pending) || a.due.localeCompare(b.due),
        ),
        unchecked,
        after,
      }
    },
    [active, open, path.join('/'), pages, tick].join('|'),
  )
  const list = state.data?.list || []
  const more = state.data?.after ? (
    <Btn onClick={() => add(pages + 1)}>Load more requests</Btn>
  ) : null
  const warning = state.data?.unchecked ? (
    <Note>
      Some assignments could not be verified. Check Jira access and{' '}
      <Btn className="qa-lean" onClick={state.retry}>
        try again
      </Btn>
      .
    </Note>
  ) : (
    <Feedback error={state.error}>
      <Btn className="qa-lean" onClick={state.retry}>
        Retry requests
      </Btn>
    </Feedback>
  )
  return { state, list, more, warning, count: list.filter((t) => !closed(t)).length }
}
export function WorkspaceHome({
  tasks,
  extra = [],
  notice,
}: {
  tasks: ReturnType<typeof useTasks>
  extra?: Attention[]
  notice?: ReactNode
}) {
  const { auth } = useDesk()
  const isStaff = academic(auth.roles)
  const now = today(auth.site?.zone || 'UTC')
  const work: Attention[] = tasks.list
    .filter((t) => !closed(t) || !!t.issue)
    .map((t) => ({
      id: t.id,
      to: route(t),
      title: t.name + ' · ' + t.rule,
      sub: [t.requestKey, status(t), due(t)].filter(Boolean).join(' · '),
      action: t.issue
        ? 'Check Jira'
        : isStaff && t.pending
          ? 'Review'
          : !isStaff && openItems(t)
            ? 'Respond'
            : t.due < now
              ? 'Overdue'
              : 'Open',
      due: t.issue || (isStaff && t.pending) || (!isStaff && openItems(t)) ? undefined : t.due,
    }))
  if (isStaff)
    return (
      <Overview
        tasks={[...extra, ...work]}
        banner={
          <>
            {notice}
            <Updates />
            {tasks.warning}
            {tasks.more}
          </>
        }
      />
    )
  return (
    <main className="qa-overview qa-arrive">
      <HomeTitle>Overview</HomeTitle>
      {notice}
      <Updates />
      {tasks.warning}
      <section className="qa-agenda">
        <h2>Needs attention</h2>
        {!tasks.state.data && !tasks.state.error ? (
          <p className="qa-hint">Checking assignments…</p>
        ) : work.length ? (
          work.map((t) => (
            <Work key={t.id} label={t.title} action={t.action} sub={t.sub} to={t.to} />
          ))
        ) : (
          tasks.state.data &&
          !tasks.state.data.unchecked && (
            <div className="qa-work-empty">
              <CheckCircle2 />
              No open requests assigned to you.
            </div>
          )
        )}
        {tasks.more}
      </section>
    </main>
  )
}
function InboxPage({ tasks }: { tasks: ReturnType<typeof useTasks> }) {
  const { auth } = useDesk()
  const { list, state } = tasks
  if (!state.data) return <Loading state={state} label="Checking Jira assignments…" />
  const staff = academic(auth.roles)
  const categories: [string, (t: Ticket) => boolean][] = [
    ['Needs attention', (t) => !!t.issue || ['closing', 'creating'].includes(t.phase)],
    [
      staff ? 'Ready for review' : 'Waiting for review',
      (t) => !t.issue && t.phase === 'open' && !!t.pending && (staff || !openItems(t)),
    ],
    [
      staff ? 'Waiting for departments' : 'Files to supply',
      (t) => !t.issue && t.phase === 'open' && (!t.pending || (!staff && !!openItems(t))),
    ],
    ['Closed', (t) => closed(t) && !t.issue],
  ]
  return (
    <main className="qa-overview qa-arrive">
      <HomeTitle context={unit(tasks.count, 'open request')}>Requests</HomeTitle>
      {tasks.warning}
      {categories.map(([name, match]) => {
        const rows = list.filter(match)
        if (!rows.length) return null
        return (
          <section key={name} className="qa-block">
            <h2>{name}</h2>
            <div className="qa-ruleline">
              {rows.map((t) => (
                <Btn key={t.id} to={route(t)} className="qa-cardrow qa-taskrow">
                  <BoxIcon
                    icon={t.pending ? Inbox : closed(t) ? Check : Clock3}
                    tone={t.pending ? 'info' : closed(t) ? 'ok' : 'grey'}
                  />
                  <Pair title={t.name + ' · ' + t.rule} sub={detail(t)} />
                  <span className="qa-taskfacts">
                    <span className="qa-filecount">{status(t)}</span>
                    {!closed(t) && <span className="qa-rowdate">{due(t)}</span>}
                  </span>
                  <Chevron />
                </Btn>
              ))}
            </div>
          </section>
        )
      })}
      {!list.length && !state.data.unchecked && (
        <div className="qa-work-empty">
          <CheckCircle2 />
          No requests yet.
        </div>
      )}
      {tasks.more}
    </main>
  )
}
function ByReview({ id }: { id: string }) {
  const { auth, tick } = useDesk()
  const state = useLoad(
    async () => {
      const [review, requests] = await Promise.all([
        call('review', { id }),
        call('reviewRequests', { id }),
      ])
      return { review, requests }
    },
    id + '|' + tick,
  )
  if (!state.data) return <Loading state={state} />
  const { requests, review: r } = state.data
  const gaps = r.checks.filter(
    (c) =>
      canPlan(auth.roles) &&
      !c.reason &&
      !c.exception &&
      !r.header.filed &&
      !r.header.replacedBy &&
      c.items.some(needsSource),
  )
  return (
    <ReviewPage back={<Back to={reviewPath(id)}>{r.status.name}</Back>}>
      <Title
        action={
          <Badge tone="info">
            <Inbox /> Jira
          </Badge>
        }
      >
        Requests
      </Title>
      {requests.length > 0 && (
        <div className="qa-table qa-ruleline">
          {requests.map((t) => (
            <Card
              key={t.id}
              title={t.rule}
              to={route(t)}
              icon={<BoxIcon icon={Inbox} tone="info" />}
              sub={detail(t) + (closed(t) ? '' : ' · ' + due(t))}
              right={<Badge tone={jobTone(t.status)}>{t.status}</Badge>}
            />
          ))}
        </div>
      )}
      {gaps.length > 0 && (
        <div className="qa-block">
          <h3>Ready to request</h3>
          <div className="qa-table qa-ruleline">
            {gaps.map((c) => (
              <Card
                key={c.id}
                to={rulePath(id, c.id) + '/ask'}
                title={askTitle(c)}
                icon={<BoxIcon icon={Send} tone="warn" />}
                sub={[
                  recommended(r, c) && who(r, recommended(r, c)),
                  unit(c.items.filter(needsSource).length, 'file'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))}
          </div>
        </div>
      )}
      {!requests.length && !gaps.length && (
        <div className="qa-null">
          <BoxIcon icon={CheckCircle2} tone="ok" />
          <Pair
            title="No files to request"
            sub="Check the progress of each requirement in the checklist."
          />
        </div>
      )}
    </ReviewPage>
  )
}
function ActionPanel({ data: d, reload }: Props) {
  const { auth, notify } = useDesk()
  const { info: t, changed: s } = d
  const lead = canPlan(auth.roles)
  const [choice, pick] = useState('')
  const [reason, edit] = useState('')
  const { run, pending, error } = useAction()
  const control = lead || (auth.roles.includes('reviewer') && ['open', 'closing'].includes(t.phase))
  const check = () =>
    void run(async () => {
      if (!control) {
        reload()
        return
      }
      const result = await call('syncRequest', write(t))
      notify(result.issue || 'Jira checked.')
      reload()
    })
  return (
    <>
      {t.issue && <Note tone="qa-issue">{t.issue}</Note>}
      {t.phase === 'creating' && (
        <Note>
          The request is saved. Check Jira to finish sending or recover the original work item.
        </Note>
      )}
      {t.phase === 'closing' && (
        <Note>The decision is saved. Jira completion is still outstanding.</Note>
      )}
      {d.withdrawn && <Note>Withdrawn · {d.withdrawn}</Note>}
      {s && t.issue && (
        <Note>
          Jira ·{' '}
          {[s.status, s.assigned || 'Unassigned', s.due && date(s.due)].filter(Boolean).join(' · ')}
        </Note>
      )}
      <div className="ky-options">
        <JiraLink t={t} />
        {(!closed(t) || t.issue) && (
          <Btn className="qa-lean" disabled={pending} onClick={check}>
            <RefreshCw />
            {t.phase === 'creating'
              ? 'Finish sending'
              : t.phase === 'closing'
                ? 'Complete in Jira'
                : closed(t) && lead
                  ? 'Close again in Jira'
                  : 'Check Jira'}
          </Btn>
        )}
        {s?.accept && lead && !closed(t) && (
          <Btn className="qa-lean" onClick={() => pick('align')}>
            Review Jira changes
          </Btn>
        )}
        {d.canWithdraw && (
          <Btn className="qa-lean" onClick={() => pick('withdraw')}>
            Withdraw request
          </Btn>
        )}
      </div>
      {choice && (
        <div className="ky-stack">
          <Note>
            {choice === 'align'
              ? 'Confirm the new contributor and deadline above. The new contributor will see the requested items and coordinator note.'
              : 'Any accepted evidence stays on the checklist. Outstanding items still need evidence or an authorised exception.'}
          </Note>
          <Memo label="Reason for this change" value={reason} set={edit} />
          <Footer>
            <Btn className="qa-subtle" onClick={() => pick('')}>
              Cancel
            </Btn>
            <Next
              disabled={pending || !reason.trim()}
              onClick={() =>
                void run(async () => {
                  if (choice === 'align' && s)
                    await call('alignRequest', { ...write(t), reason, updated: s.updated })
                  else if (choice === 'withdraw')
                    await call('withdrawRequest', { ...write(t), reason })
                  pick('')
                  reload()
                })
              }
            >
              {choice === 'align' ? 'Confirm Jira changes' : 'Confirm withdrawal'}
            </Next>
          </Footer>
        </div>
      )}
      <Feedback pending={pending} error={error}>
        <Btn className="qa-lean" onClick={reload}>
          Refresh request
        </Btn>
      </Feedback>
    </>
  )
}
function Task(props: Props) {
  const { data: d } = props
  const { auth } = useDesk()
  const t = d.info
  const respond = d.respond && d.items.some((i) => i.ready)
  const pending = d.items.find((i) => i.rounds.length && !i.rounds.at(-1)?.review)
  return (
    <ReviewPage>
      <div className="qa-topline">
        <Back to="requests">All requests</Back>
        <Badge tone={jobTone(t.status)}>{t.status}</Badge>
      </div>
      <Title
        sub={[t.requestKey && 'Jira · ' + t.requestKey, t.name, period(d)]
          .filter(Boolean)
          .join(' · ')}
      >
        {title(d)}
      </Title>
      <div className="qa-preview qa-spread">
        <Who
          actor={{ id: '', name: t.assigned }}
          job={t.check === 'exam' ? 'Exam papers' : 'Contributor'}
        />
        <span className="qa-micro">{due(t)}</span>
      </div>
      {d.note && <Note icon={MessageSquare}>{d.note}</Note>}
      <div className="qa-table qa-ruleline">
        {d.items.map((i) => {
          const latest = i.rounds.at(-1)
          const approved = latest?.review?.decision === 'accepted'
          return (
            <Card
              key={i.need.id}
              title={caption(i)}
              sub={
                latest
                  ? approved
                    ? 'Accepted'
                    : latest.review?.decision === 'returned'
                      ? latest.review.reason || 'Returned for changes'
                      : 'Waiting for Academic Planning'
                  : i.need.reason
              }
              right={
                <span className={'qa-icon ' + (approved ? 'qa-ok' : '')}>
                  {approved ? <CheckCircle2 /> : latest && !i.ready ? <CircleDot /> : <Clock3 />}
                </span>
              }
              to={route(t) + '/entry/' + i.need.id}
            />
          )
        })}
      </div>
      <Footer>
        <span className="qa-hint">
          {closed(t)
            ? t.status
            : [
                t.pending ? unit(t.pending, 'file') + ' to review' : '',
                openItems(t) ? unit(openItems(t), 'file') + ' outstanding' : '',
              ]
                .filter(Boolean)
                .join(' · ') || 'No files outstanding'}
        </span>
        {d.staff && pending && auth.roles.includes('reviewer') ? (
          <Next to={route(t) + '/entry/' + pending.need.id}>Review submission</Next>
        ) : respond ? (
          <Next to={route(t) + '/reply'}>Provide files</Next>
        ) : d.staff ? (
          <Btn to={toReview(t)}>
            {t.purpose === 'finding'
              ? 'View finding'
              : t.purpose
                ? 'View submission'
                : 'View checklist'}
          </Btn>
        ) : (
          <Btn to="requests">All requests</Btn>
        )}
      </Footer>
      {d.staff && respond && pending && <Btn to={route(t) + '/reply'}>Provide remaining files</Btn>}
      <ActionPanel {...props} />
    </ReviewPage>
  )
}

function Reply({ data: d, reload }: Props) {
  const { auth, go, notify } = useDesk()
  const t = d.info
  const [note, edit] = useState(d.draftNote)
  const [mode, choose] = useState<Record<string, string>>({})
  const [preview, show] = useState<Ref>()
  const { run, error, pending } = useAction()
  const prepared = d.items.filter((i) => i.ready && i.draft)
  const waiting = d.items.filter((i) => !i.ready)
  const save = (item?: string, file?: RecordInfo) =>
    void run(async () => {
      const result = await call('responseDraft', {
        ...write(t),
        item,
        source: file ? baseRef(file.ref) : undefined,
        note,
        draftVersion: d.draftVersion,
      })
      notify(result.question || 'Draft saved.')
      reload()
    })
  return (
    <main className="qa-center qa-dialog qa-arrive">
      <div className="qa-spread">
        <Who actor={auth.actor} job="Contributor" />
        <Badge tone="info">
          <Inbox />
          {t.requestKey}
        </Badge>
      </div>
      <Title sub={[t.name, period(d), due(t)].join(' · ')}>{title(d)}</Title>
      {d.note && <Note icon={MessageSquare}>{d.note}</Note>}
      <div className="qa-block">
        <h3>Department files</h3>
        {d.items
          .filter((i) => i.ready)
          .map((i) => {
            const id = i.need.id
            const feedback = i.rounds.at(-1)?.review?.reason
            const label = caption(i)
            const active = mode[id] || ''
            return (
              <div key={id} className="qa-col qa-box">
                <div className="qa-file-tile">
                  {paper}
                  <div className="qa-flex qa-col">
                    <Pair
                      title={label}
                      sub={[
                        i.need.period && period(d) === t.cycle ? termTitle(i.need.period) : '',
                        feedback || i.need.reason,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  </div>
                </div>
                {i.draft ? (
                  <div className="ky-options">
                    <Btn className="qa-lean" onClick={() => show(i.draft?.proof)}>
                      <CheckCircle2 />
                      {i.draft.record.title} · {labelAt(i.draft.proof)}
                    </Btn>
                    <Btn className="qa-subtle" disabled={pending} onClick={() => save(id)}>
                      Remove
                    </Btn>
                  </div>
                ) : (
                  <>
                    <div className="qa-label">
                      <Select
                        bare
                        label={label}
                        value={active}
                        set={(v) => choose({ ...mode, [id]: v })}
                        disabled={pending}
                        choices={[
                          { id: 'search', name: 'Choose a Confluence or Jira record' },
                          ...(d.upload ? [{ id: 'upload', name: 'Upload a file' }] : []),
                        ]}
                        placeholder="Choose a file"
                      />
                    </div>
                    {i.draftChanged && (
                      <Note tone="qa-issue">
                        Confluence could not confirm your draft version. Check again before
                        replacing the record.{' '}
                        <Btn className="qa-lean" onClick={reload}>
                          Check saved draft
                        </Btn>
                      </Note>
                    )}
                    {active === 'search' && (
                      <Lookup
                        upload={false}
                        initial={i.need.code || i.need.title}
                        onSelect={(f) => save(id, f)}
                      />
                    )}
                    {active === 'upload' && (
                      <Upload
                        label={'Upload ' + (i.need.code || i.need.title)}
                        onSelect={(f) => save(id, f)}
                        write={(p) =>
                          call('responseFile', { ...p, ...link(t), version: t.version, item: id })
                        }
                      />
                    )}
                  </>
                )}
              </div>
            )
          })}
      </div>
      {preview && <Inspect source={preview} close={() => show(undefined)} />}
      {!d.upload && (
        <Note>
          For new uploads, ask your administrator to connect a space for department responses.
        </Note>
      )}
      {!!waiting.length && (
        <div className="qa-block">
          <h3>Already sent</h3>
          <div className="qa-table qa-ruleline">
            {waiting.map((i) => (
              <Card
                key={i.need.id}
                title={caption(i)}
                sub={
                  i.rounds.at(-1)?.review?.decision === 'accepted'
                    ? 'Accepted by Academic Planning'
                    : 'Waiting for Academic Planning'
                }
                to={route(t) + '/entry/' + i.need.id}
              />
            ))}
          </div>
        </div>
      )}
      <details className="ky-detail" open={!!d.draftNote}>
        <summary>Note for Academic Planning</summary>
        <Memo label="Note (optional)" value={note} set={edit} limit={1700} />
        <Btn className="qa-lean" onClick={() => save()} disabled={pending}>
          Save note
        </Btn>
      </details>
      {prepared.length > 0 && prepared.length < openItems(t) && (
        <Note icon={Clock3}>
          You can submit {unit(prepared.length, 'file')} now and add the rest later.
        </Note>
      )}
      <Feedback pending={pending} error={error}>
        <Btn className="qa-lean" onClick={reload}>
          Refresh request
        </Btn>
      </Feedback>
      <Footer>
        <Btn to={route(t) + '/summary'} className="qa-subtle">
          Back to request
        </Btn>
        <Next
          icon={Send}
          disabled={!prepared.length || pending}
          onClick={() =>
            void run(async () => {
              await call('sendResponse', {
                ...write(t),
                draftVersion: d.draftVersion,
                note,
                items: prepared.slice(0, 30).map((i) => i.need.id),
              })
              go(route(t) + '/sent')
            })
          }
        >
          {prepared.length > 30 ? 'Submit first 30 files' : 'Submit files'}
        </Next>
      </Footer>
    </main>
  )
}
function Thanks({ data: d }: Props) {
  const { auth } = useDesk()
  const t = d.info
  const left = d.items.filter((i) => i.ready).length
  return (
    <main className="qa-center qa-dialog">
      <div className="qa-topline">
        <Who actor={auth.actor} job="Contributor" />
        <Badge tone="info">{t.requestKey}</Badge>
      </div>
      <Title
        sub={
          unit(t.pending, 'file') +
          ' awaiting review' +
          (left ? ' · ' + unit(left, 'file') + ' still needed' : '')
        }
      >
        Sent to Academic Planning
      </Title>
      <div className="qa-table qa-ruleline">
        {d.items
          .filter((i) => !i.ready)
          .map((i) => (
            <Card key={i.need.id} title={caption(i)} to={route(t) + '/entry/' + i.need.id} />
          ))}
      </div>
      {left > 0 && d.respond && (
        <Btn to={route(t) + '/reply'}>
          {left > 1 ? 'Add remaining files' : 'Add remaining file'}
        </Btn>
      )}
      <Back to="requests">All requests</Back>
    </main>
  )
}
function compare(i: Entry) {
  const original = i.original,
    latest = i.candidate
  if (!latest) return []
  const fields = (points: string[]) =>
    new Map(
      points.map((p) => {
        const [name, ...values] = p.split(' · ')
        return [name, values.length ? values.join(' · ') : 'Mentioned']
      }),
    )
  const a = fields(original?.points || []),
    b = fields(latest.points)
  const labels =
    i.need.kind === 'exam'
      ? ['Course code', 'Session', 'Semester']
      : distinct([...a.keys(), ...b.keys()])
  const rows = labels.map((name) => {
    const before = a.get(name),
      after = b.get(name)
    return [
      name === 'Course code' ? 'Course' : name,
      <span key={name + 'prior'} className={before && before !== after ? 'qa-issue' : 'qa-dim'}>
        {before || 'Unavailable'}
      </span>,
      after && before !== after && latest.result === 'match' ? (
        <span key={name + 'now'} className="qa-difference">
          <Check />
          <span>{after}</span>
        </span>
      ) : (
        after || 'Check source'
      ),
    ]
  })
  return rows.length
    ? rows
    : [
        ['Record', original?.location || 'No accessible copy', latest.location],
        ['Check', original?.reason || i.need.reason, latest.reason],
      ]
}
function EntryPage({ data: d, reload, entry: i }: Props & { entry: Entry }) {
  const { go, auth, notify } = useDesk()
  const t = d.info,
    latest = i.rounds.at(-1)
  const [view, show] = useState<Ref>()
  const [returning, back] = useState(false)
  const [reason, note] = useState('')
  const [request, edit] = useState('')
  const [chosen, select] = useState<string[]>([])
  const { pending, run, error } = useAction()
  const current = i.candidate
  const decide =
    d.staff &&
    auth.roles.includes('reviewer') &&
    t.phase === 'open' &&
    latest &&
    !latest.review &&
    !t.issue
  const separate = d.separate && latest?.mine
  const checks = d.rule?.checks || []
  const manual = current?.result === 'question' || checks.length > 0 || i.need.kind === 'baseline'
  const next = d.items.find((v) => v !== i && v.rounds.length && !v.rounds.at(-1)?.review)
  const accept = (reject: boolean) =>
    void run(async () => {
      ensure(latest, 'Refresh this request to check the latest response.')
      if (reject) ensure(request.trim().length >= 4, 'Tell the contributor what needs to change.')
      else {
        ensure(current && !current.stale, 'Inspect the current response.')
        ensure(chosen.length === checks.length, 'Confirm each check before approving.')
        ensure(
          !manual || reason.trim().length >= 8,
          'Explain what you verified and cite the relevant source locations.',
        )
      }
      const result = await call('decideResponse', {
        ...write(t),
        decision: reject
          ? { action: 'return', id: i.need.id, reason: request }
          : {
              action: 'accept',
              choice: {
                id: i.need.id,
                matches: current ? [revKey(current.proof)] : [],
                checks: chosen,
                reason,
              },
            },
      })
      go(next ? route(t) + '/entry/' + next.need.id : route(t) + '/summary')
      notify(
        result.issue
          ? 'Decision saved. ' + result.issue
          : reject
            ? 'Returned for changes.'
            : 'Evidence approved.',
      )
    })
  return (
    <ReviewPage>
      <div className="qa-topline">
        <Back to={route(t) + '/summary'}>
          {t.requestKey ? 'Jira · ' + t.requestKey : 'Request'}
        </Back>
        {d.staff && !returning && !t.purpose && (
          <Btn className="qa-subtle" to={toReview(t) + '/source'}>
            <BookOpen /> Source
          </Btn>
        )}
      </div>
      <Title sub={[t.name, t.assigned, termTitle(i.need.period) || t.cycle].join(' · ')}>
        {returning
          ? 'Return for changes'
          : !decide
            ? caption(i)
            : i.need.kind === 'exam'
              ? 'Review exam papers'
              : t.check === 'staff'
                ? 'Review staff list'
                : 'Review submission'}
      </Title>
      {returning ? (
        <>
          <div className="qa-byfile qa-ruleline">
            <Card title={caption(i)} sub={i.need.reason} />
          </div>
          <Memo label="What needs to change?" value={request} set={edit} />
        </>
      ) : (
        <>
          {current ? (
            <section className="qa-block qa-comparison">
              {decide && <h2>{caption(i)}</h2>}
              <Btn
                className="qa-replacement"
                aria-label={'Check replacement for ' + caption(i)}
                onClick={() => show(current.proof)}
              >
                {paper}
                <Pair
                  title={current.record.title}
                  sub={'Version ' + current.proof.version + ' · ' + current.location}
                />
                <Chevron />
              </Btn>
              <Grid columns={['Check', 'Original', 'Submitted']} rows={compare(i)} />
              <Note tone={current.stale ? 'qa-issue' : 'qa-dim'}>
                {current.stale
                  ? 'The submitted record changed. Return it for a fresh response.'
                  : current.reason}
              </Note>
            </section>
          ) : (
            <Note>{i.need.reason}</Note>
          )}
          {d.staff && latest && !current && (
            <Note tone="qa-issue">
              You cannot open the submitted version. Ask for source access or return the file with a
              reason.
            </Note>
          )}
          {latest?.note && <Note icon={MessageSquare}>{latest.note}</Note>}
          <div className="ky-options">
            {i.original && (
              <Btn className="qa-lean" onClick={() => show(i.original?.proof)}>
                Original · {labelAt(i.original.proof)}
              </Btn>
            )}
            {i.original?.duplicateOf && (
              <Btn className="qa-lean" onClick={() => show(i.original?.duplicateOf)}>
                Compare duplicate
              </Btn>
            )}
            {i.basis && (
              <Btn className="qa-lean" onClick={() => show(i.basis?.proof)}>
                Timetable · {i.basis.location || labelAt(i.basis.proof)}
              </Btn>
            )}
            {d.staff && (
              <Btn
                className="qa-lean"
                to={t.purpose ? toReview(t) : toReview(t) + '/item/' + i.need.id}
              >
                {t.purpose === 'support' ? 'View submission' : 'View finding'}
              </Btn>
            )}
          </div>
          {view && (
            <Inspect key={revKey(view)} source={view} close={() => show(undefined)} history />
          )}
          {i.rounds.length > 0 && (
            <details className="ky-detail" open={i.rounds.length > 1 || !decide}>
              <summary>Response history · {i.rounds.length}</summary>
              <div className="qa-table qa-ruleline">
                {[...i.rounds].reverse().map((r, index) => (
                  <Card
                    key={r.at}
                    title={r.record?.title || 'Response ' + (i.rounds.length - index)}
                    sub={[
                      r.proof && labelAt(r.proof),
                      new Date(r.at).toLocaleString(),
                      r.actor,
                      r.review?.decision || 'Awaiting review',
                      r.review?.reason,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={r.proof ? () => show(r.proof) : undefined}
                  />
                ))}
              </div>
            </details>
          )}
          {decide && i.need.kind === 'baseline' && d.programme && (
            <Btn
              to={
                'programmes/' +
                d.programme +
                '/timetable/' +
                t.review +
                '/' +
                t.id +
                '/' +
                i.need.id
              }
            >
              Verify in programme timetable
            </Btn>
          )}
          {decide && manual && (
            <Manual checks={checks} chosen={chosen} set={select} reason={reason} note={note} />
          )}
          {decide && openItems(t) > 0 && (
            <Note tone="qa-issue" icon={Clock3}>
              {unit(openItems(t), 'file')} still outstanding on this request.
            </Note>
          )}
          {decide && separate && (
            <Note>A different reviewer needs to decide the evidence you supplied.</Note>
          )}
          {t.issue && <Note tone="qa-issue">{t.issue}</Note>}
        </>
      )}
      <Feedback pending={pending} error={error}>
        <Btn className="qa-lean" onClick={reload}>
          Refresh
        </Btn>
      </Feedback>
      {decide && !returning && current && view && revKey(view) !== revKey(current.proof) && (
        <Note>
          You're comparing another record.{' '}
          <Btn className="qa-lean" onClick={() => show(current.proof)}>
            Review the submitted version
          </Btn>
        </Note>
      )}
      {decide && !separate ? (
        <Footer>
          {returning ? (
            <>
              <Btn className="qa-subtle" onClick={() => back(false)}>
                Cancel
              </Btn>
              <Next icon={Undo2} disabled={pending} onClick={() => accept(true)}>
                Return to sender
              </Next>
            </>
          ) : (
            <>
              <Btn disabled={pending} onClick={() => back(true)}>
                Return for changes
              </Btn>
              <Next
                icon={Check}
                disabled={
                  pending ||
                  !current ||
                  current.stale ||
                  !!(view && revKey(view) !== revKey(current.proof))
                }
                onClick={() => accept(false)}
              >
                {t.check === 'staff' ? 'Approve staff list' : 'Approve 1 file'}
              </Next>
            </>
          )}
        </Footer>
      ) : (
        <Footer>
          <Btn to={route(t) + '/summary'}>Back to request</Btn>
          {i.ready && d.respond && <Next to={route(t) + '/reply'}>Provide files</Next>}
        </Footer>
      )}
    </ReviewPage>
  )
}
function ViewRequest({ id, work }: { id: string; work: string }) {
  const { tick, path } = useDesk()
  const state = useLoad(() => call('requestDetail', { id, work }), path.join('/') + '|' + tick)
  if (!state.data)
    return (
      <>
        <Loading state={state} label="Checking request and Jira access…" />
        {state.error && (
          <ReviewPage>
            <Back to="requests">All requests</Back>
          </ReviewPage>
        )}
      </>
    )
  const data = state.data,
    props = { data, reload: state.retry }
  if (data.mine && path[3] === 'sent') return <Thanks {...props} />
  const entry = data.items.find((i) => i.need.id === path[4])
  if (path[3] === 'entry' && entry) return <EntryPage {...props} entry={entry} />
  if (
    data.respond &&
    data.items.some((i) => i.ready) &&
    (path[3] === 'reply' || (!data.staff && !path[3]))
  )
    return <Reply {...props} />
  return <Task {...props} />
}
export function Requests({ tasks }: { tasks: ReturnType<typeof useTasks> }) {
  const { path, auth } = useDesk()
  if (path[1] === 'review' && path[2] && academic(auth.roles)) return <ByReview id={path[2]} />
  return path[1] && path[2] ? (
    <ViewRequest id={path[1]} work={path[2]} />
  ) : (
    <InboxPage tasks={tasks} />
  )
}
