import { FilePlus2, History, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { templateFor } from '../forms/templates'
import { reviewPath } from '../shared/review'
import { baseRef, labelAt, type RecordInfo, revKey } from '../shared/source'
import { type PacketInfo, type SourceChoice, submissionPath } from '../shared/submission'
import { call, external, Feedback, Loading, useAction, useDesk, useLoad } from './client'
import { Facts } from './evidence'
import { editable, editPacket, type Flow, Group, Trail, timestamp } from './packet'
import { Btn, Card, Footer, Input, Next, Note } from './parts'
import { unit } from './planning'
import { Inspect, Memo, Selected } from './records'

const scopeLabel = {
  original: 'Blank template',
  rule: 'Checklist',
  extra: 'Supporting evidence',
  notice: 'Instructions',
  exception: 'Exception',
  authority: 'Standard',
  baseline: 'Basis of review',
}
export function EvidenceSource({ item }: { item: SourceChoice }) {
  const [open, toggle] = useState(false)
  return (
    <>
      <Card
        onClick={() => toggle(!open)}
        title={item.record.title}
        sub={[
          labelAt(item.proof),
          ...item.labels.slice(0, 2),
          item.labels.length > 2 ? 'and ' + (item.labels.length - 2) + ' more' : '',
          item.changed ? 'New version available' : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      />
      {open && <Inspect source={item.proof} history close={() => toggle(false)} />}
    </>
  )
}
export function Supporting({ p, reload }: { p: PacketInfo; reload: () => void }) {
  const { auth, go, path, notify } = useDesk()
  const original = path[2] === 'template'
  const t = templateFor(p.template)
  const back = submissionPath(p.id) + '/sources'
  const [item, pick] = useState<RecordInfo>()
  const [reason, set] = useState('')
  const { error, pending, run } = useAction()
  const can = editable(p) && auth.roles.includes('reviewer')
  const heading = original
    ? 'Connect the blank ' + (t?.official?.type === 'docx' ? 'questionnaire' : 'form')
    : 'Add supporting record'
  return (
    <>
      <Trail p={p} title={heading} from="Approved evidence" back={back} />
      {original && t?.official ? (
        <>
          <Card
            title={t.title}
            sub={t.code + ' · Original ' + t.official.type.toUpperCase()}
            onClick={() => void external(t.official?.url ?? '')}
          />
          <Note icon={ShieldCheck}>
            Choose the unchanged original from the source above. Kyoo checks the complete file
            against the approved edition before using it.
          </Note>
        </>
      ) : (
        <Note>
          Check the record and its revision before approval. Only documents selected for the
          confirmed channel leave the workspace.
        </Note>
      )}
      {can ? (
        <>
          <Selected
            label={original ? 'Original document' : 'Source record'}
            value={item}
            set={pick}
            confluenceOnly
          />
          <Memo
            label={
              original ? 'How did you confirm this edition?' : 'Why is this record appropriate?'
            }
            value={reason}
            set={set}
          />
          <Feedback error={error} pending={pending} />
          <Footer>
            <Btn to={back} className="qa-subtle">
              Cancel
            </Btn>
            <Next
              disabled={!item || pending || reason.trim().length < 4}
              onClick={() =>
                void run(async () => {
                  if (!item) return
                  await call('addSupport', {
                    ...editPacket(p),
                    source: baseRef(item.ref),
                    reason,
                    original,
                  })
                  go(original ? submissionPath(p.id) : back)
                  reload()
                  notify(original ? 'Original verified.' : 'Supporting evidence approved.')
                })
              }
            >
              {original ? 'Verify original' : 'Approve record'}
            </Next>
          </Footer>
        </>
      ) : (
        <Note>An academic reviewer can add records while the copy is open.</Note>
      )}
    </>
  )
}
export function Materials({ p, reload }: Flow) {
  const { auth } = useDesk()
  const [filter, set] = useState('')
  const [remove, choose] = useState<SourceChoice | number>()
  const { run, error, pending } = useAction()
  const can = editable(p) && auth.roles.includes('reviewer')
  const here = submissionPath(p.id)
  const groups = (Object.keys(scopeLabel) as SourceChoice['scope'][])
    .map((scope) => ({
      scope,
      docs: p.available.filter(
        (s) =>
          s.scope === scope &&
          [s.record.title, ...s.labels]
            .join(' ')
            .toLowerCase()
            .includes(filter.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.docs.length)
  return (
    <>
      <Trail
        p={p}
        title="Approved evidence"
        sub={unit(p.available.length, 'record') + ' · Checklist v' + p.number}
        action={
          can ? (
            <Btn className="qa-subtle" to={here + '/support'}>
              <FilePlus2 />
              Add record
            </Btn>
          ) : null
        }
      />
      {p.hidden > 0 && (
        <Note icon={LockKeyhole}>
          Some records are inaccessible. Restore source access or request a replacement through the
          checklist.
        </Note>
      )}
      {can &&
        p.unavailableExtras.map((i, j) => (
          <Card
            key={i}
            title={'Unavailable supporting record ' + (j + 1)}
            sub="Remove this reference to add a replacement"
            onClick={() => choose(i)}
          />
        ))}
      {remove !== undefined && (
        <div className="ky-stack">
          <Note>
            Remove {typeof remove === 'number' ? 'this unavailable record' : remove.record.title}{' '}
            from this working copy? Linked answers will need review. Earlier versions are preserved.
          </Note>
          <Footer>
            <Btn onClick={() => choose(undefined)} disabled={pending}>
              Cancel
            </Btn>
            <Btn
              onClick={() =>
                void run(async () => {
                  await call('removeSupport', {
                    ...editPacket(p),
                    source: typeof remove === 'number' ? remove : baseRef(remove.proof),
                  })
                  reload()
                })
              }
              disabled={pending}
            >
              Remove reference
            </Btn>
          </Footer>
          <Feedback error={error} pending={pending} />
        </div>
      )}
      {p.available.length > 8 && (
        <Input label="Find a source" type="search" value={filter} set={set} />
      )}
      {groups.map(({ scope, docs }) => (
        <Group
          key={scope}
          title={scopeLabel[scope]}
          action={
            scope === 'original' && can ? (
              <Btn className="qa-lean" to={here + '/template'}>
                Replace
              </Btn>
            ) : null
          }
        >
          {docs.map((item) => (
            <div key={revKey(item.proof)}>
              <EvidenceSource item={item} />
              {can && scope === 'extra' && (
                <Btn
                  className="qa-lean"
                  onClick={() => {
                    choose(item)
                    document.querySelector('main')?.scrollIntoView()
                  }}
                >
                  Remove reference
                </Btn>
              )}
            </div>
          ))}
        </Group>
      ))}
      {!groups.length && filter && (
        <Note>No record matches that search. Try another title or checklist item.</Note>
      )}
      <Footer>
        <Btn className="qa-subtle" to={reviewPath(p.id)}>
          Checklist
        </Btn>
        <Btn to={here + '/submission'}>Done</Btn>
      </Footer>
    </>
  )
}
export function PacketLog({ p }: { p: PacketInfo }) {
  const [before, page] = useState<number>()
  const list = useLoad(() => call('packetHistory', { id: p.id, before }), p.id + '/' + before)
  const t = templateFor(p.template)
  return (
    <>
      <Trail p={p} title="Review history" />
      <Group title="Source records">
        <Facts>
          {[
            ['Template', t?.title ?? 'Evidence index · no verified form mapping'],
            [
              'Evidence',
              'Checklist v' + p.number + ' · ' + unit(p.available.length, 'source record'),
            ],
            ['Frozen', timestamp(p.frozenAt)],
            ['Copy', p.state],
            [
              'Changes',
              p.changed ? unit(p.changed, 'new revision') : 'No newer revisions detected',
            ],
          ]}
        </Facts>
      </Group>
      <Group
        title="Review history"
        action={
          before ? (
            <Btn onClick={() => page(undefined)} className="qa-lean">
              Latest
            </Btn>
          ) : undefined
        }
      >
        {list.data ? (
          list.data.map((x) => (
            <Card
              key={x.version}
              title={x.action}
              sub={x.by + ' · ' + timestamp(x.at) + ' · v' + x.version}
              icon={<History />}
            />
          ))
        ) : (
          <Loading state={list} />
        )}
        {list.data?.length === 100 && (
          <Btn onClick={() => page(list.data?.at(-1)?.version)}>Earlier changes</Btn>
        )}
      </Group>
      <Note icon={LockKeyhole}>
        This record stays with Academic Planning. Open an answer to compare its previous values and
        sources.
      </Note>
      <Footer>
        <Btn to={reviewPath(p.id) + '/versions'} className="qa-subtle">
          Checklist versions
        </Btn>
        <Btn to={submissionPath(p.id) + '/submission'}>Done</Btn>
      </Footer>
    </>
  )
}
