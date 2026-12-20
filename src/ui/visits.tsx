import {
  CalendarDays,
  Check,
  ClipboardList,
  FolderClosed,
  Landmark,
  MessagesSquare,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import { completeVisits, needsReport, results, scheduleOf, type Visit } from '../shared/follow'
import { labelAt } from '../shared/source'
import {
  type Case,
  Evidence,
  exhibit,
  exhibitName,
  filed,
  follow,
  inspection,
  names,
  ReferenceRow,
  records,
  result,
  useChange,
} from './case'
import { useDesk } from './client'
import { Facts } from './evidence'
import { CaseHeader, Group, SourceNote, Trail, timestamp } from './packet'
import {
  Badge,
  BoxIcon,
  Btn,
  Card,
  date,
  Footer,
  Next,
  Note,
  Pair,
  Select,
  Tick,
  Who,
} from './parts'
import { unit } from './planning'
import { Inspect, Memo } from './records'
import { Schedule, Share } from './schedule'
import { Supplements } from './supplements'

type Page = Case & { v: Visit }
function dateRange(start: string, end: string) {
  return date(start) + (end === start ? '' : ' – ' + date(end))
}
function mayHost(v: Visit, id: string, lead: boolean) {
  return lead || scheduleOf(v).host === id
}
function Showing(props: Page) {
  const { v, d, p } = props
  const { auth, path } = useDesk()
  const [file, select] = useState(
    path[5] ? (scheduleOf(v).exhibits[Number(path[5])]?.record ?? '') : '',
  )
  const [description, write] = useState('')
  const [ok, tick] = useState(false)
  const { pending, feedback, save } = useChange(props, !!description || ok)
  const item = exhibit(d, file)
  const prior = v.shown.find((x) => x.record === file)
  const planned = scheduleOf(v).exhibits.find((x) => x.record === file)
  const can = mayHost(v, auth.actor.id, auth.roles.includes('lead'))
  const to = inspection(p, v.id)
  return (
    <>
      <Trail p={p} title="Evidence for the panel" back={to} from="Inspection" />
      <Select
        label="Approved evidence"
        choices={records(d)}
        value={file}
        placeholder="Choose a filed record or supplement"
        set={(s) => {
          tick(false)
          select(s)
        }}
      />
      {planned && <SourceNote title="Panel request" sub={planned.request} />}
      {item?.changed && (
        <Note>
          A newer revision exists. This is the approved {labelAt(item.proof)} preserved for this
          visit.
        </Note>
      )}
      {item && (
        <Inspect
          key={file}
          source={item.proof}
          history
          after={(proof) =>
            proof.sha !== item.proof.sha ? (
              <Note>
                This source no longer matches the recorded revision. Restore the exact copy before
                sharing.
              </Note>
            ) : prior ? (
              <Note icon={Check} tone="qa-ok">
                Shown to the panel · {timestamp(prior.at)}
              </Note>
            ) : v.started && !v.finished && can ? (
              <>
                {!planned && (
                  <Memo
                    label="Additional evidence request"
                    limit={1500}
                    value={description}
                    set={write}
                  />
                )}
                <Tick checked={ok} set={tick}>
                  I showed this exact version to the panel.
                </Tick>
                <Next
                  disabled={pending}
                  onClick={() =>
                    save(
                      () => {
                        ensure(ok, 'Confirm that the panel saw this exact version.')
                        return {
                          action: 'show',
                          record: file,
                          visit: v.id,
                          description,
                          verified: true,
                        }
                      },
                      to,
                      'Evidence shown to the panel recorded.',
                    )
                  }
                >
                  Mark as shown
                </Next>
              </>
            ) : null
          }
        />
      )}
      {feedback}
      <Footer>
        <Btn to={to} className="qa-subtle">
          Back to inspection
        </Btn>
      </Footer>
    </>
  )
}
function Complete(props: Page) {
  const { p, d, v } = props
  const options = d.abet ? ['Await formal report', 'Further evidence requested'] : results
  const [value, choose] = useState('')
  const [notes, write] = useState('')
  const several = p.guide?.process === 'Several visits'
  const [last, mark] = useState(several ? '' : 'yes')
  const { save, feedback, pending } = useChange(props, !!(value || notes || (several && last)))
  const plan = scheduleOf(v)
  return (
    <>
      <CaseHeader p={p} at="Inspection" />
      <Group title="Record inspection">
        <Facts>
          {[
            ['Panel', plan.panel],
            ['Visit', dateRange(plan.start, plan.end)],
          ]}
        </Facts>
      </Group>
      <Select
        label="At the exit meeting"
        placeholder="Choose the panel’s request"
        choices={names(options)}
        value={value}
        set={choose}
      />
      <Memo label="Exit meeting notes" value={notes} set={write} />
      {several && (
        <Select
          label="Visit sequence"
          value={last}
          set={mark}
          placeholder="Confirm what comes next"
          choices={[
            { id: 'no', name: 'Another visit is required' },
            { id: 'yes', name: 'This was the final visit' },
          ]}
        />
      )}
      {value === 'No follow-up required' ? (
        <Note>
          {last === 'yes'
            ? 'You can record the official decision when it arrives.'
            : 'Complete the outstanding visits before recording a decision.'}
        </Note>
      ) : (
        <SourceNote
          icon={ClipboardList}
          title="Inspection notes"
          sub={
            d.abet
              ? 'Record the Draft Statement separately on the date you receive it.'
              : 'Record each finding with its source and deadline in Follow-up.'
          }
        />
      )}
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={inspection(p, v.id)}>
          Back
        </Btn>
        <Next
          icon={Check}
          disabled={pending}
          onClick={() =>
            save(
              () => {
                const entry = results.find((k) => k === value)
                ensure(
                  entry && last && notes.trim().length >= 4,
                  'Record the exit notes, any further action and the visit sequence.',
                )
                return { action: 'finish', visit: v.id, result: entry, notes, last: last === 'yes' }
              },
              value === 'Further evidence requested'
                ? follow(p, 'report/' + v.id)
                : inspection(p, v.id),
              'Inspection completed. Panel access has ended.',
            )
          }
        >
          Complete inspection
        </Next>
      </Footer>
    </>
  )
}
function Log({ v, d }: Page) {
  return (
    <Group title="Evidence shown">
      {!v.shown.length && <Note>No exhibits recorded for this visit.</Note>}
      {v.shown.map((x) => (
        <Evidence
          key={x.record}
          source={x.proof}
          title={exhibit(d, x.record)?.title ?? 'Approved record'}
          sub={[timestamp(x.at), d.hosts.find((h) => h.id === x.by)?.name, x.description]
            .filter(Boolean)
            .join(' · ')}
        />
      ))}
    </Group>
  )
}
function VisitSummary(props: Page) {
  const { v, d, p } = props
  const { auth } = useDesk()
  const plan = scheduleOf(v)
  const { save, pending, feedback } = useChange(props)
  const now = today(auth.site?.zone ?? 'UTC')
  const lead = auth.roles.includes('lead')
  const can = mayHost(v, auth.actor.id, lead)
  const started = !!v.started
  const link = inspection(p, v.id)
  const person = d.hosts.find((x) => x.id === plan.host)
  const history = link + '/history'
  const files = link + '/evidence'
  const [attending, setAttending] = useState<{ index: number; checked: boolean }>()
  const missing =
    plan.plan.filter((_, i) => !v.attendance[i]).length +
    plan.exhibits.filter((x) => !v.shown.some((s) => s.record === x.record)).length
  const remaining = d.state.visits.find((x) => !x.finished)
  const done = completeVisits(d.state, p.guide?.process ?? 'Visit')
  const step = p.stage === 'Outcome' ? result(p) : follow(p)
  const several = p.guide?.process === 'Several visits'
  if (v.finished)
    return (
      <>
        <CaseHeader p={p} at="Inspection" />
        <Group
          title="Visit completed"
          action={
            <Btn className="qa-lean" to={history}>
              Visit history
            </Btn>
          }
        >
          <Facts>
            {[
              ['Visit', dateRange(plan.start, plan.end)],
              ['Panel', plan.panel],
              ['Finding', v.finished.result],
              ['Exit notes', v.finished.notes],
            ]}
          </Facts>
        </Group>
        <Log {...props} />
        <Card
          title="Supplements"
          sub={unit(d.state.supplements.length, 'accepted supplement')}
          to={inspection(p, 'supplements')}
        />
        <VisitPicker {...props} />
        <Footer>
          {needsReport(d.state, v) ? (
            <Next to={follow(p, 'report/' + v.id)}>Record findings</Next>
          ) : !done ? (
            remaining ? (
              <Next to={inspection(p, remaining.id)}>Next inspection</Next>
            ) : lead ? (
              <Next to={inspection(p, 'schedule')}>Schedule next visit</Next>
            ) : (
              <Note>Academic Planning schedules the next visit.</Note>
            )
          ) : (
            <Next to={step}>Go to {p.stage.toLowerCase()}</Next>
          )}
        </Footer>
      </>
    )
  return (
    <>
      <CaseHeader p={p} at="Inspection" />
      <Group
        title={dateRange(plan.start, plan.end)}
        action={
          !started && lead ? (
            <Btn className="qa-subtle" to={link + '/schedule'}>
              <CalendarDays />
              Change date
            </Btn>
          ) : (
            <span className="qa-micro">{plan.panel}</span>
          )
        }
      >
        {plan.plan.map((item, i) => {
          const Icon = [Users, MessagesSquare, Landmark][i % 3]
          const key = JSON.stringify(item)
          const body = (
            <Pair
              key={key}
              title={item.title}
              sub={[plan.start !== plan.end ? date(item.date) : '', item.time, item.venue]
                .filter(Boolean)
                .join(' · ')}
            />
          )
          return started ? (
            <label className="qa-attend" key={key}>
              <input
                type="checkbox"
                disabled={!can || pending || item.date > now}
                checked={pending && attending?.index === i ? attending.checked : !!v.attendance[i]}
                aria-busy={pending && attending?.index === i}
                onChange={(e) => {
                  const attended = e.target.checked
                  setAttending({ index: i, checked: attended })
                  save(
                    () => ({ action: 'attend', visit: v.id, index: i, attended }),
                    link,
                    attended ? 'Activity completed.' : 'Activity reopened.',
                  )
                }}
              />
              {body}
            </label>
          ) : (
            <div key={key} className="qa-scheduleline">
              <Icon />
              {body}
            </div>
          )
        })}
      </Group>
      {started ? (
        <Group title="Panel request">
          {plan.exhibits.map((item, i) => {
            const shown = v.shown.some((x) => x.record === item.record)
            const doc = exhibit(d, item.record)
            return (
              <Card
                key={item.record}
                title={item.request}
                sub={
                  shown ? 'Shown to the panel' : doc ? exhibitName(doc) : 'Restore record access'
                }
                to={files + '/' + i}
                right={shown ? <Badge tone="ok">Shown</Badge> : undefined}
              />
            )
          })}
          <Btn className="qa-lean" to={files}>
            Open approved evidence
          </Btn>
        </Group>
      ) : (
        <Group title="Visit documents">
          <Card
            icon={<BoxIcon icon={FolderClosed} />}
            title="Approved evidence"
            sub={unit(d.exhibits.length, 'approved record')}
            to={files}
          />
        </Group>
      )}
      <div className="ky-options">
        <Btn className="qa-lean" to={history}>
          Visit history
        </Btn>
        <Btn className="qa-lean" to={inspection(p, 'supplements')}>
          Supplements
        </Btn>
        {lead && (
          <Btn className="qa-lean" to={link + '/share'}>
            Panel access
          </Btn>
        )}
        {lead && several && !started && (
          <Btn className="qa-lean" to={inspection(p, 'schedule')}>
            Schedule another visit
          </Btn>
        )}
      </div>
      {d.state.visits.length > 1 && <VisitPicker {...props} />}
      {feedback}
      {!can ? (
        <Note>
          Ask {person?.name ?? 'the visit host'} or Academic Planning to update this inspection.
        </Note>
      ) : started ? (
        <>
          <Footer>
            <span className="qa-micro">
              {missing ? unit(missing, 'item') + ' left' : 'Visit checklist complete'}
            </span>
            <Next to={link + '/finish'} disabled={!!missing || pending}>
              Record findings
            </Next>
          </Footer>
        </>
      ) : (
        <>
          <Footer>
            {person ? (
              <Who actor={person} job="Visit host" />
            ) : (
              <span className="qa-micro">Ask Academic Planning to update the host.</span>
            )}
            <Next
              disabled={pending || now < plan.start}
              onClick={() =>
                save(() => ({ action: 'begin', visit: v.id }), link, 'Inspection started.')
              }
            >
              Start inspection
            </Next>
          </Footer>
          {now < plan.start && (
            <Note>
              Inspection can start on {date(plan.start)} in {auth.site?.zone}.
            </Note>
          )}
        </>
      )}
    </>
  )
}
function VisitPicker({ v, p, d }: Page) {
  if (d.state.visits.length < 2) return null
  return (
    <Group title="Other inspections">
      {d.state.visits
        .filter((x) => x.id !== v.id)
        .map((x) => {
          const plan = scheduleOf(x)
          return (
            <Card
              key={x.id}
              to={inspection(p, x.id)}
              title={plan.panel + ' · ' + date(plan.start)}
              sub={
                plan.mode +
                ' · ' +
                (x.finished ? 'Completed' : x.started ? 'In progress' : 'Scheduled')
              }
            />
          )
        })}
    </Group>
  )
}
function VisitHistory(props: Page) {
  const { p, v, d } = props
  return (
    <>
      <Trail p={p} title="Visit history" back={inspection(p, v.id)} from="Inspection" />
      {[...v.plans].reverse().map((s, i) => (
        <Group title={(i ? 'Earlier plan' : 'Confirmed plan') + ' · ' + timestamp(s.at)} key={s.at}>
          <Facts>
            {[
              ['Date', dateRange(s.start, s.end)],
              ['Panel', s.panel],
              ['Host', d.hosts.find((h) => h.id === s.host)?.name ?? 'Former member'],
              [
                'Meetings',
                s.plan
                  .map((m) => [m.title, m.date, m.time, m.venue].filter(Boolean).join(' · '))
                  .join(' / '),
              ],
              ['Reason', s.reason || 'Initial schedule'],
            ]}
          </Facts>
          <ReferenceRow title="Confirmed notice" reference={s.notice} />
        </Group>
      ))}
      {v.started && <Log {...props} />}
      {v.grants.length > 0 && (
        <Group title="Panel access">
          {v.grants.map((g) => (
            <Card
              key={g.id}
              title={d.guests.find((x) => x.id === g.guest)?.name ?? 'Panel member'}
              sub={
                unit(g.records.length, 'file') +
                ' · ' +
                dateRange(g.from, g.until) +
                (g.revoked ? ' · Revoked ' + timestamp(g.revoked.at) : '')
              }
            />
          ))}
        </Group>
      )}
      <Footer>
        <Next to={inspection(p, v.id)}>Done</Next>
      </Footer>
    </>
  )
}
export function Inspections(props: Case) {
  const { p, d } = props
  const { auth, path } = useDesk()
  const lead = auth.roles.includes('lead')
  const id = path[3],
    page = path[4]
  const all = d.state.visits
  const v = all.find((x) => x.id === id) ?? all.find((x) => !x.finished) ?? all.at(-1)
  if (id === 'supplements') return <Supplements {...props} />
  if (p.guide?.process === 'Decision only')
    return (
      <>
        <CaseHeader p={p} at="Inspection" />
        <Note>The confirmed instructions do not require inspection.</Note>
        <Next to={result(p)}>Go to outcome</Next>
      </>
    )
  if ((!v || id === 'schedule') && lead && !completeVisits(d.state, p.guide?.process ?? 'Visit'))
    return <Schedule {...props} />
  if (!v)
    return (
      <>
        <CaseHeader p={p} at="Inspection" />
        <Note>Academic Planning schedules the inspection from the panel’s notice.</Note>
        <Btn to={filed(p)}>View submission</Btn>
      </>
    )
  if (id && id !== v.id)
    return (
      <>
        <CaseHeader p={p} at="Inspection" />
        <Note>This inspection is unavailable.</Note>
        <Btn to={inspection(p)}>View inspections</Btn>
      </>
    )
  const input = { ...props, v }
  if (page === 'history') return <VisitHistory {...input} />
  if (page === 'evidence') return <Showing {...input} />
  if (page === 'schedule' && lead && !v.started) return <Schedule {...props} visit={v} />
  if (page === 'share' && lead && !v.finished) return <Share {...input} />
  if (page === 'finish' && v.started && !v.finished && mayHost(v, auth.actor.id, lead))
    return <Complete {...input} />
  return <VisitSummary {...input} />
}
