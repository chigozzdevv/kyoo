import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock3,
  Inbox,
  MessageSquare,
  RefreshCw,
  Send,
  Undo2,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { academic, canPlan, today } from '../shared/access'
import { ensure } from '../shared/errors'
import { distinct, hasReviewFinding, requestPath, reviewPath, rulePath } from '../shared/review'
import { baseRef, fileLabel, labelAt, type RecordInfo, type Ref, revKey } from '../shared/source'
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
  useProtect,
} from './client'
import { type Attention, Overview, ReviewPage, Status, who } from './dashboard'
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
  Title,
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
        : 'Provide ') + unit(d.items.filter((i) => i.ready).length, 'exam paper')
    )
  if (d.items.every((i) => i.need.kind === 'baseline'))
    return 'Provide the ' + d.items[0].need.title.toLowerCase()
  return d.info.check === 'staff' ? 'Provide a signed staff list' : d.info.rule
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
function instruction({ need }: Entry) {
  if (need.reason === 'The review team has not found this record.') return ''
  if (need.kind !== 'exam') return need.reason
  if (/duplicate/i.test(need.reason)) return 'The original duplicates another paper.'
  if (/session does not match/i.test(need.reason)) {
    const session = need.period?.split(' · ')[0]
    if (session) return 'The original is from another session.'
  }
  return need.reason
}
const caption = (i: Entry) =>
  i.need.code ? needTitle(i.need) : [i.need.title, i.need.period].filter(Boolean).join(' · ')
