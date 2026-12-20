import { Check, FileText, ListChecks, type LucideIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { places, type Template } from '../forms/schema'
import { description, type ReviewCard, reviewPath } from '../shared/review'
import { labelAt, revKey } from '../shared/source'
import {
  fieldPath,
  type PacketInfo,
  type SourceChoice,
  type Stage,
  submissionPath,
} from '../shared/submission'
import { call, Feedback, type Output, useAction, useDesk } from './client'
import { Back, Btn, Next, Pair, Section } from './parts'
import { RecordLink, uuid } from './records'

export type Flow = { p: PacketInfo; reload: () => void }
export const readPacket = (p: PacketInfo) => ({ id: p.id, version: p.version })
export const editPacket = (p: PacketInfo) => ({ ...readPacket(p), op: uuid() })
export const timestamp = (value: number) =>
  new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
export const editable = (p: PacketInfo) => !p.review.submitted && !p.approval && !p.sign
export const label = (s: ReviewCard) =>
  description(s) + ' · ' + (s.programme ? 'Programme review' : 'Institutional review')
export const formRoute = (p: PacketInfo, t: Template, f?: string) => {
  const sheet = f ? places(t, f)[0] : t.sheets[0]
  return fieldPath(p.id, (sheet ?? t.sheets[0]).id, f)
}
export const sources = (p: PacketInfo) =>
  p.available.filter((d) => d.scope !== 'original' && d.scope !== 'authority')
export const sourceName = (d: SourceChoice) =>
  d.record.title + ' · ' + labelAt(d.proof) + (d.changed ? ' · Superseded' : '')
export const choices = (p: PacketInfo) =>
  sources(p).map((d) => ({ id: revKey(d.proof), name: sourceName(d) }))
export const stages: Stage[] = ['Submission', 'Inspection', 'Follow-up', 'Outcome']
export const steps = ['submission', 'inspection', 'follow-up', 'outcome']
export function FlowPage({ children, kind = '' }: { children: ReactNode; kind?: string }) {
  return <main className={'qa-overview qa-standards qa-arrive qa-flow ' + kind}>{children}</main>
}
export function Group({
  children,
  title,
  action,
}: {
  children: ReactNode
  title: string
  action?: ReactNode
}) {
  return (
    <section className="qa-stdgroup">
      <Section action={action}>{title}</Section>
      {children}
    </section>
  )
}
export function Heading({
  children,
  action,
  sub,
}: {
  children: ReactNode
  action?: ReactNode
  sub?: ReactNode
}) {
  return (
    <div className="qa-screen-title">
      <div className="qa-col">
        <h1>{children}</h1>
        {sub && <span className="qa-hint">{sub}</span>}
      </div>
      {action}
    </div>
  )
}
export function Crumb({
  to,
  children,
  action,
}: {
  to: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="qa-path">
      <Back to={to}>{children}</Back>
      {action}
    </div>
  )
}
export function Trail({
  p,
  title,
  back,
  sub,
  from = 'Submission',
  action,
}: {
  p: PacketInfo
  title: string
  back?: string
  sub?: ReactNode
  from?: string
  action?: ReactNode
}) {
  return (
    <>
      <Crumb to={back ?? submissionPath(p.id) + '/submission'} action={action}>
        {from}
      </Crumb>
      <Heading sub={sub ?? p.review.name + ' · ' + description(p.review)}>{title}</Heading>
    </>
  )
}
export function SourceNote({
  title,
  sub,
  icon: Icon = FileText,
}: {
  title: ReactNode
  sub: ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className="qa-sourcepick">
      <Icon />
      <Pair title={title} sub={sub} />
    </div>
  )
}
export function CaseHeader({ p, at }: { p: PacketInfo; at: Stage }) {
  const current = stages.indexOf(p.stage)
  return (
    <>
      <Crumb
        to="submissions"
        action={
          <Btn to={reviewPath(p.id)} className="qa-subtle">
            <ListChecks />
            Checklist
          </Btn>
        }
      >
        Submissions
      </Crumb>
      <Heading sub={label(p.review)}>{p.review.name}</Heading>
      <nav className="qa-progressline" aria-label="Review progress">
        {stages.map((name, i) =>
          i > current ? (
            <span key={name} className="qa-future">
              {name}
            </span>
          ) : (
            <Btn
              key={name}
              className="qa-phase"
              to={submissionPath(p.id) + '/' + steps[i]}
              aria-current={name === at ? 'step' : undefined}
            >
              {(i < current || p.state === 'Decision recorded') && <Check />}
              {name}
            </Btn>
          ),
        )}
      </nav>
    </>
  )
}
export function PrepareControl({ s }: { s: ReviewCard }) {
  const { auth, go } = useDesk()
  const { run, error, pending } = useAction()
  const [saved, set] = useState<Output<'partialIndex'>>()
  if (!auth.roles.some((r) => r === 'lead' || r === 'reviewer'))
    return <span className="qa-hint">Ask Academic Planning to prepare this review.</span>
  return (
    <div className="ky-stack">
      <Feedback error={error} pending={pending} />
      {saved ? (
        <RecordLink item={saved.record} label="Open internal evidence index" />
      ) : (
        <Next
          disabled={pending}
          onClick={() =>
            void run(async () => {
              if (s.partial)
                set(await call('partialIndex', { id: s.id, version: s.version, op: uuid() }))
              else {
                await call('freezeEvidence', {
                  id: s.id,
                  version: 0,
                  review: s.version,
                  op: uuid(),
                })
                go(submissionPath(s.id))
              }
            })
          }
        >
          {s.partial ? 'Save internal evidence index' : 'Prepare submission'}
        </Next>
      )}
    </div>
  )
}
