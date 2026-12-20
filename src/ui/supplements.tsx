import { Plus } from 'lucide-react'
import { useState } from 'react'
import { today } from '../shared/access'
import { ensure } from '../shared/errors'
import { baseRef, labelAt, type RecordInfo, revKey } from '../shared/source'
import {
  type Case,
  Evidence,
  exhibit,
  inspection,
  ReferenceRow,
  records,
  useChange,
  useCitation,
} from './case'
import { useDesk } from './client'
import { useReviewList } from './dashboard'
import { Group, Trail } from './packet'
import { Btn, Card, date, Footer, Input, Next, Note, Select } from './parts'
import { Inspect, Memo, Selected } from './records'

function SupplementForm(props: Case) {
  const { p, d } = props
  const { auth, path } = useDesk()
  const [forRecord, link] = useState(
    d.exhibits.find((x) => x.changed && x.proof.id === path[5])?.proof,
  )
  const old = forRecord && exhibit(d, revKey(forRecord))
  const [rule, choose] = useState(old?.rule ?? (d.rules.length === 1 ? d.rules[0].id : ''))
  const [source, pick] = useState<RecordInfo | undefined>(old?.latest)
  const [accepted, set] = useState('')
  const [reason, write] = useState('')
  const [review, cite] = useState('')
  const approval = useCitation()
  const { all, links } = useReviewList()
  const { pending, feedback, save, reset } = useChange(
    props,
    !!(reason || source || accepted || review || approval.dirty),
  )
  const to = inspection(p, 'supplements')
  return (
    <>
      <Trail p={p} title="Record supplement" back={to} from="Supplements" />
      <Note>
        The original stays locked. Record a separate copy only when the body has accepted this
        additional material.
      </Note>
      <div className="ky-stack" onChange={reset}>
        <Select
          label="Affected criterion"
          choices={d.rules}
          placeholder="Choose a criterion"
          value={rule}
          set={choose}
        />
        <Select
          label="Related filed record"
          choices={records(d)}
          placeholder="Additional material"
          value={forRecord ? revKey(forRecord) : ''}
          set={(id) => {
            const x = exhibit(d, id)
            link(x?.proof)
            pick(x?.latest)
            cite('')
            if (x?.rule) choose(x.rule)
          }}
        />
        {old && <Evidence source={old.proof} title="Open original" sub={old.title} />}
        <Selected
          label="Supplement"
          confluenceOnly
          value={source}
          set={(x) => {
            pick(x)
            cite('')
          }}
        />
        <Select
          label="Approved in another review"
          value={review}
          placeholder="Check as reviewer here"
          choices={all
            .filter((x) => x.id !== p.id && x.count > 0)
            .map((x) => ({
              id: x.id,
              name: [x.name, x.code, x.cycle, x.newer ? 'Earlier review' : '']
                .filter(Boolean)
                .join(' · '),
            }))}
          set={cite}
        />
        {links}
        {p.separate && (
          <span className="qa-micro">
            If you supplied the file, use a version already approved on a checklist or ask another
            reviewer to check it.
          </span>
        )}
        <Memo label="Reason for supplement" value={reason} set={write} />
        <Input
          label="Accepted on"
          type="date"
          min={p.receipt?.date}
          max={today(auth.site?.zone ?? 'UTC')}
          value={accepted}
          set={set}
        />
        {approval.fields('Confirmation of acceptance')}
      </div>
      {feedback}
      <Footer>
        <Btn className="qa-subtle" to={to}>
          Cancel
        </Btn>
        <Next
          disabled={pending}
          onClick={() =>
            save(
              () => {
                ensure(
                  source?.ref.kind === 'file' && rule && accepted && reason.trim().length >= 4,
                  'Choose the criterion, supplement, reason and date it was accepted.',
                )
                return {
                  action: 'supplement',
                  rule,
                  date: accepted,
                  source: baseRef(source.ref),
                  reason,
                  accepted: approval.value(),
                  review: review || undefined,
                  forRecord: forRecord ? revKey(forRecord) : undefined,
                }
              },
              to,
              'Supplement recorded. The filed version is unchanged.',
            )
          }
        >
          Save supplement
        </Next>
      </Footer>
    </>
  )
}
export function Supplements(props: Case) {
  const { p, d } = props
  const { auth, path } = useDesk()
  const allowed = auth.roles.includes('reviewer')
  const [open, show] = useState('')
  const set = d.state.supplements
  const changes = d.exhibits.filter(
    (x) =>
      x.changed &&
      x.latest &&
      !set.some((s) => revKey(s.proof) === revKey(x.latest?.ref ?? x.proof)),
  )
  const add = inspection(p, 'supplements/add')
  if (path[4] === 'add' && allowed) return <SupplementForm {...props} />
  return (
    <>
      <Trail p={p} title="Supplements" back={inspection(p)} from="Inspection" />
      {changes.length > 0 && (
        <Group title="Changes since filing">
          {changes.map((x) => (
            <div key={revKey(x.proof)}>
              <Card
                title={x.title}
                sub={
                  labelAt(x.proof) +
                  ' filed · ' +
                  (x.latest ? labelAt(x.latest.ref) : 'New version') +
                  ' available'
                }
                onClick={() => show(open === revKey(x.proof) ? '' : revKey(x.proof))}
              />
              {open === revKey(x.proof) && x.latest && (
                <>
                  <Evidence source={x.proof} title="Filed version" />
                  <Inspect source={x.latest.ref} />
                  {allowed && <Btn to={add + '/' + x.proof.id}>Record accepted supplement</Btn>}
                </>
              )}
            </div>
          ))}
        </Group>
      )}
      {set.map((x) => (
        <Group key={x.id} title={'Accepted ' + date(x.date)}>
          <Evidence
            source={x.proof}
            title={exhibit(d, revKey(x.proof))?.title ?? 'Supplement'}
            sub={x.reason}
          />
          <ReferenceRow reference={x.accepted} title="Confirmation of acceptance" />
          {x.forRecord && (
            <Card
              title="Filed record"
              sub={exhibit(d, x.forRecord)?.title}
              to={'submissions/' + p.id + '/sources'}
            />
          )}
        </Group>
      ))}
      {!set.length && (
        <Note>No supplements recorded. A changed source does not update the filed version.</Note>
      )}
      <Footer>
        <Btn to={inspection(p)} className="qa-subtle">
          Back to inspection
        </Btn>
        {allowed && (
          <Next icon={Plus} to={add}>
            Add supplement
          </Next>
        )}
      </Footer>
    </>
  )
}
