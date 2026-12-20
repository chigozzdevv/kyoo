import { Check, MailCheck, MailOpen, Plus } from 'lucide-react'
import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import {
  canRecordDecision,
  currentCheck,
  type Monitoring,
  type Outcome,
  scheduleOf,
} from '../shared/follow'
import { reviewPath } from '../shared/review'
import { baseRef, type RecordInfo } from '../shared/source'
import {
  type Case,
  Evidence,
  filed,
  follow,
  ReferenceRow,
  removeAt,
  replaceAt,
  result,
  useChange,
  useCitation,
} from './case'
import { useDesk } from './client'
import { ProofOfDelivery, useDelivery } from './delivery'
import { Facts } from './evidence'
import { CaseHeader, Group, SourceNote, Trail } from './packet'
import { Badge, Btn, Card, date, Footer, Input, Next, Note, Select, Tick } from './parts'
import { unit } from './planning'
import { Memo, Selected, uuid } from './records'

type Decided = Case & { letter: Outcome }
function useMonitoring({ d, p }: Case, prior?: Monitoring) {
  const options = d.hosts
  const [owner, choose] = useState(
    prior?.owner ??
      (options.some((m) => m.id === p.review.owner)
        ? p.review.owner
        : options.length === 1
          ? options[0].id
          : ''),
  )
  const [offsets, write] = useState(prior?.reminders.join(', ') ?? '')
  function value() {
    const parts = offsets.trim() ? offsets.trim().split(/\s*,\s*/) : []
    ensure(owner, 'Assign a coordinator for the next review.')
    ensure(
      parts.length <= 10 &&
        parts.every((x) => /^\d+$/.test(x) && Number(x) > 0 && Number(x) <= 365),
      'Enter up to ten reminder intervals from 1 to 365 days, separated by commas.',
    )
    return { owner, reminders: parts.map(Number) }
  }
  return {
    value,
    fields: (
      <>
        <Select
          label="Review coordinator"
          choices={options}
          value={owner}
          set={choose}
          placeholder="Choose a coordinator"
        />
        <Input
          label="Reminder days before each deadline · optional"
          value={offsets}
          set={write}
          placeholder="For example, 30, 14, 7"
        />
        <span className="qa-micro">Review dates and agreed reminders appear in Overview.</span>
      </>
    ),
  }
}
function EnterDecision(props: Case) {
  const { p } = props
  const { auth } = useDesk()
  const [decision, word] = useState('')
  const [day, choose] = useState('')
  const [next, plan] = useState('')
  const [conditions, set] = useState<{ id: string; text: string; due: string }[]>([])
  const [required, toggle] = useState(false)
  const [text, write] = useState('')
  const [due, deadline] = useState('')
  const [dirty, edit] = useState(false)
  const [ok, tick] = useState(false)
  const source = useCitation()
  const monitor = useMonitoring(props)
  const { pending, feedback, save, reset } = useChange(props, dirty || source.dirty)
  return (
    <>
      <CaseHeader p={p} at="Outcome" />
      <Group title="Record the official decision">
        <SourceNote
          title={p.review.code + ' decision letter'}
          icon={MailOpen}
          sub="Record the decision in the letter and schedule the university’s next check."
        />
      </Group>
      <div
        className="ky-stack"
        onChange={(event) => {
          edit(true)
          if ((event.target as HTMLElement).closest('[data-decision-confirmation]') === null)
            tick(false)
          reset()
        }}
      >
        {source.fields('Letter or authoritative reference')}
        <Memo label="Decision" value={decision} set={word} />
        <div className="qa-casefields qa-even">
          <Input
            label="Decision date"
            type="date"
            value={day}
            set={choose}
            min={p.receipt?.date}
            max={today(auth.site?.zone ?? 'UTC')}
          />
          <Input label="Next internal review" type="date" min={day} value={next} set={plan} />
        </div>
        <Group title="Conditions">
          {conditions.map((c, i) => (
            <div className="ky-batchrow ky-stack" key={c.id}>
              <Memo
                label={'Condition ' + (i + 1)}
                value={c.text}
                set={(text) => set(replaceAt(conditions, i, { text }))}
              />
              <Input
                label={'Deadline ' + (i + 1) + ' · if specified'}
                type="date"
                min={day}
                value={c.due}
                set={(due) => set(replaceAt(conditions, i, { due }))}
              />
              <Btn
                className="qa-lean"
                onClick={() => {
                  set(removeAt(conditions, i))
                  tick(false)
                }}
              >
                Remove condition {i + 1}
              </Btn>
            </div>
          ))}
          <Btn
            className="qa-lean"
            onClick={() => {
              set([...conditions, { id: uuid(), text: '', due: '' }])
              tick(false)
            }}
          >
            <Plus />
            Add condition
          </Btn>
        </Group>
        <Tick checked={required} set={toggle}>
          The accreditor requires another report.
        </Tick>
        {required && (
          <>
            <Memo label="Required report" value={text} set={write} />
            <Input label="Report deadline" type="date" min={day} value={due} set={deadline} />
          </>
        )}
        {monitor.fields}
        <div data-decision-confirmation="">
          <Tick checked={ok} set={tick}>
            I verified the exact decision, conditions and required reports against the letter.
          </Tick>
        </div>
      </div>
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={filed(p)}>
          View submission
        </Btn>
        <Next
          disabled={pending}
          icon={Check}
          onClick={() =>
            save(
              () => {
                ensure(
                  ok && decision.trim() && day && next,
                  'Confirm the exact wording, decision date and next internal review.',
                )
                ensure(
                  conditions.every((x) => x.text.trim().length >= 4),
                  'Enter each condition as written in the letter.',
                )
                ensure(
                  !required || (text.trim().length >= 4 && due),
                  'Enter the required report and its deadline.',
                )
                return {
                  action: 'outcome',
                  letter: {
                    decision,
                    date: day,
                    next,
                    conditions: conditions.map((x) => ({ text: x.text, due: x.due || undefined })),
                    report: required ? { text, due } : undefined,
                    ...monitor.value(),
                    source: source.value(),
                  },
                }
              },
              result(p),
              'Official decision recorded. The next review is in Overview.',
            )
          }
        >
          Save decision
        </Next>
      </Footer>
    </>
  )
}
function Satisfy(props: Decided & { index: number }) {
  const { p, letter, index } = props
  const { auth } = useDesk()
  const [day, record] = useState('')
  const [reason, write] = useState('')
  const note = useCitation()
  const { save, pending, feedback } = useChange(props, !!(day || reason || note.dirty))
  return (
    <>
      <Trail p={p} title="Resolve condition" from="Outcome" back={result(p)} />
      <SourceNote title={letter.decision} sub={letter.conditions[index].text} />
      <Input
        label="Date met"
        type="date"
        min={letter.date}
        max={today(auth.site?.zone ?? 'UTC')}
        value={day}
        set={record}
      />
      <Memo label="How was the condition met?" value={reason} set={write} />
      {note.fields('Evidence of compliance')}
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={result(p)}>
          Cancel
        </Btn>
        <Next
          disabled={pending}
          onClick={() =>
            save(
              () => {
                ensure(
                  day && reason.trim().length >= 4,
                  'Record the date and evidence of compliance.',
                )
                return { action: 'satisfy', index, date: day, reason, approval: note.value() }
              },
              result(p),
              'Condition resolved with supporting evidence.',
            )
          }
        >
          Record compliance
        </Next>
      </Footer>
    </>
  )
}
function FileReport(props: Decided) {
  const { letter, p } = props
  const [source, pick] = useState<RecordInfo>()
  const delivery = useDelivery(letter.date)
  const { feedback, save, pending } = useChange(props, !!source || delivery.dirty)
  return (
    <>
      <Trail p={p} title="Record report delivery" from="Outcome" back={result(p)} />
      <SourceNote title={letter.decision} sub={letter.report?.text} />
      <Selected label="Report filed" value={source} set={pick} confluenceOnly />
      {delivery.fields}
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={result(p)}>
          Cancel
        </Btn>
        <Next
          disabled={pending}
          onClick={() =>
            save(
              () => {
                ensure(
                  source?.ref.kind === 'file',
                  'Select the exact report delivered to the accreditor.',
                )
                return {
                  action: 'fileReport',
                  report: baseRef(source.ref),
                  delivery: delivery.value(),
                }
              },
              result(p),
              'Report and delivery proof recorded.',
            )
          }
        >
          Record confirmation
        </Next>
      </Footer>
    </>
  )
}
function Monitor(props: Decided) {
  const { p, d, letter } = props
  const { auth } = useDesk()
  const [day, stamp] = useState('')
  const [next, plan] = useState('')
  const [notes, write] = useState('')
  const [dirty, edit] = useState(false)
  const [retention, checkRetention] = useState(false)
  const monitor = useMonitoring(props, currentCheck(d.state))
  const source = useCitation()
  const { pending, feedback, save } = useChange(props, dirty || source.dirty)
  return (
    <>
      <Trail p={p} title="Record internal review" from="Outcome" back={result(p)} />
      <div className="ky-stack" onChange={() => edit(true)}>
        <div className="qa-casefields qa-even">
          <Input
            type="date"
            label="Date reviewed"
            min={d.state.checks.at(-1)?.date ?? letter.date}
            max={today(auth.site?.zone ?? 'UTC')}
            value={day}
            set={stamp}
          />
          <Input type="date" label="Next internal review" min={day} value={next} set={plan} />
        </div>
        <Memo label="Review notes" value={notes} set={write} />
        {d.retention?.ready && (
          <>
            <Note>
              This record reached its retention date on {date(d.retention.due)}. Check for holds and
              use by other reviews. Record the university’s instructions in the notes and attach the
              authority. Kyoo keeps the originals.
            </Note>
            <Tick checked={retention} set={checkRetention}>
              I reviewed the retention requirements and recorded the university’s decision.
            </Tick>
          </>
        )}
        {source.fields('Record of this review')}
        {monitor.fields}
      </div>
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={result(p)}>
          Cancel
        </Btn>
        <Next
          disabled={pending}
          onClick={() =>
            save(
              () => {
                ensure(
                  day && next && notes.trim().length >= 4,
                  'Enter both review dates and a summary of this check.',
                )
                if (retention && d.retention)
                  ensure(
                    day >= d.retention.due,
                    'Record the review on or after ' + date(d.retention.due) + '.',
                  )
                return {
                  action: 'monitor',
                  retentionChecked: retention ? true : undefined,
                  source: source.value(),
                  notes,
                  date: day,
                  next,
                  ...monitor.value(),
                }
              },
              result(p),
              'Next internal review scheduled.',
            )
          }
        >
          Save review
        </Next>
      </Footer>
    </>
  )
}
export function OutcomeScreen(props: Case) {
  const { p, d } = props
  const { path, auth } = useDesk()
  const state = d.state
  const letter = state.outcome
  const lead = auth.roles.includes('lead')
  const officer = auth.roles.includes('officer')
  const authorised = lead || officer
  if (!letter)
    return authorised && canRecordDecision(state, p.guide?.process ?? 'Visit') ? (
      <EnterDecision {...props} />
    ) : (
      <>
        <CaseHeader p={p} at="Outcome" />
        <Note>
          {authorised
            ? 'Complete the inspections and outstanding follow-up first.'
            : 'Academic Planning or an authorised officer records the official decision.'}
        </Note>
        <Btn to={p.stage === 'Outcome' ? filed(p) : follow(p)}>Back to review</Btn>
      </>
    )
  const data = { ...props, letter }
  const current = currentCheck(state) ?? letter
  const linked = state.cycles?.find((c) => c.due === current.next)
  const index = Number(path[4])
  const report = letter.report
  const canFile = officer && auth.actor.id === p.guide?.officer
  if (
    authorised &&
    path[3] === 'condition' &&
    letter.conditions[index] &&
    !letter.conditions[index].met
  )
    return <Satisfy {...data} index={index} />
  if (canFile && path[3] === 'report' && report && !report.filed) return <FileReport {...data} />
  if (authorised && path[3] === 'monitor') return <Monitor {...data} />
  const sent = state.findings.filter((x) => !!x.response).length
  return (
    <>
      <CaseHeader p={p} at="Outcome" />
      <Group title="Decision recorded">
        <SourceNote
          title={letter.decision}
          sub={p.review.code + ' · ' + date(letter.date)}
          icon={MailCheck}
        />
        <ReferenceRow title="Official decision letter" reference={letter.source} />
      </Group>
      <Facts>
        {[
          ['Submitted', p.receipt && date(p.receipt.date) + ' · ' + p.receipt.reference],
          [
            'Inspection',
            state.visits.length
              ? state.visits
                  .map((v) => {
                    const plan = scheduleOf(v)
                    return (
                      (state.visits.length > 1 ? plan.mode + ' · ' + plan.panel + ' · ' : '') +
                      date(plan.start)
                    )
                  })
                  .join(' / ')
              : 'No inspection required',
          ],
          ['Follow-up', sent ? unit(sent, 'response') + ' recorded' : 'None requested'],
          ['Next internal review', date(current.next)],
          [
            'Coordinator',
            d.hosts.find((x) => x.id === current.owner)?.name ?? 'Reassign this review',
          ],
          [
            'Reminders',
            current.reminders.length
              ? current.reminders.join(', ') + ' days in advance'
              : 'On due date',
          ],
        ]}
      </Facts>
      {d.retention && (
        <SourceNote
          title={'Records retention · ' + unit(d.retention.years, 'year')}
          sub={
            d.retention.held
              ? 'Keep records while obligations remain open. Review no earlier than ' +
                date(d.retention.due) +
                '.'
              : d.retention.reviewed
                ? 'Reviewed ' + date(d.retention.reviewed)
                : d.retention.ready
                  ? 'Due for review. Record the decision in the internal review.'
                  : 'Review on ' + date(d.retention.due) + '. Kyoo keeps the originals.'
          }
        />
      )}
      {letter.conditions.length > 0 && (
        <Group title="Conditions">
          {letter.conditions.map((c, i) =>
            c.met ? (
              <Evidence
                key={c.text}
                title={c.text}
                source={c.met.source.proof}
                sub={'Met ' + date(c.met.date) + ' · ' + c.met.reason}
              />
            ) : (
              <Card
                key={c.text}
                title={c.text}
                sub={c.due ? 'Due ' + date(c.due) : 'No deadline specified'}
                right={<Badge tone="warn">Open</Badge>}
                to={authorised ? result(p, 'condition/' + i) : undefined}
              />
            ),
          )}
        </Group>
      )}
      {report && (
        <Group title="Required report">
          {report.filed ? (
            <>
              <Evidence title={report.text} source={report.filed.document} />
              <ProofOfDelivery value={report.filed} />
            </>
          ) : (
            <Card
              title={report.text}
              sub={'Due ' + date(report.due)}
              right={<Badge tone="warn">{canFile ? 'Record delivery' : 'Outstanding'}</Badge>}
              to={canFile ? result(p, 'report') : undefined}
            />
          )}
        </Group>
      )}
      {state.cycles?.some((c) => c.due !== current.next) && (
        <Group title="Linked reviews">
          {state.cycles
            .filter((c) => c.due !== current.next)
            .map((c) => (
              <Card key={c.id} title={date(c.due)} sub="Review cycle" to={reviewPath(c.id)} />
            ))}
        </Group>
      )}
      {state.checks.length > 0 && (
        <Group title="Internal review history">
          {state.checks.map((x) => (
            <Evidence key={x.at} title={date(x.date)} source={x.source.proof} sub={x.notes} />
          ))}
        </Group>
      )}
      <div className="ky-options">
        {authorised && <Btn to={result(p, 'monitor')}>Record internal review</Btn>}
        {linked ? (
          <Btn to={reviewPath(linked.id)}>Open next review</Btn>
        ) : (
          lead && (
            <Btn
              to={['new', p.review.programme ?? 'all', p.review.editionId, p.id, d.version].join(
                '/',
              )}
            >
              Plan next review
            </Btn>
          )
        )}
      </div>
      <Footer>
        <Btn className="qa-lean" to={filed(p)}>
          View submission
        </Btn>
        <Next to="overview">Back to overview</Next>
      </Footer>
    </>
  )
}
