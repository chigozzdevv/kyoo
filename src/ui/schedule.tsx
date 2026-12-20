import { CalendarPlus, Plus } from 'lucide-react'
import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import { type Appointment, modes, scheduleOf, type Visit } from '../shared/follow'
import { revKey } from '../shared/source'
import {
  type Case,
  filed,
  inspection,
  names,
  records,
  removeAt,
  replaceAt,
  useChange,
  useCitation,
} from './case'
import { useDesk } from './client'
import { CaseHeader, Group, Trail } from './packet'
import { Btn, date, Footer, Input, Next, Note, Section, Select, Tick } from './parts'
import { Memo } from './records'

type Meeting = Appointment['plan'][number]
type Request = Appointment['exhibits'][number]
const blank = (date: string): Meeting => ({ title: '', date, venue: '' })
export function Schedule(props: Case & { visit?: Visit }) {
  const { p, d, visit: v } = props
  const multi = p.guide?.process === 'Several visits'
  const previous = v && scheduleOf(v)
  const [start, from] = useState(previous?.start ?? '')
  const [end, until] = useState(previous?.end ?? '')
  const [panel, name] = useState(previous?.panel ?? '')
  const [mode, choose] = useState<Appointment['mode']>(
    previous?.mode ?? modes.find((x) => x === p.guide?.process) ?? 'Visit',
  )
  const [host, assign] = useState(previous?.host ?? (d.hosts.length === 1 ? d.hosts[0].id : ''))
  const [plan, setPlan] = useState<Meeting[]>(previous?.plan ?? [blank('')])
  const [exhibits, ask] = useState<Request[]>(previous?.exhibits ?? [])
  const [reason, explain] = useState('')
  const [dirty, edit] = useState(false)
  const note = useCitation()
  const { pending, feedback, save, reset } = useChange(props, dirty || note.dirty)
  const back = v || d.state.visits.length ? inspection(p, v?.id) : filed(p)
  const update = (index: number, data: Partial<Meeting>) => setPlan(replaceAt(plan, index, data))
  const requests = records(d)
  const changeStart = (newDate: string) => {
    if (!end || end === start || end < newDate) until(newDate)
    setPlan(plan.map((row) => (!row.date || row.date === start ? { ...row, date: newDate } : row)))
    from(newDate)
  }
  function submit() {
    save(
      () => {
        ensure(start && end >= start, 'Enter the confirmed visit dates.')
        ensure(panel.trim() && host, 'Name the panel and choose a visit host.')
        ensure(
          plan.every((a) => a.title.trim() && a.venue.trim() && a.date),
          'Give each activity a date, a name and a venue or meeting location.',
        )
        ensure(
          exhibits.every((x) => x.request.trim() && x.record),
          'Choose one approved record for each panel request.',
        )
        return {
          action: 'schedule',
          plan: { start, end, mode, panel, host, plan, exhibits },
          notice: note.value(),
          visit: v?.id,
          reason,
        }
      },
      (r) => inspection(p, r.visit),
      v ? 'Schedule updated. Check any previous panel access.' : 'Inspection scheduled.',
    )
  }
  return (
    <>
      <CaseHeader p={p} at="Inspection" />
      <div
        className="ky-stack"
        onChange={() => {
          edit(true)
          reset()
        }}
      >
        <Group title="Schedule inspection">
          <div className="ky-stack">
            {multi ? (
              <Select
                label="Review type"
                choices={names(modes)}
                value={mode}
                set={(v) => choose(v as Appointment['mode'])}
              />
            ) : (
              <span className="qa-hint">{mode}</span>
            )}
            <div className="qa-casefields">
              <Input label="Panel" value={panel} set={name} />
              <Select
                label="Host"
                value={host}
                choices={d.hosts}
                placeholder="Choose a host"
                set={assign}
              />
            </div>
          </div>
        </Group>
        <div className="qa-casefields qa-even">
          <Input
            type="date"
            label="Visit starts"
            value={start}
            min={p.receipt?.date}
            set={changeStart}
          />
          <Input
            type="date"
            label="Visit ends"
            value={end}
            min={start || p.receipt?.date}
            set={until}
          />
        </div>
        <Group title="Meeting plan">
          {plan.map((m, i) => (
            <div className="ky-stack ky-batchrow" key={'activity-' + i.toString()}>
              <Input
                label={'Activity ' + (i + 1)}
                value={m.title}
                set={(title) => update(i, { title })}
              />
              <div className="qa-casefields qa-even">
                <Input
                  label={'Day ' + (i + 1)}
                  type="date"
                  min={start}
                  max={end}
                  value={m.date}
                  set={(date) => update(i, { date })}
                />
                <Input
                  label={'Time ' + (i + 1) + ' · optional'}
                  type="time"
                  value={m.time ?? ''}
                  set={(time) => update(i, { time: time || undefined })}
                />
              </div>
              <Input
                label={'Venue or meeting location ' + (i + 1)}
                value={m.venue}
                set={(venue) => update(i, { venue })}
              />
              {plan.length > 1 && (
                <Btn
                  className="qa-lean"
                  onClick={() => {
                    edit(true)
                    setPlan(removeAt(plan, i))
                  }}
                >
                  Remove activity {i + 1}
                </Btn>
              )}
            </div>
          ))}
          <Btn
            className="qa-lean"
            onClick={() => {
              edit(true)
              setPlan([...plan, blank(start)])
            }}
          >
            <Plus />
            Add activity
          </Btn>
        </Group>
        <Group title="Panel requests">
          {exhibits.map((e, i) => (
            <div className="ky-stack ky-batchrow" key={'exhibit-' + i.toString()}>
              <Input
                label={'Evidence request ' + (i + 1)}
                value={e.request}
                set={(request) => ask(replaceAt(exhibits, i, { request }))}
              />
              <Select
                label={'Approved evidence ' + (i + 1)}
                choices={requests}
                value={e.record}
                placeholder="Choose a version"
                set={(record) => ask(replaceAt(exhibits, i, { record }))}
              />
              <Btn
                className="qa-lean"
                onClick={() => {
                  edit(true)
                  ask(removeAt(exhibits, i))
                }}
              >
                Remove request {i + 1}
              </Btn>
            </div>
          ))}
          <Btn
            className="qa-lean"
            disabled={!requests.length}
            onClick={() => {
              edit(true)
              ask([...exhibits, { request: '', record: '' }])
            }}
          >
            <Plus />
            Add evidence request
          </Btn>
        </Group>
        {note.fields(v ? 'Updated notice' : 'Visit confirmation')}
        {v && (
          <>
            <Memo label="Reason for change" limit={1500} value={reason} set={explain} />
            {v.grants.some((g) => !g.revoked) && (
              <Note>
                Saving a new plan will end existing panel access. Authorise the new dates
                separately.
              </Note>
            )}
          </>
        )}
      </div>
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={back}>
          Cancel
        </Btn>
        <span className="qa-micro">Use the date confirmed by the panel.</span>
        <Next disabled={pending} icon={CalendarPlus} onClick={submit}>
          {v ? 'Save date' : 'Schedule visit'}
        </Next>
      </Footer>
    </>
  )
}
export function Share(props: Case & { v: Visit }) {
  const { p, d, v } = props
  const { auth } = useDesk()
  const plan = scheduleOf(v)
  const [guest, choose] = useState('')
  const [selected, pick] = useState<string[]>([])
  const [from, start] = useState(plan.start)
  const [until, end] = useState(plan.end)
  const [reason, write] = useState('')
  const [ok, tick] = useState(false)
  const [dirty, edit] = useState(false)
  const { pending, feedback, save, reset } = useChange(props, dirty)
  const back = inspection(p, v.id)
  const allowed = d.exhibits.filter((x) => x.proof.kind === 'file')
  const now = today(auth.site?.zone ?? 'UTC')
  const active = v.grants.filter((g) => !g.revoked && g.until >= now)
  const current = guest && active.filter((g) => g.guest === guest)
  const [query, find] = useState('')
  const files = allowed.filter((x) => x.title.toLowerCase().includes(query.toLowerCase()))
  return (
    <>
      <Trail p={p} title="Panel access" from="Inspection" back={back} />
      <Note>
        Share individual approved files with a named panel member. The visit must be in progress and
        the guest must already have Confluence permission. Previously downloaded copies remain with
        the guest.
      </Note>
      {active.length > 0 && (
        <Group title="Current permissions">
          {active.map((g) => (
            <div key={g.id} className="ky-space">
              <span>
                {d.guests.find((x) => x.id === g.guest)?.name ?? 'Panel member'} ·{' '}
                {g.records.length} · {date(g.from)} – {date(g.until)}
              </span>
              <Btn
                disabled={pending}
                onClick={() =>
                  save(
                    () => ({ action: 'revoke', visit: v.id, grant: g.id }),
                    back,
                    'Panel access revoked.',
                  )
                }
              >
                Revoke access
              </Btn>
            </div>
          ))}
        </Group>
      )}
      {!d.guests.length ? (
        <Note>
          Ask the site administrator to assign the Visiting panel role in University setup.
        </Note>
      ) : now > plan.end ? (
        <Note>The access window for this visit has ended.</Note>
      ) : (
        <div
          className="ky-stack"
          onChange={() => {
            edit(true)
            reset()
          }}
        >
          <Select
            label="Visiting panel member"
            placeholder="Choose a guest"
            value={guest}
            set={(v) => {
              choose(v)
              tick(false)
            }}
            choices={d.guests}
          />
          <div className="qa-casefields qa-even">
            <Input
              label="From"
              type="date"
              min={plan.start}
              max={plan.end}
              value={from}
              set={start}
            />
            <Input label="Through" type="date" min={from} max={plan.end} value={until} set={end} />
          </div>
          <Section action={<span className="qa-micro">{selected.length} selected</span>}>
            Approved material
          </Section>
          {allowed.length > 8 && <Input label="Find a file" value={query} set={find} />}
          {files.map((x) => {
            const key = revKey(x.proof)
            const already =
              !!current &&
              current.some((g) => g.records.includes(key) && from <= g.until && until >= g.from)
            return (
              <Tick
                key={key}
                disabled={already}
                checked={already || selected.includes(key)}
                set={(s) => {
                  pick(s ? [...selected, key] : selected.filter((r) => r !== key))
                  tick(false)
                }}
              >
                {x.title} · v{x.proof.version}
                {already ? ' · Access granted' : ''}
              </Tick>
            )
          })}
          <Memo label="University authorisation" value={reason} set={write} />
          <Tick checked={ok} set={tick}>
            The university approved this recipient, these versions and the access period.
          </Tick>
        </div>
      )}
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={back}>
          Back
        </Btn>
        {d.guests.length > 0 && now <= plan.end && (
          <Next
            disabled={pending}
            onClick={() =>
              save(
                () => {
                  ensure(
                    ok && guest && selected.length && reason.trim().length >= 4,
                    'Select a guest and approved versions, then record the authorisation.',
                  )
                  return {
                    action: 'share',
                    visit: v.id,
                    guest,
                    from,
                    until,
                    records: selected,
                    reason,
                    confirmed: true,
                  }
                },
                back,
                'Panel access recorded for this visit.',
              )
            }
          >
            Grant access
          </Next>
        )}
      </Footer>
    </>
  )
}