function RequestNote({ data }: { data: Dossier }) {
  if (!data.note) return null
  const returned =
    data.items.length === 1 && data.items[0].rounds.at(-1)?.review?.decision === 'returned'
  if (!returned) return <Note icon={MessageSquare}>{data.note}</Note>
  return (
    <details className="ky-detail">
      <summary>Original request</summary>
      <Note icon={MessageSquare}>{data.note}</Note>
    </details>
  )
}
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
        if (name === 'Closed') rows.sort((a, b) => b.created - a.created)
        if (!rows.length) return null
        const group = (
          <div key={name} className="qa-ruleline">
            {rows.map((t) => (
              <Btn key={t.id} to={route(t)} className="qa-cardrow qa-taskrow">
                <BoxIcon
                  icon={t.pending ? Inbox : closed(t) ? Check : Clock3}
                  tone={t.pending ? 'info' : closed(t) ? 'ok' : 'grey'}
                />
                <Pair
                  title={t.rule}
                  sub={[t.name, t.cycle, staff ? detail(t) : t.requestKey]
                    .filter(Boolean)
                    .join(' · ')}
                />
                <span className="qa-taskfacts">
                  <span className="qa-filecount">{status(t)}</span>
                  {!closed(t) && <span className="qa-rowdate">{due(t)}</span>}
                </span>
                <Chevron />
              </Btn>
            ))}
          </div>
        )
        return name === 'Closed' && tasks.count > 0 ? (
          <details key={name} className="ky-detail">
            <summary>Closed requests ({rows.length})</summary>
            {group}
          </details>
        ) : (
          <section key={name} className="qa-block">
            <h2>{name}</h2>
            {group}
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
  const single = d.items.length === 1
  const last = single ? d.items[0].rounds.at(-1) : undefined
  const feedback = last?.review?.decision === 'returned' && last.review.reason
  const respond = d.respond && d.items.some((i) => i.ready)
  const pending =
    d.staff &&
    auth.roles.includes('reviewer') &&
    t.phase === 'open' &&
    !t.issue &&
    d.items.find((i) => {
      const latest = i.rounds.at(-1)
      return latest && !latest.review && !(d.separate && latest.mine)
    })
  return (
    <ReviewPage>
      <div className="qa-topline">
        <Back to="requests">All requests</Back>
        <Badge tone={jobTone(t.status)}>{t.status}</Badge>
      </div>
      <Title
        sub={[t.name, period(d), d.staff && t.assigned, !closed(t) && due(t)]
          .filter(Boolean)
          .join(' · ')}
      >
        {t.rule}
      </Title>
      {feedback && <Note icon={MessageSquare}>{feedback}</Note>}
      <RequestNote data={d} />
      {single && !last && caption(d.items[0]) === t.rule ? (
        !d.note && instruction(d.items[0]) && <Note>{instruction(d.items[0])}</Note>
      ) : single && last?.record && last.proof ? (
        <Btn className="qa-replacement" to={route(t) + '/entry/' + d.items[0].need.id}>
          {paper}
          <Pair title={fileLabel(last.record.title)} sub={labelAt(last.proof)} />
          <span className="qa-work-link">{pending ? 'Review file' : 'View history'}</span>
          <Chevron />
        </Btn>
      ) : (
        <div className="qa-table qa-ruleline">
          {d.items.map((i) => {
            const latest = i.rounds.at(-1)
            const response = latest?.review?.decision
            const mine = latest?.mine && d.separate
            return (
              <Card
                key={i.need.id}
                title={caption(i)}
                sub={
                  (response === 'returned' && latest?.review?.reason) ||
                  (!latest
                    ? instruction(i)
                    : latest?.record && latest.proof
                      ? fileLabel(latest.record.title) + ' · ' + labelAt(latest.proof)
                      : undefined)
                }
                right={
                  response === 'accepted' ? (
                    <Status value="Accepted" tone="ok" />
                  ) : t.phase === 'withdrawn' ? (
                    <Status value="Withdrawn" />
                  ) : response === 'returned' ? (
                    <Status value="Changes requested" tone="issue" />
                  ) : latest ? (
                    <Status
                      value={d.staff && mine ? 'Another reviewer needed' : 'Awaiting review'}
                      tone="pend"
                    />
                  ) : (
                    <Status value="Waiting for file" />
                  )
                }
                to={route(t) + '/entry/' + i.need.id}
              />
            )
          })}
        </div>
      )}
      <Footer>
        {!single && (
          <span className="qa-hint">
            {t.phase === 'withdrawn'
              ? 'Request withdrawn'
              : t.accepted + ' of ' + unit(t.total, 'file') + ' accepted'}
          </span>
        )}
        {pending && !(single && last?.record && last.proof) ? (
          <Next to={route(t) + '/entry/' + pending.need.id}>
            {pending.need.code ? 'Review ' + pending.need.code : 'Review file'}
          </Next>
        ) : respond ? (
          <Next to={route(t) + '/reply'}>
            {t.status === 'Changes requested'
              ? openItems(t) === 1
                ? 'Replace returned file'
                : 'Replace returned files'
              : openItems(t) === 1
                ? 'Provide file'
                : 'Provide files'}
          </Next>
        ) : d.staff ? (
          <Next to={toReview(t)}>
            {t.purpose === 'finding'
              ? 'View finding'
              : t.purpose
                ? 'View submission'
                : 'View requirement'}
          </Next>
        ) : (
          <Btn to="requests">All requests</Btn>
        )}
      </Footer>
      {d.staff && respond && pending && <Btn to={route(t) + '/reply'}>Provide remaining files</Btn>}
      {t.issue || t.phase !== 'open' ? (
        <ActionPanel {...props} />
      ) : (
        <details className="ky-detail">
          <summary>{t.requestKey ? 'Jira · ' + t.requestKey : 'Request details'}</summary>
          <ActionPanel {...props} />
        </details>
      )}
    </ReviewPage>
  )
}

