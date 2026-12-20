import { CalendarDays, Clock3, Plus } from 'lucide-react'
import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import { addDays, type Concern, needsReport, reportKinds, scheduleOf } from '../shared/follow'
import { type Case, follow, names, removeAt, replaceAt, useChange, useCitation } from './case'
import { useDesk } from './client'
import { Group, SourceNote, Trail } from './packet'
import { Btn, date, Footer, Input, Next, Note, Select, Tick } from './parts'
import { Memo, uuid } from './records'

type Row = Concern & { id: string }
const empty = (rule: string): Row => ({
  id: uuid(),
  rule,
  concern: '',
  requested: '',
  deadline: '',
  excerpt: '',
  location: '',
  part: 1,
})
export function ReportForm(props: Case) {
  const { d, p } = props
  const { path, auth } = useDesk()
  const list = d.state.visits.filter((v) => v.finished)
  const first =
    list.find((v) => v.id === path[4]) ??
    list.find((v) => needsReport(d.state, v)) ??
    (list.length === 1 ? list[0] : undefined)
  const [visit, select] = useState(first?.id ?? '')
  const [kind, choose] = useState('')
  const [received, record] = useState('')
  const [complete, confirm] = useState(false)
  const [none, zero] = useState(false)
  const note = useCitation()
  const rule = d.rules.length === 1 ? d.rules[0].id : ''
  const [issues, edit] = useState<Row[]>(() => [empty(rule)])
  const [dirty, change] = useState(false)
  const { save, feedback, pending, reset } = useChange(props, dirty || note.dirty)
  const kinds = reportKinds.filter(
    (x) =>
      (x !== 'Exit meeting' || !!list.length) &&
      (d.abet ? x !== 'Formal report' : x !== 'Draft Statement'),
  )
  const current = list.find((x) => x.id === visit)
  const draft = kind === 'Draft Statement'
  const due = draft && received && received.length === 10 ? addDays(received, 30) : ''
  const finalisable =
    (!d.abet || draft) &&
    !(current?.finished?.result === 'Await formal report' && kind === 'Exit meeting')
  const min = current ? scheduleOf(current).start : p.receipt?.date
  const update = (i: number, values: Partial<Row>) => edit(replaceAt(issues, i, values))
  function submit() {
    save(
      () => {
        const selected = reportKinds.find((x) => x === kind)
        ensure(
          selected && received && (!list.length || visit),
          'Choose the inspection, source type and actual date received.',
        )
        ensure(
          !none || (complete && finalisable),
          'Confirm the complete report before recording no response.',
        )
        const entries = none
          ? []
          : issues.map(({ id: _, ...row }, i) => {
              ensure(
                row.rule &&
                  row.concern.trim().length >= 4 &&
                  row.requested.trim().length >= 4 &&
                  (due || row.deadline),
                'Complete the criterion, concern, requested proof and deadline for finding ' +
                  (i + 1) +
                  '.',
              )
              ensure(
                row.location.trim() && row.excerpt.trim().length >= 4,
                'Cite the source and location of finding ' + (i + 1) + '.',
              )
              return { ...row, deadline: due || row.deadline }
            })
        return {
          action: 'report',
          report: {
            visit: visit || undefined,
            kind: selected,
            received,
            issues: entries,
            source: note.value(),
            complete: complete && finalisable,
          },
        }
      },
      (r) => follow(p, r.finding),
      'Report and response deadlines recorded.',
    )
  }
  return (
    <>
      <Trail p={p} title="Record findings" back={follow(p)} from="Follow-up" />
      <div
        className="ky-stack"
        onChange={() => {
          change(true)
          reset()
        }}
      >
        {!!list.length && (
          <Select
            label="Inspection"
            placeholder="Choose the inspection"
            value={visit}
            choices={list.map((v) => ({
              id: v.id,
              name: date(scheduleOf(v).start) + ' · ' + scheduleOf(v).panel,
            }))}
            set={(id) => {
              select(id)
              confirm(false)
              zero(false)
            }}
          />
        )}
        {current?.finished && (
          <SourceNote
            title="At the exit meeting"
            icon={CalendarDays}
            sub={current.finished.notes}
          />
        )}
        <div className="qa-casefields">
          <Select
            label="Finding source"
            placeholder="Select the source"
            value={kind}
            choices={names(kinds)}
            set={(v) => {
              choose(v)
              confirm(false)
              zero(false)
            }}
          />
          <Input
            label={draft ? 'Draft Statement received' : 'Date received'}
            value={received}
            set={record}
            type="date"
            min={min}
            max={today(auth.site?.zone ?? 'UTC')}
          />
        </div>
        {draft && (
          <Note icon={Clock3}>
            {due
              ? 'The 30-day response period ends ' + date(due) + '.'
              : 'The response period starts when the Draft Statement is received.'}
          </Note>
        )}
        {note.fields('Source document')}
        {finalisable && (
          <Tick
            checked={none}
            set={(s) => {
              zero(s)
              confirm(false)
            }}
          >
            The report requires no response.
          </Tick>
        )}
        {!none &&
          issues.map((x, i) => (
            <Group
              key={x.id}
              title={'Finding ' + (i + 1)}
              action={
                issues.length > 1 && (
                  <Btn className="qa-lean" onClick={() => edit(removeAt(issues, i))}>
                    Remove finding {i + 1}
                  </Btn>
                )
              }
            >
              <div className="ky-stack">
                <Select
                  label={'Affected criterion ' + (i + 1)}
                  choices={d.rules}
                  value={x.rule}
                  placeholder="Select the criterion"
                  set={(rule) => update(i, { rule })}
                />
                <Memo
                  label={'Concern ' + (i + 1)}
                  value={x.concern}
                  set={(concern) => update(i, { concern })}
                />
                <Memo
                  label={'Requested proof ' + (i + 1)}
                  value={x.requested}
                  set={(requested) => update(i, { requested })}
                />
                <Input
                  type="date"
                  min={received}
                  label={'Response deadline ' + (i + 1)}
                  value={draft ? due : x.deadline}
                  disabled={draft}
                  set={(deadline) => update(i, { deadline })}
                />
                {note.excerpt && (
                  <Btn
                    className="qa-lean"
                    onClick={() =>
                      update(i, {
                        location: note.location,
                        part: Number(note.part),
                        excerpt: note.excerpt,
                      })
                    }
                  >
                    Use the cited passage for finding {i + 1}
                  </Btn>
                )}
                <div className="qa-casefields qa-even">
                  <Input
                    type="number"
                    label={'Source page ' + (i + 1)}
                    min={1}
                    value={x.part || ''}
                    set={(s) => update(i, { part: Number(s) })}
                  />
                  <Input
                    label={'Location ' + (i + 1)}
                    value={x.location}
                    set={(location) => update(i, { location })}
                  />
                </div>
                <Memo
                  label={'Source passage ' + (i + 1)}
                  value={x.excerpt}
                  set={(excerpt) => update(i, { excerpt })}
                />
              </div>
            </Group>
          ))}
        {!none && (
          <Btn
            className="qa-lean"
            onClick={() => {
              edit([...issues, empty(rule)])
              confirm(false)
            }}
          >
            <Plus />
            Add finding
          </Btn>
        )}
        {finalisable ? (
          <Tick checked={complete} set={confirm}>
            All findings for this inspection are recorded. No further report is expected.
          </Tick>
        ) : (
          <Note>
            These notes remain separate. Enter the {d.abet ? 'Draft Statement' : 'formal report'}{' '}
            when it arrives.
          </Note>
        )}
      </div>
      {feedback}
      <Footer>
        <Btn to={follow(p)} className="qa-subtle">
          Cancel
        </Btn>
        <Next disabled={pending} onClick={submit}>
          Save findings
        </Next>
      </Footer>
    </>
  )
}
