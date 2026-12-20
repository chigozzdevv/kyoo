import {
  Check,
  CircleCheck,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Download,
  Plus,
  Send,
} from 'lucide-react'
import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import {
  type CorrectiveWork,
  completeVisits,
  type Finding,
  missingReports,
  needsReport,
  openFindings,
} from '../shared/follow'
import { safeName } from '../shared/mail'
import { requestPath } from '../shared/review'
import { revKey } from '../shared/source'
import {
  type Case,
  Evidence,
  follow,
  inspection,
  ReferenceRow,
  readCase,
  result,
  useChange,
} from './case'
import { call, Feedback, useAction, useDesk } from './client'
import { ProofOfDelivery, useDelivery } from './delivery'
import { Facts } from './evidence'
import { CaseHeader, Group, SourceNote, Trail } from './packet'
import { Badge, BoxIcon, Btn, Card, date, Footer, Input, Next, Note, Select, Tick } from './parts'
import { download, exactBytes, Inspect, Memo } from './records'
import { ReportForm } from './report'

type FindingPage = Case & { item: Finding; work?: CorrectiveWork }
function RequestDetails({ d, item }: FindingPage) {
  const r = d.state.reports.find((x) => x.id === item.report)
  if (!r) return <Note>Open the original report for this finding.</Note>
  return (
    <>
      <Group title={r.kind} action={<span className="qa-micro">Received {date(r.received)}</span>}>
        <SourceNote
          icon={ClipboardList}
          title={d.rules.find((x) => x.id === item.rule)?.name ?? 'Finding'}
          sub={item.concern}
        />
        <Facts>
          {[
            ['Requested proof', item.requested],
            ['Response deadline', date(item.deadline)],
          ]}
        </Facts>
        <Evidence
          title="Open source"
          sub={item.location + ' · Part ' + item.part}
          source={r.source.proof}
          part={item.part}
        />
      </Group>
      {r.kind === 'Draft Statement' && (
        <Note icon={Clock3}>The 30-day response period ends {date(item.deadline)}.</Note>
      )}
    </>
  )
}
function Assign(props: FindingPage) {
  const { item, work, p } = props
  const { auth } = useDesk()
  const now = today(auth.site?.zone ?? 'UTC')
  const [assignee, choose] = useState(p.contributors.length === 1 ? p.contributors[0].id : '')
  const [due, set] = useState('')
  const [title, name] = useState('')
  const [note, explain] = useState('')
  const [reason, why] = useState('')
  const [confirmed, tick] = useState(false)
  const { save, pending, feedback, reset } = useChange(
    props,
    !!(title || due || note || reason || confirmed),
  )
  const late = item.deadline < now
  const previous = work?.phase === 'closed'
  const back = follow(p, item.id)
  const details = <RequestDetails {...props} />
  return (
    <>
      <CaseHeader p={p} at="Follow-up" />
      {details}
      {!p.contributors.length ? (
        <Note>
          Ask the university administrator to assign a contributor before creating a Jira request.
        </Note>
      ) : (
        <div className="ky-stack" onChange={reset}>
          <div className="qa-casefields">
            <Select
              label="Action owner"
              choices={p.contributors}
              placeholder="Choose the department contact"
              value={assignee}
              set={choose}
            />
            <Input
              label="Due date"
              type="date"
              min={now}
              max={late ? now : item.deadline}
              value={due}
              set={set}
            />
          </div>
          {late && (
            <Note>
              The response deadline has passed. Assign the correction for today and contact the
              coordinator.
            </Note>
          )}
          <Input label="Request title" value={title} set={name} />
          <Memo label="Instructions for the contributor" limit={1700} value={note} set={explain} />
          {previous && <Memo label="Why is a replacement needed?" value={reason} set={why} />}
          <Tick checked={confirmed} set={tick}>
            I checked the assignment and limited these instructions to what the contributor needs.
          </Tick>
        </div>
      )}
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={work ? back : follow(p)}>
          Back
        </Btn>
        <Next
          disabled={pending || !p.contributors.length}
          icon={Send}
          onClick={() =>
            save(
              () => {
                ensure(
                  assignee && due && confirmed && title.trim() && note.trim().length >= 4,
                  'Choose a contact and date, describe the request and confirm the assignment.',
                )
                ensure(
                  !previous || reason.trim().length >= 4,
                  'Explain why a new correction is necessary.',
                )
                return {
                  action: 'assign',
                  finding: item.id,
                  title,
                  assigned: assignee,
                  due,
                  note,
                  replace: previous ? reason : undefined,
                }
              },
              (r) => (r.work ? requestPath(p.id, r.work) : back),
              'Corrective work assigned in Jira.',
            )
          }
        >
          Assign in Jira
        </Next>
      </Footer>
    </>
  )
}
function ReviewResponse(props: FindingPage) {
  const { p, item, work, d } = props
  const [body, write] = useState(item.approval?.body ?? '')
  const [reason, note] = useState('')
  const [ok, tick] = useState(false)
  const { save, pending, feedback, reset } = useChange(
    props,
    !!(body !== (item.approval?.body ?? '') || reason || ok),
  )
  const back = follow(p, item.id)
  return (
    <>
      <Trail p={p} title="Review response" from="Follow-up" back={back} />
      <RequestDetails {...props} />
      {work?.proof && !work.changed && !work.problem ? (
        <div className="ky-stack" onChange={reset}>
          <Inspect source={work.proof} />
          {d.abet && (
            <Note>
              Use a self-contained PDF for ABET. Cite the response in this PDF and keep transcripts
              separate.
            </Note>
          )}
          <Memo
            label={d.abet ? 'Exact response passage in the PDF' : 'Response for the accreditor'}
            value={body}
            set={(s) => {
              write(s)
              tick(false)
            }}
          />
          <Memo label="Basis for approval" value={reason} set={note} />
          <Tick checked={ok} set={tick}>
            I checked the response and the exact evidence version against this finding.
          </Tick>
        </div>
      ) : (
        <Note>Review the current accepted evidence in Requests first.</Note>
      )}
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={back}>
          Cancel
        </Btn>
        {work?.proof && !work.changed && !work.problem && (
          <Next
            disabled={pending}
            icon={Check}
            onClick={() =>
              save(
                () => {
                  ensure(
                    ok && body.trim().length >= 4 && reason.trim().length >= 4,
                    'Enter the verified response, reason and confirmation.',
                  )
                  return {
                    action: 'approve',
                    finding: item.id,
                    work: work.id,
                    body,
                    reason,
                    confirmed: true,
                  }
                },
                back,
                'Response approved. Record delivery after the officer sends it.',
              )
            }
          >
            Approve response
          </Next>
        )}
      </Footer>
    </>
  )
}
function DownloadResponse({ p, d, item }: FindingPage) {
  const { pending, error, run } = useAction()
  const [name, done] = useState('')
  async function get() {
    const input = { ...readCase(p), finding: item.id }
    const approved = await call('responseFiles', input)
    const bytes = await exactBytes(approved.proof)
    const title = safeName(approved.title.replace(/\s*·\s*[a-f\d]{12}\b/g, ''))
    const filename = d.abet ? title : 'Approved-response.zip'
    const output = d.abet
      ? bytes
      : (await import('fflate')).zipSync(
          { 'Response.txt': new TextEncoder().encode(approved.body), ['Evidence/' + title]: bytes },
          { level: 0 },
        )
    const final = await call('responseFiles', input)
    ensure(
      final.proof.sha === approved.proof.sha &&
        revKey(final.proof) === revKey(approved.proof) &&
        final.body === approved.body,
      'The response changed. Check the current approval.',
    )
    download(filename, output, d.abet ? 'application/pdf' : 'application/zip')
    done(filename)
  }
  return (
    <>
      <Btn disabled={pending} onClick={() => void run(get)}>
        <Download />
        Download approved response
      </Btn>
      {name && !error && (
        <span className="qa-micro" role="status">
          Download requested · {name}. Check the file before delivery.
        </span>
      )}
      <Feedback pending={pending} error={error} />
    </>
  )
}
function Respond(props: FindingPage) {
  const { p, item, d } = props
  const report = d.state.reports.find((r) => r.id === item.report)
  const delivery = useDelivery(
    report?.received ?? '',
    d.state.findings.some((s) => !!s.response),
  )
  const { save, pending, feedback } = useChange(props, delivery.dirty)
  const back = follow(p, item.id)
  return (
    <>
      <Trail p={p} title="Record response" from="Follow-up" back={back} />
      <article className="qa-report">
        <h3>{item.concern}</h3>
        <p className="ky-wrap">{item.approval?.body}</p>
        <span className="qa-micro">Attachment · {props.work?.record?.title}</span>
      </article>
      <Note>
        Use the body’s confirmed channel outside Kyoo. Record the actual proof after successful
        delivery.
      </Note>
      {delivery.fields}
      {feedback}
      <Footer>
        <Btn to={back} className="qa-subtle">
          Back
        </Btn>
        <Next
          disabled={pending}
          icon={Check}
          onClick={() =>
            save(
              () => ({ action: 'respond', finding: item.id, delivery: delivery.value() }),
              back,
              'Response recorded against this finding.',
            )
          }
        >
          Record response
        </Next>
      </Footer>
    </>
  )
}
function ConcernView(props: FindingPage) {
  const { p, item, work } = props
  const { auth, path } = useDesk()
  const here = follow(p, item.id)
  const lead = auth.roles.includes('lead')
  const officer = auth.roles.includes('officer') && auth.actor.id === p.guide?.officer
  const reviewer = auth.roles.includes('reviewer')
  const approved = item.approval
  const logged = item.response
  const closed = work?.phase === 'closed'
  const ready = !!work?.proof && closed && !work.problem && !work.changed
  const needs = !work || work.phase === 'withdrawn'
  if (!logged) {
    if (lead && ((needs && path[4] !== 'summary') || (closed && path[4] === 'assign')))
      return <Assign {...props} />
    if (ready && reviewer && path[4] === 'approve') return <ReviewResponse {...props} />
    if (ready && officer && approved && path[4] === 'respond') return <Respond {...props} />
  }
  return (
    <>
      <CaseHeader p={p} at="Follow-up" />
      <RequestDetails {...props} />
      {!work ? (
        <Note>Academic Planning assigns corrective work in Jira.</Note>
      ) : (
        <>
          <Group title="Corrective action">
            <Card
              icon={<BoxIcon icon={ClipboardCheck} tone="info" />}
              title={work.assigned}
              sub={(work.key ?? 'Jira') + ' · Due ' + date(work.due)}
              to={requestPath(p.id, work.id)}
              right={
                <Badge tone={closed ? 'ok' : 'grey'}>
                  {closed ? 'Approved' : work.phase === 'withdrawn' ? 'Withdrawn' : 'View request'}
                </Badge>
              }
            />
            {work.problem && <Note>{work.problem}</Note>}
            {work.proof && (
              <Evidence
                title={work.record?.title ?? 'Corrective evidence'}
                sub={work.changed ? 'New version available' : 'Evidence received'}
                source={work.proof}
              />
            )}
            {!logged && closed && !ready && (
              <Note>
                Check the changed or restricted evidence and the Jira status before continuing.
              </Note>
            )}
          </Group>
        </>
      )}
      {approved && (
        <article className="qa-report">
          <h3>Approved response</h3>
          <p className="ky-wrap">{approved.body}</p>
        </article>
      )}
      {logged ? (
        <Group title="Response recorded">
          <ProofOfDelivery value={logged} />
        </Group>
      ) : (
        <>
          {approved && ready && (officer || reviewer) && <DownloadResponse {...props} />}
          {approved && ready && !officer && (
            <Note>The assigned officer records the receipt after delivery.</Note>
          )}
          {ready && !approved && !reviewer && (
            <Note>An academic reviewer must approve the response next.</Note>
          )}
          <div className="ky-options">
            {lead && closed && <Btn to={here + '/assign'}>Request revision</Btn>}
            {reviewer && ready && approved && <Btn to={here + '/approve'}>Revise response</Btn>}
          </div>
        </>
      )}
      <Footer>
        <Btn className="qa-subtle" to={follow(p)}>
          All findings
        </Btn>
        {logged ? (
          p.stage === 'Outcome' ? (
            <Next to={result(p)}>Go to outcome</Next>
          ) : (
            <Next to={follow(p)}>Review follow-up</Next>
          )
        ) : ready && approved && officer ? (
          <Next to={here + '/respond'}>Record response</Next>
        ) : ready && !approved && reviewer ? (
          <Next to={here + '/approve'}>Review response</Next>
        ) : (
          work && !closed && <Next to={requestPath(p.id, work.id)}>View request</Next>
        )}
      </Footer>
    </>
  )
}
export function FollowUp(props: Case) {
  const { d, p } = props
  const { auth, path } = useDesk()
  const state = d.state
  const route = path[3]
  const can = (auth.roles.includes('lead') || auth.roles.includes('reviewer')) && !state.outcome
  const canReport =
    can && (state.visits.some((v) => v.finished) || p.guide?.process === 'Decision only')
  const first = state.visits.find((v) => needsReport(state, v))
  const remaining = state.visits.find((v) => !v.finished)
  const schedule = completeVisits(state, p.guide?.process ?? 'Visit')
  const open = openFindings(state)
  if (route === 'report' && canReport) return <ReportForm {...props} />
  const item = state.findings.find((x) => x.id === route)
  if (item)
    return <ConcernView {...props} item={item} work={d.work.find((x) => x.id === item.work)} />
  return (
    <>
      <CaseHeader p={p} at="Follow-up" />
      {state.findings.length > 0 ? (
        <Group title="Findings" action={<span className="qa-micro">{open.length} open</span>}>
          {[...state.findings]
            .sort(
              (a, b) =>
                Number(!!a.response) - Number(!!b.response) || a.deadline.localeCompare(b.deadline),
            )
            .map((f) => {
              const w = d.work.find((w) => w.id === f.work)
              const status = f.response
                ? 'Recorded'
                : w?.problem || w?.changed
                  ? 'Check request'
                  : f.approval
                    ? 'Approved'
                    : !w || w.phase === 'withdrawn'
                      ? 'Assign'
                      : w.phase === 'closed'
                        ? 'Review'
                        : 'In progress'
              return (
                <Card
                  key={f.id}
                  title={f.concern}
                  sub={
                    d.rules.find((x) => x.id === f.rule)?.name +
                    ' · ' +
                    (f.response ? 'Sent ' + date(f.response.date) : 'Due ' + date(f.deadline))
                  }
                  icon={<BoxIcon icon={ClipboardList} />}
                  right={<Badge tone={f.response ? 'ok' : 'grey'}>{status}</Badge>}
                  to={follow(p, f.id)}
                />
              )
            })}
        </Group>
      ) : missingReports(state) ? (
        <Note>
          Record the inspection findings or confirm the report requires no further evidence.
        </Note>
      ) : schedule ? (
        <Note icon={CircleCheck} tone="qa-ok">
          The panel requested no further action.
        </Note>
      ) : (
        <Note>Complete the outstanding inspections.</Note>
      )}
      {state.reports.length > 0 && (
        <Group title="Inspection reports">
          {state.reports.map((r) => (
            <ReferenceRow
              key={r.id}
              title={r.kind + ' · Received ' + date(r.received)}
              reference={r.source}
            />
          ))}
        </Group>
      )}
      {canReport && (
        <Btn className="qa-lean" to={follow(p, first ? 'report/' + first.id : 'report')}>
          <Plus />
          Record report or findings
        </Btn>
      )}
      <Footer>
        <Btn className="qa-subtle" to={inspection(p)}>
          Inspection
        </Btn>
        {p.stage === 'Outcome' ? (
          <Next to={result(p)}>Go to outcome</Next>
        ) : first && canReport ? (
          <Next to={follow(p, 'report/' + first.id)}>Record findings</Next>
        ) : !schedule ? (
          <Next to={inspection(p, remaining?.id)}>Go to inspection</Next>
        ) : (
          open.length > 0 && <Next to={follow(p, open[0].id)}>View open finding</Next>
        )}
      </Footer>
    </>
  )
}