function Reply({ data: d, reload }: Props) {
  const { go, notify } = useDesk()
  const t = d.info
  const [note, edit] = useState(d.draftNote)
  const [search, find] = useState('')
  const [uploading, upload] = useState(false)
  const [preview, show] = useState<Ref>()
  const { run, error, pending: saving } = useAction()
  const pending = saving || uploading
  const outstanding = d.items.filter((i) => i.ready)
  const prepared = outstanding.filter((i) => i.draft)
  const waiting = d.items.filter((i) => !i.ready)
  const release = useProtect(note !== d.draftNote || pending)
  const save = (item?: string, file?: RecordInfo) =>
    void run(async () => {
      const result = await call('responseDraft', {
        ...write(t),
        item,
        source: file ? baseRef(file.ref) : undefined,
        note,
        draftVersion: d.draftVersion,
      })
      if (result.question) notify(result.question)
      reload()
    })
  return (
    <main className="qa-center qa-dialog qa-arrive">
      <Title
        action={<Badge tone="info">{t.requestKey}</Badge>}
        sub={[t.name, period(d), due(t)].join(' · ')}
      >
        {t.status === 'Changes requested' ? 'Changes requested' : title(d)}
      </Title>
      <RequestNote data={d} />
      <fieldset className="qa-block ky-reply" disabled={pending}>
        <legend className="ky-sr">Requested files</legend>
        {outstanding.map((i) => {
          const id = i.need.id
          const feedback = i.rounds.at(-1)?.review?.reason
          const label = caption(i)
          const searching = id === search || !d.upload
          const repeat =
            outstanding.length === 1 && label === title(d) && t.status !== 'Changes requested'
          const detail = [
            i.need.period && period(d) === t.cycle && i.need.kind === 'exam'
              ? termTitle(i.need.period)
              : '',
            i.draft ? '' : feedback || (d.note && i.need.kind !== 'exam' ? '' : instruction(i)),
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <div key={id} className="qa-col qa-box">
              {repeat ? (
                detail && <span className="qa-hint">{detail}</span>
              ) : (
                <div className="qa-file-tile">
                  {paper}
                  <div className="qa-flex qa-col">
                    <Pair title={label} sub={detail} />
                  </div>
                </div>
              )}
              {i.draft ? (
                <div className="ky-options">
                  <Btn className="qa-lean" onClick={() => show(i.draft?.proof)}>
                    <CheckCircle2 />
                    {fileLabel(i.draft.record.title)} · {labelAt(i.draft.proof)}
                  </Btn>
                  <Btn className="qa-subtle" disabled={pending} onClick={() => save(id)}>
                    Remove
                  </Btn>
                </div>
              ) : (
                <>
                  {i.draftChanged && (
                    <Note tone="qa-issue">
                      Confluence could not confirm your draft version. Check again before replacing
                      the record.{' '}
                      <Btn className="qa-lean" onClick={reload}>
                        Check saved draft
                      </Btn>
                    </Note>
                  )}
                  {searching ? (
                    <>
                      {d.upload && <Back onClick={() => find('')}>Upload instead</Back>}
                      <Lookup
                        upload={false}
                        initial={i.need.code || i.need.title}
                        onSelect={(f) => save(id, f)}
                      />
                    </>
                  ) : (
                    <Upload
                      compact
                      onBusy={upload}
                      label={'Upload ' + (i.need.code || i.need.title)}
                      alternative={
                        <Btn className="qa-lean" onClick={() => find(id)}>
                          Find existing file
                        </Btn>
                      }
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
      </fieldset>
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
        <summary>Add a note</summary>
        <Memo
          label="Message to Academic Planning"
          value={note}
          set={edit}
          limit={1700}
          disabled={pending}
        />
        <Btn className="qa-lean" onClick={() => save()} disabled={pending}>
          Save note
        </Btn>
      </details>
      <Feedback pending={saving} error={error}>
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
              release()
              go(route(t) + '/sent', true)
            })
          }
        >
          {prepared.length > 30
            ? 'Send first 30 files'
            : prepared.length
              ? (prepared.every((i) => i.rounds.at(-1)?.review?.decision === 'returned')
                  ? 'Resubmit '
                  : 'Send ') + unit(prepared.length, 'file')
              : outstanding.length === 1
                ? 'Send file'
                : 'Send files'}
        </Next>
      </Footer>
    </main>
  )
}
function Thanks({ data: d }: Props) {
  const t = d.info
  const left = d.items.filter((i) => i.ready).length
  return (
    <main className="qa-center qa-dialog">
      <Title
        action={<Badge tone="info">{t.requestKey}</Badge>}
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
          .filter((i) => !i.ready && !i.rounds.at(-1)?.review)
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
  const [session, semester] = i.need.period.split(' · ')
  if (i.need.kind === 'exam') {
    a.clear()
    if (i.need.code) a.set('Course code', i.need.code)
    if (session) a.set('Session', session)
    if (semester) a.set('Semester', semester)
  }
  const labels =
    i.need.kind === 'exam'
      ? ['Course code', 'Session', 'Semester']
      : distinct([...a.keys(), ...b.keys()])
  const rows = labels.map((name) => {
    const before = a.get(name),
      after = b.get(name)
    return [
      name === 'Course code' ? 'Course' : name,
      <span
        key={name + 'prior'}
        className={i.need.kind !== 'exam' && before && before !== after ? 'qa-issue' : 'qa-dim'}
      >
        {before || 'Unavailable'}
      </span>,
      after && latest.result === 'match' && (i.need.kind === 'exam' || before !== after) ? (
        <span key={name + 'now'} className="qa-difference">
          <Check />
          <span>
            {name === 'Semester' ? after.charAt(0).toUpperCase() + after.slice(1) : after}
          </span>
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
  const t = d.info
  const latest = i.rounds.at(-1)
  const previous = i.rounds.at(-2)?.review
  const current = i.candidate
  const [view, show] = useState<Ref>()
  const [mode, setMode] = useState<'review' | 'return' | 'accept'>('review')
  const [reason, note] = useState('')
  const [request, edit] = useState('')
  const [chosen, select] = useState<string[]>([])
  const { pending, run, error, warn } = useAction()
  const separate = d.separate && latest?.mine
  const decide =
    d.staff &&
    auth.roles.includes('reviewer') &&
    t.phase === 'open' &&
    latest &&
    !latest.review &&
    !t.issue
  const checks = d.rule?.checks || []
  const manual =
    current?.result === 'question' || checks.length > 0 || i.need.kind === 'baseline' || !!t.purpose
  const submission = current?.proof ?? latest?.proof
  const other = !!view && (!submission || revKey(view) !== revKey(submission))
  const blocked =
    !current ||
    current.stale ||
    current.result === 'wrong' ||
    current.result === 'unreadable' ||
    other
  const release = useProtect(!!(request.trim() || reason.trim() || chosen.length || pending))
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (mode !== 'review') panel.current?.querySelector<HTMLElement>('input, textarea')?.focus()
  }, [mode])
  const preview = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (view) preview.current?.scrollIntoView({ block: 'nearest' })
  }, [view])
  const change = (m: typeof mode) => {
    warn('')
    if (m !== 'review') show(undefined)
    setMode(m)
  }
  const save = (action: 'return' | 'accept') =>
    void run(async () => {
      const reject = action === 'return'
      ensure(latest, 'Refresh this request to check the latest response.')
      ensure(!other, 'Open the submitted file before deciding.')
      if (reject) ensure(request.trim().length >= 4, 'Tell the contributor what needs to change.')
      else {
        ensure(!blocked, 'Open the current response before accepting it.')
        ensure(chosen.length === checks.length, 'Confirm each check before accepting.')
        ensure(!manual || reason.trim().length >= 8, 'Say what you checked and where you found it.')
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
      release()
      go(route(t) + '/summary', true)
      if (result.issue) notify('Decision saved. ' + result.issue)
    })
  const canDecide = decide && !separate
  const receipt = latest?.review
  const badge =
    receipt?.decision === 'accepted'
      ? 'Accepted'
      : receipt
        ? 'Changes requested'
        : t.phase === 'withdrawn'
          ? 'Withdrawn'
          : latest
            ? 'Awaiting review'
            : 'Waiting for file'
  const info =
    current ??
    (latest?.record && latest.proof ? { record: latest.record, proof: latest.proof } : undefined)
  const timeline = i.rounds.length > 1 || !!receipt
  const context = [t.name, termTitle(i.need.period) || t.cycle, d.staff && t.assigned]
    .filter(Boolean)
    .join(' · ')
  return (
    <ReviewPage>
      <div className="qa-topline">
        <Back to={route(t) + '/summary'}>{t.requestKey || 'Request'}</Back>
        <Badge tone={receipt?.decision === 'accepted' ? 'ok' : receipt ? 'warn' : 'info'}>
          {badge}
        </Badge>
      </div>
      <Title sub={context}>{i.need.code ? needTitle(i.need) : i.need.title}</Title>
      {receipt?.decision === 'returned' && receipt.reason && (
        <Note icon={MessageSquare}>{receipt.reason}</Note>
      )}
      {!receipt && previous?.decision === 'returned' && previous.reason && (
        <Note icon={MessageSquare}>Requested change · {previous.reason}</Note>
      )}
      {latest?.note && <Note icon={MessageSquare}>{latest.note}</Note>}
      {!latest && instruction(i) && <Note>{instruction(i)}</Note>}
      {info && (
        <div className="qa-block qa-comparison" ref={preview}>
          {!view && (
            <Btn className="qa-replacement" onClick={() => show(info.proof)}>
              {paper}
              <Pair title={fileLabel(info.record.title)} sub={labelAt(info.proof)} />
              <span className="qa-work-link">View file</span>
              <Chevron />
            </Btn>
          )}
          {current && (i.original || i.need.kind === 'exam') && !view && (
            <Grid
              columns={['Check', i.need.kind === 'exam' ? 'Expected' : 'Original', 'Submitted']}
              rows={compare(i)}
            />
          )}
          {view && (
            <Inspect
              key={revKey(view)}
              source={view}
              close={() => show(undefined)}
              history
              compact
            />
          )}
        </div>
      )}
      {decide && !current && (
        <Note tone="qa-issue">Ask for file access or return this file for changes.</Note>
      )}
      {current &&
        decide &&
        (current.stale ? (
          <Note tone="qa-issue">The submitted file changed. Ask for a new copy.</Note>
        ) : other ? (
          <Note>
            Viewing a different version.{' '}
            <Btn className="qa-lean" onClick={() => show(current.proof)}>
              Open submitted file
            </Btn>
          </Note>
        ) : (current.result !== 'match' || !i.original) && hasReviewFinding(current) ? (
          <Note tone={current.result === 'match' ? 'qa-ok' : 'qa-issue'}>{current.reason}</Note>
        ) : null)}
      {decide && separate && <Note>A different reviewer must decide files you supplied.</Note>}
      {t.issue && <Note tone="qa-issue">{t.issue}</Note>}
      {decide && i.need.kind === 'baseline' && d.programme && (
        <Btn
          to={'programmes/' + d.programme + '/timetable/' + t.review + '/' + t.id + '/' + i.need.id}
        >
          Verify in programme timetable
        </Btn>
      )}
      {canDecide && mode !== 'review' && (
        <div className="ky-stack" ref={panel}>
          {mode === 'return' ? (
            <Memo label="What should the contributor change?" value={request} set={edit} />
          ) : (
            <Manual checks={checks} chosen={chosen} set={select} reason={reason} note={note} />
          )}
        </div>
      )}
      <Feedback pending={pending} error={error}>
        <Btn className="qa-lean" onClick={reload}>
          Refresh request
        </Btn>
      </Feedback>
      {canDecide ? (
        <div className="qa-footer qa-footline ky-decision">
          {mode === 'review' ? (
            <>
              <Btn disabled={pending || other} onClick={() => change('return')}>
                Return for changes
              </Btn>
              <Next
                icon={Check}
                disabled={pending || blocked}
                onClick={() => (manual ? change('accept') : save('accept'))}
              >
                Accept file
              </Next>
            </>
          ) : (
            <>
              <Btn className="qa-subtle" disabled={pending} onClick={() => change('review')}>
                Cancel
              </Btn>
              {mode === 'return' ? (
                <Next icon={Undo2} disabled={pending || other} onClick={() => save('return')}>
                  Send feedback
                </Next>
              ) : (
                <Next icon={Check} disabled={pending || blocked} onClick={() => save('accept')}>
                  Confirm acceptance
                </Next>
              )}
            </>
          )}
        </div>
      ) : (
        <Footer>
          <Btn to={route(t) + '/summary'}>Back to request</Btn>
          {i.ready && d.respond && (
            <Next to={route(t) + '/reply'}>{receipt ? 'Send replacement' : 'Provide files'}</Next>
          )}
        </Footer>
      )}
      {d.staff && (
        <details className="ky-detail">
          <summary>Related records</summary>
          <div className="ky-options">
            {i.original && (
              <Btn className="qa-lean" onClick={() => show(i.original?.proof)}>
                Original file
              </Btn>
            )}
            {i.original?.duplicateOf && (
              <Btn className="qa-lean" onClick={() => show(i.original?.duplicateOf)}>
                Compare duplicate
              </Btn>
            )}
            {i.basis && (
              <Btn className="qa-lean" onClick={() => show(i.basis?.proof)}>
                Timetable
              </Btn>
            )}
            <Btn
              className="qa-lean"
              to={t.purpose ? toReview(t) : toReview(t) + '/item/' + i.need.id}
            >
              {t.purpose === 'support'
                ? 'View submission'
                : t.purpose
                  ? 'View finding'
                  : 'View checklist entry'}
            </Btn>
            {!t.purpose && (
              <Btn className="qa-lean" to={toReview(t) + '/source'}>
                <BookOpen /> Requirement
              </Btn>
            )}
          </div>
        </details>
      )}
      {timeline && (
        <details className="ky-detail">
          <summary>Response history · {i.rounds.length}</summary>
          <div className="qa-table qa-ruleline">
            {[...i.rounds].reverse().map((r, index) => (
              <Card
                key={r.at}
                title={
                  r.record ? fileLabel(r.record.title) : 'Response ' + (i.rounds.length - index)
                }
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
  if (data.mine && path[3] === 'sent' && data.info.pending && data.info.phase === 'open')
    return <Thanks {...props} />
  const entry = data.items.find((i) => i.need.id === path[4])
  if (path[3] === 'entry' && entry)
    return <EntryPage key={entry.need.id} {...props} entry={entry} />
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
