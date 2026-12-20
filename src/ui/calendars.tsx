import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { canPlan } from '../shared/access'
import { requestPath, reviewPath, rulePath } from '../shared/review'
import { baseRef, labelAt, type Proof, refKey, revKey } from '../shared/source'
import { call, Feedback, Loading, type Output, useAction, useDesk, useLoad } from './client'
import { touch } from './dashboard'
import { Back, Badge, Btn, Card, Note, Pair, Screen, Section, Tick, Title } from './parts'
import { type ReviewView, unit } from './planning'
import { Inspect, Upload } from './records'

type State = Output<'sharedCalendars'>
type Shared = State['uses'][number]
export function CalendarUses({ r, reload }: { r: ReviewView; reload: () => void }) {
  const { auth, notify, go, tick } = useDesk()
  const state = useLoad(
    () => call('sharedCalendars', { id: r.status.id }),
    [r.status.id, r.status.version, tick].join('|'),
  )
  const [more, add] = useState<{ base: State; combined: State }>()
  const [source, inspect] = useState<Proof>()
  const [update, revise] = useState<Shared>()
  const [confirmed, enable] = useState(false)
  const { pending, error, run } = useAction()
  const base = reviewPath(r.status.id)
  const data = more && more.base === state.data ? more.combined : state.data
  if (!data)
    return (
      <Screen>
        <Back to={base}>Checklist</Back>
        <Loading state={state} />
      </Screen>
    )
  const current = r.checks.find((c) => c.rule.method === 'calendar')
  const back = base + '/versions'
  const using = (u: Shared) =>
    data.uses.filter((x) => refKey(x.proof) === refKey(u.proof) && !x.archived)
  const filed = (u: Shared) =>
    data.uses.filter((x) => refKey(x.proof) === refKey(u.proof) && x.archived)
  const targets = new Map<string, Shared>()
  const linkKey = (u: Shared) => u.here + '|' + revKey(u.record.ref)
  for (const u of data.uses) {
    const key = linkKey(u)
    const prior = targets.get(key)
    if (!prior || u.review === r.status.id || (prior.archived && !u.archived)) targets.set(key, u)
  }
  const stateLabel = (u: Shared) =>
    u.filed ? 'Filed' : u.archived ? 'Earlier review' : u.stale ? 'Changed' : 'Accepted'
  const canLink = canPlan(auth.roles) || auth.roles.includes('reviewer')
  const changed = data.uses.filter((u) => u.stale && !u.archived)
  if (source)
    return (
      <Screen>
        <Back onClick={() => inspect(undefined)}>Shared calendars</Back>
        <Inspect history source={source} />
      </Screen>
    )
  if (update)
    return (
      <Screen>
        <Back
          onClick={() => {
            revise(undefined)
            enable(false)
          }}
        >
          Shared calendars
        </Back>
        <Title sub={update.period + ' · ' + labelAt(update.proof)}>Update academic calendar</Title>
        <Note>
          Confluence will retain the earlier revision. Open reviews need a new decision for this
          session. Filed versions stay fixed.
        </Note>
        <Section>Using this calendar</Section>
        {[...using(update), ...filed(update)].map((u) => (
          <Card
            key={u.review + u.item}
            title={u.name}
            sub={u.cycle + ' · ' + (u.archived ? stateLabel(u) : 'Open')}
          />
        ))}
        <Tick checked={confirmed} set={enable}>
          I verified the session and university approval and intend to update this shared source.
        </Tick>
        {confirmed && (
          <Upload
            label="Upload revised calendar"
            write={(file) =>
              call('reviseCalendar', {
                ...touch(r),
                source: baseRef(update.proof),
                file,
                confirmed: true,
              })
            }
            onSelect={() => {
              notify(
                'New revision verified in Confluence. Recheck this session in each open review.',
              )
              reload()
            }}
          />
        )}
      </Screen>
    )
  return (
    <Screen>
      <Back to={back}>Versions</Back>
      <Title sub={r.status.name + ' · ' + r.status.cycle}>Shared academic calendars</Title>
      <Note>
        {changed.length
          ? unit(changed.length, 'decision') +
            ' to recheck. Open the latest source in each affected review.'
          : 'Each programme keeps an independent decision on its calendar.'}{' '}
        Filed copies retain their approved version.
      </Note>
      {!!data.links.length && (
        <section className="qa-stdgroup">
          <Section>Shared requests</Section>
          {data.links.map((l) => (
            <Card
              key={l.item}
              title={l.period}
              sub={
                l.review
                  ? 'Open university request'
                  : 'Ask the coordinator to check the open request.'
              }
              to={l.review && l.work ? requestPath(l.review, l.work) : undefined}
            />
          ))}
        </section>
      )}
      {!data.uses.length && (
        <Note>
          No accessible approvals for these sessions yet. Link an existing calendar on the checklist
          or ask the responsible office.
        </Note>
      )}
      {Array.from(new Set(data.uses.map((u) => u.period))).map((period) => (
        <section className="qa-stdgroup" key={period}>
          <Section>{period}</Section>
          {data.uses
            .filter((u) => u.period === period)
            .map((u) => {
              const here = current?.items.find((i) => i.id === u.here)
              const same = here?.accepted?.matches.includes(revKey(u.record.ref))
              const target = rulePath(u.review, u.check) + '/item/' + u.item
              return (
                <div className="ky-batchrow ky-stack" key={u.review + u.item}>
                  <div className="ky-space">
                    <Pair title={u.name} sub={u.cycle + ' · ' + u.record.title} />
                    <Badge tone={u.stale && !u.archived ? 'warn' : 'grey'}>{stateLabel(u)}</Badge>
                  </div>
                  <div className="ky-options">
                    <Btn className="qa-lean" onClick={() => inspect(u.proof)}>
                      Open {labelAt(u.proof)}
                    </Btn>
                    <Btn className="qa-lean" to={target}>
                      Open check
                    </Btn>
                    {u.canRevise && !data.more && (
                      <Btn className="qa-lean" onClick={() => revise(u)}>
                        <RefreshCw /> Update calendar
                      </Btn>
                    )}
                    {canLink &&
                      targets.get(linkKey(u)) === u &&
                      current &&
                      here &&
                      !here.work &&
                      !same &&
                      !r.status.submitted &&
                      !r.status.newer && (
                        <Btn
                          disabled={pending}
                          onClick={() =>
                            void run(async () => {
                              await call('linkEvidence', {
                                ...touch(r),
                                check: current.id,
                                item: here.id,
                                source: baseRef(u.record.ref),
                              })
                              go(rulePath(r.status.id, current.id) + '/item/' + here.id)
                            })
                          }
                        >
                          Check {labelAt(u.record.ref)} here
                        </Btn>
                      )}
                  </div>
                </div>
              )
            })}
        </section>
      ))}
      {data.more && (
        <Btn
          disabled={pending}
          onClick={() =>
            void run(async () => {
              const page = await call('sharedCalendars', { id: r.status.id, after: data.more })
              if (state.data)
                add({ base: state.data, combined: { ...page, uses: [...data.uses, ...page.uses] } })
            })
          }
        >
          Check more reviews
        </Btn>
      )}
      <Feedback error={error} pending={pending} />
    </Screen>
  )
}
